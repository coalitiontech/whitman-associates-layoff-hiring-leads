// Write data/sample-leads.json: SAMPLE data in the exact shape collect.mjs produces, so the
// page can be designed before the real pull. Every organization, person, street and phone here
// is invented: phones use the 555-01xx range reserved for fiction and links use the reserved
// .example domain. Only cities and ZIP codes are real, so that map pins land in the area.
// The records go through the same KEEP, merge, scoring and matching as real ones (model.mjs).
// The page says "Sample data" on every screen when meta.sample is true.
//
//   node scripts/sample.mjs [--as-of 2026-12-16]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { arg } from './lib.mjs';
import { assemble, buildOutput, addDays, easternDay, spread } from './model.mjs';
import { placeOf } from './area.mjs';
import { orgKey } from './names.mjs';
import { jobRole } from './rules.mjs';
import { CLIENT, INFO, CHECKED } from './source-info.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const AS_OF = arg('--as-of', easternDay(Date.now()));
const ago = (n) => addDays(AS_OF, -n), ahead = (n) => addDays(AS_OF, n);
let seed = 20261217;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 1e6) / 1e6; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
let nPhone = 0; const phone = (ac) => `(${ac}) 555-01${String(nPhone++ % 100).padStart(2, '0')}`;

const CITY = { // real places and ZIPs, so pins land
  dc: [['Washington', 'DC', '20005'], ['Washington', 'DC', '20036'], ['Washington', 'DC', '20001'], ['Washington', 'DC', '20004'], ['Washington', 'DC', '20037'], ['Washington', 'DC', '20002'], ['Washington', 'DC', '20009']],
  va: [['Arlington', 'VA', '22201'], ['Arlington', 'VA', '22203'], ['Alexandria', 'VA', '22314'], ['Alexandria', 'VA', '22304'], ['Reston', 'VA', '20190'], ['Herndon', 'VA', '20170'], ['McLean', 'VA', '22102'], ['Fairfax', 'VA', '22030'], ['Ashburn', 'VA', '20147'], ['Manassas', 'VA', '20110'], ['Vienna', 'VA', '22182']],
  md: [['Bethesda', 'MD', '20814'], ['Rockville', 'MD', '20850'], ['Silver Spring', 'MD', '20910'], ['Gaithersburg', 'MD', '20878'], ['Greenbelt', 'MD', '20770'], ['Largo', 'MD', '20774'], ['Hyattsville', 'MD', '20782'], ['College Park', 'MD', '20740']],
};
const AC = { DC: '202', VA: '703', MD: '301' };
const STREETS = ['Quillfeather Street', 'Marrowgate Avenue', 'Thistledown Road', 'Larkhollow Drive', 'Brackenford Boulevard', 'Cinderwick Lane', 'Wexmoor Parkway', 'Pellbrook Street', 'Saffronfield Avenue', 'Hallowmere Road'];
const street = (suite = true) => `${between(100, 9800)} ${pick(STREETS)}${suite ? `, Suite ${between(1, 12)}${between(10, 60)}` : ''}`;
const full = (a, c) => `${a}, ${c[0]}, ${c[1]} ${c[2]}`;
const link = (label, path) => [{ label, url: `https://records.example/${path}` }];
const records = [];
const add = (source, kind, r) => records.push({ source, kind, title: '', address: '', city: '', region: '', zip: '', contacts: [], links: link('Sample record', `${source}/${records.length}`), id: `${source}-${records.length}`, ...r });

// ------------------------------------------------------------ WARN: all seven timing states, then the special cases
const AGENCY = { 'warn-va': 'Virginia Works', 'warn-dc': 'the DC Department of Employment Services', 'warn-md': 'the Maryland Department of Labor' };
function warn(source, title, c, { notice, start, end, workers, closure = false, text, address, site, person, head, seg, rescinded } = {}) {
  const n = { source, agency: AGENCY[source], date: ago(notice), effStart: start == null ? '' : ahead(start), effEnd: end == null ? '' : ahead(end), workers: workers ?? null, closure, site: site || c[0], url: 'https://records.example/warn' };
  n.effText = text || (start == null ? 'TBD' : end == null ? n.effStart : `${n.effStart} to ${n.effEnd}`);
  const contacts = []; const a = source === 'warn-dc' ? '' : address || street();
  if (a) contacts.push({ role: head ? 'Head office' : 'Company office', org: title, address: full(a, head || c) });
  if (person) contacts.push({ role: 'Contact named on the WARN notice', org: title, name: person });
  add(source, 'warn', { title, date: n.date, address: a, city: a ? (head || c)[0] : 'Washington', region: a ? (head || c)[1] : 'DC', zip: a ? (head || c)[2] : '', contacts, f: { place: placeOf({ zip: head ? '' : c[2], city: c[0], state: c[1] }), notices: [n], workers: n.workers, effStart: n.effStart, effEnd: n.effEnd, effText: n.effText, closure, site: n.site, agency: n.agency, rescinded: !!rescinded, segFact: seg || '' } });
}
const [va, md, dc] = [CITY.va, CITY.md, CITY.dc];
warn('warn-va', 'Fernwhistle Data Systems', va[4], { notice: 6, start: 44, workers: 235, person: 'Odalys Wrenfield' });                  // soon, new
warn('warn-va', 'Tamsin & Vale Associates', va[2], { notice: 48, start: -12, workers: 64, person: 'Corwin Ashgrove' });                  // just ended
warn('warn-va', 'Pellbrook Mission Technologies', va[6], { notice: 21, start: 92, workers: 118, person: 'Imara Thistlewood' });          // 61 to 120 days
warn('warn-va', 'Glimmerwood Foods', va[9], { notice: 70, start: -20, end: 130, workers: 410, person: 'Bexley Harrowgate' });            // under way, long
warn('warn-va', 'Ravenholt Health Partners', va[7], { notice: 15, workers: 31, person: 'Lucan Merriweather' });                          // no date
warn('warn-va', 'Juniper Crossing Federal Services', va[5], { notice: 9, start: 240, workers: 152, person: 'Saoirse Pennant' });         // more than 120 days
warn('warn-va', 'Silverfen Communications', va[0], { notice: 80, start: -41, workers: 22, closure: true, person: 'Dario Quillon' });     // ended over 30 days ago
warn('warn-va', 'Upper Wexmoor Logistics', va[10], { notice: 130, start: 18, workers: 77, closure: true, person: 'Anselm Corriveau' });  // older notice, still ahead
warn('warn-va', 'Cindervale Analytics', va[8], { notice: 11, start: 35, workers: 9, person: 'Maren Oakhollow', head: ['Vellum Park', 'OH', ''], site: 'Ashburn' }); // head office elsewhere, no ZIP
warn('warn-dc', 'Harlan, Voss & Okafor LLP', dc[1], { notice: 37, start: 50, workers: 107, closure: true });                             // no address, filled from a certificate
warn('warn-dc', 'National Saffron Growers Association', dc[0], { notice: 93, start: -33, end: 15, workers: 48, text: 'sample range' });  // no address, filled from the register
warn('warn-dc', 'Larkspur Hollow Campaign Committee', dc[0], { notice: 88, start: -30, end: null, workers: null });                      // no address, count not stated
warn('warn-dc', 'Brackenford Strategies', dc[0], { notice: 60, start: -70, end: 220, workers: 61 });                                     // under way, address from another record in the scan
warn('warn-va', 'Greyfen Hollow, Inc.', va[4], { notice: 10, start: 48, workers: 66, closure: true, person: 'Isolde Farrant' });          // type from the federal recipient list
warn('warn-va', 'Wexmoor Daily Courier', va[9], { notice: 14, start: 40, workers: 120, closure: true, person: 'Rafe Underhill', address: '4100 Hallowmere Road' }); // type from the list of known sites
warn('warn-md', 'Ember Ridge Pharmaceuticals', md[1], { notice: 25, start: 34, workers: 37, seg: 'health' });
warn('warn-md', 'Halloway Creek Beverages', md[6], { notice: 60, start: 1, workers: 143, closure: true, seg: 'nonoffice' });
warn('warn-md', 'Fernwhistle Data Systems', md[3], { notice: 8, start: 40, workers: 33, seg: 'tech' });                                  // same employer, second agency
warn('warn-md', 'Stonebrook Glen Trading RESCINDED', md[5], { notice: 30, start: 20, workers: 90, rescinded: true });                    // dropped
warn('warn-va', 'Quarrystone Tidewater Mills', ['Norfolk', 'VA', '23510'], { notice: 12, start: 50, workers: 300, person: 'Not shown' }); // dropped: outside the area

// ------------------------------------------------------------ SEC
const sec = (source, kind, title, c, age, f, { noAddress, suite = true, ac } = {}) => { const a = noAddress ? '' : street(suite);
  add(source, kind, { title, date: ago(age), address: a, city: c[0], region: c[1], zip: noAddress ? '' : c[2], contacts: noAddress ? [] : [{ role: 'Company office', org: title, address: full(a, c), phone: phone(ac || AC[c[1]]) }], f: { place: placeOf({ zip: c[2], city: c[0], state: c[1] }), cik: String(9000000 + records.length), segFact: '', ...f } }); };
sec('sec-8k', 'restructure', 'Fernwhistle Data Systems, Inc.', va[4], 10, { items: ['2.05', '9.01'] });      // joins the WARN lead
sec('sec-8k', 'restructure', 'Marrowgate Financial Holdings, Inc.', dc[3], 13, { items: ['2.05'], segFact: 'finance' });
sec('sec-8k', 'restructure', 'Thistledown Therapeutics, Inc.', md[0], 47, { items: ['2.02', '2.05', '7.01', '9.01'], segFact: 'health' });
const FUND = ['Beaconreed Photonics, Inc.', 'Duskwillow AI, Inc.', 'Verityloom, Inc.', 'Signalfern Group, LLC', 'Loopwren, Inc.', 'Osprey Hollow Robotics, Inc.', 'Kestrelbay Software, Inc.', 'Mintharbor Health, Inc.', 'Tallowfield Labs, Inc.', 'Copperthrush Energy, Inc.', 'Nimbusquill Cyber, Inc.', 'Gladewarden, Inc.', 'Pinepivot Analytics, LLC', 'Riverstitch Media, Inc.', 'Oakspindle Capital, LLC', 'Lanternmoth Learning Academy, Inc.', 'Willowbend Reach Brewing, LLC', 'Harborglass Systems, Inc.', 'Emberlatch, Inc.', 'Cloudsparrow Digital, Inc.', 'Frostpetal Biosciences, Inc.', 'Quietforge, Inc.', 'Maplecourier Technologies, Inc.', 'Bramblewick Medical, Inc.', 'Stonequill Security, Inc.', 'Ivorymarsh, LLC', 'Sablecrest Software, Inc.', 'Orchardline, Inc.', 'Tinderfox Payments, Inc.', 'Windlass & Pike, Inc.'];
FUND.forEach((t, i) => { const c = pick(i % 4 === 0 ? dc : i % 4 === 1 ? md : va), age = [3, 8, 12, 19, 27, 38, 52, 66, 83][i % 9];
  sec('sec-formd', 'funding', t, c, age, { form: 'D', items: ['06B'], incState: pick(['DE', 'DE', 'DE', 'VA', 'MD']), earlier: i % 3 === 0 ? [ago(age + between(120, 900))] : [], sic: '' }, { noAddress: i === 13 || i === 21, suite: i % 3 !== 1, ac: i === 4 ? '346' : undefined }); });
sec('sec-formd', 'funding', 'Wrenmoor Growth Fund II, LP', dc[0], 9, { form: 'D', items: ['06B', '3C', '3C.1'], earlier: [] });            // dropped
sec('sec-formd', 'funding', '4400 Marrowgate Avenue Owner, LLC', md[0], 14, { form: 'D', items: ['06B'], earlier: [] });                   // dropped
sec('sec-formd', 'funding', 'Pellgrove Robotics, Inc.', va[2], 20, { form: 'D/A', items: ['06B'], earlier: [] });                          // dropped

// ------------------------------------------------------------ federal contracts
const AG = ['Department of Sample Affairs', 'Sample Archives Administration', 'Office of Sample Management', 'Sample Health Agency', 'Department of Sample Works'];
const contract = (title, c, age, amount, desc, { psc = 'R499', naics = '541611', inArea = true, det, addr } = {}) => { const a = addr || street(); const id = `SAMPLE-${records.length}`;
  if (det) awards[id] = det;
  add('usa-contracts', 'contract', { title, date: ago(age), address: a, city: c[0], region: c[1], zip: c[2], contacts: [{ role: 'Company office', org: title, address: full(a, c) }], f: { place: placeOf({ zip: c[2] }), uei: 'SMP' + orgKey(title).slice(0, 9), award: id, agency: pick(AG), desc, amount, psc, naics, perfInArea: inArea, start: ahead(between(5, 40)), end: ahead(between(300, 700)) } }); };
const awards = {};
contract('Brindlewood Office Services, LLC', md[2], 5, 940000, 'Administrative support services for the headquarters office', { psc: 'R699', det: { potential: 4700000, small: true } });
contract('Brindlewood Office Services, LLC', md[2], 12, 310000, 'Mail room operations and records management support', { det: { potential: 620000, small: true } }); // two awards, one lead
contract('Cobaltfern Events Group', dc[2], 9, 620000, 'Conference planning and event support for the annual summit', { det: { potential: 1850000, small: true } });
contract('Dovetail Ledger Services, Inc.', va[1], 17, 480000, 'Bookkeeping and transactional processing support', { det: { potential: 960000, small: true } });
contract('Hartsbridge Contact Solutions', va[9], 22, 2600000, 'Contact center operations and correspondence support', { det: { potential: 12400000, small: false } });
contract('Meridian Alder Group, LLC', va[4], 7, 3400000, 'Program management support for the modernization office', { det: { potential: 9800000, small: false } });
contract('Sparrowgate Advisory, LLC', dc[4], 13, 2250000, 'Strategic planning and policy analysis support', { det: { potential: 2250000, small: true } });
contract('Osprey Hollow Robotics, Inc.', va[4], 11, 2900000, 'Technical management support for field trials', {});                        // also a Form D company
contract('Tidemark Records, LLC', md[4], 26, 350000, 'Records management and data entry for the licensing office', {});
contract('Larchmont Vale Institute', md[7], 16, 5100000, 'Professional support for research administration', { det: { potential: 7300000, small: false } });
contract('Gildenfox Hardware, Inc.', md[1], 8, 800000, 'Laptop hardware refresh', { psc: '7B22' });                                          // dropped
contract('Aldermoss Analysis, LLC', va[0], 10, 420000, 'Policy analysis support', {});                                                        // dropped: below the floor
contract('Stormpetrel Support, LLC', va[7], 19, 900000, 'Administrative support for a regional field office', { inArea: false });             // dropped
contract('Yarrowmint Services, LLC', md[0], 14, 760000, 'Administrative support services', { addr: '501 Pellbrook Street, Apt 12' });         // dropped

// ------------------------------------------------------------ lobbying registrations
const CL = ['Amberline Rail', 'Boxwood Vaccines', 'Crestfall Aviation', 'Driftmoor Dairy Cooperative', 'Eldergrove Batteries', 'Foxmeadow Insurance', 'Greywacke Minerals', 'Heronsgate University', 'Islemere Ports', 'Jadewick Semiconductors', 'Kitewood Solar', 'Lindenmark Hospitals'];
const lobby = (title, c, seg, n, prior, lobbyists, person, { self, ac } = {}) => { const a = street(); const reg = 700000 + records.length; const ph = phone(ac || AC[c[1]]);
  for (let i = 0; i < n + prior + (self ? 1 : 0); i++) add('lda', 'lobby', { title, date: ago(i < n || (self && i === n + prior) ? between(1, 28) : between(33, 58)), address: a, city: c[0], region: c[1], zip: c[2],
    contacts: [{ role: 'Company office', org: title, address: full(a, c) }, { role: 'Contact named on the lobbying registration', org: title, name: person, phone: ph, ...(ac ? { note: 'This number is outside the area; the contact may sit in another office.' } : {}) }],
    f: { place: placeOf({ zip: c[2] }), registrant: reg, self: !!self && i === n + prior, client: self && i === n + prior ? title : CL[(reg + i) % CL.length], lobbyistIds: Array.from({ length: lobbyists }, (_, k) => `s${reg}-${k}`), segFact: seg, solo: title === person } }); };
lobby('Vantmoor Public Strategies', dc[3], 'govrel', 6, 2, 7, 'Petra Halvard');
lobby('Ainsley, Rourke & Pratt LLP', dc[1], 'law', 5, 2, 9, 'Tobiah Greer');
lobby('Copperline Government Relations', dc[0], 'govrel', 3, 4, 4, 'Junia Marsh');
lobby('Hollis Wren Group', va[2], 'govrel', 3, 1, 2, 'Evander Stroud', { ac: '816' });
lobby('American Lanternmakers Society', dc[4], '', 0, 0, 2, 'Ottoline Baird', { self: true });
lobby('Merrow & Finch', dc[2], 'govrel', 2, 1, 2, 'Nell Ardern');                                                                           // dropped: 2 clients
lobby('Casimir Dunmore', dc[2], 'govrel', 3, 0, 1, 'Casimir Dunmore');                                                                      // dropped: one person

// ------------------------------------------------------------ DC certificates
const cofo = (title, c, age, sqft, { use = 'OFFICE - B', zoning = 'OFFICE', fresh = true, seg = '', addr } = {}) => { const a = addr || street(); add('dc-cofo', 'office', { title, date: ago(age), address: a, city: c[0], region: c[1], zip: c[2], contacts: [{ role: 'Company office', org: title, address: full(a, c) }], f: { place: 'Washington, DC', permit: `CO-SAMPLE-${records.length}`, use, zoningUse: zoning, sqft, newOccupant: fresh, segFact: seg } }); };
cofo('Ashcombe Policy Foundation', dc[0], 4, 12400);
cofo('Brackenford Strategies', dc[4], 20, 6100);                  // joins the WARN lead: both families
cofo('Duskwillow AI', dc[5], 6, 4200);                            // joins the Form D lead
cofo('Pratchard & Lisle Attorneys', dc[1], 11, 7800, { zoning: 'ATTORNEY', seg: 'law' });
cofo('Glasswing Studio', dc[6], 18, 1600, { fresh: false });
cofo('Northwend Dental Group', dc[2], 25, 2900, { zoning: 'MEDICAL OFFICE', seg: 'health' });
cofo('Tern & Tide Consulting', dc[3], 9, 5400);
cofo('Quillwright', dc[5], 28, null);
cofo('Sundial Sweets', dc[6], 10, 900, { use: 'MERCANTILE - M', zoning: 'RETAIL' });        // dropped
cofo('Pellbrook Building LLC', dc[0], 12, 22000);                                            // dropped
cofo('Tinwhistle', dc[0], 15, 240);                                                          // dropped

// ------------------------------------------------------------ job boards
const job = (board, title, c, age, t) => add('greenhouse', 'jobs', { title, date: ago(age), city: c[0], region: c[1], contacts: [], links: link('Job posting', `jobs/${records.length}`), f: { place: placeOf({ city: c[0], state: c[1] }), board, job: t, role: jobRole(t) } });
job('marigoldvault', 'Marigold Vault Foundation', dc[0], 5, 'Executive Assistant to the President'); job('marigoldvault', 'Marigold Vault Foundation', dc[0], 9, 'Receptionist'); job('marigoldvault', 'Marigold Vault Foundation', dc[0], 9, 'Policy Analyst');
job('kestrelbaysoftware', 'Kestrelbay Software', va[4], 7, 'Office Manager'); job('kestrelbaysoftware', 'Kestrelbay Software', va[4], 3, 'Account Executive'); // second signal on a Form D lead
job('harborglasssystems', 'Harborglass Systems', va[6], 6, 'Software Engineer');                                                               // other jobs only
job('plumwillowschool', 'Plumwillow School', md[0], 4, 'Assistant Principal');                                                                 // dropped

// ------------------------------------------------------------ what the lookups would have found
const extras = { awards,
  dc: { [orgKey('Harlan, Voss & Okafor LLP')]: { certificate: { address: '1400 Pellbrook Street NW, Suite 900', city: 'Washington', region: 'DC', zip: '20036', date: ago(410) }, register: { address: '77 Hallowmere Road', city: 'Vellum Park', region: 'OH', zip: '' } },
    [orgKey('National Saffron Growers Association')]: { register: { address: '2 Cinderwick Lane', city: 'Silverfen', region: 'OH', zip: '' } } },
  irs: { [orgKey('Ashcombe Policy Foundation')]: { revenue: 8200000, kind: 'nonprofit' }, [orgKey('American Lanternmakers Society')]: { revenue: 1900000, kind: 'association' } } };

// A contractor known only from the federal recipient list, and a site whose work is known.
extras.fed = { [orgKey('Greyfen Hollow')]: { name: 'Greyfen Hollow International, Inc.', amount: 86400000 } };
extras.sites = [{ street: '4100 Hallowmere Road', zip: '20110', segment: 'nonoffice', note: 'Packing plant. A public report lists machine operators and drivers among the jobs.', url: 'https://records.example/site' }];
const { leads, dropped } = assemble(records, extras, { asOf: AS_OF, sources: INFO });
// Source status: one of each state the page has to show, with invented times and counts.
const T = Date.parse(AS_OF + 'T11:17:00Z'), at = (h) => new Date(T - h * 36e5).toISOString(), utc = (h) => at(h).slice(0, 16).replace('T', ' ') + ' UTC';
const STATE = {
  'usa-contracts': ['partial', 'Connected, some lookups deferred', 'Award details for 4 contracts wait for the next scan.', { calls: 31 }],
  lda: ['capped', 'Rate limit reached', `The API asked for a long wait. Calls pause until ${new Date(T + 5 * 36e5).toISOString().slice(0, 16).replace('T', ' ')} UTC. Showing records from the pull of ${utc(12)}.`, { calls: 3, lastOk: at(12), dataFrom: at(12), retryAt: new Date(T + 5 * 36e5).toISOString() }],
  'dc-cofo': ['down', 'Not responding', `The server did not answer. Tries again next scan. Showing records from the pull of ${utc(12)}.`, { calls: 6, waited: 48, lastOk: at(12), dataFrom: at(12), failStreak: 1 }],
  'warn-dc': ['delayed', 'Connected, may be delayed', "This year's page is not up yet, so last year's page is shown.", { calls: 6 }],
};
const health = { at: at(0), schedule: CLIENT.schedule, sources: INFO.map((s) => { const [status, label, detail, x] = STATE[s.key] || ['ok', 'Connected', '', {}]; return { key: s.key, name: s.name, core: s.core, status, label, detail, calls: 2, waited: 0, seconds: between(1, 30), lastOk: at(0), lastAttempt: at(0), retryAt: null, dataFrom: at(0), failStreak: 0, attention: false, leads: leads.filter((l) => l.source === s.key).length, ...x }; }),
  runs: Array.from({ length: 6 }, (_, i) => ({ at: at(i * 12), s: Object.fromEntries(INFO.map((s) => [s.key, i === 0 && STATE[s.key] ? STATE[s.key][0] : i === 3 && s.key === 'dc-cofo' ? 'down' : 'ok'])), leads: leads.length - i })) };
const services = JSON.parse(await readFile('sources/services.json', 'utf8'));
const out = buildOutput({ leads, dropped, asOf: AS_OF, sources: INFO, checked: CHECKED, services, client: CLIENT, health, extra: { sample: true } });
await mkdir('data', { recursive: true });
await writeFile('data/sample-leads.json', JSON.stringify(out));
console.log(`Wrote data/sample-leads.json: ${leads.length} invented leads, ${leads.filter((l) => l.f.family === 'layoff').length} layoff and ${leads.filter((l) => l.f.family === 'hiring').length} hiring. ${spread(leads)}`);
