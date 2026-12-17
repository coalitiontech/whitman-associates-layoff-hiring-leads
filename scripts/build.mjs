// Build docs/: inline CSS, data and scripts into one page, then encrypt it with
// SITE_PASSWORD (AES-256-GCM, key from PBKDF2-SHA256, 310,000 rounds).
//
//   SITE_PASSWORD='...' node scripts/build.mjs     encrypted docs/index.html
//   node scripts/build.mjs --preview                plaintext data/preview.html only (never published)
//   node scripts/build.mjs --public                 unencrypted docs/index.html (only when the user asked for a public demo)
//   add --test-password to the first                 allows a short password; the page is marked and never passes verify-page.mjs
//   add --sample to any of these                    builds from data/sample-leads.json (meta.sample must be true)
import { readFile, writeFile, mkdir, copyFile, access } from 'node:fs/promises';
import { webcrypto as crypto } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');
const exists = (p) => access(new URL(p, root)).then(() => true, () => false);
const PREVIEW = process.argv.includes('--preview');
const PUBLIC = process.argv.includes('--public');
const password = process.env.SITE_PASSWORD;
if (!PREVIEW && !PUBLIC && !password) {
  console.error('SITE_PASSWORD is not set. Refusing to build an unprotected page. Use --preview for a local check.');
  process.exit(1);
}

// The encrypted page is public, so anyone can try passwords against it offline.
const TEST = process.argv.includes('--test-password');
if (!PREVIEW && !PUBLIC && !TEST && password.length < 16) { console.error('SITE_PASSWORD is shorter than 16 characters. Use a longer one, or --test-password for a local test build that cannot be published.'); process.exit(1); }

const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const SAMPLE = process.argv.includes('--sample');
if (SAMPLE && !(await exists('data/sample-leads.json'))) { console.error('--sample needs data/sample-leads.json. Write scripts/sample.mjs first (see SKILL.md step 7).'); process.exit(1); }
const data = JSON.parse(await read(SAMPLE ? 'data/sample-leads.json' : 'data/leads.json'));
if (SAMPLE && !(data.meta && data.meta.sample)) { console.error('data/sample-leads.json is not marked meta.sample = true; refusing.'); process.exit(1); }
// Whitman's services and roles, for the Services tab. The collector already puts them in the
// data with the number of leads each one matches; this fills them in for an older file.
if (!data.services) data.services = JSON.parse(await read('sources/services.json'));
// The client's logo: web/logo.svg if there is one, else web/logo.png (see references/design.md).
const LOGO = (await exists('web/logo.svg')) ? 'logo.svg' : 'logo.png';
let html = (await read('web/app.html')).split('logo.png').join(LOGO);
const parts = {
  '/*__CSS__*/': await read('web/app.css'),
  '/*__DATA__*/null': safe(JSON.stringify(data)),
  '/*__APP__*/': safe([await read('web/core.js'), await read('web/config.js'), await read('web/view.js')].join('\n;\n')),
};
for (const [k, v] of Object.entries(parts)) html = html.split(k).join(v);

await mkdir(new URL('data/', root), { recursive: true });
if (PREVIEW) {
  await writeFile(new URL('data/preview.html', root), html);
  if (await exists('web/' + LOGO)) await copyFile(new URL('web/' + LOGO, root), new URL('data/' + LOGO, root));
  console.log(`Wrote data/preview.html: ${data.leads.length} leads (plaintext, not for publishing)`);
  process.exit(0);
}

let page = html;
if (!PUBLIC) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ITER = 310000;
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gzipSync(Buffer.from(html, 'utf8'), { level: 9 })));
  const b64 = (u) => Buffer.from(u).toString('base64');
  page = (await read('web/gate.html')).replace('__PAYLOAD__', JSON.stringify({ s: b64(salt), i: b64(iv), n: ITER, c: b64(cipher) })) + (TEST ? '\n<!-- built with --test-password: not for publishing -->\n' : '');
}

const out = new URL('docs/', root);
await mkdir(out, { recursive: true });
await writeFile(new URL('index.html', out), page);
if (await exists('web/' + LOGO)) await copyFile(new URL('web/' + LOGO, root), new URL(LOGO, out));
await writeFile(new URL('robots.txt', out), 'User-agent: *\nDisallow: /\n');
await writeFile(new URL('.nojekyll', out), '');
console.log(`Built docs/index.html: ${data.leads.length} leads, ${(page.length / 1024).toFixed(0)} KB${PUBLIC ? ' (PUBLIC, not encrypted)' : ' encrypted'}`);
