// Run before the first push, and after editing notes, tests or settings files:
//
//   node scripts/leak-check.mjs [--allow sources/job-boards.json,...]
//
// Everything tracked in a public repository is public, not only the page. This looks for the
// name of every lead and contact in data/leads.json inside every file that git would publish
// (tracked, or new and not ignored), and for key, token or password values from .env.
// Exit 1 when it finds one. --allow skips files that must name an employer, such as a list of
// job boards. It prints names, so run it on your own machine, never in a public job log.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const i = process.argv.indexOf('--allow');
const ALLOW = new Set(i > 0 ? (process.argv[i + 1] || '').split(',') : []);
const fail = (m) => { console.error(m); process.exit(2); };

if (!existsSync('data/leads.json')) fail('data/leads.json is missing: run the collector first, so there are names to look for.');
const { leads, meta } = JSON.parse(readFileSync('data/leads.json', 'utf8'));
if (meta && meta.sample) fail('data/leads.json is sample data: check against a real pull.');

// "The Example Group, LLC (EG)" is looked for as "Example Group", which is how notes write it.
const short = (s) => String(s || '').replace(/\(.*?\)/g, '').replace(/[,\s]+(Inc|LLC|LLP|LP|Ltd|Corp|Corporation|Incorporated|Company|Co)\b\.?.*$/i, '').replace(/^The /i, '').trim();
// A role is not a name. Contacts named by role ("Office Manager", "The New Homeowner") repeat across leads.
const tally = {}; for (const l of leads) for (const c of l.contacts || []) if (c.name) tally[c.name] = (tally[c.name] || 0) + 1;
const people = Object.keys(tally).filter((n) => tally[n] < 3 && /^\p{Lu}\S* .*\p{Lu}/u.test(n) && !/manager|owner|office|resources|resident|contractor/i.test(n));
const names = [...new Set([...leads.map((l) => short(l.title)), ...people])].filter((n) => n.length > 5 && /[ \d&-]|.{9}/.test(n));
const secrets = existsSync('.env') ? readFileSync('.env', 'utf8').split(/\r?\n/).map((l) => /^\s*[A-Z][A-Z0-9_]*\s*=\s*["']?([^"'#\s]{8,})/.exec(l)).filter(Boolean).map((m) => m[1]) : [];

let files;
try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean); }
catch { fail('This needs git, to know which files are ignored. Run "git init" here first.'); }

let found = 0;
for (const f of files) {
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|enc)$/i.test(f) || !existsSync(f)) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, n) => {
    if (secrets.some((s) => line.includes(s))) { found++; console.log(`${f}:${n + 1}  a value from .env`); }
    if (!ALLOW.has(f)) for (const name of names) if (line.includes(name)) { found++; console.log(`${f}:${n + 1}  ${name}`); }
  });
}
console.log(`leak-check: ${files.length} files, ${names.length} names, ${found} found${ALLOW.size ? `, ${ALLOW.size} files allowed to name an employer` : ''}`);
process.exit(found ? 1 : 0);
