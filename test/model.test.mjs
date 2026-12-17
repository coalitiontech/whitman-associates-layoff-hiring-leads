// The scoring model's own rules, one invented record at a time: what is left out, the employer
// type, and the points. No server: these run the model straight on records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assemble, KEEP, DROP_TEXT, isAdminWork, easternDay, workDates } from '../scripts/model.mjs';
import { phone } from '../scripts/parse.mjs';
import { needsFor, RULES } from '../scripts/rules.mjs';
import { ADAPTERS, fedMatch } from '../scripts/adapters.mjs';
import { isGovernment, isStaffing, orgKey, properName, sentence, streetKey } from '../scripts/names.mjs';

const ASOF = '2026-12-16', DC = 'Washington, DC';
let n = 0;
const rec = (source, kind, title, f = {}, x = {}) => ({ id: `r${++n}`, source, kind, title, date: '2026-12-10', address: '10 Pellbrook St, Suite 5', city: 'Washington', region: 'DC', zip: '20006', contacts: [], links: [], ...x, f: { place: DC, ...f } });
const go = (records, extras) => assemble(records, extras, { asOf: ASOF, sources: ADAPTERS });
const one = (r, extras) => go([r], extras).leads[0];
const ids = (l) => l.why.map((w) => w.id);
const formD = (title, f = {}, x = {}) => rec('sec-formd', 'funding', title, { cik: `c${n}`, form: 'D', items: ['06B'], ...f }, x);
const award = (title, f = {}, x = {}) => rec('usa-contracts', 'contract', title, { uei: `u${n}`, award: `a${n}`, amount: 1e6, desc: 'CLERICAL SUPPORT', psc: 'R699', naics: '561110', perfInArea: true, ...f }, { links: [{ label: 'Award', url: 'https://awards.example/1' }], ...x });
const warn = (title, f = {}, x = {}) => { const date = '2026-12-01', w = { workers: 60, effStart: '2027-01-20', effEnd: '', effText: '', closure: true, site: 'Washington', agency: 'DC', ...f }; return rec('warn-dc', 'warn', title, { ...w, notices: [{ ...w, date }] }, { date, ...x }); };
const lobby = (title, rid, date, f = {}) => rec('lda', 'lobby', title, { registrant: rid, self: false, client: `Client ${n}`, lobbyistIds: ['1', '2'], segFact: 'govrel', ...f }, { date });
const cofo = (title, f = {}, x = {}) => rec('dc-cofo', 'office', title, { permit: `p${n}`, use: 'OFFICE - B', zoningUse: 'OFFICE', sqft: 3000, newOccupant: true, ...f }, x);

test('Form D: limited partnerships, vehicle names and care-of addresses are funds', () => {
  for (const t of ['Wexmoor Station 1, LP', 'Wexmoor Station L.P.', 'Wexmoor Limited Partnership', 'Wexmoor Topco, Inc.', 'Wexmoor Investments, LLC', 'Wexmoor Ventures 3, Inc.', 'Wexmoor Venture IV LLC']) assert.equal(KEEP(formD(t)), 'fund', t);
  assert.equal(KEEP(formD('Wexmoor Robotics, Inc.', {}, { address: 'C/O Harrow Partners, 1 Elm St' })), 'fund');
  for (const t of ['Wexmoor Ventures, Inc.', 'Wexmoor Help, Inc.', 'Lpwave, Inc.']) assert.equal(KEEP(formD(t)), null, t);
});
test('Form D: three issuers at one address under one name are deal vehicles, two are left alone', () => {
  const three = go(['Redfern Bay Alpha LLC', 'Redfern Bay Beta LLC', 'REDFERN BAY GAMMA, LLC'].map((t) => formD(t)));
  assert.equal(three.leads.length, 0); assert.equal(three.dropped.fund.n, 3);
  assert.equal(go(['Redfern Bay Alpha LLC', 'Redfern Bay Beta LLC'].map((t) => formD(t))).leads.length, 2);
  assert.equal(go(['Alpha', 'Beta', 'Gamma'].map((t) => formD(`Redfern Bay ${t} LLC`, {}, { address: '' }))).leads.length, 3, 'no address is not a shared address');
  assert.equal(go([1, 2, 3].map(() => formD('Redfern Bay Alpha LLC', { cik: 'same' }))).leads.length, 1, 'one issuer filing three times is one issuer');
});
test('Form D: the real estate box does not override a sign of another industry', () => {
  assert.equal(KEEP(formD('Tern Labs, Inc.', { realEstate: true })), 'real-estate');
  assert.equal(KEEP(formD('Tern Therapeutics, Inc.', { realEstate: true, sic: '2834' })), null);
  assert.equal(KEEP(formD('Tern Care, Inc.', { realEstate: true, segFact: 'health' })), null);
  assert.equal(KEEP(formD('Tern Homes, Inc.', { realEstate: true, sic: '6798' })), 'real-estate');
  assert.equal(KEEP(formD('Tern Realty, Inc.', { segFact: 'tech' })), 'real-estate', 'the name words still count');
});
test('an apartment address is a residence, for Form D and contracts', () => {
  const x = { address: '9 Elm St, Apt/Unit 1' };
  assert.equal(KEEP(formD('Tern Labs, Inc.', {}, x)), 'residence'); assert.equal(KEEP(award('Tern Support LLC', {}, x)), 'residence'); assert.ok(DROP_TEXT.residence && !DROP_TEXT['contract-residence']);
});
test('contracts: an IT-coded contact center award earns no office-support points and needs 2 million dollars', () => {
  const it = { desc: 'CONTACT CENTER SUPPORT SERVICES', psc: 'DA01', naics: '541512' };
  const under = go([award('Tern Cloudworks Inc', { ...it, amount: 1300000 })]); assert.equal(under.leads.length, 0); assert.equal(under.dropped['contract-below-floor'].n, 1);
  const over = one(award('Tern Cloudworks Inc', { ...it, amount: 2500000 })); assert.equal(over.f.adminWork, false); assert.ok(ids(over).includes('e-award') && !ids(over).includes('e-admin')); assert.equal(over.f.awards[0].admin, false);
  assert.ok(isAdminWork({ desc: 'CONTACT CENTER', psc: 'R499' })); assert.equal(KEEP(award('Tern Cloudworks Inc', { desc: 'CLOUD HOSTING', psc: 'DA01', naics: '541512' })), 'contract-other-work');
});
test('names the staffing, government and storefront tests had missed', () => {
  assert.ok(isStaffing('Contemporaries, Inc.')); for (const t of ['Metropolitan Police Department (MPD)', 'Sample Housing Authority', 'Office of the Attorney General']) assert.ok(isGovernment(t), t);
  for (const t of ['Sheriff Analytics LLC', 'Mayor Digital Inc', 'Temporary Contemporary Museum']) assert.ok(!isGovernment(t) && !isStaffing(t), t);
  for (const t of ['Quick Cash Express 12R', 'Tern Payday', 'Tern Shoes #204', 'Tern Shoes Store 9']) assert.equal(KEEP(cofo(t)), 'cofo-not-office', t);
  assert.equal(KEEP(cofo('Plumbers Union Local 5')), null);
});
test('employer type: league and society are brands in a company that sells securities or is an LLC', () => {
  assert.equal(one(formD('Lantern League, Inc.')).f.segment, 'office'); assert.equal(one(cofo('Lantern League, LLC')).f.segment, 'office');
  assert.equal(one(cofo('Lantern Makers League')).f.segment, 'association'); assert.equal(one(cofo('Lantern Society Law LLC')).f.segment, 'law', 'other words still count');
});
test('employer type: a code that says only "office" lets later steps run; a lobbying registration types a namesake', () => {
  assert.equal(one(formD('Tern Robotics Software, Inc.', { segFact: 'office' })).f.segment, 'tech');
  const { leads } = go([cofo('Vantmoor DC, LLC'), lobby('VANTMOOR DC', 7, '2026-12-01')]); assert.deepEqual([leads[0].kind, leads[0].f.segment, leads[0].f.lobbyType], ['office', 'govrel', 'govrel']);
  assert.equal(go([cofo('Vantmoor DC, LLC'), lobby('VANTMOOR DC', 7, '2026-11-01', { self: true })]).leads[0].f.segment, 'office', 'registering to lobby for itself does not make a lobbying firm');
});
test('employer type: LLP is a law firm unless it is an accounting firm by name', () => {
  assert.equal(one(warn('Tern, Voss & Okafor, LLP')).f.segment, 'law'); for (const t of ['CliftonLarsonAllen LLP', 'Williams, Adley & Company-DC, LLP', 'Moss Adams LLP']) assert.equal(one(warn(t)).f.segment, 'consulting', t);
});
test('a DC notice found only on the corporate register keeps no address of its own', () => {
  const t = 'Harrow Voss', register = { address: '77 Hallowmere Rd', city: 'Vellum Park', region: 'OH', zip: '43210' }, l = one(warn(t, {}, { address: '', zip: '' }), { dc: { [orgKey(t)]: { register } } });
  assert.deepEqual([l.address, l.city, l.region, l.zip, l.lat, l.f.addrFrom], ['', 'Washington', 'DC', '', null, '']);
  assert.deepEqual(l.contacts.map((c) => c.role), ['Head office']); assert.match(l.contacts[0].address, /Vellum Park, OH/); assert.ok(!l.why.some((w) => w.group === 'Contact'));
});
test('a closure earns its points only when the employer type is stated and does office work', () => {
  const office = one(warn('Harrow Voss')), law = one(warn('Harrow Voss Attorneys')), plant = one(warn('Harrow Voss Warehouse'));
  assert.deepEqual([office.f.segment, ids(office).includes('e-close')], ['office', false]); assert.deepEqual([law.f.segment, ids(law).includes('e-close')], ['law', true]);
  assert.deepEqual([plant.f.segment, ids(plant).includes('e-close')], ['nonoffice', false]); assert.ok(!ids(one(warn('Harrow Voss Attorneys', { closure: false }))).includes('e-close'));
  const named = one(warn('Harrow Voss'), { fed: { [orgKey('Harrow Voss')]: { name: 'Harrow Voss Inc.', amount: 5e6 } } }); assert.deepEqual([named.f.segment, ids(named).includes('e-close')], ['contractor', true], 'the recipient list states the type');
});
test('a listed site sets the type before anything else and carries its note and link', () => {
  const sites = JSON.parse(readFileSync(new URL('../sources/site-types.json', import.meta.url), 'utf8'));
  for (const s of sites) { assert.ok(s.street && /^\d{5}$/.test(s.zip) && s.note && /^https:\/\//.test(s.url)); assert.ok(['nonoffice', 'law', 'association', 'nonprofit', 'govrel', 'contractor', 'consulting', 'tech', 'finance', 'marketing', 'property', 'education', 'health'].includes(s.segment)); }
  const at = (address, zip = sites[0].zip) => one(warn('Harrow Voss Attorneys', {}, { address, zip }), { sites }), hit = at(sites[0].street.toUpperCase().replace('ROAD', 'RD.') + ', Suite 2');
  assert.deepEqual([hit.f.segment, hit.f.siteNote.text, hit.f.siteNote.url], [sites[0].segment, sites[0].note, sites[0].url]); assert.ok(ids(hit).includes('f-low') && !ids(hit).includes('e-close'));
  assert.deepEqual([at(sites[0].street, '20006').f.segment, at(sites[0].street, '20006').f.siteNote], ['law', null]); assert.equal(streetKey('7 North Elm Street, Suite 4'), streetKey('7 N. ELM ST'));
});
test('federal recipients: exact or longer names match, the largest wins, short names match whole, small amounts change nothing', () => {
  const rows = [{ name: 'TERN SOLUTIONS LLC', amount: 5 }, { name: 'TERN SOLUTIONS FEDERAL, INC.', amount: 9e6 }, { name: 'TERNS SOLUTIONS', amount: 9e9 }];
  assert.deepEqual(fedMatch('Tern Solutions (Reston), Inc.', rows), { name: 'Tern Solutions Federal, Inc.', amount: 9e6 }); assert.equal(fedMatch('Solutions', rows), null);
  assert.equal(fedMatch('Tern', rows), null); assert.equal(fedMatch('TERN, Inc.', [{ name: 'TERN INC', amount: 1 }]).amount, 1);
  const l = one(warn('Harrow Voss'), { fed: { [orgKey('Harrow Voss')]: { name: 'Harrow Voss Inc.', amount: 4999999 } } }); assert.deepEqual([l.f.segment, l.f.fedName, l.f.fedContractor], ['office', '', false]);
  const g = one(cofo('Harrow Voss'), { fed: { [orgKey('Harrow Voss')]: { name: 'Harrow Voss Inc.', amount: 9e9 } } }); assert.equal(g.f.segment, 'office', 'layoff leads only');
});
test('lobbying: growth earns points, a fall loses them, a steady month does neither', () => {
  const firm = (recent, prior) => one2([...Array.from({ length: recent }, () => lobby('Vantmoor Strategies', 5, '2026-12-01')), ...Array.from({ length: prior }, () => lobby('Vantmoor Strategies', 5, '2026-11-01'))]), one2 = (rs) => ids(go(rs).leads[0]);
  const has = (w) => [w.includes('e-lobup'), w.includes('e-lobdown')];
  assert.deepEqual(has(firm(6, 3)), [true, false]); assert.deepEqual(has(firm(3, 0)), [true, false]); assert.deepEqual(has(firm(3, 1)), [false, false]); assert.deepEqual(has(firm(4, 4)), [false, false]); assert.deepEqual(has(firm(3, 4)), [false, true]);
});
test('an employer with a layoff notice is never also a hiring lead', () => {
  const same = JSON.parse(readFileSync(new URL('../sources/same-employer.json', import.meta.url), 'utf8')); for (const g of same) assert.ok(g.names.length > 1);
  const names = (r) => r.leads.map((l) => l.title).sort();
  const va = { zip: '22102', city: 'McLean', region: 'VA' }, fed = (t) => ({ fed: { [orgKey(t)]: { name: t, amount: 9e6 } } });
  // The file: no shared ZIP and no stated type needed, and the record shows no second name.
  const pair = go([warn('QXT International LLC', {}, va), award('QXT Incorporated, L.L.C.')], { same: [...same, { names: ['QXT International', 'QXT Incorporated'] }] });
  assert.deepEqual(names(pair), ['QXT International LLC']); assert.deepEqual([pair.leads[0].f.family, pair.leads[0].f.also.length, pair.leads[0].f.also[0].name, pair.dropped['both-families'].n], ['layoff', 1, undefined, 1]);
  // The guard: a shared ZIP, or both contractors. The other name stays in view and lends no contact or address.
  const zip = go([warn('Quillon Dynamics, Inc.'), cofo('Quillon Research Group')]); assert.deepEqual(names(zip), ['Quillon Dynamics, Inc.']);
  assert.equal(zip.leads[0].f.also[0].name, 'Quillon Research Group'); assert.match(zip.leads[0].f.also[0].text, /Quillon Research Group/); assert.equal(zip.dropped['both-families'].n, 1); assert.ok(zip.leads[0].sources.includes('dc-cofo'));
  const both = go([warn('Quillon Dynamics, Inc.', {}, { address: '', zip: '' }), award('Quillon Federal LLC', {}, { contacts: [{ role: 'Company office', phone: '(202) 555-0100' }] })], fed('Quillon Dynamics'));
  assert.deepEqual(names(both), ['Quillon Dynamics, Inc.']); assert.deepEqual([both.leads[0].address, both.leads[0].contacts.length], ['', 0]);
  // Apart: a common first word, or the same first word with a different type and a different ZIP.
  for (const [a, b] of [['General Dynamics', 'General Counsel Services'], ['Global Lantern', 'Global Harbor & Technology'], ['Al Dynamics', 'Al Research Group']]) assert.equal(go([warn(a), award(b)], fed(a)).leads.length, 2, `${a} / ${b}`);
  assert.equal(go([warn('Quillon Dynamics, Inc.', {}, va), cofo('Quillon Research Group')]).leads.length, 2);
  assert.equal(go([warn('Quillon Dynamics, Inc.', {}, va), award('Quillon Federal LLC')]).leads.length, 2, 'one contractor is not two');
  assert.equal(go([warn('Quillon Dynamics, Inc.', {}, { zip: '', address: '' }), cofo('Quillon Research Group', {}, { zip: '' })]).leads.length, 2, 'two missing ZIPs are not a shared ZIP');
  assert.equal(go([cofo('Quillon Dynamics, Inc.'), award('Quillon Federal LLC')]).leads.length, 2, 'two hiring leads are left alone');
});
test('the default day is the one in Washington, in winter and summer', () => {
  assert.equal(easternDay(Date.parse('2026-12-17T04:59:00Z')), '2026-12-16'); assert.equal(easternDay(Date.parse('2026-12-17T05:00:00Z')), '2026-12-17');
  assert.equal(easternDay(Date.parse('2026-07-17T03:59:00Z')), '2026-07-16'); assert.equal(easternDay(Date.parse('2026-07-17T04:00:00Z')), '2026-07-17');
});
test('a phone is kept only under an assigned North American area code', () => {
  for (const [a, b] of [['2025550100', '(202) 555-0100'], ['+1 (703) 555-0101', '(703) 555-0101'], ['866-555-0102', '(866) 555-0102'], ['3935550100', ''], ['911-555-0100', ''], ['202-055-0100', ''], ['555-0100', ''], ['', '']]) assert.equal(phone(a), b, a);
});
test('contracts: human resources wording is not bookkeeping', () => {
  const work = (desc, psc = 'R499') => { const l = one(award('Tern Support LLC', { desc, psc })); return [l.f.workType, needsFor(l)]; };
  const hr = work('R431 TRANSACTIONAL PROCESSING SUPPORT FOR OFFICE OF CHIEF HUMAN CAPITAL OFFICER'); assert.equal(hr[0], 'hr'); assert.ok(hr[1].includes('hr') && !hr[1].includes('books'));
  assert.equal(work('HUMAN RESOURCES ADMINISTRATIVE SUPPORT')[0], 'hr'); assert.equal(work('ACCOUNTING AND CLERICAL SUPPORT')[0], 'accounting'); assert.ok(work('BOOKKEEPING SERVICES')[1].includes('books'));
  const plain = work('TRANSACTIONAL PROCESSING SUPPORT'); assert.equal(plain[0], 'admin'); assert.ok(!plain[1].includes('books'));
});
test('a small certificate in the name of a large property manager is a landlord, a large one is an office', () => {
  for (const t of ['Jones Lang Lasalle', 'CBRE, Inc.', 'Cushman & Wakefield', 'Colliers International']) { assert.equal(KEEP(cofo(t, { sqft: 895 })), 'cofo-landlord', t); assert.equal(KEEP(cofo(t, { sqft: 5000 })), null, t); assert.equal(KEEP(cofo(t, { sqft: null })), null, t); }
  assert.equal(KEEP(cofo('Collier Hines Law', { sqft: 895 })), null);
});
test('the page shortens money without losing a zero', () => {
  const window = {}; new Function('window', readFileSync(new URL('../web/core.js', import.meta.url), 'utf8'))(window); const { kmoney } = window.LeadCore.formatters({});
  assert.deepEqual([1000000, 1050000, 10000000, 120000000].map(kmoney), ['$1M', '$1.05M', '$10M', '$120M']);
});
test('contracts: ended work is left out and counted, and the rest say whether work has started', () => {
  const dates = (start, end) => ({ start, end });
  const gone = go([award('Tern Support LLC', dates('2026-10-01', '2026-12-15'))]); assert.equal(gone.leads.length, 0); assert.equal(gone.dropped['contract-ended'].n, 1); assert.ok(DROP_TEXT['contract-ended']);
  const state = (start, end) => { const f = one(award('Tern Support LLC', dates(start, end))).f; return [f.workState, f.workStart, f.workEnd]; };
  assert.deepEqual(state('2026-12-01', '2026-12-16'), ['underway', '2026-12-01', '2026-12-16'], 'the last day still counts'); assert.equal(state('2026-12-16', '')[0], 'underway');
  assert.deepEqual(state('2026-12-17', '2027-12-16'), ['ahead', '2026-12-17', '2027-12-16']); assert.deepEqual(state('', ''), ['', '', '']);
  // One ended award leaves the others, and its money no longer counts toward the size test.
  const two = go([award('Tern Support LLC', { uei: 'U', ...dates('2026-10-01', '2026-11-30') }), award('Tern Support LLC', { uei: 'U', ...dates('2027-01-01', '2027-12-31') })]);
  assert.deepEqual([two.leads[0].f.awards.length, two.leads[0].f.workState], [1, 'ahead']);
  const a = award('Tern Support LLC', dates('2026-12-01', '2027-11-30')); assert.equal(go([a], { awards: { [a.f.award]: { end: '2026-12-10' } } }).leads.length, 0, 'the award detail has the later word');
});
test('lobbying: a registrant with one lobbyist is one person', () => {
  const firm = (...ids) => go([0, 1, 2].map((i) => lobby('Vantmoor Strategies', 5, '2026-12-01', { lobbyistIds: ids[i % ids.length] })));
  assert.equal(firm(['1']).leads.length, 0); assert.equal(firm(['1']).dropped['lobby-solo'].n, 1); assert.equal(firm(['1', '2']).leads.length, 1); assert.equal(firm([]).leads.length, 1, 'none listed is not one');
  assert.equal(firm(['1'], ['2'], ['3']).leads.length, 1, 'one on each filing is three people');
  assert.equal(go([lobby('Vantmoor Nurses Association', 5, '2026-12-01', { self: true, lobbyistIds: ['1'] })]).leads.length, 1, 'an organization lobbying for itself is not one person');
});
test('a bare unit number is a home, unless the building is known to hold offices', () => {
  const list = JSON.parse(readFileSync(new URL('../sources/office-buildings.json', import.meta.url), 'utf8')); for (const o of list) assert.ok(o.street && /^\d{5}$/.test(o.zip) && o.note);
  const form = (address, x) => KEEP(formD('Tern Robotics, Inc.', {}, { address }), x);
  for (const a of ['2455 Elm Lane, 729', '8 Elm St NW, Unit 4', '8 Elm St NE #304', '8 Elm St, B12', '8 Elm St Unit 1']) assert.equal(form(a), 'residence', a);
  for (const a of ['8 Elm St NW, Suite 729', '8 Elm St, 3rd Floor', '8 Elm St, Room 12', '8 Elm St NW', '8 Elm St, Ste 4', 'PO Box 794', '8 Elm St, PO Box 12', '21000 Route 7']) assert.ok(!form(a), a);
  assert.ok(!form('2455 Elm Lane, 729', () => true));
  const firm = (address) => [1, 2, 3].map(() => ({ ...lobby('Vantmoor Strategies', 5, '2026-12-01', { lobbyistIds: ['1', '2'] }), address, zip: '20006' })), bare = firm('2455 Elm Lane, 729');
  const r = go(bare); assert.equal(r.leads.length, 0); assert.equal(r.dropped.residence.n, 1);
  assert.equal(go(bare, { offices: [{ street: '2455 Elm Ln', zip: '20006' }] }).leads.length, 1); assert.equal(go(bare, { offices: [{ street: '2455 Elm Ln', zip: '22101' }] }).leads.length, 0);
  assert.equal(go([...bare, formD('Harrow Voss, Inc.', {}, { address: '2455 Elm Lane, Suite 300', zip: '20006' })]).leads.length, 2, 'a neighbor with a suite shows an office building');
});
test('points: a Form D with no suite and a phone from elsewhere may be a home', () => {
  const at = (address, phone, extras) => one(formD('Tern Software, Inc.', {}, { address, zip: '20006', contacts: phone ? [{ phone }] : [] }), extras), home = (...a) => ids(at(...a)).includes('c-home');
  assert.ok(home('8 Elm St', '(650) 555-0100')); for (const p of ['(202) 555-0100', '(410) 555-0100', '(804) 555-0100', '(866) 555-0100', '']) assert.ok(!home('8 Elm St', p), p);
  assert.ok(!home('8 Elm St, Suite 2', '(650) 555-0100')); assert.ok(!home('8 Elm St, 2nd Floor', '(650) 555-0100')); assert.ok(!home('', '(650) 555-0100'));
  assert.ok(!home('8 Elm St', '(650) 555-0100', { offices: [{ street: '8 Elm Street', zip: '20006' }] }));
  assert.equal(at('8 Elm St', '(202) 555-0100').score - at('8 Elm St', '(650) 555-0100').score, 12);
  assert.equal(RULES.find((r) => r[0] === 'c-home')[2], 'May be a home address: no suite, and a phone from outside the area');
});
test('names read as their owners write them', () => {
  assert.equal(properName('SPACEX'), 'SpaceX'); assert.equal(properName('Spacex'), 'SpaceX'); assert.equal(properName('COMPTIA, INC.'), 'CompTIA, Inc.');
  assert.equal(sentence('US DEPARTMENT OF AGRICULTURE SPECIAL EVENT SUPPORT'), 'US Department of Agriculture special event support');
  assert.equal(sentence('EVENTS FOR US DEPARTMENT OF THE INTERIOR'), 'Events for US Department of the Interior');
});
test('points: a first Form D alone stays under grade A, a second raise does not', () => {
  const best = (f) => one(formD('Tern Software, Inc.', f, { contacts: [{ phone: '(202) 555-0100' }] })); // the company file gives a phone and never a person
  const first = best({ earlier: [] }), again = best({ earlier: ['2025-02-01'] }); assert.notEqual(first.grade, 'A'); assert.equal(again.score - first.score, 11); assert.equal(again.grade, 'A');
});
test('contract dates cover every award, not only the one written about', () => {
  const d = (start, end) => ({ start, end }), asOf = '2026-12-16';
  assert.deepEqual(workDates([d('2027-01-18', '2027-06-30'), d('2026-12-04', '2027-12-17')], asOf), { workStart: '2026-12-04', workEnd: '2027-12-17', workState: 'underway' });
  assert.equal(workDates([d('2027-01-18', ''), d('2027-02-01', '2027-12-17')], asOf).workEnd, '', 'one missing end means no last day');
  assert.equal(workDates([d('2027-01-18', ''), d('', '')], asOf).workState, '', 'an award with no start may have begun');
  assert.equal(workDates([d('2027-01-18', ''), d('2027-02-01', '')], asOf).workState, 'ahead'); assert.equal(workDates([d('', '')], asOf).workState, '');
});
