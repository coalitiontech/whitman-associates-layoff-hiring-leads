// Build sources/zip-centroids.json from the Census ZCTA gazetteer, and check the ZIP lists in
// scripts/area.mjs against it. Run by hand when Census publishes a new file; the collector
// only reads the saved JSON, which is committed with the code.
//
//   node scripts/fetch-zips.mjs [--year 2025]
import { writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { arg, UA } from './lib.mjs';
import { ZIPS, PLACES, zipKey, miles } from './area.mjs';

let text = '', url = '';
for (const y of [].concat(arg('--year', []) || [], 2025, 2024)) {
  url = `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${y}_Gazetteer/${y}_Gaz_zcta_national.zip`;
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) { console.log(`${y}: HTTP ${r.status}`); continue; }
  const b = Buffer.from(await r.arrayBuffer());
  // One-file ZIP: read the size and offset from the central directory.
  const c = b.indexOf(Buffer.from('PK\x01\x02', 'latin1')); const size = b.readUInt32LE(c + 20), at = b.readUInt32LE(c + 42);
  const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
  text = inflateRawSync(b.subarray(start, start + size)).toString('utf8'); break;
}
if (!text) throw new Error('no gazetteer file found');
const [head, ...lines] = text.split(/\r?\n/).filter(Boolean).map((l) => l.split(/[\t|]/).map((x) => x.trim()));
const col = (n) => head.indexOf(n); const all = {};
for (const l of lines) all[l[col('GEOID')]] = [+(+l[col('INTPTLAT')]).toFixed(5), +(+l[col('INTPTLONG')]).toFixed(5)];
// Keep the area's own ZIPs and nothing else: the map shows leads in the area only.
const zips = Object.fromEntries(Object.entries(all).filter(([z]) => zipKey(z)).sort());
await writeFile(new URL('../sources/zip-centroids.json', import.meta.url), JSON.stringify({ source: 'US Census Bureau, ZCTA gazetteer', url, zips }).replace(/(\],)/g, '$1\n') + '\n');
console.log(`${url}\n${Object.keys(all).length} ZCTAs nationwide, ${Object.keys(zips).length} kept for the area`);

// Check the lists. A ZIP with no ZCTA is a post office box or single-organization ZIP, or is
// not real: Census draws areas only for ZIPs with street addresses.
for (const k of Object.keys(ZIPS)) {
  const have = ZIPS[k].filter((z) => all[z]); const none = ZIPS[k].filter((z) => !all[z]);
  const mid = (i) => { const v = have.map((z) => all[z][i]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const c = { lat: mid(0), lon: mid(1) };
  const far = have.map((z) => [z, miles(c, { lat: all[z][0], lon: all[z][1] })]).sort((a, b) => b[1] - a[1]).slice(0, 4);
  console.log(`${PLACES[k]}: ${ZIPS[k].length} listed, ${have.length} in the gazetteer, ${none.length} not (${k === 'arl' || k === 'alx' ? none.length + ' of a range' : none.join(' ')}). Farthest from the middle: ${far.map(([z, d]) => `${z} ${d.toFixed(0)} mi`).join(', ')}`);
}
// Gazetteer ZIPs on no list whose nearest three listed neighbours belong to the area and sit close by.
const listed = Object.entries(all).filter(([z]) => zipKey(z));
for (const [z, p] of Object.entries(all)) {
  if (zipKey(z) || !/^(20|22)/.test(z)) continue;
  const near = listed.map(([y, q]) => [y, miles({ lat: p[0], lon: p[1] }, { lat: q[0], lon: q[1] })]).sort((a, b) => a[1] - b[1]).slice(0, 3);
  if (near[2][1] < 7) console.log(`not listed but nearby: ${z} at ${p.join(', ')}; nearest ${near.map(([y, d]) => `${y} (${zipKey(y)}) ${d.toFixed(1)}`).join(', ')}`);
}
