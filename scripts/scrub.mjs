// What the saved history does not need later, removed before it is encrypted (state.mjs pack):
//   - private people named as lobbying clients, and what their registration says about them
//   - registrants that are one person: only the fact that they are is kept
//   - contact names and phones on records that did not become leads
// A record that becomes a lead later does so through a new filing, which brings its own contact.
import { orgKey, looksPersonal, samePerson } from './names.mjs';

// Which records the current leads rest on. `leads` is data/leads.json's list.
export function leadIndex(leads) {
  const on = { registrant: new Set(), cik: new Set(), uei: new Set(), org: new Set() };
  for (const l of leads) {
    for (const k of ['registrant', 'cik', 'uei']) if (l.f && l.f[k]) on[k].add(String(l.f[k]));
    const o = orgKey(l.title); if (o) on.org.add(o);
  }
  return { ...on, has: (r) => ['registrant', 'cik', 'uei'].some((k) => r.f && r.f[k] && on[k].has(String(r.f[k]))) || on.org.has(orgKey(r.title)) };
}
// scrub(path, value, index) returns the value to save. Only the files that can hold a person change.
export function scrub(path, v, on) {
  if (/lda-archive\.json$/.test(path)) return Object.fromEntries(Object.entries(v).map(([id, r]) => {
    const x = { ...r };
    if (looksPersonal(x.client)) { x.client = 'A private person'; x.clientAbout = ''; }
    // Whether the registrant is one person is settled while the contact name is still there.
    if (!on.registrant.has(String(x.rid))) { x.solo = x.solo ?? (!!x.contact && samePerson(x.name, x.contact)); x.contact = ''; x.phone = ''; }
    if (x.solo) Object.assign(x, { name: 'A private person', about: '', addr: '', contact: '', phone: '' });
    return [id, x];
  }));
  if (/sec-companies\.json$/.test(path)) return Object.fromEntries(Object.entries(v).map(([cik, c]) => [cik, on.cik.has(String(cik)) ? c : { ...c, phone: '' }]));
  if (/last-good\//.test(path) && v && Array.isArray(v.leads)) return { ...v, leads: v.leads.map((r) => (on.has(r) ? r : r.f && r.f.solo ? { ...r, title: 'A private person', address: '', contacts: [] } : { ...r, contacts: (r.contacts || []).map(({ name, phone, ...c }) => c).filter((c) => c.address || c.url) })) };
  return v;
}
