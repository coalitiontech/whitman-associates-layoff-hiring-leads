// One adapter per source: how it is read. What the page says about it is in source-info.mjs,
// which of its records are kept and how they are combined is in model.mjs.
//
//   fetch(w)     raw rows. Sets w.status.calls, waited, and partial + notes + retryAt when a
//                limit stops it part way. Throws trouble('cap' | 'auth' | 'down') when it has nothing.
//   map(row)     one record: { id, date, title, address, city, region, zip, contacts, f, links }
//   expects      the publisher always has rows, so an empty answer is an outage, not "no news"
//   lookup(w)    runs after every source is in: fills gaps on the records already pulled
//   types(w)     runs after the lookups: employer types for layoff leads that still have none
//                Both make no calls when w.hold is set (a rate limit has not cleared) and then
//                use what earlier scans saved.
//
// Never read, and so never written anywhere: lobbyist names, executive pay on federal awards,
// owners on DC certificates, register agents.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { apiClient, trouble, NOW, dur, title as caps } from './lib.mjs';
import { INFO, PAGES } from './source-info.mjs';
import { addDays, keepFormD } from './model.mjs';
import { jobRole } from './rules.mjs';
import { properName, properAddress, properCity, sentence, unescapeHtml, orgKey, fedKey, orgWords, sameOrg, looksPersonal, samePerson, segmentByNaics, segmentBySic } from './names.mjs';
import { PLACES, placeOf, placeByCity, areaInText, zip5, NAMES, editDistance } from './area.mjs';
import { tableRows, dateRange, oneDate, count, parseAddress, companyAndAddress, fullAddress, phone } from './parse.mjs';

const readJSON = (p, d) => readFile(p, 'utf8').then(JSON.parse, () => d);
export const save = async (p, v) => { await mkdir('.cache', { recursive: true }); await writeFile(p, JSON.stringify(v)); };
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const utcDay = (ms) => (ms ? new Date(+ms).toISOString().slice(0, 10) : '');
const office = (org, address, extra = {}) => ({ role: 'Company office', org, address, ...extra });
// A lookup that a limit or an outage stops: keep what is in, say so, try the rest next scan.
export function defer(w, e, left, what) {
  if (!e.kind) throw e;
  w.status.partial = true; w.status.deferred.set(w.status.step || what, what); // counted over scans by collect.mjs
  const why = e.kind === 'cap' ? `the API asked for a wait of ${dur(e.wait * 1000)}` : e.kind === 'auth' ? 'the site refused the request' : 'the site did not answer';
  w.status.notes.push(`${left} ${what} wait for the next scan: ${why}.`);
  return e.retryAt || null;
}
const tally = (w, api) => { w.status.calls += api.calls; w.status.waited += api.waited; };

// ============================================================ WARN notices
const WARN_AGENCY = { 'warn-va': 'Virginia Works', 'warn-dc': 'the DC Department of Employment Services', 'warn-md': 'the Maryland Department of Labor' };
const slug = (s) => createHash('sha1').update(s).digest('hex').slice(0, 10);
function notice(source, r) {
  const n = { source, agency: WARN_AGENCY[source], date: r.date, effStart: r.eff.start, effEnd: r.eff.end, effText: r.eff.text, workers: r.workers, closure: r.closure, site: r.site, url: r.url };
  return { id: `${source}-${slug([r.name, r.date, r.site, r.eff.text, r.address].join('|'))}`, date: r.date, title: r.name, address: r.address, city: r.city, region: r.region, zip: r.zip, contacts: r.contacts,
    links: [{ label: `WARN list, ${source === 'warn-va' ? 'Virginia Works' : source === 'warn-dc' ? 'DC DOES' : 'Maryland Labor'}`, url: r.url }],
    f: { place: r.place, notices: [n], workers: n.workers, effStart: n.effStart, effEnd: n.effEnd, effText: n.effText, closure: n.closure, site: n.site, agency: n.agency, rescinded: !!r.rescinded, segFact: r.seg || '' } };
}
// The publishers keep years of notices on one page; 13 months covers every date rule.
const recent = (w, rows, date) => rows.filter((r) => oneDate(r[date]) >= addDays(w.AS_OF, -396));

const VA_COLS = [['company', /company|employer/i], ['date', /notice/i], ['impact', /impact|effective/i], ['workers', /employees|affected|number/i], ['location', /location/i], ['contact', /contact/i], ['type', /type/i]];
const warnVa = {
  expects: true,
  async fetch(w) {
    const api = apiClient({ name: 'Virginia Works', gapMs: 10e3, ttlHours: 0, keyless: true, tries: 3 }); // one request a scan; retries keep the same 10 seconds
    try {
      const page = await api.text(PAGES.va); const rows = page && tableRows(page.text, VA_COLS);
      if (!rows) throw trouble('down', page ? 'The notice table was not found on the page; its layout may have changed' : 'The notice page is missing');
      return recent(w, rows, 'date');
    } finally { tally(w, api); }
  },
  map(r) {
    const c = companyAndAddress(r.company), loc = parseAddress(r.location); if (!loc.city && loc.address && !/\d/.test(loc.address)) loc.city = loc.address;
    const vague = !loc.city || /multiple|various|state ?wide|remote|virtual|several/i.test(loc.city);
    const place = vague ? placeOf({ zip: c.zip, city: c.city, state: c.region || 'VA' }) : placeOf({ zip: loc.zip, city: loc.city, state: loc.region || 'VA' });
    const site = vague ? c.city : fixCity(loc.city, loc.region || 'VA'), elsewhere = !vague && c.city && c.city.toUpperCase() !== site.toUpperCase();
    const contacts = c.address ? [{ ...office(c.name, fullAddress(c.address, c.city, c.region, c.zip)), role: elsewhere ? 'Head office' : 'Company office' }] : [];
    const who = squash(r.contact); if (who && /[a-z]/i.test(who) && !/^(n\/?a|none|tbd|unknown)$/i.test(who)) contacts.push({ role: 'Contact named on the WARN notice', org: c.name, name: /[a-z]/.test(who) ? who : caps(who) });
    return notice('warn-va', { name: squash(c.name), date: oneDate(r.date), eff: dateRange(r.impact), workers: count(r.workers), closure: /clos/i.test(r.type), site, place, address: c.address, city: c.city, region: c.region, zip: c.zip, contacts, url: PAGES.va, rescinded: /rescind/i.test(r.company + r.type) });
  },
};
// "Herdon" is shown as "Herndon" once it has matched a listed place.
function fixCity(city, state) { const same = placeByCity(city, state, 0); if (same) return properCity(city); const t = areaName(city, state); return t || city; }
function nearestName(city) { const c = city.toUpperCase().replace(/[.']/g, ''), hitName = [...NAMES.nova, ...NAMES.mont, ...NAMES.pg].find((n) => editDistance(n, c, 1) <= 1); return hitName ? properCity(hitName) : city; }
const areaName = (city, state) => { const key = placeByCity(city, state, 1); return key === 'arl' ? 'Arlington' : key === 'alx' ? 'Alexandria' : key ? nearestName(city) : ''; };

const DC_COLS = [['date', /notice date/i], ['name', /organi[sz]ation|employer|company/i], ['workers', /number|employees|affected/i], ['eff', /effective/i], ['code', /code|type/i]];
// { year: address } for every "... WARN Notifications <year>" link on a page of the agency's own site.
export function yearLinks(html) {
  const out = {};
  for (const [, href, inner] of String(html || '').matchAll(/<a\s[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = unescapeHtml(inner.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(), y = /\bwarn\b/i.test(text) && (text.match(/\b(20\d\d)$/) || [])[1]; if (!y) continue;
    try { const u = new URL(unescapeHtml(href), PAGES.dcIndex); if (u.protocol === 'https:' && u.hostname === 'does.dc.gov') out[y] ||= u.href; } catch { /* not an address */ }
  }
  return out;
}
const warnDc = {
  expects: true,
  async fetch(w) {
    const api = apiClient({ name: 'DC DOES', gapMs: 2000, ttlHours: 0, keyless: true }), year = +w.AS_OF.slice(0, 4), out = [];
    try {
      // Each year has its own page. Its address comes from the links: first on the index page, then
      // on the newest year's page, which links the years before it. The index can lag by years, so
      // a year nobody links yet is tried at the address the agency has always used.
      const index = await api.text(PAGES.dcIndex), links = yearLinks(index && index.text);
      for (const y of [year, year - 1]) {
        const url = links[y] || PAGES.dc(y), page = await api.text(url), rows = page && tableRows(page.text, DC_COLS);
        if (rows) out.push(...recent(w, rows, 'date').map((r) => ({ ...r, url })));
        if (page) for (const [k, v] of Object.entries(yearLinks(page.text))) links[k] ||= v;
        if (rows) continue;
        if (y === year && !page) {
          w.status.delayed = "This year's page is not up yet, so last year's page is shown.";
          // The page goes up with the year's first notice, which can be February. By March it has probably moved.
          if (w.AS_OF.slice(5) >= '03-01') w.status.attention = "This year's page is still missing. Check whether the agency moved it.";
        }
        else if (page) throw trouble('down', 'The notice table was not found on the page; its layout may have changed');
        else if (y === year - 1 && w.status.delayed) throw trouble('down', 'The notice pages are missing');
      }
      return out;
    } finally { tally(w, api); }
  },
  map: (r) => notice('warn-dc', { name: properName(squash(r.name).replace(/\s*@\s*/g, ' & ')), date: oneDate(r.date), eff: dateRange(r.eff), workers: count(r.workers), closure: /2/.test(r.code), site: 'Washington', place: PLACES.dc, address: '', city: 'Washington', region: 'DC', zip: '', contacts: [], url: r.url, rescinded: /rescind/i.test(r.name) }),
  // A DC notice gives no address. The corporate register and recent certificates of occupancy
  // are asked for the exact name: two calls for each employer, kept 7 days.
  async lookup(w, leads) {
    const need = leads.filter((l) => l.kind === 'warn' && !l.address && l.sources.includes('warn-dc') && orgKey(l.title));
    const file = '.cache/dc-address.json', store = await readJSON(file, {}), api = apiClient({ name: 'Open Data DC', gapMs: 1000, ttlHours: 0, keyless: true, bad: arcgisBad });
    let done = 0;
    try {
      for (const l of w.hold ? [] : need) {
        const k = orgKey(l.title); if (store[k] && NOW() - store[k].t < 7 * 864e5) { done++; continue; }
        const words = l.title.toUpperCase().replace(/^THE /, '').match(/[A-Z0-9]+/g).slice(0, 2).join('%'), like = `LIKE '${words}%'`, rec = { t: NOW() };
        const reg = await api.get(layer(0, { where: `UPPER(BUSINESS_NAME) ${like} OR UPPER(BUSINESS_NAME) LIKE 'THE ${words}%'`, outFields: 'BUSINESS_NAME,BUSNIESS_ADDRESS_LINE1,BUSNIESS_ADDRESS_LINE2,BUSINESS_CITY,BUSINESS_STATE,ZIPCODE,ENTITY_STATUS', resultRecordCount: 1000 }));
        const hits = rowsOf(reg).filter((x) => orgKey(x.BUSINESS_NAME) === k && x.BUSNIESS_ADDRESS_LINE1).sort((a, b) => /^active/i.test(b.ENTITY_STATUS) - /^active/i.test(a.ENTITY_STATUS));
        if (hits[0]) { const h = hits[0]; rec.register = { address: properAddress([h.BUSNIESS_ADDRESS_LINE1, h.BUSNIESS_ADDRESS_LINE2].filter(Boolean).map(squash).join(', ')), city: properCity(h.BUSINESS_CITY), region: String(h.BUSINESS_STATE || '').toUpperCase(), zip: zip5(h.ZIPCODE) }; }
        const cert = await api.get(layer(46, { where: `UPPER(TRADING_AS) ${like} AND ISSUE_DATE >= date '${addDays(w.AS_OF, -1826)}'`, outFields: 'TRADING_AS,ADDRESS,ISSUE_DATE', orderByFields: 'ISSUE_DATE DESC', resultRecordCount: 1000 }));
        const c = rowsOf(cert).find((x) => orgKey(x.TRADING_AS) === k && x.ADDRESS); if (c) rec.certificate = { ...dcAddress(c.ADDRESS), date: utcDay(c.ISSUE_DATE) };
        store[k] = rec; done++;
      }
    } catch (e) { w.status.lookupRetry = defer(w, e, need.length - done, 'address lookups'); }
    finally { tally(w, api); for (const [k, v] of Object.entries(store)) if (NOW() - v.t > 60 * 864e5) delete store[k]; await save(file, store); }
    for (const l of need) { const k = orgKey(l.title); if (store[k]) w.extras.dc[k] = store[k]; }
  },
};

const MD_COLS = [['date', /notice/i], ['naics', /naics/i], ['name', /company/i], ['location', /^location/i], ['area', /local area/i], ['workers', /employees|total/i], ['eff', /effective/i], ['type', /type/i]];
const warnMd = {
  expects: true,
  // No part of a Maryland row is ever logged: counts only.
  async fetch(w) {
    const api = apiClient({ name: 'Maryland Labor', gapMs: 10e3, ttlHours: 0, keyless: true, tries: 3 }), year = +w.AS_OF.slice(0, 4), out = [];
    try {
      for (const url of [PAGES.md, PAGES.md.replace('.shtml', `${year - 1}.shtml`)]) {
        const page = await api.text(url, { encoding: 'windows-1252' }), rows = page && tableRows(page.text, MD_COLS);
        if (rows) out.push(...rows.map((r) => ({ ...r, url })));
        else if (url === PAGES.md) throw trouble('down', page ? 'The notice table was not found on the page; its layout may have changed' : 'The notice page is missing');
        else w.status.notes.push("Last year's page was not read.");
      }
    } finally { tally(w, api); }
    const rows = recent(w, out, 'date'), leads = rows.map(warnMd.map), inArea = rows.map((r, i) => [r, leads[i]]).filter(([, l]) => l.f.place), n = (t) => inArea.filter(t).length;
    console.log(`warn-md check: ${out.length} rows parsed, ${out.filter((r) => oneDate(r.date)).length} with a notice date, ${rows.length} from the last 13 months, ${inArea.length} in the area`);
    console.log(`warn-md check, area rows: effective date ${n(([, l]) => l.f.effStart)}, worker count ${n(([, l]) => l.f.workers !== null)}, county ${n(([r]) => county(r.area))}, ZIP ${n(([, l]) => l.zip)}, street ${n(([, l]) => l.address)}, NAICS ${n(([r]) => /\d{4}/.test(r.naics))}, type known ${n(([r]) => /clos|layoff|lay-off|reduction/i.test(r.type))}, rescinded ${n(([, l]) => l.f.rescinded)}`);
    return rows;
  },
  map(r) {
    const a = parseAddress(r.location), raw = squash(r.name.replace(/;/g, ' ')), name = properName(raw.replace(/[-*( ]*\brescinded\b[)* ]*.*/i, '').trim()), zipPlace = placeOf({ zip: a.zip }), area = county(r.area) || zipPlace || (!a.zip && a.city ? placeOf({ city: a.city, state: 'MD' }) : '');
    const contacts = a.address ? [office(name, fullAddress(a.address, a.city, a.region || 'MD', a.zip))] : [];
    return notice('warn-md', { name, date: oneDate(r.date), eff: dateRange(r.eff), workers: count(r.workers), closure: /clos/i.test(r.type), site: a.city || area, place: area, address: a.address, city: a.city, region: a.region || 'MD', zip: a.zip, contacts, url: r.url, rescinded: /rescind/i.test(r.name + r.type), seg: segmentByNaics((r.naics.match(/\d{4,6}/) || [''])[0]) });
  },
};
const county = (s) => { const t = String(s || '').toLowerCase().replace(/[^a-z]/g, '').replace('county', ''); return /^montgomery/.test(t) ? PLACES.mont : /^princegeorges?/.test(t) ? PLACES.pg : ''; };

// ============================================================ SEC: full-text search, then the company file
// Both hosts are open without contact details; the filing archive is not, so filings are only linked.
const FTS = 'https://efts.sec.gov/LATEST/search-index?';
// LEADGEN_SEC_UA, when set, names a contact to the SEC. It goes to these two hosts only: never to
// another client, and a redirect is refused so it cannot follow one to another host.
const secClient = () => { const ua = (process.env.LEADGEN_SEC_UA || '').trim(); return apiClient({ name: 'SEC', gapMs: 260, ttlHours: 0, keyless: true, ...(ua ? { headers: { 'User-Agent': ua }, redirect: 'error' } : {}) }); };
async function search(api, w, params) {
  const out = [], seen = new Set();
  for (let from = 0; from < 2000; from += 100) {
    const p = new URLSearchParams({ ...params, locationCodes: 'DC,VA,MD', dateRange: 'custom', startdt: addDays(w.AS_OF, -90), enddt: w.AS_OF, ...(from ? { from } : {}) });
    const d = await api.get(FTS + p); if (!d || !d.hits || !Array.isArray(d.hits.hits)) throw trouble('down', 'The SEC search answered without results');
    for (const { _source: s } of d.hits.hits) if (!seen.has(s.adsh)) { seen.add(s.adsh); out.push(s); }
    const total = typeof d.hits.total === 'object' ? d.hits.total.value : d.hits.total; if (d.hits.hits.length < Math.min(100, total - from)) throw trouble('down', 'The SEC search stopped before its last page');
    if (from + 100 >= total) break;
  }
  return out;
}
const hit = (s) => { const [city, state] = String((s.biz_locations || [])[0] || '').split(/,\s*(?=[A-Z0-9]{2}$)/); return { cik: s.ciks[0], name: String(s.display_names[0] || '').replace(/\s*\((?:CIK [^)]*|[A-Z0-9.,\s-]{1,120})\)/g, '').replace(/\s*\/[A-Z]{2,3}\/?\s*$/, '').trim(), date: s.file_date, form: s.form, items: s.items || [], city: city || '', state: state || (s.biz_states || [])[0] || '', inc: (s.inc_states || [])[0] || '', sic: (s.sics || [])[0] || '', adsh: s.adsh }; };
// One company file per company, kept in the saved history until the company files again.
async function companies(w, api, hits) {
  const file = '.cache/sec-companies.json', store = await readJSON(file, {}), need = [...new Map(hits.map((h) => [h.cik, h])).values()]; let done = 0;
  try {
    for (const h of need) {
      const newest = hits.filter((x) => x.cik === h.cik).map((x) => x.date).sort().pop(), c = store[h.cik];
      if (c && c.for >= newest) { c.used = NOW(); done++; continue; }
      const d = await api.get(`https://data.sec.gov/submissions/CIK${h.cik}.json`), b = (d && d.addresses && d.addresses.business) || {}, r = (d && d.filings && d.filings.recent) || {};
      store[h.cik] = { for: newest, used: NOW(), street: [b.street1, b.street2].filter(Boolean).map(squash).join(', '), city: b.city || '', state: b.stateOrCountry || '', zip: zip5(b.zipCode), phone: phone(d && d.phone), sic: (d && d.sic) || '', inc: (d && d.stateOfIncorporation) || '', formD: (r.form || []).map((f, i) => (f === 'D' ? r.filingDate[i] : '')).filter(Boolean) };
      done++;
    }
  } catch (e) { w.status.retryAt = defer(w, e, need.length - done, 'company lookups') || w.status.retryAt; }
  for (const [k, v] of Object.entries(store)) if (NOW() - v.used > 120 * 864e5) delete store[k];
  await save(file, store);
  return store;
}
const inReach = (h) => !!placeByCity(h.city, h.state, 2);
function secRecord(source, { h, co, facts }) {
  const c = co && co.street ? co : null, city = properCity((c ? c.city : h.city) || ''), region = (c ? c.state : h.state) || '', address = c ? properAddress(c.street) : '', zip = (co && co.zip) || '', org = properName(h.name), sic = (co && co.sic) || h.sic;
  const path = `https://www.sec.gov/Archives/edgar/data/${+h.cik}/${h.adsh.replace(/-/g, '')}/${h.adsh}-index.htm`;
  return { id: `${source}-${h.adsh}`, date: h.date, title: org, address, city, region, zip,
    contacts: address || phone(co && co.phone) ? [office(org, fullAddress(address, city, region, zip), phone(co.phone) ? { phone: phone(co.phone) } : {})] : [],
    links: [{ label: `Filing on sec.gov (Form ${h.form})`, url: path }, { label: 'All filings by this company', url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${h.cik}&type=${source === 'sec-formd' ? 'D' : '8-K'}` }],
    f: { place: co && co.zip ? placeOf({ zip: co.zip }) : PLACES[placeByCity(c ? c.city : h.city, c ? c.state : h.state, 1)] || '', cik: h.cik, form: h.form, items: h.items, incState: (co && co.inc) || h.inc, sic, segFact: segmentBySic(sic) || '', ...facts } };
}
// The search also covers the words of the filing, including the industry box ticked on Form D.
// Five more searches sort the filings by that box without opening any of them. All six have to
// work: without one, funds and property vehicles would pass as employers, so any failure sends
// the whole source to its last good pull.
const INDUSTRY = {
  fundWord: '"Pooled Investment Fund"', bank: '"Commercial Banking" OR "Insurance" OR "Other Banking and Financial Services"', realEstate: '"REITS and Finance" OR "Other Real Estate" OR "Residential" OR "Commercial" OR "Construction"',
  tech: '"Other Technology" OR "Computers" OR "Telecommunications"', health: '"Biotechnology" OR "Pharmaceuticals" OR "Other Health Care" OR "Health Insurance" OR "Hospitals and Physicians"',
};
const formD = {
  expects: true,
  async fetch(w) {
    const api = secClient();
    try {
      const hits = (await search(api, w, { forms: 'D' })).map(hit), by = {};
      for (const [k, q] of Object.entries(INDUSTRY)) {
        by[k] = new Set((await search(api, w, { forms: 'D', q })).map((s) => s.adsh));
        // With this many filings every box has some, so an empty answer is a failed search.
        if (!by[k].size && hits.length >= 100) throw trouble('down', 'One of the SEC industry searches answered with nothing');
      }
      const on = (k, h) => !!(by[k] && by[k].has(h.adsh)), facts = (h) => { const fundWord = on('fundWord', h), bank = on('bank', h), realEstate = !bank && on('realEstate', h); const seg = bank ? 'finance' : on('tech', h) ? 'tech' : on('health', h) ? 'health' : ''; return { fundWord, realEstate, ...(seg ? { segFact: seg } : {}) }; };
      const first = new Set(hits.filter((h) => h.form === 'D').map((h) => h.cik));
      const look = hits.filter((h) => first.has(h.cik) && inReach(h) && !keepFormD({ title: h.name, f: { items: h.items, sic: h.sic, ...facts(h) } }));
      const store = await companies(w, api, look), wanted = new Set(look.map((h) => h.cik));
      return hits.map((h) => ({ h, facts: facts(h), co: wanted.has(h.cik) ? store[h.cik] : null }));
    } finally { tally(w, api); }
  },
  map(r) { const l = secRecord('sec-formd', r); l.f.earlier = ((r.co && r.co.formD) || []).filter((d) => d < r.h.date); return l; },
};
const form8k = {
  async fetch(w) {
    const api = secClient();
    try {
      const all = await search(api, w, { forms: '8-K' }); if (!all.length) throw trouble('down', 'The SEC search answered with no filings at all');
      const hits = all.filter((s) => (s.items || []).includes('2.05')).map(hit), store = await companies(w, api, hits.filter(inReach));
      return hits.map((h) => ({ h, facts: {}, co: store[h.cik] }));
    } finally { tally(w, api); }
  },
  map: (r) => secRecord('sec-8k', r),
};

// ============================================================ federal contracts
const COUNTIES = { DC: ['001'], VA: ['013', '510', '059', '107', '153', '600', '610', '683', '685'], MD: ['031', '033'] };
const USA = 'https://api.usaspending.gov/api/v2/';
const FIELDS = ['Award ID', 'Recipient Name', 'Award Amount', 'Start Date', 'End Date', 'Base Obligation Date', 'Awarding Agency', 'Awarding Sub Agency', 'Description', 'NAICS', 'PSC', 'Recipient UEI', 'Recipient Location', 'Primary Place of Performance'];
const contracts = {
  expects: true,
  async fetch(w) {
    const api = apiClient({ name: 'USAspending', gapMs: 400, ttlHours: 0, keyless: true }), out = [];
    const filters = { award_type_codes: ['A', 'B', 'C', 'D'], time_period: [{ start_date: addDays(w.AS_OF, -30), end_date: w.AS_OF, date_type: 'new_awards_only' }], award_amounts: [{ lower_bound: 250000 }], recipient_locations: Object.entries(COUNTIES).flatMap(([state, cs]) => cs.map((c) => ({ country: 'USA', state, county: c }))) };
    try {
      for (let page = 1; page <= 30; page++) {
        let d; try { d = await api.post(USA + 'search/spending_by_award/', { filters, fields: FIELDS, page, limit: 100, sort: 'Base Obligation Date', order: 'desc', subawards: false }); } catch (e) { if (!out.length) throw e; w.status.retryAt = defer(w, e, 'Older', 'awards'); break; }
        if (!d || !Array.isArray(d.results)) throw trouble('down', 'USAspending answered without results');
        out.push(...d.results); if (!d.page_metadata || !d.page_metadata.hasNext) break;
      }
      return out;
    } finally { tally(w, api); }
  },
  map(r) {
    const a = r['Recipient Location'] || {}, p = r['Primary Place of Performance'] || {}, id = r.generated_internal_id, title = properName(squash(r['Recipient Name'])), zip = zip5(a.zip5), city = properCity(a.city_name);
    const address = properAddress([a.address_line1, a.address_line2, a.address_line3].filter(Boolean).map(squash).join(', '));
    return { id: `usa-${id}`, date: r['Base Obligation Date'], title, address, city, region: a.state_code || '', zip, contacts: address ? [office(title, fullAddress(address, city, a.state_code, zip))] : [],
      links: [{ label: 'Award on USAspending.gov', url: `https://www.usaspending.gov/award/${encodeURIComponent(id)}/` }],
      f: { place: placeOf({ zip, city, state: a.state_code }), uei: r['Recipient UEI'] || '', award: id, agency: r['Awarding Sub Agency'] || r['Awarding Agency'] || '', desc: sentence(r.Description), amount: +r['Award Amount'] || 0, psc: (r.PSC || {}).code || '', naics: (r.NAICS || {}).code || '', perfInArea: (COUNTIES[p.state_code] || []).includes(p.county_code), start: r['Start Date'] || '', end: r['End Date'] || '' } };
  },
  // Award detail for kept leads only, best first: value with options, dates, small business.
  async lookup(w, leads) {
    const file = '.cache/awards.json', store = await readJSON(file, {}), api = apiClient({ name: 'USAspending', gapMs: 400, ttlHours: 0, keyless: true });
    const need = leads.filter((l) => l.kind === 'contract' && l.source === 'usa-contracts').flatMap((l) => l.f.awards.map((a) => a.award)); let done = 0;
    try {
      for (const id of w.hold ? [] : need) {
        if (store[id] && NOW() - store[id].t < 21 * 864e5) { done++; continue; }
        const d = await api.get(`${USA}awards/${encodeURIComponent(id)}/`), cats = d && d.recipient && d.recipient.business_categories, p = (d && d.period_of_performance) || {};
        store[id] = { t: NOW(), potential: d && +d.base_and_all_options ? +d.base_and_all_options : null, start: p.start_date || '', end: p.end_date || '', small: Array.isArray(cats) && cats.length ? cats.includes('Small Business') : null };
        done++;
      }
    } catch (e) { w.status.lookupRetry = defer(w, e, need.length - done, 'award lookups'); }
    finally { tally(w, api); for (const [k, v] of Object.entries(store)) if (NOW() - v.t > 60 * 864e5) delete store[k]; await save(file, store); }
    for (const id of need) if (store[id]) w.extras.awards[id] = store[id];
  },
  // Is a layoff employer with no stated type a federal contractor? One call for each name, best
  // lead first. A match is kept 30 days. A miss is kept 7, so an empty answer during an outage is
  // soon asked again, and it never replaces a match already on file. Employers known only from a
  // Maryland notice go in their own file.
  async types(w, leads) {
    const need = leads.filter((l) => ['warn', 'restructure'].includes(l.kind) && l.f.segment === 'office' && fedKey(l.title)), api = apiClient({ name: 'USAspending', gapMs: 400, ttlHours: 0, keyless: true });
    const files = { fed: '.cache/fed-recipients.json', fedApart: '.cache/fed-recipients.md.json' }, stores = { fed: await readJSON(files.fed, {}), fedApart: w.apart ? await readJSON(files.fedApart, {}) : {} };
    const where = (l) => (l.sources.every((s) => s === w.apart) ? 'fedApart' : 'fed'); let done = 0;
    try {
      for (const l of w.hold ? [] : need) {
        const store = stores[where(l)], k = fedKey(l.title), old = store[k]; if (old && NOW() - old.t < (old.name ? 30 : 7) * 864e5) { done++; continue; }
        const d = await api.post(USA + 'recipient/', { keyword: l.title.replace(/\([^)]*\)/g, ' ').replace(ENTITY_END, '').replace(/\s+/g, ' ').trim(), award_type: 'contracts', order: 'desc', sort: 'amount', limit: 10, page: 1 });
        if (!d || !Array.isArray(d.results)) throw trouble('down', 'USAspending answered without results');
        const hit = fedMatch(l.title, d.results);
        if (hit) store[k] = { t: NOW(), ...hit }; else if (!old || !old.name) store[k] = { t: NOW() };
        done++;
      }
    } catch (e) { w.status.typesRetry = defer(w, e, need.length - done, 'contractor checks'); }
    finally { tally(w, api); for (const [n, store] of Object.entries(stores)) { if (n === 'fedApart' && !w.apart) continue; for (const [k, v] of Object.entries(store)) if (NOW() - v.t > 90 * 864e5) delete store[k]; await save(files[n], store); } }
    for (const l of need) { const n = where(l), v = stores[n][fedKey(l.title)]; if (v && v.name) w.extras[n][fedKey(l.title)] = { name: v.name, amount: v.amount }; }
  },
};

const ENTITY_END = /([\s,]+(INC|INCORPORATED|LLC|L\.L\.C|LLP|LP|PLLC|PC|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|HOLDINGS)\.?)+$/i;
// The largest recipient whose name is the employer's, or opens with it at a word break. Very
// short names ("SAIC") have to match whole.
export function fedMatch(name, rows) {
  const me = orgWords(name), short = me.length < 6, whole = orgWords(name, true);
  const hits = rows.filter((r) => { const n = orgWords(r.name); return me && (short ? orgWords(r.name, true) === whole : n === me || n.startsWith(me + ' ')); }).sort((a, b) => (+b.amount || 0) - (+a.amount || 0));
  return hits.length ? { name: properName(hits[0].name), amount: +hits[0].amount || 0 } : null;
}

// ============================================================ lobbying registrations
// Registrations do not change once posted, so each scan reads only what is new and keeps the rest.
const lda = {
  expects: true,
  async fetch(w) {
    const file = '.cache/lda-archive.json', store = await readJSON(file, {}), meta = await readJSON('.cache/lda-covered.json', {}), start = addDays(w.AS_OF, -60);
    const api = apiClient({ name: 'LDA.gov', gapMs: 4500, ttlHours: 0, keyless: true });
    const after = meta.from && meta.from <= start && meta.to >= start ? addDays(meta.to, -2) : start;
    let url = `https://lda.gov/api/v1/filings/?filing_type=RR&filing_dt_posted_after=${after}&ordering=-dt_posted&page_size=25`, got = 0;
    try {
      while (url) {
        const d = await api.get(url); if (!d || !Array.isArray(d.results)) throw trouble('down', 'LDA.gov answered without results');
        for (const r of d.results) { store[r.filing_uuid] = slim(r); got++; }
        url = d.next ? d.next.replace(/^http:/, 'https:') : null;
      }
      await save('.cache/lda-covered.json', { from: meta.from && meta.from <= start && after !== start ? meta.from : start, to: w.AS_OF });
    } catch (e) { if (!got) throw e; w.status.retryAt = defer(w, e, 'Older', 'registrations'); }
    finally { tally(w, api); for (const [k, v] of Object.entries(store)) if (v.d < addDays(w.AS_OF, -75)) delete store[k]; if (got) await save(file, store); }
    // No new registrations over a weekend is normal; a week of silence is not.
    const newest = Object.values(store).map((v) => v.d).sort().pop();
    if (newest && newest < addDays(w.AS_OF, -7)) w.status.delayed = `The newest registration is from ${newest}.`;
    return Object.entries(store).map(([id, r]) => ({ id, ...r }));
  },
  map(r) {
    const org = properName(r.name), address = properAddress(r.addr), city = properCity(r.city), zip = zip5(r.zip), tel = phone(r.phone), who = r.contact ? (/[a-z]{2}/.test(r.contact) ? r.contact : caps(r.contact)) : '';
    const far = tel && !/^\((202|771|703|571|301|240|227)\)/.test(tel), law = /\blaw firm\b|\battorneys\b/i.test(r.about) || (/\bL\.?L\.?P\b/i.test(r.name) && /\b(law|legal)\b/i.test(r.name + ' ' + r.about));
    const contacts = [office(org, fullAddress(address, city, r.state, zip))];
    if (who || tel) contacts.push({ role: 'Contact named on the lobbying registration', org, ...(who ? { name: who } : {}), ...(tel ? { phone: tel } : {}), ...(far ? { note: 'This number is outside the area; the contact may sit in another office.' } : {}) });
    return { id: `lda-${r.id}`, date: r.d, title: org, address, city, region: r.state, zip, contacts, links: [{ label: 'Registration on LDA.gov', url: `https://lda.gov/filings/public/filing/${r.id}/print/` }],
      f: { place: placeOf({ zip, city, state: r.state }), registrant: r.rid, self: !!r.self, client: looksPersonal(r.client) ? 'A private person' : properName(r.client), clientAbout: looksPersonal(r.client) ? '' : squash(unescapeHtml(r.clientAbout)), lobbyistIds: r.people || [], segFact: law ? 'law' : r.self ? '' : 'govrel', solo: r.solo ?? (!!who && samePerson(r.name, r.contact)) } };
  },
};
// Lobbyists are reduced to a short hash of their id the moment a filing arrives: enough to count them.
const slim = (r) => ({ d: String(r.dt_posted).slice(0, 10), rid: r.registrant.id, name: squash(unescapeHtml(r.registrant.name)), about: squash(unescapeHtml(r.registrant.description)), addr: [r.registrant.address_1, r.registrant.address_2].filter(Boolean).map(squash).join(', '), city: r.registrant.city, state: r.registrant.state, zip: r.registrant.zip,
  contact: squash(r.registrant.contact_name), phone: r.registrant.contact_telephone, client: squash(unescapeHtml((r.client || {}).name)), clientAbout: (r.client || {}).general_description || '', self: !!(r.client || {}).client_self_select,
  people: [...new Set((r.lobbying_activities || []).flatMap((a) => a.lobbyists || []).map((x) => x.lobbyist && x.lobbyist.id).filter(Boolean).map((id) => slug('lobbyist' + id).slice(0, 6)))] });

// ============================================================ DC certificates of occupancy
const layer = (n, p) => `https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Business_Licensing_and_Grants_WebMercator/FeatureServer/${n}/query?${new URLSearchParams({ returnGeometry: false, f: 'json', ...p })}`;
const arcgisBad = (v) => (v.error ? `error ${v.error.code || ''} in the answer`.replace('  ', ' ') : !Array.isArray(v.features) ? 'an answer without records' : '');
const rowsOf = (d) => ((d && d.features) || []).map((x) => x.attributes);
const COFO = 'PERMIT_NUMBER,ISSUE_DATE,ADDRESS,TRADING_AS,APPROVED_BUILDING_CODE_USE,APPROVED_ZONING_USE,APPROVED_COFO,OCCUPIED_SQ_FOOTAGE,DESCRIPTION_OF_OCCUPANCY';
const dcAddress = (s) => { const m = String(s || '').match(/^(.*?),\s*WASHINGTON,?\s*DC\s*(\d{5})?/i); return { address: properAddress(m ? m[1] : s), city: 'Washington', region: 'DC', zip: (m && m[2]) || zip5(s) }; };
const cofo = {
  expects: true,
  async fetch(w) {
    const api = apiClient({ name: 'Open Data DC', gapMs: 1000, ttlHours: 0, keyless: true, bad: arcgisBad }), out = [];
    try {
      for (let off = 0; off < 20000; off = out.length) {
        const d = await api.get(layer(46, { where: `ISSUE_DATE >= date '${addDays(w.AS_OF, -30)}'`, outFields: COFO, orderByFields: 'ISSUE_DATE DESC', resultOffset: off, resultRecordCount: 1000 })), rows = rowsOf(d);
        out.push(...rows); if (!rows.length || !(d.exceededTransferLimit || rows.length === 1000)) break;
      }
      // The layer lists every certificate twice, once with the name, use and size blank.
      const one = new Map(); for (const r of out) { const o = one.get(r.PERMIT_NUMBER) || {}; for (const [k, v] of Object.entries(r)) if (o[k] === undefined || o[k] === null || o[k] === '') o[k] = v; one.set(r.PERMIT_NUMBER, o); }
      return [...one.values()];
    } finally { tally(w, api); }
  },
  map(r) {
    const a = dcAddress(r.ADDRESS), name = properName(squash(r.TRADING_AS)), text = String(r.DESCRIPTION_OF_OCCUPANCY || ''), zoning = squash(r.APPROVED_ZONING_USE), sq = +r.OCCUPIED_SQ_FOOTAGE;
    return { id: `dc-cofo-${r.PERMIT_NUMBER}`, date: utcDay(r.ISSUE_DATE), title: name, ...a, contacts: name && a.address ? [office(name, fullAddress(a.address, a.city, a.region, a.zip))] : [],
      links: [{ label: 'Certificate in Open Data DC', url: layer(46, { where: `PERMIT_NUMBER='${r.PERMIT_NUMBER}'`, outFields: COFO, f: 'html' }) }],
      f: { place: PLACES.dc, permit: r.PERMIT_NUMBER, use: squash(r.APPROVED_BUILDING_CODE_USE), zoningUse: zoning, sqft: sq > 0 ? sq : null, newOccupant: /TYPE OF CHANGES:\s*OWNER CHANGE/i.test(text) || /^NEW CONSTRUCTION/i.test(r.APPROVED_COFO || ''), segFact: /ATTORNEY/i.test(zoning) ? 'law' : /MEDICAL|DENTAL/i.test(zoning) ? 'health' : '' } };
  },
};

// ============================================================ job boards
// Runs after the other sources: w.candidates() gives the growth leads worth a check, best
// first. A board counts only when the employer name on its postings is the lead's name.
const boardToken = (name) => orgKey(name).toLowerCase();
const boards = {
  late: true,
  async fetch(w) {
    const api = apiClient({ name: 'Greenhouse', gapMs: 250, ttlHours: 0, keyless: true }), file = '.cache/job-boards.json', store = await readJSON(file, {}), out = [];
    for (const b of await readJSON('sources/job-boards.json', [])) store[b.token] ||= { name: b.name, t: 0 };
    const read = async (token) => { const d = await api.get(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs`); return d && Array.isArray(d.jobs) ? d.jobs : null; };
    const take = (token, jobs) => { for (const j of jobs) out.push({ token, j }); };
    const known = Object.entries(store).filter(([, b]) => b.name).map(([t]) => t), fresh = w.candidates().map((l) => [boardToken(l.title), l.title]).filter(([t], i, a) => t && !known.includes(t) && a.findIndex(([x]) => x === t) === i && !(store[t] && NOW() - store[t].t < 14 * 864e5)).slice(0, 150);
    let done = 0;
    try {
      for (const t of known) { const jobs = await read(t); if (jobs) { take(t, jobs); store[t].t = NOW(); } else if (NOW() - store[t].t > 30 * 864e5) delete store[t]; done++; }
      for (const [t, name] of fresh) { const jobs = await read(t), ok = jobs && jobs.some((j) => sameOrg(j.company_name, name)); store[t] = ok ? { name, t: NOW() } : { t: NOW() }; if (ok) take(t, jobs); done++; }
    } catch (e) { if (!out.length) throw e; w.status.retryAt = defer(w, e, known.length + fresh.length - done, 'job board checks'); }
    finally { tally(w, api); for (const [k, v] of Object.entries(store)) if (!v.name && NOW() - v.t > 14 * 864e5) delete store[k]; await save(file, store); }
    return out.map((x) => ({ ...x, name: store[x.token].name }));
  },
  map({ token, j, name }) {
    const at = areaInText((j.location || {}).name); if (!at || !sameOrg(j.company_name, name)) return null; // the same board can list a sister company
    const org = squash(j.company_name), title = squash(unescapeHtml(j.title));
    return { id: `job-${token}-${j.id}`, date: String(j.first_published || '').slice(0, 10), title: org, address: '', city: properCity(at.city), region: at.state, zip: '', contacts: [], links: [{ label: 'Job posting', url: /^https:\/\//.test(j.absolute_url) ? j.absolute_url : `https://job-boards.greenhouse.io/${token}` }], f: { place: PLACES[at.key], board: token, job: title, role: jobRole(title), segFact: '' } };
  },
};

const CODE = { 'warn-va': warnVa, 'warn-dc': warnDc, 'warn-md': warnMd, 'sec-formd': formD, 'sec-8k': form8k, 'usa-contracts': contracts, lda, 'dc-cofo': cofo, greenhouse: boards };
export const ADAPTERS = INFO.map((i) => ({ ...i, ...CODE[i.key] }));

// ============================================================ IRS file of exempt organizations
// A lookup, not a source: which organizations in the area are nonprofits, and their revenue.
// Three files, downloaded again only when the IRS posts new ones. The "in care of" column
// holds personal names and is skipped while reading.
export async function irsIndex() {
  const file = '.cache/irs.json', store = await readJSON(file, { files: {}, orgs: {} }), api = apiClient({ name: 'IRS file', gapMs: 1000, ttlHours: 0, keyless: true, timeoutMs: 180e3 });
  const out = { status: 'ok', detail: '' };
  try {
    if (!store.t || NOW() - store.t > 3 * 864e5) for (const st of ['dc', 'va', 'md']) {
      const old = store.files[st], r = await api.text(`https://www.irs.gov/pub/irs-soi/eo_${st}.csv`, { headers: old ? { 'If-Modified-Since': old } : {} });
      if (!r || r.notModified || (old && r.modified === old)) continue;
      const orgs = readIrs(r.text); if (!orgs) throw trouble('down', 'The IRS file did not have the expected columns');
      store.orgs[st] = orgs; store.files[st] = r.modified;
    }
    store.t = NOW(); await save(file, store);
  } catch (e) { if (!e.kind) throw e; out.status = e.kind === 'auth' ? 'auth' : e.kind === 'cap' ? 'capped' : 'down'; out.detail = Object.keys(store.orgs).length ? 'Using the copy from an earlier scan.' : 'Nonprofit status is left out of this scan.'; await save(file, store); }
  return { ...out, calls: api.calls, orgs: irsLookup(store) };
}
export const irsLookup = (store) => Object.fromEntries(Object.values((store && store.orgs) || {}).flatMap((o) => Object.entries(o)).map(([k, [rev, sub]]) => [k, { revenue: rev, kind: sub === 6 ? 'association' : 'nonprofit' }]));
// Area organizations with revenue on file. Small ones are left out: they would triple the
// saved history and never reach a rule.
export function readIrs(text) {
  const lines = String(text).split(/\r?\n/), head = lines[0].split(','), at = (k) => head.indexOf(k), [n, city, st, zip, sub, rev] = ['NAME', 'CITY', 'STATE', 'ZIP', 'SUBSECTION', 'REVENUE_AMT'].map(at);
  if ([n, city, st, zip, sub, rev].some((i) => i < 0)) return null;
  const out = {};
  for (const line of lines.slice(1)) {
    const c = line.includes('"') ? line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')) : line.split(','), r = +c[rev];
    if (!(r >= 250000) || !placeOf({ zip: zip5(c[zip]), city: c[city], state: c[st] })) continue;
    const k = orgKey(c[n]); if (k && (!out[k] || out[k][0] < r)) out[k] = [r, +c[sub]];
  }
  return out;
}
