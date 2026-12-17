// Each real source against a mock of its own host: first what it makes of a healthy answer,
// then every way it can fail. Names and records are invented (mock-apis.mjs).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { mock, workspace, scan, run, json, HOST, NAMES, NOW, PW, ROOT, MD, RECIPIENTS } from './mock-apis.mjs';

const files = (d) => (existsSync(d) ? readdirSync(d, { recursive: true }).map((f) => join(d, f)).filter((f) => statSync(f).isFile()) : []);

describe('healthy answers', { concurrency: 6 }, () => {
  test('one full scan: every source connected, every record treated as the model says', async () => {
    const ws = workspace(), m = await mock(), summary = join(ws, 's.md'), r = await scan(ws, m, { env: { GITHUB_STEP_SUMMARY: summary } }); await m.close();
    assert.equal(r.code, 0, r.out);
    for (const k of Object.keys(HOST)) assert.equal(r.src(k).status, 'ok', `${k}: ${r.src(k).detail}`);

    // WARN, Virginia: split cell, misspelled site, head office elsewhere, thousands separator, years-old notice gone
    const fern = r.lead(/Fernwhistle/), glim = r.lead(/Glimmerwood/);
    assert.deepEqual([fern.address, fern.city, fern.zip, fern.f.site, fern.f.place], ['100 Pellbrook Street, Suite 500', 'Herndon', '20170', 'Herndon', 'Northern Virginia']);
    assert.deepEqual([fern.f.workers, fern.toStart, fern.contacts.find((c) => c.name).name], [235, 45, 'Odalys Wrenfield']);
    assert.deepEqual([glim.f.workers, glim.f.closure, glim.contacts[0].role, glim.f.site, glim.region], [1270, true, 'Head office', 'Ashburn', 'OH']);
    assert.ok(!r.lead(/Wexmoor|Old Notice/));
    // WARN, DC: the five date shapes, "TBD", "@" for "and", the address fill with its source
    const harlan = r.lead(/Harlan/), saff = r.lead(/Saffron/), lark = r.lead(/Larkspur/);
    assert.equal(harlan.title, 'Harlan, Voss & Okafor, LLP');
    assert.deepEqual([harlan.f.effStart, harlan.f.effEnd, harlan.f.closure], ['2027-02-04', '', true]);
    assert.deepEqual([saff.f.effStart, saff.f.effEnd, saff.f.workers], ['2026-11-17', '2026-12-01', 1048]);
    assert.deepEqual([lark.f.effStart, lark.f.workers, lark.toStart, lark.f.effText], ['', null, null, 'TBD']);
    assert.deepEqual([r.lead(/Glasswing/).f.effStart, r.lead(/Glasswing/).f.effEnd], ['2026-09-11', '2026-09-23']);
    assert.deepEqual([r.lead(/Cindervale/).f.effStart, r.lead(/Cindervale/).f.effEnd], ['2026-10-02', '2027-07-31']);
    assert.deepEqual([harlan.f.addrFrom, harlan.zip, harlan.f.addrDate], ['dc-certificate', '20036', '2025-03-02']);
    assert.ok(harlan.contacts.some((c) => c.role === 'Head office' && /Vellum Park, OH/.test(c.address)) && !harlan.contacts.some((c) => /WRONG/i.test(c.address)));
    assert.ok(!harlan.why.some((w) => w.group === 'Contact'), 'a looked-up address earns no Contact points');
    // A layoff employer with no stated type is checked against the federal recipient list, once each
    const cin = r.lead(/Cindervale/); assert.deepEqual([cin.f.segment, cin.f.fedContractor, cin.f.fedAmount, cin.f.fedName], ['contractor', true, 91000000.5, 'Cindervale Group International, Inc.']);
    assert.deepEqual([lark.f.segment, lark.f.fedContractor, lark.f.fedName], ['office', false, '']);
    const qvx = r.lead(/^QVX/); assert.deepEqual([qvx.f.segment, qvx.f.fedAmount], ['contractor', 8e6], 'a name too short to merge on is still looked up, and has to match whole');
    const asked = m.urls.filter((u) => u.url.pathname.endsWith('/recipient/')).map((u) => u.body.keyword); assert.ok(asked.length && new Set(asked).size === asked.length && !asked.some((k) => /Harlan|Fernwhistle|Beaconreed/.test(k)), 'only layoff leads with no type'); assert.ok(asked.includes('Marrowby'), 'every trailing entity word is cut from the search');
    // WARN, Maryland: Windows-1252, split cells, city run into the street, rescinded, outside the area
    const emb = r.lead(/Emberridge/), hal = r.lead(/Halloway/);
    assert.deepEqual([emb.zip, emb.city, emb.f.place, emb.f.segment, emb.f.closure], ['20817', 'Bethesda', 'Montgomery County', 'nonoffice', true]);
    assert.deepEqual([hal.address, hal.city, hal.f.place, hal.f.segment], ['200 Sample Street, Suite 500', 'Oxon Hill', "Prince George's County", 'tech']);
    assert.equal(r.drop('warn-rescinded'), 1);
    // SEC Form D: fund, amendment alone, outside the area; the company file corrects the city
    const bea = r.lead(/Beaconreed/);
    assert.deepEqual([bea.city, bea.zip, bea.f.place, bea.f.priorFormD, bea.f.segment, bea.contacts[0].phone], ['Arlington', '22201', 'Arlington County', 1, 'tech', '(703) 555-0100']);
    assert.deepEqual([r.drop('fund'), r.drop('amendment')], [1, 1]);
    assert.ok(!m.urls.some((u) => /CIK0009000002|CIK0009000003|CIK0009000004/.test(u.url.pathname)), 'no lookup for a fund, a lone amendment or a company elsewhere');
    // SEC 8-K: only item 2.05, trading symbols cut from the name
    const thi = r.lead(/Thistledown/); assert.deepEqual([thi.title, thi.f.only205, thi.f.family, thi.f.segment], ['Thistledown Therapeutics, Inc.', true, 'layoff', 'health']); assert.ok(!r.lead(/Other Company/));
    // Contracts: two awards are one lead; each drop reason
    const bri = r.lead(/Brindlewood/); assert.deepEqual([bri.f.awards.length, bri.f.total, bri.f.potential, bri.f.adminWork, bri.f.small], [2, 1000000, 10400000, true, true]);
    for (const why of ['contract-goods', 'staffing-firm', 'residence', 'contract-elsewhere', 'contract-below-floor']) assert.equal(r.drop(why), 1, why);
    // Lobbying: grouped, baseline counted, person alone and small registrants left out, self-registration
    const van = r.lead(/Vantmoor/); assert.deepEqual([van.f.recent, van.f.prior, van.f.lobbyists, van.f.segment, van.f.clients[0].about], [3, 1, 2, 'govrel', 'Sample & test']);
    const lan = r.lead(/Lanternmakers/); assert.deepEqual([lan.f.self, lan.f.segment, lan.f.nonprofit.revenue], [true, 'association', 1900000]); assert.match(lan.contacts[1].note, /outside the area/);
    assert.deepEqual([r.drop('lobby-solo'), r.drop('lobby-few')], [1, 1]); assert.ok(!r.lead(/Dunmore/i));
    // DC certificates: the blank twin row never wins
    const ash = r.lead(/Ashcombe/); assert.deepEqual([ash.f.sqft, ash.f.newOccupant, ash.f.segment, ash.zip], [12400, true, 'nonprofit', '20006']);
    for (const why of ['cofo-landlord', 'cofo-small', 'no-name']) assert.equal(r.drop(why), 1, why); assert.equal(r.drop('cofo-not-office'), 2);
    // Job boards: verified by employer name; rank titles, other cities and old postings do not count
    assert.deepEqual([bea.f.jobCount, bea.f.jobs[0].role, bea.f.hiringHere], [1, 'ea', 1]); assert.ok(bea.sources.includes('greenhouse'));
    assert.equal(van.f.jobCount, 0, 'a board with another employer name is not accepted');
    // Every lead is mapped, matched to services and scored
    for (const l of r.data.leads) { assert.ok(l.products.length >= 2 && l.grade && l.why.length, l.id); assert.ok(l.f.place); }

    // Logs and the public run summary carry no names.
    for (const n of NAMES) { assert.ok(!r.out.toLowerCase().includes(n.toLowerCase()), 'a name reached the log'); assert.ok(!readFileSync(summary, 'utf8').toLowerCase().includes(n.toLowerCase())); }
    // Lobbyists, executives and the "in care of" column reach no file at all.
    for (const f of [...files(join(ws, '.cache')), ...files(join(ws, 'data'))]) assert.ok(!/secretman/i.test(readFileSync(f, 'utf8')), f);
    // Every request names the tool plainly and gives no contact details; nothing goes to www.sec.gov.
    for (const { url, headers } of m.urls) { assert.match(headers['user-agent'], /^[a-z-]+\/[\d.]+$/); assert.ok(!/@|whitman|mozilla|bot/i.test(headers['user-agent'])); assert.notEqual(url.hostname, 'www.sec.gov'); assert.ok(!/arlingtonva/.test(url.hostname)); assert.ok(!/OWNER/.test(url.search)); }
    assert.equal(m.hits[HOST['warn-va']], 1, 'one request a scan to Virginia Works');

    // A second scan spends far fewer calls: company files, award details, addresses and misses are kept.
    const m2 = await mock(), r2 = await scan(ws, m2, { now: '2026-12-16T23:00:00Z' }); await m2.close();
    assert.equal(r2.data.leads.length, r.data.leads.length); assert.deepEqual([m2.hits['data.sec.gov'], m2.hits['www.irs.gov']], [undefined, undefined]);
    assert.equal(m2.urls.filter((u) => /\/awards\//.test(u.url.pathname)).length, 0); assert.equal(m2.hits[HOST.greenhouse], 1, 'only the verified board is read again');
  });

  test('Maryland rows stay apart, and --without leaves no trace of them', async () => {
    const ws = workspace(), m = await mock(), full = await scan(ws, m);
    assert.ok(full.lead(/Emberridge/)); assert.match(full.out, /warn-md check: 4 rows parsed, 4 with a notice date/);
    for (const f of files(join(ws, '.cache')).filter((x) => !/leads\.raw\.md\.json|last-good.warn-md\.json/.test(x))) assert.ok(!/emberridge|halloway/i.test(readFileSync(f, 'utf8')), f);
    const before = m.urls.length, again = await run(ws, 'collect.mjs', ['--rescore', '--without', 'warn-md']), d = json(ws, 'data/leads.json');
    assert.equal(again.code, 0, again.out); assert.equal(m.urls.length, before, '--rescore calls nothing');
    assert.deepEqual(d.meta.without, ['warn-md']); assert.ok(!/emberridge|halloway|warn-md"/i.test(JSON.stringify({ ...d, meta: { ...d.meta, without: [], health: { ...d.meta.health, runs: [] } } })));
    await run(ws, 'collect.mjs', ['--rescore']); assert.ok(JSON.stringify(json(ws, 'data/leads.json')).includes('Emberridge'), 'a full rescore brings them back');
    const m2 = await mock(), r2 = await scan(workspace(), m2, { args: ['--without', 'warn-md'] }); await m2.close(); await m.close();
    assert.equal(m2.hits[HOST['warn-md']], undefined, 'a source left out is not fetched'); assert.equal(r2.code, 0);
    assert.equal((await run(ws, 'collect.mjs', ['--rescore', '--without', 'nope'])).code, 1);
  });

  test('without --as-of, a scan late in the UTC day is dated by the day in Washington', async () => {
    const ws = workspace(), m = await mock(), r = await run(ws, 'collect.mjs', ['--without', Object.keys(HOST).filter((k) => k !== 'warn-dc').join(',')], { LEADGEN_MOCK: m.url, LEADGEN_NOW: '2026-12-17T02:30:00Z' }); await m.close();
    assert.equal(r.code, 0, r.out); assert.equal(json(ws, 'data/leads.json').meta.asOf, '2026-12-16');
    assert.ok(!/date -u \+%F\)/.test(readFileSync(join(ROOT, '.github/workflows/refresh.yml'), 'utf8')), 'the workflow leaves the day to the collector');
  });
  test('in January, before the new DC page is up, last year still counts', async () => {
    const ws = workspace(), m = await mock((h, n, u) => (h === HOST['warn-dc'] && u.pathname.endsWith('2027') ? { status: 404 } : null));
    const r = await scan(ws, m, { only: ['warn-dc'], now: '2027-01-03T12:00:00Z' }); await m.close();
    assert.equal(r.src('warn-dc').status, 'delayed'); assert.ok(r.src('warn-dc').leads > 0); assert.equal(r.code, 0);
  });

  test('a notice older than the window stays while its last date is ahead', async () => {
    const ws = workspace(), m = await mock(), r = await scan(ws, m, { only: ['warn-dc'], now: '2027-03-20T12:00:00Z' }); await m.close();
    assert.ok(r.lead(/Cindervale/)); assert.ok(!r.lead(/Saffron/));
  });
});

// ------------------------------------------------------------ every source, every way to fail
const JSON_HOSTS = ['sec-formd', 'sec-8k', 'usa-contracts', 'lda', 'dc-cofo', 'greenhouse'];
const EMPTY = { 'warn-va': { text: '<html><table><tr><th>Company and address</th><th>Notice Date</th><th>Impact Date</th><th>Employees Affected</th><th>Location</th><th>Contact Person</th><th>Notice Type</th></tr></table></html>' }, 'warn-dc': { text: '<html><table><tr><th>Notice Date</th><th>Organization Name</th><th>Number</th><th>Effective Layoff Date</th><th>Code Type</th></tr></table></html>' },
  'warn-md': { text: '<html><table><tr><th>Notice Date</th><th>NAICS Code</th><th>Company</th><th>Location</th><th>Local Area</th><th>Total Employees</th><th>Effective Date</th><th>Type</th></tr></table></html>' },
  'sec-formd': { body: { hits: { total: { value: 0 }, hits: [] } } }, 'sec-8k': { body: { hits: { total: { value: 0 }, hits: [] } } }, 'usa-contracts': { body: { results: [], page_metadata: { hasNext: false } } }, lda: { body: { count: 0, next: null, results: [] } }, 'dc-cofo': { body: { features: [] } } };
// A source is scanned with what it depends on: job boards need a growth lead to look up.
const withNeeds = (k) => (k === 'greenhouse' ? ['sec-formd', 'greenhouse'] : [k]);
const good = async (k) => { const ws = workspace(), m = await mock(), r = await scan(ws, m, { only: withNeeds(k) }); await m.close(); assert.equal(r.src(k).status, 'ok', r.out); assert.ok(r.src(k).leads > 0, `${k} has leads`); return { ws, n: r.src(k).leads, r }; };
const on = (k, answer, when = () => true) => (h, n, u) => (h === HOST[k] && when(n, u) ? (typeof answer === 'function' ? answer(n) : answer) : null);

for (const k of Object.keys(HOST)) describe(`${k} in trouble`, { concurrency: 8 }, () => {
  test('a short wait is waited out', async () => {
    const ws = workspace(), m = await mock(on(k, { status: 429, headers: { 'Retry-After': '1' } }, (n) => n === 1)), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    assert.equal(r.src(k).status, 'ok', r.out); assert.ok(r.src(k).waited >= 1); assert.ok(r.src(k).leads > 0);
  });
  test('a long wait: last good pull shown, no calls until it clears, then back to normal', async () => {
    const { ws, n } = await good(k); let m = await mock(on(k, { status: 429, headers: { 'Retry-After': '78736' } })), r = await scan(ws, m, { only: withNeeds(k), now: '2026-12-16T23:00:00Z' }); await m.close();
    assert.equal(r.code, 0, r.out); assert.equal(r.src(k).status, 'capped'); assert.equal(r.src(k).leads, n); assert.equal(m.hits[HOST[k]], 1);
    m = await mock(); r = await scan(ws, m, { only: withNeeds(k), now: '2026-12-17T11:00:00Z' }); await m.close();
    assert.equal(r.src(k).status, 'paused'); assert.equal(m.hits[HOST[k]], undefined, 'no calls against a closed limit');
    m = await mock(); r = await scan(ws, m, { only: withNeeds(k), now: '2026-12-17T23:00:00Z' }); await m.close();
    assert.equal(r.src(k).status, 'ok'); assert.equal(json(ws, '.cache/health.json').sources[k].retryAt, null);
  });
  test('an outage and a dropped connection: retried, last good pull shown, four in a row asks for a person', async () => {
    const { ws, n } = await good(k), codes = [];
    for (const a of [{ status: 503 }, { reset: true }, { status: 500 }, { status: 503 }]) { const m = await mock(on(k, a)), r = await scan(ws, m, { only: withNeeds(k) }); await m.close(); codes.push(r.code); assert.equal(r.src(k).status, 'down'); assert.equal(r.src(k).leads, n); assert.equal(m.hits[HOST[k]], 3, 'three tries, then stop'); }
    assert.deepEqual(codes, [0, 0, 0, 4]);
  });
  test('refused (403): no retries, last good pull shown, a person is asked to look', async () => {
    const { ws, n } = await good(k), m = await mock(on(k, { status: 403 })), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    assert.equal(r.code, 4, r.out); assert.deepEqual([r.src(k).status, r.src(k).label, r.src(k).leads], ['auth', 'Request refused', n]); assert.equal(m.hits[HOST[k]], 1);
  });
  test('an error page with status 200 is an outage, not data', async () => {
    const { ws, n } = await good(k), m = await mock(on(k, { text: '<html><body>Scheduled maintenance</body></html>' })), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    assert.equal(r.src(k).status, 'down', r.out); assert.equal(r.src(k).leads, n); assert.ok(json(ws, `.cache/last-good/${k}.json`).leads.length);
  });
  if (EMPTY[k]) test('an empty answer never replaces a good pull', async () => {
    const { ws, n } = await good(k), m = await mock(on(k, EMPTY[k])), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    // Lobbying asks only for what is new, so nothing new is a fine answer while the archive is fresh.
    assert.equal(r.src(k).status, k === 'lda' ? 'ok' : 'down', r.out); assert.equal(r.src(k).leads, n);
  });
  if (JSON_HOSTS.includes(k)) test('an answer of the wrong shape never replaces a good pull', async () => {
    const { ws, n } = await good(k), m = await mock(on(k, { body: { error: { code: 400, message: 'Failed' } } })), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    if (k === 'greenhouse') return assert.ok(['ok', 'down'].includes(r.src(k).status)); // a board with no jobs list is one board gone, not an outage
    assert.equal(r.src(k).status, 'down', r.out); assert.equal(r.src(k).leads, n);
  });
  test('a first scan in trouble has nothing to fall back on and says so', async () => {
    const ws = workspace(), m = await mock(on(k, { status: 503 })), r = await scan(ws, m, { only: withNeeds(k) }); await m.close();
    assert.equal(r.code, k === 'greenhouse' ? 4 : 2, r.out); assert.match(r.src(k).detail, /No earlier pull/);
  });
});

// ------------------------------------------------------------ limits part way
describe('limits part way through', { concurrency: 6 }, () => {
  const long = { status: 429, headers: { 'Retry-After': '78736' } };
  test('lobbying: page 2 capped keeps page 1, and the next scan reads the rest', async () => {
    const ws = workspace(); let m = await mock(on('lda', long, (n, u) => u.searchParams.has('page'))), r = await scan(ws, m, { only: ['lda'] }); await m.close();
    assert.equal(r.src('lda').status, 'partial', r.out); assert.ok(r.src('lda').retryAt); assert.ok(r.lead(/Vantmoor/)); assert.ok(!r.lead(/Lanternmakers/)); assert.ok(!existsSync(join(ws, '.cache/lda-covered.json')));
    m = await mock(); r = await scan(ws, m, { only: ['lda'], now: '2026-12-17T12:00:00Z' }); await m.close();
    assert.equal(r.src('lda').status, 'ok'); assert.ok(r.lead(/Lanternmakers/)); assert.equal(m.urls[0].url.searchParams.get('filing_dt_posted_after'), '2026-10-18', 'reads from the start again, not from the capped scan');
  });
  test('lobbying: nothing on a first scan is an outage; a week of silence shows as delayed', async () => {
    let m = await mock(on('lda', EMPTY.lda)), r = await scan(workspace(), m, { only: ['lda'] }); assert.equal(r.src('lda').status, 'down', r.out);
    const { ws } = await good('lda'); r = await scan(ws, m, { only: ['lda'], now: '2026-12-22T12:00:00Z' }); await m.close();
    assert.equal(r.src('lda').status, 'delayed'); assert.ok(r.src('lda').leads > 0);
  });
  test('lobbying: once covered, only new registrations are read', async () => {
    const { ws } = await good('lda'), m = await mock(), r = await scan(ws, m, { only: ['lda'], now: '2026-12-17T12:00:00Z' }); await m.close();
    assert.equal(m.urls[0].url.searchParams.get('filing_dt_posted_after'), '2026-12-14'); assert.equal(r.src('lda').status, 'ok');
  });
  test('contracts: page 2 capped keeps page 1; a capped detail lookup never pauses the source', async () => {
    let ws = workspace(), n = 0, m = await mock((h, i, u) => (h === HOST['usa-contracts'] && /spending/.test(u.pathname) && ++n === 2 ? long : null)), r = await scan(ws, m, { only: ['usa-contracts'] }); await m.close();
    assert.equal(r.src('usa-contracts').status, 'partial', r.out); assert.ok(r.lead(/Brindlewood/));
    ws = workspace(); m = await mock(on('usa-contracts', long, (i, u) => /\/awards\//.test(u.pathname))); r = await scan(ws, m, { only: ['usa-contracts'] }); await m.close();
    assert.equal(r.src('usa-contracts').status, 'partial'); assert.equal(r.src('usa-contracts').retryAt, null); assert.equal(r.lead(/Brindlewood/).f.small, null); assert.equal(r.lead(/Brindlewood/).f.potential, 1000000);
    m = await mock(); r = await scan(ws, m, { only: ['usa-contracts'], now: '2026-12-16T23:00:00Z' }); await m.close();
    assert.equal(r.src('usa-contracts').status, 'partial'); assert.equal(m.urls.filter((u) => /\/awards\//.test(u.url.pathname)).length, 0, 'the lookup waits for its own limit');
    m = await mock(); r = await scan(ws, m, { only: ['usa-contracts'], now: '2026-12-18T12:00:00Z' }); await m.close();
    assert.equal(r.src('usa-contracts').status, 'ok'); assert.equal(r.lead(/Brindlewood/).f.small, true);
  });
  test('SEC: company lookups cut off keep the filing with its city, and finish next time', async () => {
    const ws = workspace(); let m = await mock((h) => (h === 'data.sec.gov' ? { status: 503 } : null)), r = await scan(ws, m, { only: ['sec-formd'] }); await m.close();
    assert.equal(r.src('sec-formd').status, 'partial', r.out); assert.deepEqual([r.lead(/Beaconreed/).address, r.lead(/Beaconreed/).f.place, r.lead(/Beaconreed/).lat], ['', 'Arlington County', null]);
    m = await mock(); r = await scan(ws, m, { only: ['sec-formd'] }); await m.close(); assert.equal(r.lead(/Beaconreed/).zip, '22201');
  });
  test('DC address lookups down: the notice stays, without an address', async () => {
    const ws = workspace(), m = await mock((h) => (h === HOST['dc-cofo'] ? { body: { error: { code: 500 } } } : null)), r = await scan(ws, m, { only: ['warn-dc'] }); await m.close();
    assert.equal(r.src('warn-dc').status, 'partial', r.out); assert.deepEqual([r.lead(/Harlan/).address, r.lead(/Harlan/).f.addrFrom], ['', '']);
  });
  test('job boards: a limit part way keeps the boards already read', async () => {
    const ws = workspace(), m = await mock(on('greenhouse', long, (n) => n > 1)), r = await scan(ws, m, { only: ['sec-formd', 'lda', 'greenhouse'] }); await m.close();
    assert.ok(['partial', 'capped'].includes(r.src('greenhouse').status), r.out); assert.equal(r.code === 2, false);
  });
  test('job boards: a board on the starter list is read with no growth lead behind it, and a short name matches whole', async () => {
    const list = JSON.parse(readFileSync(join(ROOT, 'sources/job-boards.json'), 'utf8')); for (const b of list) assert.ok(/^[a-z0-9]+$/.test(b.token) && b.name);
    const ws = workspace(); writeFileSync(join(ws, 'sources/job-boards.json'), JSON.stringify([{ token: 'qvx', name: 'QVX' }]));
    const post = (id, company_name) => ({ id, title: 'Receptionist', location: { name: 'Washington, DC' }, company_name, first_published: '2026-12-10T10:00:00-05:00', absolute_url: `https://jobs.example/${id}` });
    const m = await mock((h, n, u) => (u.pathname.includes('/qvx/') ? { body: { jobs: [post(1, ' QVX'), post(2, 'QVX Catering')] } } : null)), r = await scan(ws, m, { only: ['sec-formd', 'greenhouse'] }); await m.close();
    const l = r.data.leads.find((x) => x.title === 'QVX'); assert.deepEqual([l.kind, l.f.jobCount, l.id], ['jobs', 1, 'J-qvx'], r.out); assert.ok(!r.lead(/Catering/));
  });
  test('the IRS file down: the scan carries on, then uses the copy it has', async () => {
    const ws = workspace(); let m = await mock((h) => (h === 'www.irs.gov' ? { status: 503 } : null)), r = await scan(ws, m, { only: ['dc-cofo', 'usa-contracts'] }); await m.close();
    assert.equal(r.code, 0, r.out); assert.equal(r.lead(/Ashcombe/).f.nonprofit, null); assert.equal(r.data.meta.health.lookups[0].status, 'down');
    m = await mock(); r = await scan(ws, m, { only: ['dc-cofo', 'usa-contracts'] }); await m.close(); assert.equal(r.lead(/Ashcombe/).f.nonprofit.revenue, 8200000);
    m = await mock((h) => (h === 'www.irs.gov' ? { status: 503 } : null)); r = await scan(ws, m, { only: ['dc-cofo', 'usa-contracts'], now: '2026-12-20T12:00:00Z' }); await m.close();
    assert.equal(r.lead(/Ashcombe/).f.nonprofit.revenue, 8200000); assert.match(r.data.meta.health.lookups[0].detail, /earlier scan/);
  });
  test('a malformed row costs only itself', async () => {
    const ws = workspace(), m = await mock((h, n, u) => (h === HOST['dc-cofo'] && !/TRADING_AS LIKE/.test(u.search) ? { body: { features: [{ attributes: { PERMIT_NUMBER: 'X', ISSUE_DATE: 'not a date' } }, { attributes: { PERMIT_NUMBER: 'CO9', ISSUE_DATE: Date.parse('2026-12-10T05:00:00Z'), ADDRESS: '1 WEXMOOR ST NW, WASHINGTON, DC 20006', TRADING_AS: 'TERN & TIDE CONSULTING', APPROVED_BUILDING_CODE_USE: 'OFFICE - B', OCCUPIED_SQ_FOOTAGE: 5400 } }] } } : null));
    const r = await scan(ws, m, { only: ['dc-cofo'] }); await m.close(); assert.equal(r.code, 0, r.out); assert.ok(r.lead(/Tern/)); assert.match(r.src('dc-cofo').detail, /1 row could not be read/);
  });
});

// ------------------------------------------------------------ the federal recipient lookup
describe('contractor lookup for layoff leads', { concurrency: 6 }, () => {
  const only = ['warn-dc', 'usa-contracts'], isR = (u) => u.pathname.endsWith('/recipient/'), later = '2026-12-16T23:00:00Z';
  const fail = (a) => (h, n, u) => (isR(u) ? a : null), asks = (m) => m.urls.filter((u) => isR(u.url)).length, type = (r) => r.lead(/Cindervale/).f.segment;
  // In every kind of trouble: the notice stays with no stated type, the contract leads are untouched,
  // the source says lookups were deferred, the scan passes, and a later scan fills the type in.
  const trouble = async (a, tries) => {
    const ws = workspace(); let m = await mock(fail(a)), r = await scan(ws, m, { only }); await m.close();
    assert.equal(r.code, 0, r.out); assert.equal(type(r), 'office'); assert.ok(r.lead(/Brindlewood/)); assert.equal(asks(m), tries);
    assert.deepEqual([r.src('usa-contracts').status, r.src('usa-contracts').retryAt], ['partial', null]); assert.match(r.src('usa-contracts').detail, /contractor checks/);
    return ws;
  };
  const heals = async (ws, now = later) => { const m = await mock(), r = await scan(ws, m, { only, now }); await m.close(); assert.equal(r.src('usa-contracts').status, 'ok', r.out); assert.equal(type(r), 'contractor'); };
  test('a long rate limit: no calls until it clears, and awards are still read', async () => {
    const ws = await trouble({ status: 429, headers: { 'Retry-After': '78736' } }, 1);
    const m = await mock(), r = await scan(ws, m, { only, now: later }); await m.close(); assert.equal(asks(m), 0); assert.equal(r.src('usa-contracts').status, 'partial'); assert.ok(m.hits[HOST['usa-contracts']] > 0);
    await heals(ws, '2026-12-18T12:00:00Z');
  });
  test('an outage', async () => heals(await trouble({ status: 503 }, 3)));
  test('a dropped connection', async () => heals(await trouble({ reset: true }, 3)));
  test('refused (403): one try', async () => heals(await trouble({ status: 403 }, 1)));
  test('an error page with status 200 is not a miss', async () => heals(await trouble({ text: '<html>Scheduled maintenance</html>' }, 3)));
  test('an answer of the wrong shape is not a miss', async () => heals(await trouble({ body: { detail: 'Failed' } }, 1)));
  test('an empty answer is a miss kept a week, and never replaces a match already on file', async () => {
    const none = { body: { results: [], page_metadata: {} } }, ws = workspace(); let m = await mock(fail(none)), r = await scan(ws, m, { only }); await m.close();
    assert.equal(r.src('usa-contracts').status, 'ok', r.out); assert.equal(type(r), 'office');
    m = await mock(); r = await scan(ws, m, { only, now: later }); await m.close(); assert.equal(asks(m), 0); assert.equal(type(r), 'office');
    await heals(ws, '2026-12-24T12:00:00Z');
    m = await mock(fail(none)); r = await scan(ws, m, { only, now: '2027-01-25T12:00:00Z' }); await m.close(); assert.ok(asks(m) > 0); assert.equal(type(r), 'contractor');
  });
  test('a match is asked once in 30 days and survives --rescore', async () => {
    const ws = workspace(); let m = await mock(); await scan(ws, m, { only }); await m.close();
    m = await mock(); const r = await scan(ws, m, { only, now: later }); await m.close(); assert.equal(asks(m), 0); assert.equal(type(r), 'contractor');
    await run(ws, 'collect.mjs', ['--rescore', '--without', Object.keys(HOST).filter((k) => !only.includes(k)).join(',')]); assert.equal(json(ws, 'data/leads.json').leads.find((l) => /Cindervale/.test(l.title)).f.segment, 'contractor');
  });
  test('an employer known only from a Maryland notice is kept in its own file', async () => {
    const md = MD.replace('541519', '').replace('Halloway Creek Cloud, Inc.', 'Halloway Creek, Inc.');
    const ws = workspace(), m = await mock((h, n, u) => (h === HOST['warn-md'] && !u.pathname.includes('2025') ? { text: md, latin: true } : isR(u) ? { body: { results: [{ name: 'HALLOWAY CREEK INC', amount: 7e6 }, ...RECIPIENTS] } } : null));
    const r = await scan(ws, m, { only: ['warn-dc', 'warn-md', 'usa-contracts'] }); await m.close();
    assert.equal(r.lead(/Halloway/).f.segment, 'contractor', r.out); assert.ok(!/halloway/i.test(r.out));
    assert.match(readFileSync(join(ws, '.cache/fed-recipients.md.json'), 'utf8'), /halloway/i); assert.match(readFileSync(join(ws, '.cache/fed-recipients.json'), 'utf8'), /cindervale/i);
    for (const f of files(join(ws, '.cache')).filter((x) => !/fed-recipients\.md\.json|leads\.raw\.md\.json|last-good.warn-md\.json/.test(x))) assert.ok(!/halloway/i.test(readFileSync(f, 'utf8')), f);
    await run(ws, 'collect.mjs', ['--rescore', '--without', 'warn-md']); assert.ok(!/halloway/i.test(readFileSync(join(ws, 'data/leads.json'), 'utf8')));
    await run(ws, 'collect.mjs', ['--rescore']); assert.equal(json(ws, 'data/leads.json').leads.find((l) => /Halloway/.test(l.title)).f.segment, 'contractor');
  });
});

test('one source down leaves the others untouched', async () => {
  const ws = workspace(), m = await mock(on('lda', { status: 503 })), r = await scan(ws, m); await m.close();
  assert.equal(r.src('lda').status, 'down'); for (const k of Object.keys(HOST).filter((x) => x !== 'lda')) assert.equal(r.src(k).status, 'ok', k);
});
test('the saved history leaves out raw pulls and the dropped sample, and brings a fresh machine back to full', async () => {
  const ws = workspace(); let m = await mock(); await scan(ws, m); await m.close();
  mkdirSync(join(ws, '.cache/samples')); writeFileSync(join(ws, '.cache/samples/x.json'), '{}');
  assert.equal((await run(ws, 'state.mjs', ['pack'], { STATE_PASSWORD: PW })).code, 0);
  const ws2 = workspace(); mkdirSync(join(ws2, 'state')); writeFileSync(join(ws2, 'state/cache.enc'), readFileSync(join(ws, 'state/cache.enc')));
  assert.equal((await run(ws2, 'state.mjs', ['unpack'], { STATE_PASSWORD: PW })).code, 0);
  for (const f of ['leads.raw.json', 'leads.raw.md.json', 'dropped.json', 'samples']) assert.ok(!existsSync(join(ws2, '.cache', f)), f);
  m = await mock(() => ({ status: 503 })); const r = await scan(ws2, m); await m.close();
  assert.equal(r.code, 0, r.out); assert.ok(r.lead(/Vantmoor/) && r.lead(/Fernwhistle/) && r.lead(/Emberridge/));
});
test('text that reaches the page from the collector has no fixed years, prices or stale claims', () => {
  for (const f of ['scripts/source-info.mjs', 'scripts/rules.mjs', 'scripts/model.mjs']) {
    const code = readFileSync(join(ROOT, f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/\b20[2-3]\d\b/.test(code), `${f} has a fixed year`); assert.ok(!/\$\s?\d/.test(code), `${f} has a price`); assert.ok(!/\u2014/.test(code), `${f} has an em dash`); assert.ok(!/fit-?out|furniture/i.test(code), `${f} refers to a source that is not there`);
  }
});
