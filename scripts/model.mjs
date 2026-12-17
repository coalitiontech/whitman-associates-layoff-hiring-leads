// The lead model as code: which records are kept and how the
// records for one organization are combined. The scoring table, grades and service matching are
// in rules.mjs. Shared by collect.mjs (real records) and sample.mjs (invented ones), so both
// are treated the same way.
//
//   assemble(records, extras, ctx) -> { leads, dropped, samples, rank }
//     records  one per notice, filing, award, registration, certificate, permit or posting
//     extras   what the lookups found: { awards, dc, irs } (see lookups.mjs)
//     ctx      { asOf, sources }
import { orgKey, employerKey, tellingWord, fedKey, orgWords, streetKey, isGovernment, isStaffing, looksPersonal, segmentByName } from './names.mjs';
import { PLACES, centroid } from './area.mjs';
import { RULES, GRADES, GRADE_ACTION, GROUP_WHY, NEEDS, score, matchServices } from './rules.mjs';

const DAY = 864e5;
export const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY);
// The client's calendar day at a moment in time: a scan late in the UTC day is still "today" in Washington.
export const easternDay = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const fmtDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const fmtMoney = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(/\.0$/, '')} million` : `$${Math.round(n).toLocaleString('en-US')}`);
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const uniq = (a) => [...new Set(a.filter(Boolean))];
const newest = (a) => [...a].sort((x, y) => y.date.localeCompare(x.date));
const groupBy = (a, key) => { const m = new Map(); for (const x of a) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.values()]; };

export const KINDS = {
  warn: { family: 'layoff', type: 'WARN notice' },
  restructure: { family: 'layoff', type: 'Restructuring reported to the SEC' },
  funding: { family: 'hiring', type: 'New funding (Form D)' },
  contract: { family: 'hiring', type: 'Federal contract won' },
  lobby: { family: 'hiring', type: 'New lobbying clients' },
  office: { family: 'hiring', type: 'New office in DC' },
  jobs: { family: 'hiring', type: 'Open office job' },
};
export const FAMILIES = { layoff: 'Layoff Leads', hiring: 'Hiring Leads' };
export const SEGMENTS = {
  law: 'Law firm', association: 'Association', nonprofit: 'Nonprofit', govrel: 'Government relations firm', contractor: 'Federal contractor', consulting: 'Consulting or professional firm',
  tech: 'Technology company', finance: 'Finance', marketing: 'Marketing, media or communications', property: 'Property and real estate', education: 'Education', health: 'Healthcare',
  office: 'Office employer, type not stated', nonoffice: 'Mostly production, retail, food service, trades or field work',
};

// ============================================================ windows
// Each source has its own window. WARN notices also stay while their last date is still ahead.
export const inWindow = (l, src, asOf) => {
  if (!l.date || l.date > asOf) return false;
  if (l.date >= addDays(asOf, -(src.fetchDays || src.days || 30))) return true;
  return l.kind === 'warn' && (l.f.effEnd || l.f.effStart || '') >= asOf;
};

// ============================================================ KEEP
export const DROP_TEXT = {
  'outside-area': "records for sites outside Washington, DC, Northern Virginia, Montgomery County and Prince George's County",
  'no-name': "records with no organization name, or only a person's name",
  government: 'government agencies, which Whitman does not list among its clients',
  'staffing-firm': 'other staffing and recruiting firms',
  'warn-rescinded': 'WARN notices marked as rescinded',
  fund: 'pooled investment funds, limited partnerships and single-deal investment vehicles',
  'real-estate': 'real estate holding vehicles',
  amendment: 'amendments to offerings first reported before the window',
  'contract-goods': 'contracts for goods, equipment, software licences or construction',
  'contract-elsewhere': 'contracts for work performed outside the area',
  'contract-other-work': 'contracts for work Whitman does not staff, such as information technology, medical, guard and janitorial services',
  'contract-ended': 'contracts whose end date has already passed',
  'contract-below-floor': 'professional services awards that total under 2 million dollars and name no office-support work',
  residence: 'organizations whose address on the record is an apartment, or ends in a unit number with no suite, floor or room',
  'lobby-few': 'lobbying firms with fewer than 3 new clients in 30 days',
  'lobby-solo': 'registrants that are one person, by name or because they lobby for clients with a single lobbyist',
  'cofo-not-office': 'certificates for homes, shops, restaurants, storefront outlets and other uses that are not offices',
  'cofo-landlord': 'certificates in the name of a building, its owner or its property manager, not a tenant',
  'cofo-small': 'spaces under 500 square feet',
  'job-not-office': 'job postings that are not office-support roles',
  'both-families': 'growth records for employers that also filed a layoff notice, shown on the layoff lead',
  duplicate: 'further records for an organization already listed, merged into its lead',
  'over-limit': 'lower-scored records beyond the limit for their source',
};
const FLOOR = 2e6;

// Form D: exemption codes, then the search index's own industry words, then the name.
const FUND_NAME = /\b(FUNDS?|FEEDER|MASTER|SPV|CO-? ?INVEST\w*|INVESTORS?|OPPORTUNIT(Y|IES)|SERIES|INVESTMENTS?|TOPCO|HOLDCO|MIDCO|BIDCO|PURCHASER|VENTURES? (\d+|[IVX]+))\b/;
const PARTNERSHIP = /\b(L P|LP|LLLP|LIMITED PARTNERSHIP)\s*$/;
const APARTMENT = /\b(APT|APARTMENT)\b/i;
// A unit number on its own ("2455 Elm Lane, 729", "Unit 4", "#12") is how apartments are written;
// an office says suite, floor or room. offices(l) says whether the building is known to hold offices.
const UNIT = /(?:,\s*(?:(?:unit|#)\s*)?|\s(?:unit\s*#?|#)\s*)[A-Z]?-?\d+[A-Z]?$/i, OFFICE_WORD = /\b(suite|ste|floor|fl|flr|room|rm|penthouse)\b/i;
const isHome = (l, offices) => { const a = l.address || ''; return APARTMENT.test(a) || (UNIT.test(a) && !OFFICE_WORD.test(a) && !/\b(P\.?\s?O\.? ?BOX|PMB)\b/i.test(a) && !offices(l)); };
const RE_NAME = /\b(REIT|DST|REALTY|PROPERT(Y|IES)|APARTMENTS?|OWNER|PROPCO|LAND)\b/;
const STREET = /^\d+[A-Z]? .*\b(ST|STREET|AVE|AVENUE|RD|ROAD|BLVD|BOULEVARD|DR|DRIVE|LN|LANE|WAY|PL|PLACE|CT|COURT|PIKE|HWY|HIGHWAY|PKWY|PARKWAY|NW|NE|SW|SE)\b/;
export function keepFormD(l, offices = () => false) {
  const n = l.title.toUpperCase().replace(/[.,]/g, ' ');
  if ((l.f.items || []).some((i) => /^3C/.test(i)) || l.f.fundWord) return 'fund';
  // The real estate search uses single words, so a sign of another industry on the filing wins over it.
  const sic = +(l.f.sic || 0), other = ['tech', 'health'].includes(l.f.segFact) || (sic > 0 && (sic < 6000 || sic > 6799));
  if ((l.f.realEstate && !other) || RE_NAME.test(n) || STREET.test(n)) return 'real-estate';
  if (isHome(l, offices)) return 'residence';
  if (PARTNERSHIP.test(n) || /^\s*C\/O\b/i.test(l.address || '')) return 'fund';
  return FUND_NAME.test(n) ? 'fund' : null;
}

// Contracts: description words lead, product codes only add.
// The dates cover every kept award: the earliest start and the latest end. "Ahead" is claimed only when
// every award has a start and none has begun; a last day only when every award gives one.
export function workDates(awards, asOf) {
  const starts = awards.map((a) => a.start).filter(Boolean).sort(), ends = awards.map((a) => a.end).filter(Boolean).sort();
  const workState = starts[0] && starts[0] <= asOf ? 'underway' : starts.length && starts.length === awards.length ? 'ahead' : '';
  return { workStart: starts[0] || '', workEnd: ends.length === awards.length ? ends[ends.length - 1] || '' : '', workState };
}
export const ADMIN_WORK = /\badmin(istrative)?,? (and|&) (\w+ )?support|\badmin(istrative)? (support|services?)\b|clerical|secretar(y|ies|ial)\b|executive assistants?|executive admin\w*|receptionists?|mail ?rooms?|records? management|data entry|call cent(er|re)|contact cent(er|re)|correspondence|office support|\b(event|conference)s? (planning|support|management)|transcription|paralegals?|transactional processing|bookkeep/i;
const ADMIN_PSC = /^(R60[3-7]|R612|R699)$/;
const RESALE = /\b(licen[sc]es?|subscriptions?|renewals?|software( and)? maintenance|hardware|equipment|leases?|rentals?|supplies)\b/i;
const NOT_STAFFED = /^(11|21|22|23|31|32|33|42|44|45|48|49|5616|5617|562|62|72|81)/;
// "Contact center" on an award coded as information technology can be software, so it earns nothing.
const IT_CODE = /^D/;
export const isAdminWork = (f) => !IT_CODE.test(f.psc || '') && (ADMIN_WORK.test(f.desc || '') || ADMIN_PSC.test(f.psc || ''));
function keepContract(l) {
  const f = l.f;
  if (APARTMENT.test(l.address)) return 'residence';
  if (/^\d/.test(f.psc || '')) return 'contract-goods';
  if (!f.perfInArea) return 'contract-elsewhere';
  if (/^5613/.test(f.naics || '') || isStaffing(l.title)) return 'staffing-firm';
  if (/^23/.test(f.naics || '')) return 'contract-goods';
  if (NOT_STAFFED.test(f.naics || '')) return 'contract-other-work';
  if (isAdminWork(f)) return null;
  if (/^[RB]/.test(f.psc || '') || (IT_CODE.test(f.psc || '') && ADMIN_WORK.test(f.desc || ''))) return RESALE.test(f.desc || '') ? 'contract-goods' : null; // the 2 million dollar test is per recipient, below
  return 'contract-other-work';
}
// Human resources wording (or its product code, R431) comes before accounting: "transactional
// processing" for a human capital office is not bookkeeping.
const HR_WORK = /\bhuman (resources?|capital)\b|\bHR\b/i;
const workType = (f) => (HR_WORK.test(f.desc) || f.psc === 'R431' ? 'hr' : /\b(event|conference)s? (planning|support|management)/i.test(f.desc) ? 'events' : /bookkeep|accounting|accounts (payable|receivable)/i.test(f.desc) ? 'accounting'
  : /call cent|contact cent/i.test(f.desc) ? 'call center' : /records? management|mail ?room|data entry|correspondence/i.test(f.desc) || /^(R604|R605|R612)$/.test(f.psc) ? 'records' : 'admin');

const COFO_SHOP = /RETAIL|APPLIANCE|TRAVEL AGENCY|BUS DEPOT|\bBANK/i;
const STOREFRONT = /\b(CASH EXPRESS|CHECK CASHING|CASH ADVANCE|PAYDAY|PAWN|TITLE LOANS?)\b|(#|\bSTORE ?)\d+\s*$/i;
const NO_NAME = /^(N\/?A|NONE|TBD|UNKNOWN|VACANT|OFFICE( SPACE| USE)?|TENANT|SAME|[-.X ]+)$/i;
const LANDLORD = /\b(OWNER|LANDLORD|PROPCO|LIMITED PARTNERSHIP|(OFFICE )?BUILDING|PROPERTIES|(TOWER|PLAZA|SQUARE|REALTY|PROPERTY) (LLC|LP|ASSOCIATES|OWNER|HOLDINGS|JV))\b/i;

// The large property managers. A small certificate in their name is usually the management office
// inside a building they run; from 5,000 square feet it can be a real office of their own.
const MANAGER = /\b(JONES LANG LASALLE|JLL|CBRE|CUSHMAN (AND |& )?WAKEFIELD|COLLIERS|NEWMARK|SAVILLS|AVISON YOUNG|TRANSWESTERN|LINCOLN PROPERTY|HINES (INTERESTS|GLOBAL|REAL ESTATE)|BOSTON PROPERTIES|BXP|BROOKFIELD PROPERT(Y|IES)|TISHMAN SPEYER|JBG SMITH|AKRIDGE|PM REALTY|STREAM REALTY|GREYSTAR|FIRSTSERVICE RESIDENTIAL)\b/i;
// KEEP(record) returns null, or the reason the record is left out. Group tests (a recipient's
// total, a registrant's client count) come after it, in GROUP below.
export function KEEP(l, offices) {
  const f = l.f || {}, k = l.kind;
  if (!KINDS[k]) return null;
  if (k === 'office' && (!/^OFFICE/i.test(f.use || '') || COFO_SHOP.test(f.zoningUse || '') || STOREFRONT.test(l.title))) return 'cofo-not-office';
  if (!f.place) return 'outside-area';
  if (k === 'warn') return !l.title ? 'no-name' : f.rescinded ? 'warn-rescinded' : null;
  if (k === 'lobby' && f.solo) return 'lobby-solo';
  if (!l.title || NO_NAME.test(l.title)) return 'no-name';
  if (k === 'funding') return keepFormD(l, offices);
  if (k === 'restructure') return null;
  if (looksPersonal(l.title)) return 'no-name';
  if (k !== 'jobs' && isGovernment(l.title)) return 'government';
  if (k === 'contract') return keepContract(l);
  if (k !== 'lobby' && isStaffing(l.title)) return 'staffing-firm';
  if (k === 'office') {
    if (LANDLORD.test(l.title) || STREET.test(l.title.toUpperCase()) || orgKey(l.title) === orgKey((l.address || '').split(',')[0])) return 'cofo-landlord';
    if (MANAGER.test(l.title) && f.sqft !== null && f.sqft < 5000) return 'cofo-landlord';
    if (f.sqft !== null && f.sqft < 500) return 'cofo-small';
  }
  return null;
}

// ============================================================ group: one lead per organization within a source
// lead() copies a record into a lead and drops the fields that belonged to the single record.
const lead = (r, id, f = {}, strip = []) => { const x = { ...r, id, f: { ...r.f, ...f }, contacts: r.contacts.map((c) => ({ ...c })), links: [...r.links] }; for (const k of strip) delete x.f[k]; return x; };
// Every grouper takes one source's kept records and returns leads. drop(why, n, record) counts
// what it leaves out; merged(n) counts extra records folded into a lead.
const GROUP = {
  funding(rs, { drop, merged }) {
    // Three or more issuers at one address whose names open alike are one sponsor's deal vehicles.
    // Two are left alone: a company and its holding company can both file.
    const door = (r) => (r.address ? [orgWords(r.title, true).split(' ').slice(0, 2).join(' '), r.address.toUpperCase(), r.zip].join('|') : '');
    const deals = groupBy(rs.filter(door), door).filter((g) => new Set(g.map((r) => r.f.cik)).size >= 3).flat();
    if (deals.length) { drop('fund', deals.length, deals[0]); rs = rs.filter((r) => !deals.includes(r)); }
    return groupBy(rs, (r) => r.f.cik).flatMap((g) => {
      const d = newest(g.filter((r) => r.f.form === 'D'))[0];
      if (!d) { drop('amendment', g.length, g[0]); return []; }
      merged(g.length - 1);
      return [lead(d, `D-${d.f.cik}`, { filings: g.length, priorFormD: (d.f.earlier || []).filter((x) => x < addDays(d.date, -30)).length }, ['earlier', 'fundWord', 'realEstate'])];
    });
  },
  restructure(rs, { merged }) {
    return groupBy(rs, (r) => r.f.cik).map((g) => { const r = newest(g)[0]; merged(g.length - 1); return lead(r, `K-${r.f.cik}`, { only205: r.f.items.every((i) => ['2.05', '9.01'].includes(i)) }); });
  },
  contract(rs, { drop, merged, extras, asOf }) {
    return groupBy(rs, (r) => r.f.uei || orgKey(r.title)).flatMap((all) => {
      // Work that is over needs nobody. The award detail has the later word on the end date.
      const day = (x, k) => (extras.awards[x.f.award] || {})[k] || x.f[k] || '', ended = all.filter((r) => day(r, 'end') && day(r, 'end') < asOf), g = all.filter((r) => !ended.includes(r));
      if (ended.length) drop('contract-ended', ended.length, ended[0]);
      if (!g.length) return [];
      const keep = sum(g.map((r) => r.f.amount)) >= FLOOR ? g : g.filter((r) => isAdminWork(r.f));
      if (keep.length < g.length) drop('contract-below-floor', g.length - keep.length, g.find((r) => !keep.includes(r)));
      if (!keep.length) return [];
      merged(keep.length - 1);
      const s = newest(keep), r = s[0];
      const awards = s.map((x) => { const d = extras.awards[x.f.award] || {}; return { date: x.date, agency: x.f.agency, desc: x.f.desc, amount: x.f.amount, potential: d.potential || null, start: day(x, 'start'), end: day(x, 'end'), admin: isAdminWork(x.f), award: x.f.award, url: x.links[0].url }; });
      // The award that names office-support work leads the record: it is the one to write about.
      awards.sort((a, b) => b.admin - a.admin || b.date.localeCompare(a.date));
      const top = keep.filter((x) => isAdminWork(x.f)).sort((a, b) => b.f.amount - a.f.amount)[0];
      const small = s.map((x) => (extras.awards[x.f.award] || {}).small).find((v) => v === true || v === false);
      return [lead(r, `C-${r.f.uei || orgKey(r.title)}`, { awards, ...workDates(awards, asOf), agency: awards[0].agency, desc: awards[0].desc, total: sum(keep.map((x) => x.f.amount)), potential: sum(awards.map((a) => Math.max(a.potential || 0, a.amount || 0))), adminWork: !!top, workType: top ? workType(top.f) : 'professional', small: small === undefined ? null : small },
        ['award', 'amount', 'psc', 'naics', 'perfInArea', 'start', 'end'])];
    });
  },
  lobby(rs, { drop, merged, asOf, offices }) {
    return groupBy(rs, (r) => r.f.registrant).flatMap((g) => {
      const age = (r) => daysBetween(r.date, asOf); const recent = newest(g.filter((r) => age(r) <= 30)), prior = g.filter((r) => age(r) > 30 && age(r) <= 60);
      if (!recent.length) return [];
      const r = recent[0], self = recent.some((x) => x.f.self);
      const people = uniq(g.flatMap((x) => x.f.lobbyistIds || [])).length;
      if (people === 1 && !self) { drop('lobby-solo', 1, r); return []; } // one lobbyist is one person, whatever the firm is called; an organization lobbying for itself often has just one
      const clients = recent.filter((x) => !x.f.self).map((x) => ({ name: x.f.client, date: x.date, about: x.f.clientAbout || '' }));
      if (clients.length < 3 && !self) { drop('lobby-few', 1, r); return []; }
      if (isHome(r, offices)) { drop('residence', 1, r); return []; }
      merged(recent.length - 1);
      return [lead(r, `L-${r.f.registrant}`, { clients, recent: clients.length, prior: prior.filter((x) => !x.f.self).length, self, lobbyists: people }, ['client', 'clientAbout', 'lobbyistIds', 'solo'])];
    });
  },
  office(rs, { merged }) {
    return groupBy(rs, (r) => `${orgKey(r.title) || r.id}|${r.address}`).map((g) => {
      const r = newest(g)[0]; merged(g.length - 1); const sq = g.map((x) => x.f.sqft).filter((x) => x !== null);
      return lead(r, `O-${orgKey(r.title) || r.f.permit}-${r.zip}`, { sqft: sq.length ? Math.max(...sq) : null, newOccupant: g.some((x) => x.f.newOccupant), certificates: g.length }, ['use']);
    });
  },
  // Postings: office-support ones make a lead; other area postings only say the employer is hiring.
  jobs(rs) {
    return groupBy(rs, (r) => r.f.board).map((g) => {
      const s = newest(g), office = s.filter((r) => r.f.role), r = office[0] || s[0];
      return lead(r, `J-${r.f.board}`, { jobs: office.map((x) => ({ title: x.f.job, city: x.city, date: x.date, url: x.links[0].url, role: x.f.role })), jobCount: office.length, hiringHere: s.length - office.length }, ['job', 'role']);
    });
  },
};

// ============================================================ merge: one lead per organization across sources
// Which notice the dates come from: one under way, else the nearest ahead, else the latest past.
export function pickNotice(notices, asOf) {
  const last = (n) => n.effEnd || n.effStart, dated = notices.filter((n) => n.effStart);
  const under = dated.filter((n) => n.effStart <= asOf && last(n) >= asOf).sort((a, b) => last(a).localeCompare(last(b)));
  const ahead = dated.filter((n) => n.effStart > asOf).sort((a, b) => a.effStart.localeCompare(b.effStart));
  const past = dated.filter((n) => last(n) < asOf).sort((a, b) => last(b).localeCompare(last(a)));
  return under[0] || ahead[0] || past[0] || newest(notices)[0];
}
function warnLead(g, asOf, merged) {
  // A later notice from the same agency for the same site is an update: it replaces the earlier one.
  const bySite = new Map();
  for (const r of newest(g)) { const n = r.f.notices[0], k = `${n.source}|${String(n.site).toUpperCase()}`; if (!bySite.has(k)) bySite.set(k, { r, n }); }
  for (const r of g.slice(1)) merged(1, r.source);
  const kept = [...bySite.values()], notices = kept.map((x) => x.n), pick = pickNotice(notices, asOf);
  const main = kept.find((x) => x.n === pick).r, counts = notices.map((n) => n.workers).filter((n) => n !== null);
  const l = lead(main, `W-${orgKey(main.title) || main.id}`, { notices, workers: counts.length ? sum(counts) : null, effStart: pick.effStart, effEnd: pick.effEnd, effText: pick.effText, site: pick.site, agency: pick.agency, closure: notices.some((n) => n.closure) }, ['rescinded']);
  l.date = newest(notices)[0].date; l.sources = uniq(kept.map((x) => x.r.source));
  for (const { r } of kept) if (r !== main) { if (!l.address && r.address) fillAddress(l, r); addContacts(l, r); l.links.push(...r.links.filter((x) => !l.links.some((y) => y.url === x.url))); }
  l.f.segFact ||= kept.map((x) => x.r.f.segFact).find(Boolean) || '';
  return l;
}
function fillAddress(l, from) { l.address = from.address; l.city = from.city; l.region = from.region; l.zip = from.zip; l.f.addrFrom = 'same-scan'; }
function addContacts(l, from) {
  for (const c of from.contacts) {
    const same = l.contacts.find((x) => x.role === c.role && (x.name || '') === (c.name || '') && (!x.address || !c.address || x.address === c.address));
    if (same) { for (const k of ['address', 'phone', 'url', 'note']) if (!same[k] && c[k]) same[k] = c[k]; } else l.contacts.push({ ...c });
  }
}
// One line per extra record, shown as "Also on record".
export function alsoText(l) {
  const f = l.f, on = fmtDate(l.date);
  if (l.kind === 'restructure') return `Restructuring costs reported to the SEC on ${on}`;
  if (l.kind === 'funding') return `New funding reported to the SEC on ${on}`;
  if (l.kind === 'contract') return `${f.awards.length > 1 ? `${f.awards.length} federal contracts, the latest` : 'Federal contract'} from ${f.agency} on ${on}, ${fmtMoney(f.total)} obligated`;
  if (l.kind === 'lobby') return f.self && f.recent < 3 ? `Registered on ${on} to lobby for itself` : `${f.recent} new lobbying clients in the 30 days before the scan`;
  if (l.kind === 'office') return `DC certificate of occupancy on ${on} for ${f.sqft ? f.sqft.toLocaleString('en-US') + ' square feet of ' : ''}office space at ${l.address}`;
  return `${l.type} on ${on}`;
}
const ORDER = ['warn', 'restructure', 'funding', 'contract', 'lobby', 'office', 'jobs'];
function absorb(main, other) {
  main.sources = uniq([...main.sources, ...other.sources]);
  // Postings are their own second signal (x-job, x-hiring), so they do not also count as x-also.
  if (other.kind === 'jobs') { for (const k of ['jobs', 'jobCount', 'hiringHere', 'board']) main.f[k] = other.f[k]; return; }
  main.f.also.push({ source: other.source, kind: other.kind, type: other.type, date: other.date, text: alsoText(other), url: (other.links[0] || {}).url || '' }, ...other.f.also);
  if (!main.address && other.address) fillAddress(main, other);
  addContacts(main, other);
  main.f.segFact ||= other.f.segFact;
}

// Employer type, first that applies: a site whose work is known, a fact on
// the record, the IRS file, the contract pull, a lobbying registration under the same name, words
// in the name, LLP, and for layoff leads the federal recipient list. A code that only says
// "office" is not a fact.
// A partnership with LLP in its name is a law firm unless it is one of the accounting firms.
const ACCOUNTING = /\b(MAZARS|MOSS ADAMS|PLANTE|WIPFLI|ARMANINO|APRIO|WITHUM|CITRIN|UHY|COTTON|MITCHELL (&|AND) TITUS|WILLIAMS,? ADLEY|KEARNEY|ACCOUNTANTS?|KPMG|DELOITTE|ERNST|EY|GRANT THORNTON|PRICEWATERHOUSECOOPERS|PWC|BDO|RSM|COHNREZNICK|BAKER TILLY|CROWE|MARCUM|CLIFTON ?LARSON ?ALLEN|EISNERAMPER|CHERRY BEKAERT|FORVIS|CPAS?)\b/i;
const partnership = (t) => (/\bL\.?L\.?P\b/i.test(t) ? (ACCOUNTING.test(t) ? 'consulting' : 'law') : '');
const fact = (l) => (l.f.segFact === 'office' ? '' : l.f.segFact);
export const segmentOf = (l) => (l.f.siteNote && l.f.siteNote.segment) || fact(l) || (l.f.nonprofit && l.f.nonprofit.kind) || (l.f.fedContractor && 'contractor') || l.f.lobbyType || segmentByName(l.title, l.kind === 'funding') || partnership(l.title) || 'office';
const FED_FLOOR = 5e6; // below this, federal sales are mostly subscriptions and products

// ============================================================ assemble
export function assemble(records, extras, { asOf, sources }) {
  extras = { awards: {}, dc: {}, irs: {}, fed: {}, sites: [], offices: [], same: [], ...(extras || {}) };
  const src = Object.fromEntries(sources.map((s) => [s.key, s])), dropped = {}, samples = [];
  const count = (why, n, source, rec) => { if (!n) return; const d = (dropped[why] ||= { n: 0, by: {} }); d.n += n; d.by[source] = (d.by[source] || 0) + n; if (rec) samples.push({ reason: why, source, rec }); };
  const employer = employerKey(extras.same);
  // 1. Windows and KEEP, one record at a time.
  const live = records.filter((r) => src[r.source] && inWindow(r, src[r.source], asOf));
  // Buildings known to hold offices: listed by hand, or shown as such by another record in this scan.
  // A record with no ZIP is matched on the street alone.
  const street = (a) => streetKey(String(a || '').replace(UNIT, '')), doors = new Set();
  for (const o of [...extras.offices.map((x) => [x.street, x.zip]), ...live.filter((r) => r.address && (r.kind === 'office' ? /^OFFICE/i.test(r.f.use || '') : OFFICE_WORD.test(r.address))).map((r) => [r.address, r.zip])]) { doors.add(`${street(o[0])}|${o[1]}`); doors.add(`${street(o[0])}|`); }
  const offices = (l) => doors.has(`${street(l.address)}|${l.zip}`);
  const solo = new Set();
  const kept = live.filter((r) => {
    const why = KEEP(r, offices); if (!why) return true;
    if (why === 'lobby-solo') { if (solo.has(r.f.registrant)) return false; solo.add(r.f.registrant); } // counted per person, not per filing
    // A lobbying record from the comparison month was never a lead, so it is not counted as dropped.
    if (r.kind !== 'lobby' || daysBetween(r.date, asOf) <= src[r.source].days) count(why, 1, r.source, r);
    return false;
  });
  const fedKeys = new Set(live.filter((r) => r.kind === 'contract').map((r) => orgKey(r.title)).filter(Boolean));

  const lobbyTypes = Object.fromEntries(live.filter((r) => r.kind === 'lobby' && !r.f.self && orgKey(r.title)).map((r) => [orgKey(r.title), r.f.segFact]));
  const siteTypes = new Map(extras.sites.map((s) => [`${streetKey(s.street)}|${s.zip}`, s]));

  // 2. One lead per organization within each source, then across sources.
  const init = (l) => Object.assign(l, { type: KINDS[l.kind] ? KINDS[l.kind].type : l.type, sources: l.sources || [l.source], f: { ...l.f, family: KINDS[l.kind] ? KINDS[l.kind].family : '', also: [], addrFrom: l.f.addrFrom || (l.address ? 'record' : '') } });
  let leads = [];
  for (const s of sources.filter((x) => x.kind !== 'warn')) {
    const rs = kept.filter((r) => r.source === s.key);
    leads.push(...(GROUP[s.kind] ? GROUP[s.kind](rs, { asOf, extras, offices, drop: (why, n, rec) => count(why, n, s.key, rec), merged: (n) => count('duplicate', n, s.key) }) : rs.map((r) => lead(r, r.id))).map(init));
  }
  leads.push(...groupBy(kept.filter((r) => r.kind === 'warn'), (r) => employer(r.title) || r.id).map((g) => init(warnLead(g, asOf, (n, source) => count('duplicate', n, source)))));
  leads = groupBy(leads, (l) => employer(l.title) || `${l.source}|${l.id}`).flatMap((g) => {
    const [main, ...rest] = g.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.date.localeCompare(a.date));
    if (!KINDS[main.kind]) { count('duplicate', rest.length, main.source); return [main]; }
    for (const o of rest) { absorb(main, o); if (o.kind !== 'jobs') count(main.f.family === 'layoff' && o.f.family === 'hiring' ? 'both-families' : 'duplicate', 1, o.source); }
    if (main.kind !== 'jobs') return [main];
    count('job-not-office', main.f.hiringHere, main.source, main.f.jobCount ? null : main); // postings that are not office support make no lead of their own
    return main.f.jobCount ? [main] : [];
  });

  // 3. What the lookups found, and the fields that depend on the scan date.
  for (const l of leads) {
    const f = l.f, k = orgKey(l.title); l.age = daysBetween(l.date, asOf);
    if (KINDS[l.kind]) {
      if (l.kind === 'warn' && !l.address && extras.dc[k]) applyDcAddress(l, extras.dc[k]);
      f.fedContractor = l.kind === 'contract' || (!!k && fedKeys.has(k));
      f.nonprofit = (k && extras.irs[k]) || null;
      f.lobbyType = (l.kind !== 'lobby' && k && lobbyTypes[k]) || '';
      const site = l.kind === 'warn' && l.address && siteTypes.get(`${streetKey(l.address)}|${l.zip}`);
      f.officeBuilding = l.kind === 'funding' && !!l.address && offices(l);
      f.siteNote = site ? { segment: site.segment, text: site.note, url: site.url } : null;
      f.segment = segmentOf(l); f.fedAmount = null; f.fedName = '';
      const fed = f.family === 'layoff' && f.segment === 'office' && extras.fed[fedKey(l.title)];
      if (fed && fed.amount >= FED_FLOOR) { f.fedContractor = true; f.fedAmount = fed.amount; f.fedName = fed.name; f.segment = 'contractor'; }
      f.segmentLabel = SEGMENTS[f.segment]; delete f.segFact;
      f.jobs ||= []; f.jobCount ||= 0; f.hiringHere ||= 0;
      if (l.kind === 'warn') { l.toStart = f.effStart ? daysBetween(asOf, f.effStart) : null; l.toEnd = f.effStart ? daysBetween(asOf, f.effEnd || f.effStart) : null; }
      pin(l);
    }
  }
  // An employer with a layoff notice must never also get a hiring letter, so a hiring lead that
  // looks like the same employer joins the layoff lead. This needs the types set above. It is a
  // guess, so the other record is shown under its own name and lends no address or contact.
  const layoffs = leads.filter((l) => l.f.family === 'layoff');
  leads = leads.filter((h) => {
    const w = h.f.family === 'hiring' && tellingWord(h.title); if (!w) return true;
    const like = layoffs.filter((l) => tellingWord(l.title) === w), main = like.find((l) => l.zip && l.zip === h.zip) || like.find((l) => l.f.segment === 'contractor' && h.f.segment === 'contractor');
    if (!main) return true;
    main.sources = uniq([...main.sources, ...h.sources]);
    main.f.also.push({ source: h.source, kind: h.kind, type: h.type, date: h.date, name: h.title, text: `Recorded under the name ${h.title}: ${alsoText(h)}`, url: (h.links[0] || {}).url || '' }, ...h.f.also);
    count('both-families', 1, h.source); return false;
  });
  const rank = new Map(leads.map((l) => [l.id, score(l)]));
  leads.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  // 4. Each added source keeps its best; the two families' own sources have no limit.
  const seen = {};
  leads = leads.filter((l) => { const cap = src[l.source].limit; seen[l.source] = (seen[l.source] || 0) + 1; if (cap && seen[l.source] > cap) { count('over-limit', 1, l.source, l); return false; } return true; });
  return { leads, dropped, samples, rank };
}
// A DC notice carries no address. A recent certificate gives the DC office, and becomes the
// lead's address. The corporate register gives the registered business address, usually a head
// office in another state: a contact and nothing more, so no letter or pin ever goes there.
function applyDcAddress(l, dc) {
  const a = dc.certificate;
  if (a) { Object.assign(l, { address: a.address, city: a.city, region: a.region, zip: a.zip }); l.f.addrFrom = 'dc-certificate'; l.f.addrDate = a.date || ''; }
  const full = (x) => [x.address, x.city, `${x.region} ${x.zip}`.trim()].filter(Boolean).join(', ');
  if (dc.certificate) l.contacts.push({ role: 'Company office', org: l.title, address: full(dc.certificate), note: `From a DC certificate of occupancy issued ${fmtDate(dc.certificate.date)}. Check that the office is still there before mailing.` });
  if (dc.register) l.contacts.push({ role: 'Head office', org: l.title, address: full(dc.register), note: 'From the DC corporate register. This is the registered business address, not the DC office.' });
}
// Map position: the center of the lead's ZIP. No ZIP, no pin.
function pin(l) { const c = l.zip ? centroid(l.zip) : null; l.lat = c ? c.lat : null; l.lon = c ? c.lon : null; l.f.pin = c ? 'zip' : ''; }

// ============================================================ the file the page reads
export function buildOutput({ leads, dropped, asOf, sources, checked, services, client, health = null, without = [], errors = {}, extra = {} }) {
  for (const l of leads) l.products = KINDS[l.kind] ? matchServices(l, services) : [];
  const longest = Math.max(...sources.map((s) => s.days || 30)), keyOf = Object.fromEntries(Object.entries(NEEDS).map(([key, [need, id]]) => [id, { key, need }]));
  const ret = (k) => ((health && health.sources.find((h) => h.key === k)) || {}).dataFrom || null;
  return {
    meta: {
      ...client, asOf, days: longest, from: addDays(asOf, -longest), built: new Date().toISOString(), families: FAMILIES, places: Object.values(PLACES),
      windows: sources.map((s) => ({ key: s.key, name: s.name, days: s.days || 30, from: addDays(asOf, -(s.days || 30)), plus: s.kind === 'warn' ? 'older notices whose last date is still ahead' : '' })),
      without, health, unmapped: leads.filter((l) => l.lat == null).length,
      dropped: Object.entries(dropped).map(([why, d]) => ({ why, n: d.n, text: DROP_TEXT[why] || why, by: d.by })).sort((a, b) => b.n - a.n), ...extra,
    },
    leads,
    sources: sources.map(({ fetch, map, ...s }) => ({ ...s, count: leads.filter((l) => l.source === s.key).length, also: leads.filter((l) => l.source !== s.key && (l.sources || []).includes(s.key)).length, retrieved: ret(s.key), error: errors[s.key] || undefined })),
    checked,
    rules: RULES.map(([id, group, label, pts]) => ({ id, group, label, pts, n: leads.filter((l) => l.why.some((w) => w.id === id)).length })),
    groups: GROUP_WHY,
    grades: GRADES.map(([g, min]) => ({ g, min, action: GRADE_ACTION[g] })),
    segments: SEGMENTS,
    services: services.map((s) => ({ ...s, ...(keyOf[s.id] || { key: '', need: '' }), leads: leads.filter((l) => l.products.some((p) => p.id === s.id)).length })),
  };
}
export const spread = (leads) => ['A', 'B', 'C', 'D'].map((g) => { const n = leads.filter((l) => l.grade === g).length; return `${g} ${n} (${Math.round((100 * n) / (leads.length || 1))}%)`; }).join('  ');
