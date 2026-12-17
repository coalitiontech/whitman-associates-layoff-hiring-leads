// Shared helpers for the collector. Node 18+, no packages.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// A plain tool name: no contact details, no company, not a browser and not an AI crawler.
export const UA = process.env.LEADGEN_UA || 'public-records-collector/1.0';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

// ------------------------------------------------------------ fetch with retry and a disk cache
const CACHE = new URL('../.cache/', import.meta.url);
async function cached(key, fn) {
  if (!process.env.LEADGEN_CACHE) return fn();
  const f = new URL(createHash('sha1').update(key).digest('hex') + '.json', CACHE);
  try { return JSON.parse(await readFile(f, 'utf8')); } catch { /* miss */ }
  const v = await fn(); await mkdir(CACHE, { recursive: true }); await writeFile(f, JSON.stringify(v)); return v;
}
export async function getJSON(url, opts = {}, tries = 8) {
  return cached(url + (opts.body ? String(opts.body) : ''), async () => {
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) } });
        if (r.ok) return await r.json();
        if (r.status === 404) return null;
        if (r.status === 429) await sleep(retryWait(r, 15000 * (i + 1)));
      } catch (e) { if (e instanceof RateCapError) throw e; /* network error: retry */ }
      await sleep((+process.env.LEADGEN_BACKOFF_MS || 1500) * (i + 1));
    }
    throw new Error('failed: ' + url);
  });
}
export async function getText(url, opts = {}, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch { /* retry */ }
    await sleep((+process.env.LEADGEN_BACKOFF_MS || 1500) * (i + 1));
  }
  throw new Error('failed: ' + url);
}
// ------------------------------------------------------------ rate-limited APIs
// Many APIs cap calls per minute AND per hour AND per day (a free token might allow 5 a
// minute plus hourly and daily caps). A 429 carries Retry-After in seconds.
// The policy, used by apiClient and by collect.mjs:
//   short wait (up to LEADGEN_MAX_WAIT s, default 600): wait it out and carry on
//   long wait: throw trouble('cap') with retryAt; collect.mjs skips the source on later
//     scans until then and shows its last good pull
//   401/403: trouble('auth'); server errors and no connection: back off, then trouble('down')
// LEADGEN_NOW (an ISO time) moves the clock, so tests can step past a limit without waiting.
const T0 = Date.now(), FAKE = process.env.LEADGEN_NOW ? Date.parse(process.env.LEADGEN_NOW) : 0;
export const NOW = () => (FAKE ? FAKE + (Date.now() - T0) : Date.now());
export const MAX_WAIT = () => +(process.env.LEADGEN_MAX_WAIT || 600) * 1000;
export const TRIES = () => +(process.env.LEADGEN_TRIES || 6);
export const dur = (ms) => (ms < 90e3 ? `${Math.round(ms / 1e3)} s` : ms < 90 * 60e3 ? `${Math.round(ms / 60e3)} min` : `${(ms / 36e5).toFixed(1).replace(/\.0$/, '')} hours`);
export const trouble = (kind, msg, extra = {}) => Object.assign(new Error(msg), { kind, ...extra });
export class RateCapError extends Error {
  constructor(url, ms) { super(`rate limit reached; the API asked to wait ${dur(ms)}`); this.kind = 'cap'; this.wait = ms / 1000; this.retryAt = NOW() + ms; }
}
function retryWait(r, fallback) {
  const ra = +r.headers.get('retry-after');
  const ms = ra ? ra * 1000 + 1000 : fallback;
  if (ms > MAX_WAIT()) throw new RateCapError(r.url, ms);
  return ms;
}
// LEADGEN_MOCK sends every request to one local address with the real host as the first path
// part (http://127.0.0.1:9000/lda.gov/api/v1/...), and drops the pacing. Tests only.
const MOCK = process.env.LEADGEN_MOCK || '';
const address = (url) => (MOCK ? url.replace(/^https:\//, MOCK) : url);

// A paced client: one call per gapMs, Retry-After honored, every response cached on disk for
// ttlHours (0 = never written), so a scan cut off by a limit resumes without re-spending calls.
//   const api = apiClient({ name: 'permits', gapMs: 12500, headers: { Authorization: 'Token ' + process.env.PERMITS_API_KEY } });
//   const page = await api.get(url);          api.calls: real requests made; api.waited: ms spent waiting
//   await api.post(url, body);                a JSON body; never cached
//   await api.text(url, { encoding, headers }) -> { text, modified } or { notModified: true }
// bad(value) names what is wrong with an answer that came back 200 but is an error inside
// (ArcGIS does this); it is then retried like a server error. tries caps the attempts for a
// host that must not be asked often. keyless: no key is sent, so a 401 or 403 is the site
// refusing the request, not a bad key.
export function apiClient({ name, gapMs = 1000, headers = {}, ttlHours = 20, bad = null, tries = Infinity, keyless = false, timeoutMs = 60e3, redirect = 'follow' }) {
  const dir = new URL(`../.cache/api-${name}/`, import.meta.url);
  let last = 0;
  if (MOCK) gapMs = 0;
  const backoff = +process.env.LEADGEN_BACKOFF_MS || Math.max(gapMs, 1500), limit = () => Math.min(TRIES(), tries);
  const read = { json: (r) => r.json(), text: async (r, o) => ({ text: new TextDecoder(o.encoding || 'utf-8').decode(await r.arrayBuffer()), modified: r.headers.get('last-modified') || '' }) };
  async function call(url, init, how, o = {}) {
    let lastErr = 'no answer';
    for (let i = 0; i < limit(); i++) {
      const wait = last + gapMs - Date.now(); if (wait > 0) await sleep(wait);
      last = Date.now(); api.calls++;
      const r = await fetch(address(url), { redirect, ...init, signal: AbortSignal.timeout(+process.env.LEADGEN_TIMEOUT_MS || timeoutMs), headers: { 'User-Agent': UA, Accept: how === 'json' ? 'application/json' : '*/*', ...headers, ...(init.headers || {}) } }).catch(() => null);
      if (r && r.status === 304) return { notModified: true };
      if (r && r.ok) {
        const v = await read[how](r, o).catch(() => undefined); // a page instead of JSON, or a body cut short
        const why = v === undefined ? 'an unreadable answer' : bad && bad(v); if (!why) return v;
        lastErr = why;
      } else {
        if (r && (r.status === 401 || r.status === 403)) throw trouble('auth', keyless ? `${name} refused the request (HTTP ${r.status})` : `${name} refused the key (HTTP ${r.status})`, { keyless });
        if (r && (r.status === 404 || r.status === 410)) return null;
        lastErr = r ? `HTTP ${r.status}` : 'network error';
      }
      const ms = r && r.status === 429 ? retryWait(r, 60e3) : Math.min(backoff * 2 ** i, 120e3);
      if (i + 1 >= limit()) break;
      api.waited += ms;
      console.log(`${name}: ${lastErr}, waiting ${dur(ms)}`);
      await sleep(ms);
    }
    throw trouble('down', `${name} did not answer after ${limit()} tries (${lastErr})`);
  }
  const api = {
    calls: 0, waited: 0,
    async get(url) {
      const f = new URL(createHash('sha1').update(url).digest('hex') + '.json', dir);
      if (ttlHours) try { const c = JSON.parse(await readFile(f, 'utf8')); if (NOW() - c.t < ttlHours * 36e5) return c.v; } catch { /* miss */ }
      const v = await call(url, {}, 'json');
      if (ttlHours && v) { await mkdir(dir, { recursive: true }); await writeFile(f, JSON.stringify({ t: NOW(), v })); }
      return v;
    },
    post: (url, body) => call(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }, 'json'),
    text: (url, o = {}) => call(url, { headers: o.headers }, 'text', o),
  };
  return api;
}

// Run fn over items with n workers and a small gap, keeping order.
export async function pool(items, n, fn, gap = 120) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); await sleep(gap); } }));
  return out;
}

// ------------------------------------------------------------ source adapters
// Socrata SODA. where: SoQL. Pages with $offset until a short page.
export async function socrata(domain, id, { where, select, order, limit = 50000, page = 5000, token = process.env.SOCRATA_APP_TOKEN } = {}) {
  const rows = [];
  for (let off = 0; off < limit; off += page) {
    const p = new URLSearchParams({ $limit: page, $offset: off });
    if (where) p.set('$where', where); if (select) p.set('$select', select); if (order) p.set('$order', order);
    const d = await getJSON(`https://${domain}/resource/${id}.json?${p}`, token ? { headers: { 'X-App-Token': token } } : {});
    if (!d) break; rows.push(...d); if (d.length < page) break;
  }
  return rows;
}
// ArcGIS FeatureServer / MapServer layer query. Returns attribute objects.
export async function arcgis(layerUrl, { where = '1=1', outFields = '*', orderBy, pageSize = 1000, geometry = false } = {}) {
  const rows = []; let offset = 0;
  for (;;) {
    const body = new URLSearchParams({ f: 'json', where, outFields, returnGeometry: String(geometry), resultOffset: offset, resultRecordCount: pageSize });
    if (orderBy) body.set('orderByFields', orderBy);
    const d = await getJSON(layerUrl.replace(/\/$/, '') + '/query', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    if (!d || d.error) throw new Error('arcgis: ' + JSON.stringify(d && d.error));
    rows.push(...d.features.map((f) => (geometry ? { ...f.attributes, _geom: f.geometry } : f.attributes)));
    if (!d.exceededTransferLimit || !d.features.length) break; offset += d.features.length;
  }
  return rows;
}
// CKAN datastore. q or filters; sql for date ranges when the portal allows datastore_search_sql.
export async function ckan(portal, resourceId, { sql, filters, q, page = 1000, limit = 50000 } = {}) {
  if (sql) { const d = await getJSON(`${portal}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(sql)}`); return d?.result?.records || []; }
  const rows = [];
  for (let off = 0; off < limit; off += page) {
    const p = new URLSearchParams({ resource_id: resourceId, limit: page, offset: off });
    if (filters) p.set('filters', JSON.stringify(filters)); if (q) p.set('q', q);
    const d = await getJSON(`${portal}/api/3/action/datastore_search?${p}`);
    const r = d?.result?.records || []; rows.push(...r); if (r.length < page) break;
  }
  return rows;
}
// OpenDataSoft Explore v2.1.
export async function opendatasoft(portal, dataset, { where, order, page = 100, limit = 10000 } = {}) {
  const rows = [];
  for (let off = 0; off < limit; off += page) {
    const p = new URLSearchParams({ limit: page, offset: off }); if (where) p.set('where', where); if (order) p.set('order_by', order);
    const d = await getJSON(`${portal}/api/explore/v2.1/catalog/datasets/${dataset}/records?${p}`);
    const r = d?.results || []; rows.push(...r); if (r.length < page) break;
  }
  return rows;
}
// Generic paged JSON: next(page, lastResponse) returns the next URL or null; items(resp) returns rows.
export async function jsonPaged(firstUrl, { next, items, opts = {}, max = 200, gap = 300 }) {
  const rows = []; let url = firstUrl; let n = 0;
  while (url && n++ < max) { const d = await getJSON(url, opts); if (!d) break; rows.push(...items(d)); url = next(n, d); await sleep(gap); }
  return rows;
}
// CSV: small RFC 4180 parser (quotes, escaped quotes, CRLF). Returns objects keyed by header.
export function parseCSV(text) {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  const [head, ...rest] = out.filter((r) => r.some((x) => x !== ''));
  const keys = (head || []).map((h) => h.replace(/^﻿/, '').trim());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}
export const csvUrl = async (url) => parseCSV(await getText(url));
export const csvFile = async (path) => parseCSV(await readFile(path, 'utf8'));
// JSON-LD blocks from an HTML page (client's own site only, or sites whose terms allow it).
export function jsonLd(html) {
  return [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => { try { const v = JSON.parse(m[1]); return Array.isArray(v) ? v : [v]; } catch { return []; } });
}

// ------------------------------------------------------------ text helpers
const UPPER = /\b(Ne|Nw|Se|Sw|Llc|Inc|Lp|Llp|Ii|Iii|Iv|Adu|Dba|Usa|Pc|Apc|Md|Dds|Cpa|Hvac|Us)\b/g;
export const title = (s) => (s || '').toLowerCase().replace(/(^|[^a-z'\u2019])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(UPPER, (m) => m.toUpperCase()).replace(/\(([a-z]{2,6})\)/gi, (m, x) => '(' + x.toUpperCase() + ')');
export const iso = (s) => (s || '').slice(0, 10);
export const ymd = (s) => (s ? `${String(s).slice(0, 4)}-${String(s).slice(4, 6)}-${String(s).slice(6, 8)}` : '');
export const fromEpoch = (ms) => (ms ? new Date(+ms).toISOString().slice(0, 10) : '');
export const num = (v) => (v === null || v === undefined || v === '' || isNaN(+v) ? null : +v);
export const norm = (x) => (x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Company-looking names. Anything that fails this is treated as a private person and not shown.
export const ENTITY = /\b(INC|LLC|L\.L\.C|CORP|CORPORATION|CO|COMPANY|LP|LLP|LTD|GROUP|PARTNERS|HOLDINGS|ENTERPRISES|ASSOCIATES|STUDIO|DESIGN|ARCHITECTS?|CONSTRUCTION|BUILDERS|DEVELOPMENT|PROPERTIES|REALTY|TRUST|FOUNDATION|CHURCH|SCHOOL|SERVICES?|SOLUTIONS|SYSTEMS|PC|APC|DDS|MD|PLLC|PA)\b\.?/i;
export const isEntity = (s) => ENTITY.test(s || '');
// FNV-1a, for stable picks.
export function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
