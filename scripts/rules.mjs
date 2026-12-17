// The scoring table, the grades and the service matching for the lead desk.
// The Scoring tab and every "why this grade" list are generated from RULES. Change the points
// here, then: node scripts/collect.mjs --rescore

// ============================================================ RULES
const TOP = new Set(['law', 'association', 'nonprofit']);
const NAMED = new Set(['govrel', 'contractor', 'consulting', 'tech', 'finance', 'marketing', 'property', 'education', 'health']);
const hiring = (l) => l.f.family === 'hiring';
const aged = (l, a, b) => l.kind !== 'warn' && l.age >= a && l.age <= b;
const dated = (l) => l.kind === 'warn' && !!l.f.effStart;
const workers = (l, a, b) => l.kind === 'warn' && l.f.workers !== null && l.f.workers >= a && l.f.workers <= b;
const band = (kind, field, a, b) => (l) => l.kind === kind && l.f[field] !== null && l.f[field] >= a && l.f[field] < b;
const onRecord = (l) => !!l.address && ['record', 'same-scan'].includes(l.f.addrFrom);
// Area codes of DC, Maryland and Virginia. Toll-free numbers say nothing about a place, so they pass.
const REGION_PHONE = /^\((202|771|240|301|227|410|443|667|276|434|540|571|686|703|757|804|826|948|8(00|33|44|55|66|77|88))\)/;
export const SUITE = /\b(suite|ste|floor|fl|unit|room|rm)\b|#\s*\w/i;

// [id, group, label, points, test(lead)]
export const RULES = [
  ['w-soon', 'Timing', 'Jobs end within 60 days, or layoffs are under way and end within 60 days', 25, (l) => dated(l) && ((l.toStart >= 0 && l.toStart <= 60) || (l.toStart < 0 && l.toEnd >= 0 && l.toEnd <= 60))],
  ['w-just', 'Timing', 'Jobs ended in the last 30 days', 20, (l) => dated(l) && l.toEnd >= -30 && l.toEnd <= -1],
  ['w-mid', 'Timing', 'Jobs end in 61 to 120 days', 18, (l) => dated(l) && l.toStart >= 61 && l.toStart <= 120],
  ['w-under', 'Timing', 'Layoffs are under way and run for more than 60 more days', 16, (l) => dated(l) && l.toStart < 0 && l.toEnd > 60],
  ['w-nodate', 'Timing', 'The notice gives no effective date', 12, (l) => l.kind === 'warn' && !l.f.effStart],
  ['w-far', 'Timing', 'Jobs end more than 120 days from now', 10, (l) => dated(l) && l.toStart > 120],
  ['w-past', 'Timing', 'Jobs ended more than 30 days ago', 6, (l) => dated(l) && l.toEnd < -30],
  ['w-new', 'Timing', 'Notice filed in the last 30 days', 5, (l) => l.kind === 'warn' && l.age <= 30],
  ['t14', 'Timing', 'Record 14 days old or less', 20, (l) => aged(l, 0, 14)],
  ['t30', 'Timing', 'Record 15 to 30 days old', 15, (l) => aged(l, 15, 30)],
  ['t60', 'Timing', 'Record 31 to 60 days old', 10, (l) => aged(l, 31, 60)],
  ['t90', 'Timing', 'Record 61 to 90 days old', 5, (l) => aged(l, 61, 90)],
  ['e-warn', 'Event', 'WARN notice filed with a state or DC labor agency', 14, (l) => l.kind === 'warn'],
  ['e-close', 'Event', 'The notice is for a closure at an employer known to do office work, so every job at the site ends', 6, (l) => l.kind === 'warn' && l.f.closure && !['office', 'nonoffice'].includes(l.f.segment)],
  ['e-8k', 'Event', 'Restructuring costs reported to the SEC (Form 8-K, item 2.05)', 14, (l) => l.kind === 'restructure'],
  ['e-8konly', 'Event', 'The SEC filing was made for the restructuring alone', 6, (l) => l.kind === 'restructure' && l.f.only205],
  ['e-fund', 'Event', 'New funding reported to the SEC on Form D', 22, (l) => l.kind === 'funding'],
  ['e-again', 'Event', 'The company has raised money before', 11, (l) => l.kind === 'funding' && l.f.priorFormD > 0],
  ['e-award', 'Event', 'Federal contract awarded', 5, (l) => l.kind === 'contract'],
  ['e-admin', 'Event', 'The contract is for administrative, clerical, records, event or program support work', 22, (l) => l.kind === 'contract' && l.f.adminWork],
  ['e-lob', 'Event', '3 or more new lobbying clients in the last 30 days', 4, (l) => l.kind === 'lobby' && l.f.recent >= 3],
  ['e-lob5', 'Event', '5 or more new lobbying clients in the last 30 days', 4, (l) => l.kind === 'lobby' && l.f.recent >= 5],
  ['e-lobup', 'Event', 'At least twice as many new clients as in the 30 days before, and at least 3 more', 10, (l) => l.kind === 'lobby' && l.f.recent >= 3 && l.f.recent >= 2 * l.f.prior && l.f.recent >= l.f.prior + 3],
  ['e-lobdown', 'Event', 'Fewer new clients than in the 30 days before', -6, (l) => l.kind === 'lobby' && l.f.recent >= 3 && l.f.recent < l.f.prior],
  ['e-self', 'Event', 'The organization registered to lobby for itself', 12, (l) => l.kind === 'lobby' && l.f.self],
  ['e-office', 'Event', 'Certificate of occupancy issued for office space', 10, (l) => l.kind === 'office'],
  ['e-newocc', 'Event', 'The certificate records a new occupant', 5, (l) => l.kind === 'office' && l.f.newOccupant],
  ['e-job', 'Event', "Office-support job open on the employer's own job board", 25, (l) => l.kind === 'jobs'],
  ['f-top', 'Fit', "Law firm, association or nonprofit: client types with their own pages on Whitman's site", 22, (l) => TOP.has(l.f.segment)],
  ['f-named', 'Fit', 'Another client type Whitman names on its site', 16, (l) => NAMED.has(l.f.segment)],
  ['f-office', 'Fit', 'Office employer, type not stated on the record', 10, (l) => l.f.segment === 'office'],
  ['f-low', 'Fit', 'Mostly production, retail, food service, trades or field work', -8, (l) => l.f.segment === 'nonoffice'],
  ['f-small', 'Fit', 'Small business, as recorded on the federal award', 10, (l) => l.kind === 'contract' && l.f.small === true],
  ['s-100', 'Size', '100 or more workers affected', 15, (l) => workers(l, 100, Infinity)],
  ['s-50', 'Size', '50 to 99 workers affected', 12, (l) => workers(l, 50, 99)],
  ['s-25', 'Size', '25 to 49 workers affected', 9, (l) => workers(l, 25, 49)],
  ['s-10', 'Size', '10 to 24 workers affected', 6, (l) => workers(l, 10, 24)],
  ['s-u10', 'Size', 'Fewer than 10 workers affected', 2, (l) => workers(l, 0, 9)],
  ['s-na', 'Size', 'Number of workers not stated', 5, (l) => l.kind === 'warn' && l.f.workers === null],
  ['s-5m', 'Size', 'Contract worth 5 million dollars or more with options', 10, band('contract', 'potential', 5e6, Infinity)],
  ['s-1m', 'Size', 'Contract worth 1 to 5 million dollars with options', 6, band('contract', 'potential', 1e6, 5e6)],
  ['s-lob6', 'Size', '6 or more lobbyists named on the new registrations', 4, band('lobby', 'lobbyists', 6, Infinity)],
  ['s-lob3', 'Size', '3 to 5 lobbyists named on the new registrations', 2, band('lobby', 'lobbyists', 3, 6)],
  ['s-sq10', 'Size', '10,000 square feet or more', 15, band('office', 'sqft', 10000, Infinity)],
  ['s-sq5', 'Size', '5,000 to 9,999 square feet', 10, band('office', 'sqft', 5000, 10000)],
  ['s-sq2', 'Size', '2,000 to 4,999 square feet', 5, band('office', 'sqft', 2000, 5000)],
  ['s-jobs2', 'Size', 'Two or more office-support jobs open', 8, (l) => l.kind === 'jobs' && l.f.jobCount >= 2],
  ['c-mail', 'Contact', 'Street address on the record', 5, onRecord],
  ['c-suite', 'Contact', 'Suite or floor in the address', 3, (l) => onRecord(l) && SUITE.test(l.address)],
  ['c-home', 'Contact', 'May be a home address: no suite, and a phone from outside the area', -12, (l) => l.kind === 'funding' && !!l.address && !SUITE.test(l.address) && !l.f.officeBuilding && l.contacts.some((c) => c.phone) && !l.contacts.some((c) => c.phone && REGION_PHONE.test(c.phone))],
  ['c-phone', 'Contact', 'Phone number published on the record', 6, (l) => l.contacts.some((c) => c.phone)],
  ['c-person', 'Contact', 'Named business contact on the record', 5, (l) => l.contacts.some((c) => c.name)],
  ['c-web', 'Contact', "Link to the employer's own job posting", 5, (l) => l.kind === 'jobs'],
  ['x-8k', 'Second signal', 'Also reported restructuring costs to the SEC', 8, (l) => l.kind === 'warn' && l.f.also.some((a) => a.kind === 'restructure')],
  ['x-also', 'Second signal', 'Another growth record for the same organization in this scan', 8, (l) => hiring(l) && l.f.also.length > 0],
  ['x-job', 'Second signal', 'Office-support job open on its own job board', 15, (l) => hiring(l) && l.kind !== 'jobs' && l.f.jobCount > 0],
  ['x-hiring', 'Second signal', 'Other jobs open in the area on its own job board', 5, (l) => hiring(l) && l.kind !== 'jobs' && l.f.hiringHere > 0 && !(l.f.jobCount > 0)],
  ['x-np', 'Second signal', 'Nonprofit with revenue of 1 million dollars or more, per the IRS', 6, (l) => hiring(l) && !!l.f.nonprofit && l.f.nonprofit.revenue >= 1e6],
];
export const GRADES = [['A', 75], ['B', 60], ['C', 45], ['D', -999]];
export const GRADE_ACTION = { A: 'Call this week', B: 'Send the letter or an email, then call within the month', C: 'Add to the next mail drop and watch for a second record', D: 'Skip unless a second record appears' };
export const GROUP_WHY = {
  Timing: 'How close the lead is to the moment it needs help', Event: 'How strongly the record points to a staffing need', Fit: 'How well the employer matches the clients Whitman names on its site',
  Size: 'How many people or how much work the record covers', Contact: 'How reachable the lead is from the record alone', 'Second signal': 'Other records that back up the first',
};
// Sets score, grade and why. Returns the score before second signals: the job board check
// works down that list.
export function score(l) {
  const hits = RULES.filter((r) => { try { return r[4](l); } catch { return false; } });
  const total = (rs) => Math.max(0, Math.min(100, rs.reduce((a, r) => a + r[3], 0)));
  l.score = total(hits); l.grade = GRADES.find(([, m]) => l.score >= m)[0];
  l.why = hits.map((r) => ({ id: r[0], group: r[1], label: r[2], pts: r[3] }));
  return total(hits.filter((r) => r[1] !== 'Second signal'));
}

// ============================================================ NEEDS + PLAN
// need key -> [short label, sources/services.json id]
export const NEEDS = {
  temp: ['Temporary cover', 'temporary-staffing'], perm: ['Permanent hire', 'permanent-staffing'], t2p: ['Temp-to-perm trial', 'temp-to-perm'], events: ['Event staff', 'event-staffing'], nonprofit: ['Nonprofit staffing', 'nonprofit-staffing'],
  admin: ['Administrative assistant', 'role-administrative-assistant'], ea: ['Executive assistant', 'role-executive-assistant'], reception: ['Front desk', 'role-receptionist'], officemgr: ['Office manager', 'role-office-manager'],
  officeadmin: ['Office administrator', 'role-office-administrator'], hr: ['Human resources', 'role-human-resources'], books: ['Bookkeeping', 'role-quickbooks-expert'], legalsec: ['Legal secretary', 'role-legal-secretary'],
  legalasst: ['Legal assistant', 'role-legal-assistant'], secretary: ['Secretary', 'role-secretary'], member: ['Membership coordinator', 'role-membership-coordinator'], clerical: ['Clerical support', 'role-clerical-support'],
  project: ['Project coordinator', 'role-project-coordinator'], marketing: ['Marketing assistant', 'role-marketing-assistant'], comms: ['Communications assistant', 'role-communications-assistant'], eventsupport: ['Event support', 'role-event-support'],
};
const SERVICES = new Set(['temp', 'perm', 't2p', 'events', 'nonprofit']);
const HIRING_PLAN = {
  law: ['temp', 'legalsec', 'legalasst', 'reception'], govrel: ['t2p', 'admin', 'ea', 'comms'], association: ['nonprofit', 'member', 'eventsupport', 'admin'], nonprofit: ['nonprofit', 'admin', 'books', 'comms'],
  tech: ['t2p', 'officemgr', 'ea', 'hr'], consulting: ['t2p', 'admin', 'project', 'ea'], finance: ['perm', 'ea', 'admin', 'books'], marketing: ['t2p', 'marketing', 'comms', 'admin'],
  property: ['temp', 'admin', 'reception', 'books'], education: ['t2p', 'admin', 'officeadmin', 'reception'], health: ['temp', 'reception', 'admin', 'clerical'],
};
const LAYOFF_PLAN = { law: ['legalsec', 'legalasst', 'reception', 'temp'], association: ['member', 'admin', 'comms', 'temp'], nonprofit: ['member', 'admin', 'comms', 'temp'], contractor: ['admin', 'project', 'clerical', 'temp'] };
const CONTRACT_PLAN = { events: ['events', 'eventsupport', 'project', 'admin'], accounting: ['temp', 'books', 'clerical', 'admin'], hr: ['temp', 'hr', 'admin', 'clerical'] };
const segPlan = (l) => HIRING_PLAN[l.f.segment] || (l.kind === 'funding' ? HIRING_PLAN.tech : ['temp', 'reception', 'officemgr', 'admin']);
export function needsFor(l) {
  const f = l.f;
  if (f.family === 'layoff') return LAYOFF_PLAN[f.segment] || ['admin', 'ea', 'reception', 'temp'];
  if (l.kind === 'jobs') return [...new Set(['perm', ...f.jobs.map((j) => j.role).slice(0, 2), 'temp'])];
  if (l.kind === 'contract') return CONTRACT_PLAN[f.workType] || (f.adminWork ? ['temp', 'admin', 'clerical', 'project'] : ['t2p', 'project', 'admin', 'hr']);
  if (l.kind === 'office') { const base = ['temp', 'reception', 'officemgr']; return [...base, ...segPlan(l).filter((k) => !SERVICES.has(k) && !base.includes(k)).slice(0, 1)]; }
  return segPlan(l);
}
export const matchServices = (l, services) => needsFor(l).flatMap((k) => { const s = services.find((x) => x.id === NEEDS[k][1]); return s ? [{ key: k, need: NEEDS[k][0], id: s.id, title: s.title, url: s.url, type: s.type, summary: s.summary }] : []; });

// ============================================================ job titles
// Strict on purpose: "assistant" as a rank is not office support.
const RANK = /\bassistant (?!to\b)(\w+ )?(principal|professor|manager|director|controller|counsel|vice president|vp|superintendent|dean|coach|editor|head|chief|attorney|buyer|teacher|treasurer)\b|\b(medical|dental|teaching|teachers?|research|nursing|nurse|lab|laboratory|clinical|physician|therapy|therapist|veterinary|patient|care|instructional|classroom|graduate) (\w+ )?assistant\b/i;
const ROLE = [
  [/\bexecutive assistant\b|\bassistant to\b/i, 'ea'], [/\blegal secretar(y|ies)\b/i, 'legalsec'], [/\b(legal assistant|paralegal)\b/i, 'legalasst'], [/\bmembership (coordinator|associate)\b/i, 'member'],
  [/\b(hr|human resources) (assistant|coordinator)\b/i, 'hr'], [/\b(book ?keeper|accounts (payable|receivable)|accounting clerk)\b/i, 'books'], [/\boffice manager\b/i, 'officemgr'], [/\boffice (administrator|coordinator)\b/i, 'officeadmin'],
  [/\b(receptionist|front desk)\b/i, 'reception'], [/\b(administrative|admin|staff|team) assistant\b/i, 'admin'], [/\b(data entry|file clerk|records? clerk)\b/i, 'clerical'], [/\bsecretary\b/i, 'secretary'],
];
export function jobRole(title) { const t = String(title || ''); if (RANK.test(t)) return ''; const hit = ROLE.find(([re]) => re.test(t)); return hit ? hit[1] : ''; }
