// The page's own wording: a why-now line, the record, the letters and both CSV files, for every
// lead kind and every state a federal contract can be in. Every organization, person and number
// below is invented. No browser: core.js and config.js run in a bare context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const web = (f) => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');
const services = JSON.parse(readFileSync(new URL('../sources/services.json', import.meta.url), 'utf8'));
const CATALOG = Array.isArray(services) ? services : services.services;
const ASOF = '2026-12-16', SITE = 'https://whitmanjobs.com';
const pick = (...ids) => ids.map((id) => { const p = CATALOG.find((x) => x.id === id); assert.ok(p, `services.json has ${id}`); return p; });
const days = (d) => (d ? Math.round((Date.parse(d) - Date.parse(ASOF)) / 864e5) : null);

let n = 0;
const SOURCE = { warn: 'warn-dc', restructure: 'sec-8k', funding: 'sec-formd', contract: 'usa-contracts', lobby: 'lda', office: 'dc-cofo', jobs: 'greenhouse' };
const lead = (kind, f = {}, x = {}) => {
  const date = x.date || '2026-12-10', family = ['warn', 'restructure'].includes(kind) ? 'layoff' : 'hiring';
  return { id: `t${++n}`, kind, source: SOURCE[kind], sources: [SOURCE[kind]], type: `Type ${kind}`, title: 'Pellbrook Harbor Group, Inc.', date, age: -days(date), score: 70, grade: 'B',
    address: '10 Pellbrook St NW Suite 5', city: 'Washington', region: 'DC', zip: '20006', lat: 38.9, lon: -77.04, contacts: [], links: [{ label: 'Record', url: 'https://records.example/1' }],
    why: [{ id: 't14', label: 'Recent', pts: 10 }], products: pick('temporary-staffing', 'role-administrative-assistant'), toStart: days(f.effStart), toEnd: days(f.effEnd), ...x,
    f: { family, place: 'Washington, DC', also: [], addrFrom: 'record', segment: 'office', segmentLabel: 'Office employer', jobs: [], jobCount: 0, hiringHere: 0, fedName: '', fedAmount: null, siteNote: null, ...f } };
};
const warn = (start, end = '', f = {}, x = {}) => { const w = { effStart: start, effEnd: end, effText: '', workers: 40, site: 'Washington', agency: 'the DC Department of Employment Services', closure: false, ...f }; return lead('warn', { ...w, notices: [{ ...w, date: '2026-12-01', source: 'warn-dc' }] }, { products: pick('role-legal-secretary', 'role-legal-assistant', 'role-receptionist', 'temporary-staffing'), ...x }); };
const award = (start, end, x = {}) => ({ date: '2026-12-08', agency: 'National Example Agency', desc: 'CLERICAL SUPPORT', amount: 2.5e6, potential: 4e6, start, end, url: 'https://awards.example/1', ...x });
const contract = (awards, f = {}) => lead('contract', { agency: 'National Example Agency', desc: 'CLERICAL SUPPORT', awards, total: 2.5e6 * awards.length, potential: 4e6 * awards.length, adminWork: true, workType: 'admin', small: true, ...f });
const lobby = (f) => lead('lobby', { recent: 4, prior: 1, self: false, clients: [{ name: 'Tern Coalition' }], lobbyists: 2, segment: 'govrel', ...f });

const AHEAD = [award('2027-01-11', '2028-01-10')], UNDER = [award('2026-12-01', '2027-11-30')], NODATES = [award('', '')];
const CASES = {
  'warn ahead': warn('2027-01-20'), 'warn far': warn('2027-08-14'), 'warn under way': warn('2026-11-13', '2026-12-31'), 'warn just ended': warn('2026-12-07'), 'warn ended': warn('2026-09-07'), 'warn no date': warn(''),
  'warn closure': warn('2027-01-20', '', { closure: true }), 'warn no address': warn('2027-01-20', '', {}, { address: '', zip: '', lat: null, lon: null, contacts: [{ role: 'Head office', address: '9 Elm St, Albany, NY 12207' }] }),
  restructure: lead('restructure', { items: ['2.05'], only205: true }), funding: lead('funding', { priorFormD: 1, sic: '7372', incState: 'DE' }),
  lobby: lobby(), 'lobby law': lobby({ segment: 'law' }), 'lobby down': lobby({ recent: 3, prior: 6 }), 'lobby self': lobby({ self: true, recent: 0, prior: 0, clients: [] }),
  office: lead('office', { sqft: 4000, newOccupant: true, zoningUse: 'OFFICE' }), 'office not new': lead('office', { sqft: null, newOccupant: false }),
  jobs: lead('jobs', { jobs: [{ title: 'SY27-28 Office Manager', city: 'Washington', date: '2026-12-15', url: 'https://jobs.example/1' }], jobCount: 1 }),
};
const CONTRACTS = {};
for (const [kind, f] of [['office support', {}], ['other', { adminWork: false, workType: 'professional' }]]) {
  for (const [state, awards] of [['ahead', AHEAD], ['underway', UNDER], ['', NODATES]]) {
    CONTRACTS[`${kind}, ${state || 'no dates'}, from the award dates`] = [state, contract(awards, f)];
    CONTRACTS[`${kind}, ${state || 'no dates'}, from workState`] = [state, contract(awards, { ...f, workState: state, workStart: awards[0].start, workEnd: awards[0].end })];
    CONTRACTS[`${kind}, ${state || 'no dates'}, two awards`] = [state, contract([awards[0], { ...awards[0], agency: 'Example Bureau' }], f)];
  }
}
const ALL = { ...CASES, ...Object.fromEntries(Object.entries(CONTRACTS).map(([k, v]) => [`contract ${k}`, v[1]])) };
for (const l of Object.values(ALL)) if (!l.contacts.length) l.contacts = [{ role: 'Company office', org: l.title, address: `${l.address}, Washington, DC 20006` }, { role: 'Contact named on the record', name: 'Q. Marlow Tansey', phone: '(202) 555-0142' }];

const files = [];
const ctx = vm.createContext({ Intl, Date, URL: { createObjectURL: (b) => { files.push(b.text); return 'blob:x'; }, revokeObjectURL() {} }, Blob: class { constructor(p) { this.text = p.join(''); } }, setTimeout: () => 0,
  localStorage: { getItem: () => null, setItem() {} }, document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } } });
ctx.window = ctx; vm.runInContext(web('core.js'), ctx); vm.runInContext(web('config.js'), ctx);
function desk(leads, meta = {}) {
  const data = { leads, rules: [], grades: [{ g: 'A', min: 75 }, { g: 'B', min: 0 }], services: CATALOG, meta: { name: 'Test desk', asOf: ASOF, days: 90, windows: [], places: ['Washington, DC'], ...meta },
    sources: Object.entries(SOURCE).map(([kind, key]) => ({ key, kind, name: key, short: key, publisher: key, days: 30 })) };
  const fmt = ctx.LeadCore.formatters(data.meta), cfg = ctx.LEAD_CONFIG(data, fmt); return { data, fmt, cfg, core: ctx.LeadCore.create(data, cfg) };
}
const { cfg, core, fmt } = desk(Object.values(ALL));
const letters = (l) => cfg.letters.recipients(l).map((r) => cfg.letters.draft(l, r.key, core.sender));
const everything = (l) => [cfg.whyNow(l), ...cfg.record(l).flat(), ...cfg.also(l).flat(), ...cfg.gaps(l), ...letters(l), ...cfg.columns.map((c) => c.r(l, core))].join('\n');
const parse = (csv) => { const rows = [[]]; let q = false, cell = ''; for (let i = 1; i <= csv.length; i++) { const c = csv[i]; if (q) { if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; } else if (c === '"') q = true; else if (c === ',' || c === '\r' || c === undefined) { rows.at(-1).push(cell); cell = ''; if (c === '\r') { rows.push([]); i++; } } else cell += c; } return rows; };
const BROKEN = /undefined|\bnull\b|NaN|Invalid Date|\[object|\.\.|\u2014/;

test('page: every lead kind and contract state renders whole sentences', () => {
  for (const [name, l] of Object.entries(ALL)) {
    const t = everything(l); assert.doesNotMatch(t, BROKEN, name);
    assert.ok(cfg.whyParts(l)[0].length > 30, `${name} has a why-now line`);
    for (const x of letters(l)) { assert.match(x, /\n\nHello,\n\n/, `${name}: the greeting guesses nothing`); assert.match(x, /1707 L Street, NW, Suite 650, Washington, DC 20036/, name); assert.doesNotMatch(x, /\b(Mr|Ms|Mrs)\b/, name); }
  }
});
test('page: a contract is never described as not started once it has, or the other way round', () => {
  const NOT_YET = /before it starts|work starting|work starts|starts on|when does (it|the work) start|still open/i, STARTED = /under way|work started|turnover|seats get added/i;
  for (const [name, [state, l]] of Object.entries(CONTRACTS)) {
    for (const t of [cfg.whyNow(l), ...letters(l)]) {
      if (state !== 'ahead') assert.doesNotMatch(t, NOT_YET, name);
      if (state !== 'underway') assert.doesNotMatch(t, STARTED, name);
    }
    if (state) assert.match(cfg.whyNow(l), state === 'ahead' ? NOT_YET : STARTED, name);
  }
  const late = contract(UNDER, { workState: 'ahead', workStart: '2026-12-01', workEnd: '2027-11-30' });
  assert.match(cfg.whyNow(late), STARTED, 'a start date in the past wins over a stale state');
  assert.doesNotMatch(cfg.whyNow(contract([award('2026-10-01', '2026-10-31')])), /under way|starts/, 'ended work is neither');
});
test('page: a layoff letter sends people to job seeker pages only', () => {
  for (const [name, l] of Object.entries(ALL)) {
    if (l.f.family !== 'layoff') continue;
    for (const t of letters(l)) {
      const part = t.split(/\nFor (?:the people|anyone)[^\n]*:\n/)[1]; assert.ok(part, `${name} lists pages`);
      const urls = part.match(/https?:\/\/\S+/g); assert.ok(urls.length >= 3, name);
      for (const u of urls) assert.ok(u.startsWith(`${SITE}/job-seekers/`), `${name}: ${u}`);
    }
  }
});
test('page: the job letter keeps the year in the title', () => {
  for (const t of [cfg.whyNow(ALL.jobs), ...letters(ALL.jobs)]) assert.match(t, /an Office Manager \(SY27-28\)/);
});
test('page: a likely home address asks for a check before mailing', () => {
  const l = { ...ALL.funding, why: [{ id: 'c-home', label: 'The address may be a home', pts: -5 }] };
  assert.ok(cfg.gaps(l).includes('The address may be a home. Check the address before mailing.')); assert.ok(!cfg.gaps(ALL.funding).some((g) => /home/.test(g)));
});
test('page: a list date shows its year when it is not the year of the scan', () => {
  assert.equal(fmt.short('2026-12-30'), 'Dec 30'); assert.equal(fmt.short('2027-02-04'), 'Feb 4, 2027'); assert.equal(fmt.short('2025-12-30'), 'Dec 30, 2025');
  assert.match(cfg.columns.find((c) => c.k === 'date').r(CASES['warn ahead'], core), /Jan 20, 2027/);
});
test('page: both CSV files are complete, and no cell can run as a formula', () => {
  const bad = [lead('funding', {}, { title: '=HYPERLINK("http://x.example","Open")' }), lead('funding', {}, { title: '+SUM(1,2)' }), lead('funding', {}, { title: '-2+3' }), lead('funding', {}, { title: '@SUM(A1)' }), lead('funding', {}, { title: '\t=1+1' }),
    lead('funding', {}, { title: 'Plain', contacts: [{ role: 'Company office', phone: '+1 (202) 555-0142' }], why: [{ id: 'x', label: 'Cleaning', pts: -5 }] }), lead('funding', {}, { title: 'Local', contacts: [{ role: 'Company office', phone: '(202) 555-0142' }], score: -3 }), lead('funding', {}, { title: 'No ZIP', zip: '' })];
  const d = desk([...Object.values(ALL), ...bad]); files.length = 0; d.core.exportLeads(d.data.leads); d.core.exportMail(d.data.leads);
  const [leads, mail] = files.map(parse);
  assert.equal(leads.length, d.data.leads.length + 1); assert.equal(mail.length, d.data.leads.filter((l) => l.address && l.zip).length + 1);
  for (const rows of [leads, mail]) for (const r of rows) {
    assert.equal(r.length, rows[0].length);
    for (const c of r) { assert.doesNotMatch(c, BROKEN); if (/^\s*[=+\-@]/.test(c)) assert.match(c, /^[+-]?\d+(\.\d+)?$|^\+\d[\d ().-]+$/, `runs as a formula: ${c}`); }
  }
  const col = (h) => leads[0].indexOf(h), by = (t) => leads.find((r) => r[col('Lead')] === t);
  assert.ok(by('\'=HYPERLINK("http://x.example","Open")') && by("'+SUM(1,2)") && by("'-2+3") && by("'@SUM(A1)"));
  assert.equal(by('Plain')[col('Phone')], '+1 (202) 555-0142'); assert.equal(by('Local')[col('Phone')], '(202) 555-0142'); assert.equal(by('Local')[col('Score')], '-3', 'a negative number stays a number');
});
