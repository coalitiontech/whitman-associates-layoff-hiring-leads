// Build data/leads.json: employers in the DC area whose office staffing is about to change,
// scored and matched to the client's services.
//
//   node scripts/collect.mjs                         fetch every source as of today in Washington, then score
//   node scripts/collect.mjs --as-of 2026-12-15      the same, as of another day
//   node scripts/collect.mjs --rescore               re-score the last pull, no fetching
//   --without warn-md[,lda]                          leave sources out: not fetched, not read, not in the output
//   --out <file>                                     write somewhere other than data/leads.json
//
// Where the parts are: source-info.mjs (what the page says about each source), adapters.mjs
// (how each is read), model.mjs (which records are kept and how they are combined), rules.mjs
// (points, grades, service matching).
//
// Each run saves the mapped, unscored records to .cache/leads.raw.json, so the rules can be
// tuned with --rescore and no calls. Maryland WARN rows are kept apart, in leads.raw.md.json
// and last-good/warn-md.json: no AI tool may read them, so any command an AI runs or looks at
// uses --without warn-md. The scheduled job does not.
//
// Unattended runs (references/automation.md): each source gets a status every scan. A source
// over a long rate limit is skipped until it clears; one that is down, limited or refuses
// falls back to its last good pull (.cache/last-good/). Status goes to meta.health (the
// Sources tab) and .cache/health.json. Exit codes: 0 fine or handled, 4 published but a person
// should look, 2 nothing to publish. Logs print counts and statuses only, never a name.
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { arg, NOW, dur, trouble } from './lib.mjs';
import { ADAPTERS, irsIndex, irsLookup } from './adapters.mjs';
import { looksPersonal } from './names.mjs';
import { CLIENT, CHECKED as NOT_USED } from './source-info.mjs';
import { assemble, buildOutput, inWindow, addDays, easternDay, spread, FAMILIES } from './model.mjs';

// API keys would live in .env next to package.json (git-ignored). None of these sources needs one.
try { process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))); } catch { /* no .env */ }
process.chdir(fileURLToPath(new URL('../', import.meta.url))); // so the script runs from any folder

const readJSON = (p, d) => readFile(p, 'utf8').then(JSON.parse, () => d);
const at = (t) => (t ? new Date(t).toISOString() : null);
const utc = (t) => at(t).slice(0, 16).replace('T', ' ') + ' UTC';
const STUCK = 4; // scans in a row before a source or a lookup that keeps failing asks for a person
const APART = 'warn-md', RAW = '.cache/leads.raw.json', RAW_APART = '.cache/leads.raw.md.json';

const RESCORE = process.argv.includes('--rescore');
const WITHOUT = arg('--without', '').split(',').map((s) => s.trim()).filter(Boolean);
const raw = RESCORE ? JSON.parse(await readFile(RAW, 'utf8')) : null;
const AS_OF = raw ? raw.asOf : arg('--as-of', easternDay(NOW()));

// ============================================================ SOURCES
const SOURCES = [
  ...ADAPTERS,
];
// Sources looked at and not used, with the reason. Shown on the Sources tab.
const CHECKED = NOT_USED;

const unknown = WITHOUT.filter((k) => !SOURCES.some((s) => s.key === k));
if (unknown.length) { console.error(`--without: no source called ${unknown.join(', ')}. Sources: ${SOURCES.map((s) => s.key).join(', ')}`); process.exit(1); }
const LIVE = SOURCES.filter((s) => !WITHOUT.includes(s.key));

// ============================================================ 1. fetch and map every source, or load the last pull
// Trouble with one source never stops the others.
const H = await readJSON('.cache/health.json', { sources: {}, runs: [] });
let records = [], report = [], irs = {};
const same = await readJSON('sources/same-employer.json', []); // name groups known to be one employer
const sites = await readJSON('sources/site-types.json', []), offices = await readJSON('sources/office-buildings.json', []);
const extras = { awards: {}, dc: {}, fed: {}, fedApart: {} };
const result = () => assemble(records, { ...extras, irs, sites, offices, same, fed: { ...extras.fedApart, ...extras.fed } }, { asOf: AS_OF, sources: LIVE });

if (raw) {
  const apart = WITHOUT.includes(APART) ? null : await readJSON(RAW_APART, null);
  records = [...raw.leads, ...(apart && apart.asOf === raw.asOf ? apart.leads : [])].filter((l) => LIVE.some((s) => s.key === l.source));
  report = (raw.report || []).filter((r) => LIVE.some((s) => s.key === r.key)); Object.assign(extras, raw.extras, { fedApart: (apart && apart.asOf === raw.asOf && apart.fed) || {} });
  irs = irsLookup(await readJSON('.cache/irs.json', null));
} else {
  await mkdir('.cache/last-good', { recursive: true });
  const runs = [];
  const start = (s) => { const prev = (H.sources[s.key] ||= { failStreak: 0 }); const st = { calls: 0, waited: 0, notes: [], deferred: new Map(), step: '', t0: Date.now(), ms: 0 }; const w = { AS_OF, FROM: addDays(AS_OF, -(s.fetchDays || s.days || 30)), status: st, extras }; const run = { s, prev, st, w }; runs.push(run); return run; };
  for (const s of LIVE.filter((x) => !x.late)) await pull(start(s));

  // What other records and open registers add to the leads already found, best leads first.
  // Each lookup keeps its own limit, so a capped lookup never stops the source itself.
  const fill = async (step) => {
    for (const { s, st, w } of runs.filter((r) => r.s[step])) {
      const key = `${s.key}:${step}`, until = (H.lookups ||= {})[key], hold = until > NOW(), t = Date.now();
      st.step = step;
      if (hold) { st.partial = true; st.deferred.set(step, ((H.deferred || {})[key] || {}).what || 'lookups'); st.notes.push(`Some lookups wait for a rate limit that clears at ${utc(until)}.`); }
      await s[step](Object.assign(w, { hold, apart: WITHOUT.includes(APART) ? '' : APART }), result().leads); st.ms += Date.now() - t; st.step = '';
      if (!hold) H.lookups[key] = st[`${step}Retry`] || null;
    }
  };
  await fill('lookup');
  if (LIVE.some((s) => s.lookup)) {
    const t = Date.now(), r = await irsIndex(); irs = r.orgs;
    const n = r.status === 'ok' ? 0 : ((H.irs || {}).failStreak || 0) + 1;
    H.irs = { status: r.status, detail: r.detail + (n >= STUCK ? ` It has failed in ${n} scans in a row.` : ''), calls: r.calls, at: at(NOW()), failStreak: n, attention: n >= STUCK };
    console.log(`irs lookup: ${r.status}, ${Object.keys(irs).length} organizations, ${r.calls} calls, ${dur(Date.now() - t)}`);
  }
  await fill('types'); // after the IRS file, because it asks only about employers with no type yet
  // Growth leads worth a job board check: 55 points or more before second signals. A lead that
  // rests on a Maryland notice is never among them (layoff leads are not checked at all).
  const candidates = () => { const { leads, rank } = result(); return leads.filter((l) => l.f.family === 'hiring' && l.kind !== 'jobs' && !l.sources.includes(APART) && rank.get(l.id) >= 55).sort((a, b) => rank.get(b.id) - rank.get(a.id)); };
  for (const s of LIVE.filter((x) => x.late)) { const run = start(s); run.w.candidates = candidates; await pull(run); }
  for (const r of runs.sort((a, b) => LIVE.indexOf(a.s) - LIVE.indexOf(b.s))) settle(r);

  const safe = records.filter((l) => l.source !== APART);
  await writeFile(RAW, JSON.stringify({ asOf: AS_OF, report, extras: { ...extras, fedApart: undefined }, leads: safe }));
  if (!WITHOUT.includes(APART)) await writeFile(RAW_APART, JSON.stringify({ asOf: AS_OF, fed: extras.fedApart, leads: records.filter((l) => l.source === APART) }));
}

// One source: fetch, map, and keep its last good pull when anything goes wrong.
async function pull(run) {
  const { s, prev, st, w } = run; let rows = null, err = null;
  if (prev.retryAt && prev.retryAt > NOW()) err = trouble('paused', `Rate limit from an earlier scan clears at ${utc(prev.retryAt)}`, { retryAt: prev.retryAt });
  else try { rows = await s.fetch(w); } catch (e) { err = e.kind ? e : trouble('down', 'The adapter stopped on an unexpected answer'); if (!e.kind) console.log(`${s.key}: ${e.name} at ${(String(e.stack).match(/([\w.-]+\.mjs:\d+)/) || [])[1]}`); }
  let fresh = null;
  if (rows) {
    fresh = []; const seen = new Set(); let odd = 0;
    for (const r of rows) {
      let l; try { l = s.map(r); } catch { odd++; continue; } // one malformed row never costs the rest
      if (!l || !l.date || seen.has(l.id)) continue;
      seen.add(l.id);
      fresh.push(Object.assign(l, { kind: l.kind || s.kind, source: s.key, region: l.region || (l.city ? '' : CLIENT.region), contacts: l.contacts || [], f: l.f || {}, links: l.links || [] }));
    }
    if (odd) { console.log(`${s.key}: ${odd} rows could not be read`); st.notes.push(`${odd} ${odd === 1 ? 'row' : 'rows'} could not be read.`); }
    // A publisher that always has rows and answers with nothing is trouble, not "no news":
    // an outage must never replace a good pull with an empty one.
    if (!fresh.length && (s.core || s.expects) && !s.manual) { err = trouble('down', `${s.name} answered with no records at all`); fresh = null; }
  }
  run.dataFrom = at(NOW()); run.err = err;
  const lg = s.manual ? null : await readJSON(`.cache/last-good/${s.key}.json`, null);
  // A pull that stopped part way is shown, but it never takes the place of a complete one on file.
  if (fresh && !s.manual && (!st.partial || !lg || lg.partial)) await writeFile(`.cache/last-good/${s.key}.json`, JSON.stringify({ at: run.dataFrom, ...(st.partial ? { partial: true } : {}), leads: fresh }));
  if (!fresh && !s.manual) { run.fallback = true; run.dataFrom = lg ? lg.at : null; fresh = lg ? lg.leads : []; }
  run.use = (fresh || []).filter((l) => inWindow(l, s, AS_OF)); records.push(...run.use);
  st.ms += Date.now() - st.t0;
}
// The status shown on the Sources tab and kept in health.json.
function settle({ s, prev, st, err, use, dataFrom, fallback }) {
  const stale = fallback ? (dataFrom ? ` Showing records from the pull of ${utc(dataFrom)}.` : ' No earlier pull to fall back on.') : '';
  let status, label, detail;
  if (s.manual) { status = 'manual'; label = 'Manual file'; detail = use.length ? '' : 'No file loaded yet.'; }
  else if (err && err.kind === 'paused') { status = 'paused'; label = 'Waiting for rate limit'; detail = `Skipped this scan so the limit can reset; the next scan after ${utc(err.retryAt)} tries again.${stale}`; }
  else if (err && err.kind === 'cap') { status = 'capped'; label = 'Rate limit reached'; detail = `${err.message}. Calls pause until ${utc(err.retryAt)}.${stale}`; }
  else if (err && err.kind === 'auth') { status = 'auth'; label = err.keyless ? 'Request refused' : 'Key refused'; detail = `${err.message}. ${err.keyless ? 'Check whether the site changed its rules for automated reading.' : 'Replace the key in .env and in the repository secrets.'}${stale}`; }
  else if (err) { status = 'down'; label = 'Not responding'; detail = `${err.message}. Tries again next scan.${stale}`; }
  else if (st.partial) { status = 'partial'; label = 'Connected, some lookups deferred'; detail = st.notes.join(' '); }
  else if (st.delayed) { status = 'delayed'; label = 'Connected, may be delayed'; detail = st.delayed; }
  else { status = 'ok'; label = 'Connected'; detail = [st.waited ? `Waited ${dur(st.waited)} for the server.` : '', ...st.notes].filter(Boolean).join(' '); }
  // A lookup inside a working source can fail for days unseen. Count each one over the scans.
  const F = (H.deferred ||= {}), stuck = [];
  for (const id of Object.keys(F)) if (id.startsWith(`${s.key}:`) && !st.deferred.has(id.slice(s.key.length + 1)) && !(err && !s[id.slice(s.key.length + 1)])) delete F[id];
  for (const [k, what] of st.deferred) { const f = (F[`${s.key}:${k}`] = { n: ((F[`${s.key}:${k}`] || {}).n || 0) + 1, what }); if (f.n >= STUCK) stuck.push(f); }
  if (stuck.length) { if (status === 'partial') label = 'Connected, lookups keep failing'; detail = [detail, ...stuck.map((f) => `The ${f.what} have been put off in ${f.n} scans in a row.`)].filter(Boolean).join(' '); }
  if (st.attention) detail = [detail, st.attention].filter(Boolean).join(' ');
  prev.lastAttempt = at(NOW());
  if (['ok', 'partial', 'delayed'].includes(status)) { prev.lastOk = at(NOW()); prev.failStreak = 0; }
  else if (!['paused', 'manual'].includes(status)) prev.failStreak = (prev.failStreak || 0) + 1;
  prev.retryAt = (err && err.retryAt) || st.retryAt || null;
  const attention = status === 'auth' || prev.failStreak >= STUCK || stuck.length > 0 || !!st.attention || (!s.manual && fallback && (!use.length || (dataFrom && (NOW() - Date.parse(dataFrom)) / 864e5 > 3)));
  report.push({ key: s.key, name: s.name, core: !!s.core, status, label, detail, calls: st.calls, waited: Math.round(st.waited / 1000), seconds: Math.round(st.ms / 1000), lastOk: prev.lastOk || null, lastAttempt: prev.lastAttempt, retryAt: at(prev.retryAt), dataFrom: s.manual ? null : dataFrom, failStreak: prev.failStreak || 0, attention: !!attention, leads: 0 });
  console.log(`${s.key}: ${status}${detail ? ' (' + detail + ')' : ''}, ${use.length} records in the window, ${st.calls} calls, ${dur(st.ms)}`);
}

// ============================================================ 2. keep, merge, score, match
const { leads, dropped, samples } = result();
for (const r of report) r.leads = leads.filter((l) => (l.sources || [l.source]).includes(r.key)).length;
const services = await readJSON('sources/services.json', []); if (!services.length) console.log('no sources/services.json: service matching off');
if (!RESCORE) H.runs = [{ at: at(NOW()), s: Object.fromEntries(report.map((r) => [r.key, r.status])), leads: leads.length }, ...(H.runs || [])].slice(0, 14);
const out = buildOutput({
  leads, dropped, asOf: AS_OF, sources: LIVE.map(({ lookup, types, late, expects, ...s }) => s), checked: CHECKED, services, client: CLIENT, without: WITHOUT,
  errors: Object.fromEntries(report.filter((r) => !['ok', 'partial', 'delayed', 'manual'].includes(r.status)).map((r) => [r.key, r.label])),
  health: report.length ? { at: RESCORE ? (H.runs[0] || {}).at || null : at(NOW()), schedule: CLIENT.schedule || '', sources: report, lookups: H.irs ? [{ key: 'irs', name: 'IRS nonprofit file', ...H.irs }] : [], runs: H.runs } : null,
});
await mkdir('data', { recursive: true });
await writeFile(arg('--out', 'data/leads.json'), JSON.stringify(out));
if (!RESCORE) await writeFile('.cache/health.json', JSON.stringify(H));

// Up to 40 dropped records for each reason, to check the rules by eye. Never a Maryland row.
const seen = {};
await writeFile('.cache/dropped.json', JSON.stringify(samples.filter((x) => x.source !== APART && (x.rec.sources || []).indexOf(APART) < 0 && (seen[x.reason] = (seen[x.reason] || 0) + 1) <= 40).map(({ reason, source, rec: { title, date, city, f } }) => ({ reason, source, name: reason === 'lobby-solo' || (reason === 'no-name' && looksPersonal(title)) ? '(a person)' : reason === 'no-name' ? '(no name)' : title, date, city, facts: Object.fromEntries(Object.entries({ desc: f.desc, use: f.use || f.zoningUse, amount: f.amount, psc: f.psc, naics: f.naics, sqft: f.sqft, job: f.job, items: f.items, site: f.site }).filter(([, v]) => v || v === 0)) })), null, 1));

// ============================================================ 3. report: counts and statuses only
console.log(`dropped: ${JSON.stringify(Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, v.n])))}`);
for (const [k, name] of Object.entries(FAMILIES)) { const ls = leads.filter((l) => l.f.family === k); if (ls.length) console.log(`${name}: ${ls.length}  ${spread(ls)}`); }
for (const s of LIVE) { const ls = leads.filter((l) => l.source === s.key); if (ls.length) console.log(`  ${s.key}: ${ls.length}  ${spread(ls)}\n    rules: ${out.rules.map((r) => [r.id, ls.filter((l) => l.why.some((w) => w.id === r.id)).length]).filter((r) => r[1]).map((r) => r.join(' ')).join(', ')}`); }
console.log(`leads: ${leads.length}  ${spread(leads)}${WITHOUT.length ? `  (without ${WITHOUT.join(', ')})` : ''}`);

// Status table for the GitHub Actions run page: logs of a public repo are public.
if (process.env.GITHUB_STEP_SUMMARY && report.length) {
  const md = report.map((r) => `| ${r.name} | ${r.label} | ${r.leads} | ${r.calls} | ${(r.detail || '').replace(/\|/g, '/')} |`).join('\n');
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Source status\n\n| Source | Status | Leads | API calls | Detail |\n|---|---|---|---|---|\n${md}\n\n${leads.length} leads in the page.\n`);
}
const cores = report.filter((r) => r.core);
if ((cores.length ? cores : report).every((r) => !r.leads)) { console.log('::error::No leads from the core sources and no earlier pull to fall back on: nothing to publish.'); process.exitCode = 2; }
else if (report.some((r) => r.attention) || (!RESCORE && H.irs && H.irs.attention && LIVE.some((s) => s.lookup))) { if (H.irs && H.irs.attention) console.log(`::error::IRS nonprofit file: ${H.irs.detail}`); for (const r of report.filter((x) => x.attention)) console.log(`::error::${r.name}: ${r.label}. ${r.detail}`); process.exitCode = 4; }
else for (const r of report.filter((x) => !['ok', 'manual'].includes(x.status))) console.log(`::warning::${r.name}: ${r.label}. ${r.detail}`);
