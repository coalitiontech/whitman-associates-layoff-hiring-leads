// The git side of the scheduled job. The workflow calls one step at a time:
//
//   node scripts/publish.mjs check-secrets     stop early when a secret is missing or unsafe
//   node scripts/publish.mjs restore-history   `state` branch -> state/cache.enc
//   node scripts/publish.mjs save-history      state/cache.enc -> `state` branch
//   node scripts/publish.mjs page              commit docs/ and push it to the branch the job runs on
//   node scripts/publish.mjs report            say what happened, and fail the run when a person should look
//
// The history lives on its own branch, `state`, which holds one commit with one encrypted file
// and shares nothing with the main branch. Each scan replaces that commit, so the repository
// does not grow. Logs of a public repository are public: statuses only, never git's own output.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const FILE = 'state/cache.enc', BRANCH = 'state', TRACK = `refs/remotes/origin/${BRANCH}`, WAIT = +(process.env.PUBLISH_WAIT_MS || 10000);
const ID = { GIT_AUTHOR_NAME: 'github-actions[bot]', GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com' };
Object.assign(ID, { GIT_COMMITTER_NAME: ID.GIT_AUTHOR_NAME, GIT_COMMITTER_EMAIL: ID.GIT_AUTHOR_EMAIL });
// PUBLISH_GIT: a script that stands in for git. Tests only.
const STAND_IN = process.env.PUBLISH_GIT;
const git = (args, input) => { const r = spawnSync(STAND_IN ? process.execPath : 'git', STAND_IN ? [STAND_IN, ...args] : args, { input, env: { ...process.env, ...ID, GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 512 * 1024 * 1024 }); return { code: r.status ?? 1, out: r.stdout || Buffer.alloc(0) }; };
const must = (args, input) => { const r = git(args, input); if (r.code) stop(`git ${args[0]} failed (exit ${r.code})`); return r.out.toString().trim(); };
const stop = (m) => { console.log(`::error::${m}`); process.exit(1); };
const pause = (i) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAIT * i);
const tries = (fn) => { for (let i = 1; i <= 3; i++) { if (fn()) return true; if (i < 3) pause(i); } return false; };

const STEPS = {
  'check-secrets'() {
    const { SITE_PASSWORD: site, STATE_PASSWORD: state } = process.env, missing = [['SITE_PASSWORD', site], ['STATE_PASSWORD', state]].filter(([, v]) => !v).map(([k]) => k), bad = [];
    if (missing.length) bad.push(`Add the ${missing.join(' and ')} repository secret${missing.length > 1 ? 's' : ''} (Settings, Secrets and variables, Actions). Nothing was collected or published.`);
    for (const [k, v] of [['SITE_PASSWORD', site], ['STATE_PASSWORD', state]]) if (v && v.length < 16) bad.push(`${k} is shorter than 16 characters.`);
    if (site && site === state) bad.push('STATE_PASSWORD must differ from SITE_PASSWORD: whoever can open the page must not be able to open the history.');
    if (bad.length) { for (const b of bad) console.log(`::error::${b}`); process.exit(1); }
    console.log('secrets: both present');
  },
  // "No such branch" is the first run. Any other failure must stop the job: carrying on would
  // start from nothing and then replace the saved history.
  'restore-history'() {
    let code; tries(() => { code = git(['ls-remote', '--exit-code', '--heads', 'origin', `refs/heads/${BRANCH}`]).code; return code === 0 || code === 2; });
    if (code === 2) return console.log(`history: no ${BRANCH} branch yet, starting fresh`);
    if (code !== 0) stop('The saved history could not be reached. Stopping, so that it is not replaced by an empty one.');
    if (!tries(() => git(['fetch', '-q', '--depth=1', 'origin', `+refs/heads/${BRANCH}:${TRACK}`]).code === 0)) stop('The saved history could not be downloaded. Stopping, so that it is not replaced by an empty one.');
    const f = git(['cat-file', 'blob', `${TRACK}:cache.enc`]);
    if (f.code || !f.out.length) stop(`The ${BRANCH} branch holds no cache.enc. Stopping, so that nothing is overwritten. Delete the branch to start fresh.`);
    mkdirSync('state', { recursive: true }); writeFileSync(FILE, f.out);
    console.log(`history: restored ${Math.round(f.out.length / 1024)} KB`);
  },
  'save-history'() {
    if (!existsSync(FILE)) stop('There is no packed history to save. The copy on the state branch was left as it was.');
    const blob = must(['hash-object', '-w', '--', FILE]), tree = must(['mktree'], `100644 blob ${blob}\tcache.enc\n`), commit = must(['commit-tree', tree, '-m', 'Collector history']);
    if (!tries(() => git(['push', '-q', '--force', 'origin', `${commit}:refs/heads/${BRANCH}`]).code === 0)) stop('The history could not be saved after 3 tries. The copy from the scan before is still in place.');
    console.log(`history: saved ${Math.round(readFileSync(FILE).length / 1024)} KB`);
  },
  page() {
    const branch = process.env.GITHUB_REF_NAME || must(['rev-parse', '--abbrev-ref', 'HEAD']);
    // By name, so nothing else can slip in.
    const files = ['docs/index.html', 'docs/robots.txt', 'docs/.nojekyll', 'docs/logo.svg', 'docs/logo.png'].filter(existsSync);
    if (!files.includes('docs/index.html')) stop('docs/index.html is missing: build the page first.');
    must(['add', '--', ...files]); must(['commit', '-q', '-m', `Refresh data ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`]);
    if (!tries(() => git(['pull', '-q', '--rebase', '--autostash', 'origin', branch]).code === 0 && git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`]).code === 0)) stop('The page could not be pushed after 3 tries; the live page was left as it was.');
    console.log('page: pushed');
  },
  // COLLECT_CODE is the collector's exit code; the others are the outcomes of the steps.
  report() {
    const { COLLECT_CODE: code = '', BUILD: build = '', PUSH: push = '', HISTORY: history = '' } = process.env, bad = [], done = push === 'success', left = 'the live page was left as it was.';
    if (!code) bad.push(`The job stopped before collecting; ${left}`);
    else if (code === '2') bad.push(`Nothing to publish this scan; ${left}`);
    else if (code !== '0' && code !== '4') bad.push(`The collector crashed (exit ${code}); ${left}`);
    else if (build !== 'success') bad.push(`The page was not built or did not pass its check; ${left}`);
    else if (!done) bad.push(`The page was built but could not be pushed; ${left}`);
    if (code === '4') bad.push('A source or a lookup needs attention. See the Source status table above or the Sources tab.');
    if (history === 'failure') bad.push('The history was not saved. The next scan starts from the copy before it.');
    if (done) console.log(`Scan finished; page refreshed.`);
    for (const b of bad) console.log(`::error::${b}`);
    process.exit(bad.length ? 1 : 0);
  },
};
const step = STEPS[process.argv[2]];
if (!step) { console.error(`usage: node scripts/publish.mjs ${Object.keys(STEPS).join('|')}`); process.exit(1); }
step();
