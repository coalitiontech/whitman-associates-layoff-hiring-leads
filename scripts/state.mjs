// Keep the collector's history between scheduled scans without committing anything readable.
//
//   node scripts/state.mjs unpack    state/cache.enc -> .cache/ and data/input/ (merges, never deletes)
//   node scripts/state.mjs pack      .cache/ and data/input/ -> state/cache.enc
//
// Carries everything in .cache/ except API response caches (api-*/, rebuilt on demand) and
// the raw pulls and the dropped-record sample (rebuilt every scan): feed archives (a feed that only shows the last day has no other history),
// cached detail lookups (each cost an API call), each source's last good pull (the fallback
// when an API is down or rate limited), the health record, and files in data/input/.
// Private people and the contacts of records that are not leads are taken out first (scrub.mjs).
// Encrypted with STATE_PASSWORD, never SITE_PASSWORD, so the page's password cannot open it: AES-256-GCM, key from PBKDF2-SHA256, 310,000 rounds.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { webcrypto as crypto } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { leadIndex, scrub } from './scrub.mjs';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const FILE = 'state/cache.enc';
const ITER = 310000;
const mode = process.argv[2];
const password = process.env.STATE_PASSWORD;
if (!['pack', 'unpack'].includes(mode)) { console.error('usage: node scripts/state.mjs pack|unpack'); process.exit(1); }
if (!password) { console.log('::error::STATE_PASSWORD is not set. The history has its own password, separate from SITE_PASSWORD.'); process.exit(1); }
if (password === process.env.SITE_PASSWORD) { console.log('::error::STATE_PASSWORD must differ from SITE_PASSWORD.'); process.exit(1); }
if (mode === 'pack' && password.length < 16) { console.log('::error::STATE_PASSWORD is shorter than 16 characters. The encrypted file is public, so it needs a long one.'); process.exit(1); }

async function walk(dir, skip) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = `${dir}/${e.name}`;
    if (skip(p, e)) continue;
    if (e.isDirectory()) out.push(...(await walk(p, skip))); else out.push(p);
  }
  return out;
}
async function key(salt, use) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}
const when = (b) => { try { const j = JSON.parse(b); return j.at || (j.runs && j.runs[0] && j.runs[0].at) || ''; } catch { return ''; } };

if (mode === 'pack') {
  // Without this scan's leads there is no telling whose contacts to keep, and the collector has
  // crashed: leave the saved history as it was.
  let leads; try { leads = JSON.parse(await readFile('data/leads.json', 'utf8')).leads; } catch { console.log('::error::state: data/leads.json is missing, so the scan did not finish. The saved history was left as it was.'); process.exit(1); }
  const on = leadIndex(leads);
  const paths = [
    ...(await walk('.cache', (p, e) => (e.isDirectory() && /[\\/](api-|samples$)/.test(p)) || /leads\.raw(\.md)?\.json$|dropped\.json$/.test(p))),
    ...(await walk('data/input', () => false)),
  ];
  const files = {};
  for (const p of paths) files[p] = (/\.json$/.test(p) && p.startsWith('.cache/') ? Buffer.from(JSON.stringify(scrub(p, JSON.parse(await readFile(p, 'utf8')), on))) : await readFile(p)).toString('base64');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(salt, 'encrypt'), gzipSync(JSON.stringify(files))));
  await mkdir('state', { recursive: true });
  await writeFile(FILE, Buffer.concat([Buffer.from(salt), Buffer.from(iv), Buffer.from(c)]));
  console.log(`state: packed ${paths.length} files into ${FILE}`);
} else {
  let buf;
  try { buf = await readFile(FILE); } catch { console.log(`state: no ${FILE} yet, starting fresh`); process.exit(0); }
  let files;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(16, 28) }, await key(buf.subarray(0, 16), 'decrypt'), buf.subarray(28));
    files = JSON.parse(gunzipSync(Buffer.from(plain)));
  } catch {
    // Wrong password (it was changed) or a damaged file. Exit 3 so a scheduled job stops
    // instead of overwriting the saved history with an empty one.
    console.log(`::error::state: could not decrypt ${FILE}. If STATE_PASSWORD changed, unpack with the old password and pack with the new one.`);
    process.exit(3);
  }
  let wrote = 0, merged = 0;
  for (const [p, b64] of Object.entries(files)) {
    await mkdir(p.slice(0, p.lastIndexOf('/')), { recursive: true });
    const incoming = Buffer.from(b64, 'base64');
    const local = await readFile(p).catch(() => null);
    if (local && /archive[^/]*\.json$/.test(p)) {
      // Archives: union of both sides, so neither loses entries.
      await writeFile(p, JSON.stringify({ ...JSON.parse(incoming), ...JSON.parse(local) })); merged++;
    } else if (!local || (/health\.json$|last-good\//.test(p) && when(incoming) >= when(local))) {
      await writeFile(p, incoming); wrote++;
    }
  }
  console.log(`state: ${Object.keys(files).length} files in ${FILE}, ${wrote} restored, ${merged} merged`);
}
