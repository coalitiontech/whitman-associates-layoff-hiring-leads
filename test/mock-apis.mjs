// A stand-in for every host the collector reads, for the tests. LEADGEN_MOCK points the
// collector here, with the real host as the first path part. Every name, street and person is
// invented; the field names and the odd shapes are the ones the real hosts use.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const AS_OF = '2026-12-16', NOW = '2026-12-16T12:00:00Z';
export const PW = 'test-password-for-state';
export const HOST = { 'warn-va': 'virginiaworks.gov', 'warn-dc': 'does.dc.gov', 'warn-md': 'labor.maryland.gov', 'sec-formd': 'efts.sec.gov', 'sec-8k': 'efts.sec.gov', 'usa-contracts': 'api.usaspending.gov', lda: 'lda.gov', 'dc-cofo': 'maps2.dcgis.dc.gov', greenhouse: 'boards-api.greenhouse.io' };
// Every organization and person in the mock answers. None may reach a log.
export const NAMES = ['Fernwhistle', 'Glimmerwood', 'Wrenfield', 'Harlan', 'Saffron', 'Larkspur', 'Emberridge', 'Halloway', 'Beaconreed', 'Wrenmoor', 'Pellgrove', 'Thistledown', 'Brindlewood', 'Aldermoss', 'Vantmoor', 'Halvard', 'Dunmore', 'Ashcombe', 'Glasswing', 'Tobiah', 'Secretman'];

// ------------------------------------------------------------ pages
const table = (heads, rows) => `<html><body><h1>Notices</h1><table class="x"><thead><tr>${heads.map((h) => `<th scope="col"><strong>${h}</strong></th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td><p>${c}</p></td>`).join('')}</tr>`).join('\n')}</tbody></table></body></html>`;
export const VA = table(['Company and address', 'Notice Date', 'Impact Date', 'Employees Affected', 'Location', 'Contact Person', 'Notice Type', 'Collective Bargaining Unit'], [
  ['Fernwhistle Data Systems<br>100 Pellbrook Street, Suite 500<br>Herndon, VA 20170', '12/11/2026', '01/30/2027', '235', 'Herdon, VA', 'Odalys Wrenfield', 'Layoff', ''],
  ['Glimmerwood Foods<br />9 Larkhollow Drive<br />Vellum Park, OH 43210', '12/01/2026', '12/23/2026', '1,270', 'Ashburn, VA', 'BEXLEY HARROWGATE', 'Closure', ''],
  ['Upper Wexmoor Mills<br>7 Dock Road<br>Norfolk, VA 23510', '12/02/2026', '02/01/2027', '40', 'Norfolk, VA', 'Not Shown', 'Layoff', ''],
  ['Old Notice Company<br>1 Elm Way<br>Reston, VA 20190', '03/01/2019', '05/01/2019', '40', 'Reston, VA', 'Long Gone', 'Layoff', '']]);
export const DC = table(['Notice Date', 'Organization Name', 'Number toEmployees Affected', 'Effective Layoff Date', 'Code Type'], [
  ['November 10, 2026', 'Harlan, Voss@ Okafor, LLP', '107', 'February 4, 2027', '2'],
  ['October 5, 2026', 'National Saffron Growers Association', '1,048', 'November 17 - December 1, 2026', '1'],
  ['October 6, 2026', 'Larkspur Hollow Committee', 'TBD', 'TBD', '1'],
  ['November 2, 2026', 'Glasswing Studio', '12', 'September 11 - 23, 2026', '1'],
  ['November 3, 2026', 'Cindervale Group', '61', 'October 2, 2026 - July 31, 2027', '1'],
  ['November 4, 2026', 'QVX Corporation', '20', 'January 12, 2027', '1'],
  ['November 5, 2026', 'Marrowby Holdings, Inc.', '20', 'January 12, 2027', '1']]);
// The index page as it really is: it stops years short of the current page.
export const DC_INDEX = '<html><ul><li><a href="https://does.dc.gov/page/x-2021" name="WARN 2021">Industry Closings and Layoffs <b>Warn</b> Notifications 2021</a></li><li><a href="/node/1468786">Industry Closings and Layoffs WARN Notifications&nbsp;2020 </a></li></ul></html>';
export const MD = table(['Notice Date', 'NAICS Code', 'Company', 'Location', 'Local Area', 'Total Employees', 'Effective Date', 'Type'], [
  ['11/29/2026', '325412', 'Emberridge Pharma, Inc.', '100 Sample Drive, Suite 360<br>Bethesda, MD<br>20817', 'Montgomery<br>County', '37', '12/31/2026', 'Plant Closure'],
  ['10/06/2026', '541519', 'Halloway Creek Cloud, Inc.', '200 Sample Street, Suite 500 Oxon Hill, MD 20745', 'Prince<br>George\u0092s<br>County', '33', '02/06/2027', 'Mass Layoff - No Recall'],
  ['11/14/2026', '312111', 'SB<br>Manufacturing, Inc. RESCINDED', '300 Sample Place<br>Hyattsville, MD<br>20781', 'Prince Georges', '143', '01/13/2027', 'Mass Layoff- No Recall'],
  ['11/14/2026', '441110', 'Far Away Motors', '1 Bay Road, Ocean City, MD 21842', 'Lower Shore', '20', '01/13/2027', 'Plant Closure']]);
// ------------------------------------------------------------ JSON
const filing = (cik, name, date, form, items, place, adsh) => ({ _source: { ciks: [cik], display_names: [`${name}  (CIK ${cik})`], file_date: date, form, items, biz_locations: [place], biz_states: [place.slice(-2)], inc_states: ['DE'], sics: [], adsh } });
export const FORM_D = [
  filing('0009000001', 'Beaconreed Photonics, Inc.', '2026-12-09', 'D', ['06B'], 'Arlingon, VA', '0009000001-26-000001'),
  filing('0009000001', 'Beaconreed Photonics, Inc.', '2026-12-10', 'D/A', ['06B'], 'Arlingon, VA', '0009000001-26-000002'),
  filing('0009000002', 'Wrenmoor Growth Fund II, LP', '2026-12-08', 'D', ['06B', '3C', '3C.1'], 'Washington, DC', '0009000002-26-000001'),
  filing('0009000003', 'Pellgrove Robotics, Inc.', '2026-12-07', 'D/A', ['06B'], 'Alexandria, VA', '0009000003-26-000001'),
  filing('0009000004', 'Faraway Mills, Inc.', '2026-12-07', 'D', ['06B'], 'Richmond, VA', '0009000004-26-000001')];
export const FORM_8K = [
  filing('0009000005', 'THISTLEDOWN THERAPEUTICS, INC.  (THST, THSTW)', '2026-12-04', '8-K', ['2.05', '9.01'], 'Rockville, MD', '0009000005-26-000001'),
  filing('0009000006', 'Other Company, Inc.', '2026-12-04', '8-K', ['5.02'], 'Rockville, MD', '0009000006-26-000001')];
const COMPANY = { '0009000001': ['3000 PELLBROOK BLVD', 'SUITE 230', 'ARLINGTON', 'VA', '22201', '7035550100', '', ['2026-12-10', '2026-12-09', '2024-05-01'], ['D/A', 'D', 'D']], '0009000005': ['9 CINDERWICK LN', null, 'ROCKVILLE', 'MD', '20850', '301-555-0101', '2836', ['2026-12-04'], ['8-K']] };
const submissions = (cik) => { const c = COMPANY[cik]; return c && { cik, name: 'x', sic: c[6], phone: c[5], stateOfIncorporation: 'DE', addresses: { business: { street1: c[0], street2: c[1], city: c[2], stateOrCountry: c[3], zipCode: c[4] } }, filings: { recent: { form: c[8], filingDate: c[7] } } }; };
const award = (id, name, uei, date, amount, desc, psc, naics, x = {}) => ({ generated_internal_id: id, 'Award ID': id, 'Recipient Name': name, 'Recipient UEI': uei, 'Award Amount': amount, 'Base Obligation Date': date, 'Start Date': '2027-01-01', 'End Date': '2027-12-31', 'Awarding Agency': 'Department of Samples', 'Awarding Sub Agency': 'Sample Agency', Description: desc, PSC: { code: psc }, NAICS: { code: naics },
  'Recipient Location': { state_code: 'MD', county_code: '031', city_name: 'ROCKVILLE', address_line1: x.street || '2600 MARROWGATE BLVD STE 575', zip5: '20852' }, 'Primary Place of Performance': { state_code: x.state || 'DC', county_code: x.county || '001' } });
export const AWARDS = [
  award('CONT_1', 'BRINDLEWOOD OFFICE SERVICES, LLC', 'UEI1', '2026-12-11', 700000, 'ADMINISTRATIVE SUPPORT SERVICES', 'R699', '561110'),
  award('CONT_2', 'BRINDLEWOOD OFFICE SERVICES, LLC', 'UEI1', '2026-12-01', 300000, 'RECORDS MANAGEMENT', 'R499', '541611'),
  award('CONT_3', 'ALDERMOSS ANALYSIS LLC', 'UEI2', '2026-12-02', 400000, 'POLICY ANALYSIS', 'R408', '541611'),
  award('CONT_4', 'GILDENFOX HARDWARE INC', 'UEI3', '2026-12-02', 400000, 'LAPTOPS', '7B22', '334111'),
  award('CONT_5', 'TIDEPOOL STAFFING INC', 'UEI4', '2026-12-02', 400000, 'CLERICAL SUPPORT', 'R699', '561320'),
  award('CONT_6', 'YARROW SUPPORT LLC', 'UEI5', '2026-12-02', 400000, 'CLERICAL SUPPORT', 'R699', '561110', { street: '501 PELLBROOK ST APT 12' }),
  award('CONT_7', 'STORMPETREL LLC', 'UEI6', '2026-12-02', 400000, 'CLERICAL SUPPORT', 'R699', '561110', { state: 'FL', county: '009' })];
const detail = { base_and_all_options: 5200000, period_of_performance: { start_date: '2027-01-01', end_date: '2031-12-31' }, recipient: { business_categories: ['Category Business', 'Small Business'] }, executive_details: { officers: [{ name: 'Pat Secretman', amount: 1 }] } };
const lob = (id, rid, name, date, client, x = {}) => ({ filing_uuid: id, dt_posted: `${date}T15:14:03-05:00`, registrant: { id: rid, name, description: x.about || null, address_1: '101 Wexmoor Ave NW', address_2: 'Suite 900', city: 'Washington', state: 'DC', zip: '20001', contact_name: x.contact || 'PETRA HALVARD', contact_telephone: x.tel || '+1 202-555-0102' }, client: { name: client, general_description: 'Sample &amp; test', client_self_select: !!x.self },
  lobbying_activities: [{ lobbyists: [{ lobbyist: { id: rid * 10 + 1, first_name: 'PAT', last_name: 'SECRETMAN' } }, { lobbyist: { id: rid * 10 + 2, first_name: 'SAM', last_name: 'SECRETMAN' } }] }] });
export const FILINGS = [
  ...['AMBERLINE RAIL', 'BOXWOOD VACCINES', 'CRESTFALL AVIATION'].map((c, i) => lob(`a${i}`, 1, 'VANTMOOR PUBLIC STRATEGIES', '2026-12-10', c)), lob('a9', 1, 'VANTMOOR PUBLIC STRATEGIES', '2026-11-01', 'DRIFTMOOR DAIRY'),
  ...[1, 2, 3].map((i) => lob(`b${i}`, 2, 'CASIMIR DUNMORE', '2026-12-10', `CLIENT ${i}`, { contact: 'Mr. Casimir Dunmore' })),
  lob('c1', 3, 'AMERICAN LANTERNMAKERS SOCIETY', '2026-12-01', 'AMERICAN LANTERNMAKERS SOCIETY', { self: true, tel: '+1 816-555-0103' }),
  lob('d1', 4, 'MERROW & FINCH', '2026-12-01', 'EMBERLY CO')];
const day = (d) => Date.parse(d + 'T05:00:00Z');
const cofo = (n, name, use, zoning, sqft, x = {}) => [{ attributes: { PERMIT_NUMBER: n, ISSUE_DATE: day(x.date || '2026-12-10'), ADDRESS: '2020 WEXMOOR ST NW, WASHINGTON, DC 20006', TRADING_AS: null, APPROVED_BUILDING_CODE_USE: null, APPROVED_ZONING_USE: null, APPROVED_COFO: null, OCCUPIED_SQ_FOOTAGE: null, DESCRIPTION_OF_OCCUPANCY: null } },
  { attributes: { PERMIT_NUMBER: n, ISSUE_DATE: day(x.date || '2026-12-10'), ADDRESS: '2020 WEXMOOR ST NW, WASHINGTON, DC 20006', TRADING_AS: name, APPROVED_BUILDING_CODE_USE: use, APPROVED_ZONING_USE: zoning, APPROVED_COFO: 'CHANGE/REVISION', OCCUPIED_SQ_FOOTAGE: sqft, DESCRIPTION_OF_OCCUPANCY: 'TYPE OF CHANGES: OWNER CHANGE TYPE OF APPLICATION: CHANGE' } }];
export const COFOS = [...cofo('CO1', 'ASHCOMBE POLICY FOUNDATION', 'OFFICE - B', 'OFFICE', 12400), ...cofo('CO2', 'PELLBROOK BUILDING LLC', 'OFFICE - B', 'OFFICE', 90000), ...cofo('CO3', 'SUNDIAL SWEETS', 'MERCANTILE - M', 'RETAIL', 900), ...cofo('CO4', 'N/A', 'OFFICE - B', 'OFFICE', 900), ...cofo('CO5', 'TINWHISTLE GROUP', 'OFFICE - B', 'OFFICE', 240), ...cofo('CO6', 'SKILLET SHOP', 'OFFICE - B', 'APPLIANCE STORE', 1500)];
const REGISTER = [{ attributes: { BUSINESS_NAME: 'HARLAN, VOSS & OKAFOR LLP', BUSNIESS_ADDRESS_LINE1: '77 HALLOWMERE RD', BUSNIESS_ADDRESS_LINE2: null, BUSINESS_CITY: 'VELLUM PARK', BUSINESS_STATE: 'OH', ZIPCODE: '43210', ENTITY_STATUS: 'Active' } }, { attributes: { BUSINESS_NAME: 'HARLAN, VOSS TRAVEL INC', BUSNIESS_ADDRESS_LINE1: '1 WRONG ST', BUSINESS_CITY: 'X', BUSINESS_STATE: 'OH', ZIPCODE: '43210' } }];
const CERTS = [{ attributes: { TRADING_AS: 'HARLAN VOSS AND OKAFOR', ADDRESS: '1400 PELLBROOK ST NW 900, WASHINGTON, DC 20036', ISSUE_DATE: day('2025-03-02') } }];
const posting = (id, title, place, company, date = '2026-12-10') => ({ id, title, location: { name: place }, company_name: company, first_published: `${date}T10:00:00-05:00`, absolute_url: `https://jobs.example/${id}` });
export const BOARD = [posting(1, 'Executive Assistant to the CEO', 'Washington, DC', ' Beaconreed Photonics'), posting(2, 'Assistant Principal', 'Arlington, VA', 'Beaconreed Photonics'), posting(3, 'Receptionist', 'Austin, TX', 'Beaconreed Photonics'), posting(4, 'Receptionist', 'Washington, DC', 'Beaconreed Photonics', '2026-09-01'), posting(5, 'Office Manager', 'Remote, United States; Bethesda, Maryland, United States', 'Sister Company')];
const IRS = 'EIN,NAME,ICO,STREET,CITY,STATE,ZIP,SUBSECTION,REVENUE_AMT\n1,ASHCOMBE POLICY FOUNDATION,% TOBIAH SECRETMAN,1 A ST,WASHINGTON,DC,20005-1111,03,8200000\n2,AMERICAN LANTERNMAKERS SOCIETY,,1 A ST,WASHINGTON,DC,20005,06,1900000\n3,TINY CLUB,,1 A ST,WASHINGTON,DC,20005,03,900\n';

// The federal recipient search: a match, a smaller namesake and a longer name for one employer, nothing for the rest.
export const RECIPIENTS = [{ name: 'CINDERVALE GROUP INTERNATIONAL, INC.', uei: 'R1', amount: 91000000.5 }, { name: 'CINDERVALE GROUP LLC', uei: 'R2', amount: 12 }, { name: 'CINDERVALES HARDWARE', uei: 'R3', amount: 990000000 }];
// The healthy answer for a request: { body } as JSON, { text }, or a status.
export function healthy(host, url, body) {
  const q = url.searchParams, p = url.pathname;
  if (host === HOST['warn-va']) return { text: VA };
  if (host === HOST['warn-dc'] && p.endsWith('notifications')) return { text: DC_INDEX };
  if (host === HOST['warn-dc']) return { text: p.endsWith('2026') ? DC : table(['Notice Date', 'Organization Name', 'Number', 'Effective Layoff Date', 'Code Type'], [['January 4, 2025', 'Old Name Inc', '5', 'TBD', '1']]) };
  if (host === HOST['warn-md']) return { text: p.includes('2025') ? MD.replace(/<tbody>[\s\S]*<\/tbody>/, '<tbody></tbody>') : MD, latin: true };
  if (host === 'efts.sec.gov') { const d = q.get('forms') === 'D', hits = q.get('from') ? [] : d ? (!q.get('q') ? FORM_D : /Pooled/.test(q.get('q')) ? [FORM_D[2]] : /Other Technology/.test(q.get('q')) ? FORM_D.slice(0, 2) : []) : FORM_8K; return { body: { hits: { total: { value: hits.length }, hits } } }; }
  if (host === 'data.sec.gov') { const b = submissions(p.match(/CIK(\d+)/)[1]); return b ? { body: b } : { status: 404 }; }
  if (p.endsWith('/recipient/')) return { body: { results: /^cindervale/i.test(body.keyword) ? RECIPIENTS : /^qvx$/i.test(body.keyword) ? [{ name: 'QVX CORPORATION', amount: 8e6 }, { name: 'QVX PARTNERS LLC', amount: 9e9 }] : [], page_metadata: { hasNext: false } } };
  if (host === HOST['usa-contracts']) return p.includes('spending_by_award') ? { body: { results: body.page === 1 ? AWARDS.slice(0, 5) : AWARDS.slice(5), page_metadata: { hasNext: body.page === 1 } } } : { body: detail };
  if (host === HOST.lda) return { body: { count: FILINGS.length, next: q.get('page') ? null : `https://lda.gov/api/v1/filings/?${q}&page=2`, results: q.get('page') ? FILINGS.slice(6) : FILINGS.slice(0, 6) } };
  if (host === HOST['dc-cofo']) { const reg = p.includes('FeatureServer/0/'), where = q.get('where'); return { body: { features: reg ? (/HARLAN/.test(where) ? REGISTER : []) : /TRADING_AS/.test(where) ? (/HARLAN/.test(where) ? CERTS : []) : COFOS } }; }
  if (host === HOST.greenhouse) return p.includes('/beaconreedphotonics/') ? { body: { jobs: BOARD } } : p.includes('/vantmoorpublicstrategies/') ? { body: { jobs: [posting(9, 'Receptionist', 'Washington, DC', 'Some Other Company')] } } : { status: 404 };
  if (host === 'www.irs.gov') return { text: p.includes('eo_dc') ? IRS : IRS.split('\n')[0] + '\n', headers: { 'Last-Modified': 'Mon, 07 Dec 2026 05:12:11 GMT' } };
  return { status: 404 };
}

// route(host, n, url) overrides the healthy answer for the nth request to that host:
// { status, headers } or { body } or { text } or { reset: true }.
export async function mock(route) {
  const hits = {}, urls = [];
  const srv = createServer((req, res) => {
    let raw = ''; req.on('data', (d) => (raw += d)); req.on('end', () => {
      const [, host, rest = ''] = req.url.match(/^\/([^/]+)(\/.*)?$/), url = new URL(`https://${host}${rest}`), n = (hits[host] = (hits[host] || 0) + 1); urls.push({ url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
      let a = (route && route(host, n, url)) || healthy(host, url, raw ? JSON.parse(raw) : null);
      if (a.reset) return req.socket.destroy();
      const h = { 'Content-Type': a.body ? 'application/json' : 'text/html', ...(a.headers || {}) };
      res.writeHead(a.status || 200, h); res.end(a.body ? JSON.stringify(a.body) : a.text ? Buffer.from(a.text, a.latin ? 'latin1' : 'utf8') : '');
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  srv.unref(); // a failed assertion before close() must not keep the test run alive
  return { hits, urls, url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => { srv.closeAllConnections(); srv.close(r); }) };
}
export function workspace() {
  const ws = mkdtempSync(join(tmpdir(), 'leadgen-src-'));
  for (const d of ['scripts', 'sources', 'web']) cpSync(join(ROOT, d), join(ws, d), { recursive: true });
  writeFileSync(join(ws, 'sources/job-boards.json'), '[]'); // the real starter list would add calls to the counts
  writeFileSync(join(ws, 'package.json'), '{"type":"module"}'); mkdirSync(join(ws, '.cache'));
  return ws;
}
export function run(ws, script, args = [], env = {}) {
  return new Promise((resolve) => {
    const clean = { ...process.env }; for (const k of ['GITHUB_STEP_SUMMARY', 'CI', 'SITE_PASSWORD', 'STATE_PASSWORD', 'LEADGEN_NOW', 'LEADGEN_UA', 'LEADGEN_SEC_UA']) delete clean[k];
    const p = spawn(process.execPath, [join(ws, 'scripts', script), ...args], { cwd: ws, env: { ...clean, ...env } });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', (code) => resolve({ code, out }));
  });
}
export const json = (ws, f) => (existsSync(join(ws, f)) ? JSON.parse(readFileSync(join(ws, f), 'utf8')) : null);
// One scan against a mock. only: source keys to keep (the rest go to --without).
export async function scan(ws, m, { only, now = NOW, args = [], env = {} } = {}) {
  const without = only ? ['--without', Object.keys(HOST).filter((k) => !only.includes(k)).join(',')] : [];
  const r = await run(ws, 'collect.mjs', ['--as-of', now.slice(0, 10), ...without, ...args], { LEADGEN_MOCK: m.url, LEADGEN_NOW: now, LEADGEN_MAX_WAIT: '3', LEADGEN_TRIES: '3', LEADGEN_BACKOFF_MS: '5', ...env });
  const data = json(ws, 'data/leads.json');
  return { ...r, data, src: (k) => data && data.meta.health.sources.find((s) => s.key === k), lead: (re) => data && data.leads.find((l) => re.test(l.title)), drop: (why) => ((data && data.meta.dropped.find((d) => d.why === why)) || { n: 0 }).n };
}
