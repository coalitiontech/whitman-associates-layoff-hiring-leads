// The scheduled run around the sources: lookups that keep failing, pulls that stop part way, the
// agency's moved pages, the encrypted history, the build guard, the SEC contact and the git
// steps. Names are invented and git is a stand-in: no test makes a commit or a push.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { mock, workspace, scan, run, json, HOST, FORM_D, DC, PW, ROOT } from './mock-apis.mjs';
import { yearLinks } from '../scripts/adapters.mjs';
import { CLIENT, INFO, PAGES } from '../scripts/source-info.mjs';

const SITE = 'a-long-test-site-password', LONG = { status: 429, headers: { 'Retry-After': '78736' } };
const files = (d) => (existsSync(d) ? readdirSync(d, { recursive: true }).map((f) => join(d, f)).filter((f) => statSync(f).isFile()) : []);
const at = (i) => new Date(Date.parse('2026-12-16T12:00:00Z') + i * 12 * 36e5).toISOString();
const once = async (ws, route, o) => { const m = await mock(route), r = await scan(ws, m, o); await m.close(); return { ...r, m }; };

describe('a lookup that keeps failing asks for a person', { concurrency: 4 }, () => {
  const detail = (a) => (h, n, u) => (/\/awards\//.test(u.pathname) ? a : null), only = ['usa-contracts'];
  const forget = (ws, ...names) => { for (const n of names) rmSync(join(ws, `.cache/${n}.json`), { force: true }); };
  for (const [name, a] of [['refused', { status: 403 }], ['down', { status: 503 }], ['an error page', { text: '<html>Maintenance</html>' }]]) {
    test(`${name}: the fourth scan in a row exits 4 and says which lookup`, async () => {
      const ws = workspace(), codes = []; let r;
      for (let i = 0; i < 4; i++) { r = await once(ws, detail(a), { only, now: at(i) }); codes.push(r.code); assert.ok(r.lead(/Brindlewood/)); assert.equal(r.src('usa-contracts').status, 'partial'); }
      assert.deepEqual(codes, [0, 0, 0, 4], r.out);
      const s = r.src('usa-contracts'); assert.equal(s.label, 'Connected, lookups keep failing'); assert.match(s.detail, /put off in 4 scans in a row/); assert.equal(s.attention, true);
      r = await once(ws, null, { only, now: at(4) }); assert.equal(r.code, 0, r.out); assert.equal(r.src('usa-contracts').label, 'Connected'); assert.deepEqual(json(ws, '.cache/health.json').deferred, {});
    });
  }
  test('one good scan starts the count again', async () => {
    const ws = workspace(), codes = [];
    for (let i = 0; i < 3; i++) codes.push((await once(ws, detail({ status: 403 }), { only, now: at(i) })).code);
    codes.push((await once(ws, null, { only, now: at(3) })).code); forget(ws, 'awards');
    for (let i = 4; i < 8; i++) codes.push((await once(ws, detail({ status: 403 }), { only, now: at(i) })).code);
    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0, 0, 4]);
  });
  test('waiting out a long limit counts as put off', async () => {
    const ws = workspace(), codes = []; let r;
    for (let i = 0; i < 4; i++) { r = await once(ws, detail({ status: 429, headers: { 'Retry-After': '400000' } }), { only, now: at(i) }); codes.push(r.code); }
    assert.deepEqual(codes, [0, 0, 0, 4], r.out);
  });
  test('the IRS file is counted the same way', async () => {
    const ws = workspace(), codes = []; let r;
    for (let i = 0; i < 4; i++) { r = await once(ws, (h) => (h === 'www.irs.gov' ? { status: 403 } : null), { only: ['dc-cofo', 'usa-contracts'], now: at(i) }); codes.push(r.code); }
    assert.deepEqual(codes, [0, 0, 0, 4], r.out); assert.match(JSON.stringify(r.data.meta.health), /4 scans in a row/);
  });
});

describe('Form D is all or nothing', { concurrency: 6 }, () => {
  const only = ['sec-formd'], q = (u) => (u.hostname === 'efts.sec.gov' ? u.searchParams.get('q') : null), lg = (ws) => readFileSync(join(ws, '.cache/last-good/sec-formd.json'), 'utf8');
  // The five industry searches are the ones with words in them; each is found by its place in the order asked.
  for (let k = 0; k < 5; k++) {
    for (const [how, a, status] of [['over its limit', LONG, 'capped'], ['down', { status: 503 }, 'down'], ['refused', { status: 403 }, 'auth'], ['cut off', { reset: true }, 'down'], ['an error page', { text: '<html>Busy</html>' }, 'down'], ['the wrong shape', { body: { error: 'x' } }, 'down']]) {
      test(`industry search ${k + 1} ${how}: the last good pull is shown and kept`, async () => {
        const ws = workspace(); let r = await once(ws, null, { only }); const before = lg(ws), titles = r.data.leads.map((l) => l.title); assert.ok(titles.length);
        const words = [...new Set(r.m.urls.map((x) => q(x.url)).filter(Boolean))]; assert.equal(words.length, 5);
        r = await once(ws, (h, n, u) => (q(u) === words[k] ? a : null), { only, now: at(1) });
        assert.equal(r.src('sec-formd').status, status, r.out); assert.deepEqual(r.data.leads.map((l) => l.title), titles); assert.equal(lg(ws), before);
      });
    }
  }
  test('with no earlier pull, nothing unscreened gets through', async () => {
    const ws = workspace(), r = await once(ws, (h, n, u) => (q(u) ? { status: 503 } : null), { only });
    assert.equal(r.code, 2, r.out); assert.ok(!r.data || !r.data.leads.length); assert.ok(!existsSync(join(ws, '.cache/last-good/sec-formd.json')));
  });
  const many = Array.from({ length: 100 }, (_, i) => ({ _source: { ...FORM_D[4]._source, adsh: `x${i}`, ciks: [String(i)] } })), hits = (h, total) => ({ body: { hits: { total: { value: total }, hits: h } } });
  test('an industry search that finds nothing among many filings is a failed search', async () => {
    const r = await once(workspace(), (h, n, u) => (h !== 'efts.sec.gov' ? null : q(u) ? hits([], 0) : hits(many, 100)), { only: ['warn-dc', 'sec-formd'] });
    assert.equal(r.src('sec-formd').status, 'down'); assert.match(r.src('sec-formd').detail, /industry searches/);
  });
  test('a search that stops before its last page is not a full pull', async () => {
    const r = await once(workspace(), (h, n, u) => (h === 'efts.sec.gov' && !q(u) ? hits(+(u.searchParams.get('from') || 0) ? [] : many, 150) : null), { only: ['warn-dc', 'sec-formd'] });
    assert.equal(r.src('sec-formd').status, 'down'); assert.match(r.src('sec-formd').detail, /last page/);
  });
  test('a pull with company lookups cut off is shown but never replaces a complete one', async () => {
    const ws = workspace(); await once(ws, null, { only }); const before = lg(ws); rmSync(join(ws, '.cache/sec-companies.json'));
    let r = await once(ws, (h) => (h === 'data.sec.gov' ? { status: 503 } : null), { only, now: at(1) }); assert.equal(r.src('sec-formd').status, 'partial', r.out); assert.equal(lg(ws), before);
    r = await once(ws, null, { only, now: at(2) }); assert.equal(r.src('sec-formd').status, 'ok'); assert.notEqual(lg(ws), before);
  });
});

describe('DC WARN pages are found from the links', { concurrency: 6 }, () => {
  const only = ['warn-dc'], page = (u, end) => u.hostname === HOST['warn-dc'] && u.pathname.endsWith(end), link = (y, href) => `<a class="x" href="${href}" title="t">Industry Closings and Layoffs <b>WARN</b> Notifications ${y}</a>`;
  test('a year linked at an unusual address is read there, and leads link to it', async () => {
    const r = await once(workspace(), (h, n, u) => (page(u, 'notifications') ? { text: `<html>${link(2026, '/node/99')}</html>` } : page(u, '/node/99') ? { text: DC } : page(u, '-2026') ? { status: 404 } : null), { only });
    assert.equal(r.src('warn-dc').status, 'ok', r.out); assert.ok(r.data.leads.some((l) => l.links[0].url === 'https://does.dc.gov/node/99'));
  });
  test('last year is found from the link on this year\'s page', async () => {
    const r = await once(workspace(), (h, n, u) => (page(u, '-2026') ? { text: `${DC}${link(2025, 'https://does.dc.gov/node/77')}` } : null), { only }), asked = r.m.urls.map((x) => x.url.pathname);
    assert.ok(asked.includes('/node/77') && !asked.some((p) => p.endsWith('-2025')), asked.join()); assert.equal(asked[0], new URL(PAGES.dcIndex).pathname);
  });
  test('an index page that is missing, or years behind, does not lose this year', async () => {
    const a = await once(workspace(), (h, n, u) => (page(u, 'notifications') ? { status: 404 } : null), { only }), b = await once(workspace(), null, { only });
    assert.ok(a.data.leads.length); assert.equal(a.data.leads.length, b.data.leads.length); assert.equal(a.src('warn-dc').status, 'ok');
  });
  test('this year\'s page missing is normal until January 21, then a person is asked', async () => {
    const gone = (h, n, u) => (page(u, '-2027') ? { status: 404 } : null);
    let r = await once(workspace(), gone, { only, now: '2027-02-27T12:00:00Z' }); assert.equal(r.code, 0, r.out); assert.equal(r.src('warn-dc').status, 'delayed');
    r = await once(workspace(), gone, { only, now: '2027-03-02T12:00:00Z' }); assert.equal(r.code, 4, r.out); assert.match(r.src('warn-dc').detail, /still missing/);
  });
  test('only links to the agency\'s own pages count', () => {
    assert.deepEqual(yearLinks(`${link(2026, 'https://elsewhere.example/x')}${link(2025, 'http://does.dc.gov/x')}<a href="/jobs">Jobs 2024</a>${link(2023, '/a?b=1&amp;c=2')}`), { 2023: 'https://does.dc.gov/a?b=1&c=2' }); assert.deepEqual(yearLinks(null), {});
  });
  test('the page links the index, and names no hour for the scans', () => {
    assert.equal(INFO.find((s) => s.key === 'warn-dc').url, PAGES.dcIndex); assert.match(CLIENT.schedule, /twice a day, morning and evening Eastern/); assert.doesNotMatch(CLIENT.schedule, /\d/);
  });
});

describe('the saved history', { concurrency: 4 }, () => {
  const filled = async () => { const ws = workspace(); await once(ws, null); return ws; };
  const unpacked = async (ws, env) => { const b = workspace(); mkdirSync(join(b, 'state'), { recursive: true }); writeFileSync(join(b, 'state/cache.enc'), readFileSync(join(ws, 'state/cache.enc'))); return { b, r: await run(b, 'state.mjs', ['unpack'], env) }; };
  test('has its own password, and the page\'s password does not open it', async () => {
    const ws = await filled(); let r = await run(ws, 'state.mjs', ['pack'], { SITE_PASSWORD: SITE }); assert.equal(r.code, 1); assert.match(r.out, /STATE_PASSWORD is not set/);
    r = await run(ws, 'state.mjs', ['pack'], { SITE_PASSWORD: SITE, STATE_PASSWORD: SITE }); assert.equal(r.code, 1); assert.match(r.out, /must differ/);
    r = await run(ws, 'state.mjs', ['pack'], { STATE_PASSWORD: 'short' }); assert.equal(r.code, 1); assert.ok(!existsSync(join(ws, 'state/cache.enc')));
    r = await run(ws, 'state.mjs', ['pack'], { SITE_PASSWORD: SITE, STATE_PASSWORD: PW }); assert.equal(r.code, 0, r.out);
    assert.equal((await unpacked(ws, { STATE_PASSWORD: SITE })).r.code, 3); assert.equal((await unpacked(ws, { SITE_PASSWORD: PW })).r.code, 1); assert.equal((await unpacked(ws, { STATE_PASSWORD: PW })).r.code, 0);
  });
  test('leaves out private people and the contacts of records that are not leads', async () => {
    const ws = await filled(), file = join(ws, '.cache/lda-archive.json'), arc = JSON.parse(readFileSync(file, 'utf8')), data = json(ws, 'data/leads.json'), regs = new Set(data.leads.map((l) => String(l.f.registrant || '')));
    const keys = Object.keys(arc), lead = keys.find((k) => regs.has(String(arc[k].rid))), other = keys.find((k) => !regs.has(String(arc[k].rid))); assert.ok(lead && other);
    const who = arc[lead].contact; Object.assign(arc[lead], { client: 'JAMES WEXLEY', clientAbout: 'A retired teacher' }); Object.assign(arc[other], { contact: 'Nell Quarrington', phone: '202-555-0177' }); writeFileSync(file, JSON.stringify(arc));
    const r = await run(ws, 'state.mjs', ['pack'], { STATE_PASSWORD: PW }); assert.equal(r.code, 0, r.out); const { b } = await unpacked(ws, { STATE_PASSWORD: PW });
    const all = files(join(b, '.cache')).map((f) => readFileSync(f, 'utf8')).join('\n'), kept = json(b, '.cache/lda-archive.json');
    assert.doesNotMatch(all, /wexley|retired teacher|quarrington|555-0177/i); assert.equal(kept[lead].contact, who, 'a lead keeps its contact'); assert.ok(kept[other], 'the filing stays, to count from');
    for (const f of files(join(b, '.cache/last-good'))) for (const x of JSON.parse(readFileSync(f, 'utf8')).leads) {
      if (!data.leads.some((l) => l.title === x.title || (x.f.registrant && String(l.f.registrant) === String(x.f.registrant)) || (x.f.cik && l.f.cik === x.f.cik) || (x.f.uei && l.f.uei === x.f.uei)) && x.contacts.some((c) => c.name || c.phone)) assert.fail(`${f} keeps a contact for a record that is not a lead`);
    }
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(arc), 'saving does not change the working copy');
    // The scan after finds the same leads with the same scores and contacts.
    const view = (x) => x.data.leads.map((l) => [l.id, l.score, l.contacts.length]); assert.deepEqual(view(await once(b, null, { now: at(1) })), view(await once(ws, null, { now: at(1) })));
  });
  test('a scan that crashed saves nothing', async () => {
    const ws = await filled(); rmSync(join(ws, 'data/leads.json')); const r = await run(ws, 'state.mjs', ['pack'], { STATE_PASSWORD: PW }); assert.equal(r.code, 1); assert.ok(!existsSync(join(ws, 'state/cache.enc')));
  });
});

// A stand-in for git: writes down each call and answers with the exit codes in plan.json.
const GIT = `import { readFileSync, appendFileSync, existsSync } from 'node:fs';
const [cmd, ...a] = process.argv.slice(2), plan = JSON.parse(readFileSync('plan.json', 'utf8')), n = existsSync('calls.txt') ? readFileSync('calls.txt', 'utf8').split('\\n').filter((l) => l.startsWith(cmd + ' ')).length : 0;
appendFileSync('calls.txt', [cmd, ...a].join(' ') + '\\n'); console.error('GIT-NOISE'); if (cmd === 'mktree') appendFileSync('calls.txt', 'stdin ' + readFileSync(0, 'utf8'));
const c = [].concat(plan[cmd] ?? 0), code = c[Math.min(n, c.length - 1)];
if (!code && ['hash-object', 'mktree', 'commit-tree'].includes(cmd)) console.log(cmd + '-id');
if (!code && cmd === 'cat-file') process.stdout.write(Buffer.from([0, 255, 10, 13, 10]));
process.exitCode = code;`;
const step = async (name, plan = {}, env = {}, setup = () => {}) => {
  const ws = workspace(); writeFileSync(join(ws, 'git.mjs'), GIT); writeFileSync(join(ws, 'plan.json'), JSON.stringify(plan)); setup(ws);
  const r = await run(ws, 'publish.mjs', [name], { PUBLISH_GIT: join(ws, 'git.mjs'), PUBLISH_WAIT_MS: '1', GITHUB_REF_NAME: 'trunk', ...env }); assert.doesNotMatch(r.out, /GIT-NOISE/, 'git\'s own output stays out of the log');
  return { ...r, ws, calls: existsSync(join(ws, 'calls.txt')) ? readFileSync(join(ws, 'calls.txt'), 'utf8').trim().split('\n') : [] };
};
describe('the git steps', { concurrency: 6 }, () => {
  const packed = (ws) => { mkdirSync(join(ws, 'state'), { recursive: true }); writeFileSync(join(ws, 'state/cache.enc'), 'x'); }, built = (ws) => { mkdirSync(join(ws, 'docs'), { recursive: true }); for (const f of ['index.html', 'logo.png', 'robots.txt', '.nojekyll', 'stray.html']) writeFileSync(join(ws, 'docs', f), 'x'); };
  test('secrets: either one missing, short or shared stops the job with a clear message', async () => {
    const check = (a, b) => step('check-secrets', {}, { ...(a ? { SITE_PASSWORD: a } : {}), ...(b ? { STATE_PASSWORD: b } : {}) }); assert.equal((await check(SITE, PW)).code, 0);
    for (const [a, b, re] of [['', PW, /Add the SITE_PASSWORD repository secret/], [SITE, '', /Add the STATE_PASSWORD repository secret/], ['', '', /SITE_PASSWORD and STATE_PASSWORD/], ['tiny-pw', PW, /shorter than 16/], [SITE, SITE, /must differ/]]) {
      const r = await check(a, b); assert.equal(r.code, 1); assert.match(r.out, re); assert.ok(![a, b].some((v) => v && r.out.includes(v)), 'a password reached the log');
    }
  });
  test('restore: the branch is copied byte for byte', async () => { const r = await step('restore-history'); assert.equal(r.code, 0, r.out); assert.deepEqual([...readFileSync(join(r.ws, 'state/cache.enc'))], [0, 255, 10, 13, 10]); });
  test('restore: no branch is the first run', async () => { const r = await step('restore-history', { 'ls-remote': 2 }); assert.equal(r.code, 0, r.out); assert.match(r.out, /starting fresh/); assert.ok(!existsSync(join(r.ws, 'state/cache.enc'))); assert.equal(r.calls.length, 1); });
  test('restore: an unreachable or damaged branch stops the job, and a short failure is retried', async () => {
    for (const plan of [{ 'ls-remote': 128 }, { fetch: 1 }, { 'cat-file': 128 }]) { const r = await step('restore-history', plan); assert.equal(r.code, 1); assert.match(r.out, /::error::/); }
    assert.equal((await step('restore-history', { 'ls-remote': [128, 0], fetch: [1, 0] })).code, 0);
  });
  test('save: one parentless commit with one file, forced onto the state branch only', async () => {
    const r = await step('save-history', {}, {}, packed); assert.equal(r.code, 0, r.out);
    assert.ok(r.calls.includes('stdin 100644 blob hash-object-id\tcache.enc')); assert.ok(r.calls.includes('commit-tree mktree-id -m Collector history'), 'no -p: no parent');
    assert.deepEqual(r.calls.filter((c) => c.startsWith('push')), ['push -q --force origin commit-tree-id:refs/heads/state']); assert.ok(!r.calls.some((c) => /^(add|commit) /.test(c)));
  });
  test('save: a failed push is retried, then reported; nothing to save is an error', async () => {
    assert.equal((await step('save-history', { push: [1, 1, 0] }, {}, packed)).code, 0); const r = await step('save-history', { push: 1 }, {}, packed); assert.equal(r.code, 1); assert.match(r.out, /copy from the scan before is still in place/); assert.equal(r.calls.filter((c) => c.startsWith('push')).length, 3);
    const none = await step('save-history'); assert.equal(none.code, 1); assert.equal(none.calls.length, 0);
  });
  test('page: the published files and nothing else, pushed without force to the branch the job runs on', async () => {
    const r = await step('page', {}, {}, built); assert.equal(r.code, 0, r.out); assert.ok(r.calls.includes('add -- docs/index.html docs/robots.txt docs/.nojekyll docs/logo.png'), r.calls.join('\n')); assert.deepEqual(r.calls.filter((c) => c.startsWith('push')), ['push -q origin HEAD:refs/heads/trunk']);
    const bad = await step('page', { push: 1 }, {}, built); assert.equal(bad.code, 1); assert.doesNotMatch(bad.out, /page: pushed/); assert.equal((await step('page', { pull: [1, 0] }, {}, built)).code, 0);
  });
  test('report: "page refreshed" only after the push went through', async () => {
    for (const [args, code, refreshed, re] of [[['0', 'success', 'success'], 0, true, /finished/], [['4', 'success', 'success'], 1, true, /needs attention/], [['0', 'success', 'failure'], 1, false, /could not be pushed/], [['4', 'success', 'failure'], 1, false, /could not be pushed/], [['0', 'failure', 'skipped'], 1, false, /did not pass its check/],
      [['2', 'skipped', 'skipped'], 1, false, /Nothing to publish/], [['1', 'skipped', 'skipped'], 1, false, /crashed/], [['', '', ''], 1, false, /before collecting/], [['0', 'success', 'success', 'failure'], 1, true, /history was not saved/]]) {
      const [COLLECT_CODE, BUILD, PUSH, HISTORY = 'success'] = args, r = await step('report', {}, { COLLECT_CODE, BUILD, PUSH, HISTORY }); assert.equal(r.code, code, args.join()); assert.equal(/page refreshed/i.test(r.out), refreshed, args.join()); assert.match(r.out, re);
    }
  });
  test('the workflow names no branch, keeps the history off it, and gives each step only its own secrets', () => {
    const code = readFileSync(join(ROOT, '.github/workflows/refresh.yml'), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n'), part = (n) => code.split('- name: ').find((x) => x.startsWith(n));
    assert.doesNotMatch(code, /\bmain\b|\bmaster\b|git (add|commit|push)/); assert.doesNotMatch(code, /page refreshed/i); assert.match(readFileSync(join(ROOT, '.gitignore'), 'utf8'), /^state\/\r?$/m);
    for (const [n, yes, no] of [['Collect', /LEADGEN_SEC_UA/, /_PASSWORD/], ['Save history', /STATE_PASSWORD/, /SITE_PASSWORD/], ['Build', /SITE_PASSWORD/, /STATE_PASSWORD/], ['Tests', /npm test/, /secrets\./]]) { assert.match(part(n), yes, n); assert.doesNotMatch(part(n), no, n); }
    assert.match(part('Save history'), /continue-on-error: true/); assert.match(part('Push page'), /steps\.build\.outcome == 'success'/);
  });
});

test('the build refuses a short password, and a test build never passes the check', async () => {
  const ws = workspace(); await once(ws, null); let r = await run(ws, 'build.mjs', [], { SITE_PASSWORD: 'fifteen-letters' }); assert.equal(r.code, 1); assert.match(r.out, /shorter than 16/); assert.ok(!existsSync(join(ws, 'docs/index.html')));
  const build = (pw, ...a) => run(ws, 'build.mjs', a, { SITE_PASSWORD: pw }), check = (pw) => run(ws, 'verify-page.mjs', ['--min', '1'], { SITE_PASSWORD: pw });
  assert.equal((await build('short', '--test-password')).code, 0); r = await check('short'); assert.equal(r.code, 1); assert.match(r.out, /--test-password/);
  assert.equal((await build(SITE, '--test-password')).code, 0); assert.equal((await check(SITE)).code, 1, 'a long password does not clear the mark');
  assert.equal((await build('sixteen-letters!')).code, 0); r = await check('sixteen-letters!'); assert.equal(r.code, 0, r.out);
});

test('the optional SEC contact reaches SEC hosts only, and no file or log', async () => {
  const UA = 'Invented Desk desk@contact.example', ws = workspace(), r = await once(ws, (h, n) => (h === 'data.sec.gov' && n === 1 ? { status: 503 } : null), { env: { LEADGEN_SEC_UA: UA } }); assert.equal(r.code, 0, r.out);
  for (const { url, headers } of r.m.urls) assert.equal(headers['user-agent'] === UA, /\.sec\.gov$/.test(url.hostname), url.hostname); assert.ok(['data.sec.gov', 'efts.sec.gov'].every((h) => r.m.urls.some((x) => x.url.hostname === h)));
  await run(ws, 'build.mjs', ['--preview']); assert.ok(!r.out.includes('contact.example')); for (const f of [...files(join(ws, '.cache')), ...files(join(ws, 'data'))]) assert.ok(!readFileSync(f, 'utf8').includes('contact.example'), f);
  for (const v of ['', '   ']) { const e = await once(workspace(), null, { only: ['sec-formd'], env: { LEADGEN_SEC_UA: v } }); assert.equal(e.src('sec-formd').status, 'ok'); for (const x of e.m.urls) assert.match(x.headers['user-agent'], /^public-records-collector\//); }
  for (const f of ['web/config.js', 'web/core.js', 'web/view.js', 'web/app.html', 'web/gate.html', 'scripts/source-info.mjs']) if (existsSync(join(ROOT, f))) assert.ok(!/SEC_UA/.test(readFileSync(join(ROOT, f), 'utf8')), f);
});
test('a redirect cannot carry the SEC contact to another host', async () => {
  const r = await once(workspace(), (h) => (h === 'efts.sec.gov' ? { status: 302, headers: { Location: '/elsewhere.example/x' } } : null), { only: ['warn-dc', 'sec-formd'], env: { LEADGEN_SEC_UA: 'Invented Desk desk@contact.example' } });
  assert.equal(r.src('sec-formd').status, 'down'); assert.ok(!r.m.urls.some((x) => x.url.hostname === 'elsewhere.example'));
});
test('tracked files do not point at the unpublished notes', () => {
  for (const f of [...['scripts', 'web', 'sources', '.github'].flatMap((d) => files(join(ROOT, d))), join(ROOT, 'README.md'), join(ROOT, 'package.json')]) if (!/\.(png|woff2?)$/.test(f)) assert.ok(!/LEAD-MODEL|\bbrief\.md/.test(readFileSync(f, 'utf8')), f);
});
