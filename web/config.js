// config.js: what this desk knows about Whitman Associates and its sources. Labels, columns,
// filters, record facts, why-now lines, letters and CSV layouts. Facts about
// Whitman come from BRAND.md.
// Copy rules: references/writing.md. Points, grade bands, counts and dates come from the data.
window.LEAD_CONFIG = function (data, fmt) {
  const { esc, n0, date, short, list, money } = fmt;
  const M = data.meta || {};
  // Large amounts in short form. core.js has one too, but it drops the zeros of round millions, so 120 million reads as 12.
  const compact = (o) => new Intl.NumberFormat(M.locale || 'en-US', { notation: 'compact', maximumSignificantDigits: 3, ...o });
  const cur = { style: 'currency', currency: M.currency || 'USD' }, brief = compact(cur), full = compact({ compactDisplay: 'long' });
  const sign = (brief.formatToParts(1).find((p) => p.type === 'currency') || {}).value || '';
  const kmoney = (n) => (n ? brief.format(n) : ''), words = (n) => (n ? sign + full.format(n) : '');
  const CLIENT = 'Whitman Associates';
  const S = data.sources || [];
  const src = (k) => S.find((s) => s.key === k) || {};
  const srcShort = (k) => src(k).short || src(k).name || k;
  const windowOf = (s) => (s && (s.days || ((M.windows || []).find((w) => w.key === s.key) || {}).days)) || 0;
  const winOfKind = (kind) => windowOf(S.find((s) => s.kind === kind));
  const plural = (n, one, many) => `${n0(n)} ${n === 1 ? one : many || one + 's'}`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ------------------------------------------------------------ families
  const families = {
    layoff: { plural: 'Layoff Leads', short: 'Layoff', count: ['layoff lead', 'layoff leads'] },
    hiring: { plural: 'Hiring Leads', short: 'Hiring', count: ['hiring lead', 'hiring leads'] },
  };
  // A triangle pointing down for layoffs and up for hiring, so the two can be told apart without color.
  const famMark = (k) => `<svg class="fam fam-${k}" viewBox="0 0 10 9" aria-hidden="true"><path d="${k === 'layoff' ? 'M0 0h10L5 9z' : 'M0 9h10L5 0z'}"/></svg>`;
  const LAYOFF_KINDS = ['warn', 'restructure'];
  const isLayoff = (l) => l.f.family === 'layoff';

  // ------------------------------------------------------------ small helpers
  const named = (l) => l.contacts.find((c) => c.name);
  const phoneOf = (l) => (l.contacts.find((c) => c.phone) || {}).phone || '';
  const contactKinds = (l) => { const k = [named(l) && 'Named contact', phoneOf(l) && 'Phone'].filter(Boolean); return k.length ? k : [l.address ? 'Address only' : 'No address']; };
  const two = (a, b) => `${a}${b ? `<span class="l2">${b}</span>` : ''}`;
  const inDays = (n) => (n === 0 ? 'today' : n > 0 ? `in ${plural(n, 'day')}` : `${plural(-n, 'day')} ago`);
  const anA = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
  const fullAddress = (l) => [l.address, l.city, `${l.region || ''} ${l.zip || ''}`.trim()].filter(Boolean).join(', ');
  // Agencies write award and job text in capitals. Lower it for running text and keep the short forms.
  const KEEP_CAPS = /^(IT|HR|US|USA|DC|VA|MD|AI|GSA|EPA|NIH|HHS|FDA|CDC|DHS|DOJ|DOE|DOT|DOD|DOL|HUD|SBA|IRS|SEC|FAA|FCC|FTC|NASA|NOAA|NSF|USDA|USAID|CMS|FEMA|USPTO|BPA|IDIQ|PMO|FOIA|II|III|IV)$/;
  function say(text, most = 96) {
    let t = String(text || '').replace(/\s+/g, ' ').trim().replace(/[.;,\s]+$/, '');
    if (t && t === t.toUpperCase()) t = t.split(' ').map((w) => (KEEP_CAPS.test(w.replace(/[^A-Z]/g, '')) ? w : w.toLowerCase())).join(' ');
    else if (/^[A-Z][a-z]/.test(t)) t = t.charAt(0).toLowerCase() + t.slice(1);
    if (t.length > most) t = t.slice(0, most).replace(/\s+\S*$/, '').replace(/\s+(and|of|for|the|to|in|with|or|a|an)$/i, '').replace(/[,;:\s]+$/, '');
    return t;
  }
  // Job titles and names as a person would write them in a sentence. The record and the address block keep the full form.
  // A school or fiscal year in front of a title moves behind it: "Office Manager (SY27-28)".
  const role = (t) => String(t || 'office assistant').replace(/^((?:SY|FY)\s?\d\d(?:-\d\d)?)\s+(.+)$/i, (_, year, title) => `${title} (${year})`);
  const jobTitle = (l) => role(((l.f.jobs || [])[0] || {}).title);
  function called(l) {
    const t = l.title.replace(/\s*\([^)]*\)/g, '').trim().replace(/,?\s+(Inc|Incorporated|LLC|L\.L\.C|LLP|PLLC|LP|Ltd|Corp)\.?$/i, '');
    return !/^the /i.test(t) && /\b(Association|Committee|Cooperative|League|Center for)\b/.test(t) ? `the ${t}` : t;
  }
  const first = (s) => s.replace(/^the /, 'The '); // a name that opens a sentence
  // The street alone, without a suite code after the quadrant, for running text.
  const street = (l) => (/^.*?\b(?:NW|NE|SW|SE)\b/.exec(l.address || '') || [l.address || ''])[0];
  const headOffice = (l) => l.contacts.find((c) => c.role === 'Head office' && c.address);

  // ------------------------------------------------------------ WARN timing, read from the days the collector worked out
  function timing(l) {
    const s = l.toStart, e = l.toEnd == null ? s : l.toEnd;
    if (s == null) return 'nodate';
    if (s > 120) return 'far';
    if (s >= 0) return 'ahead';
    if (e >= 0) return 'under';
    return e >= -30 ? 'just' : 'past';
  }
  // One employer can have several notices, in several cities and with several agencies: cover them all.
  const each = (l, k) => [...new Set((l.f.notices || []).map((n) => n[k]).filter(Boolean))];
  const firstDay = (l) => each(l, 'effStart').concat(l.f.effStart || []).filter(Boolean).sort()[0] || '';
  const lastDay = (l) => each(l, 'effEnd').concat(each(l, 'effStart'), l.f.effEnd || [], l.f.effStart || []).filter(Boolean).sort().pop() || '';
  const ranged = (l) => lastDay(l) !== firstDay(l);
  const sites = (l) => list(each(l, 'site').length ? each(l, 'site') : [l.f.site].filter(Boolean));
  const agencies = (l) => list((each(l, 'agency').length ? each(l, 'agency') : [l.f.agency || 'the state labor agency']).map(agencyName));
  const count = (l) => (l.f.notices || []).length;

  // Has the contract work started? The collector says so in workState; without it the award dates do.
  // Returns 'ahead', 'underway' or '' (not known, and then the page claims neither), with the dates.
  function work(f) {
    const live = (f.awards || []).filter((a) => a.start && !(a.end && a.end < M.asOf)), starts = live.map((a) => a.start).sort(), ends = live.map((a) => a.end || '').sort();
    const told = f.workState !== undefined;
    const start = (told ? f.workStart : starts[0]) || '', end = (told ? f.workEnd : ends[0] && ends[ends.length - 1]) || '';
    let state = told ? f.workState || '' : !live.length ? '' : starts[0] <= M.asOf ? 'underway' : 'ahead';
    if (state === 'ahead' && start && start <= M.asOf) state = 'underway';
    return { state, start, end, many: (f.awards || []).length > 1 };
  }
  function workLine(f) {
    const w = work(f), ask = 'so ask about added seats, turnover and cover';
    if (w.state === 'ahead') return `The ${w.many ? 'first of the work' : 'work'} starts ${w.start ? `on ${date(w.start)}` : 'later'}, so ask which roles are still open.`;
    if (w.state === 'underway') return `The work is already under way${w.end ? ` and ${w.many ? 'the last of it ' : ''}runs to ${date(w.end)}` : ''}, ${ask}.`;
    return 'Ask which roles the work needs.';
  }

  // ------------------------------------------------------------ why now: [what happened, why it matters now]
  function whyParts(l) {
    const f = l.f, org = called(l), Org = first(org), on = date(l.date);
    if (l.kind === 'warn') {
      const n = f.workers, site = sites(l) ? ` in ${sites(l)}` : '', end = n === 1 ? 'ends' : 'end', jobs = n == null ? 'jobs' : plural(n, 'job');
      const filed = count(l) > 1 ? `${Org} filed ${n0(count(l))} WARN notices, the latest on ${on}` : `${Org} filed a WARN notice on ${on}`, forJobs = n == null ? '' : ` for ${jobs}`;
      const when = ranged(l) ? `between ${date(firstDay(l))} and ${date(lastDay(l))}` : `on ${date(firstDay(l))}`;
      switch (timing(l)) {
        case 'nodate': return [`${filed}${forJobs}${site}.`, 'The notice gives no end date, so ask.'];
        case 'far': return [`${filed}: ${jobs} ${end} ${when}${site}, ${plural(Math.round(l.toStart / 30.4), 'month')} away.`, 'Send the letter now and call closer to the date.'];
        case 'ahead': return [`${filed}: ${jobs} ${end} ${when}${site}.`, l.toStart <= 14 ? 'The people leaving are likely already looking, so write today.' : 'The weeks before that date are when the people leaving start to look.'];
        case 'under': return [`${filed}${forJobs}${site}.`, `The layoffs run from ${date(firstDay(l))} to ${date(lastDay(l))}, so people are leaving now.`];
        case 'just': return [`${cap(jobs)} at ${org}${site} ended ${ranged(l) ? 'by' : 'on'} ${date(lastDay(l))}.`, 'The people who left are looking now, and the team that stayed may be short.'];
        default: return [`${cap(jobs)} at ${org}${site} ended ${ranged(l) ? 'by' : 'on'} ${date(lastDay(l))}, ${plural(-(l.toEnd == null ? l.toStart : l.toEnd), 'day')} before the scan.`, 'Some of the people who left may still be looking, so ask.'];
      }
    }
    if (l.kind === 'restructure') return [`${Org} told the SEC on ${on} that it is taking restructuring costs.`, 'The filing is not read here, so the number of jobs and the sites are not known: ask.'];
    if (l.kind === 'funding') return [`${Org} reported new funding to the SEC on ${on}. The amount is in the filing, which this page does not read.`, 'New money usually means new hires, and office roles come early.'];
    if (l.kind === 'contract') {
      const a = (f.awards || [])[0] || {};
      if (f.adminWork) return [`${Org} won a federal contract on ${date(a.date || l.date)} from ${agencyName(f.agency)} for ${workOf(f)}.`, workLine(f)];
      const since = (f.awards || []).map((x) => x.date).sort()[0] || l.date, k = (f.awards || []).length;
      return [k > 1 ? `${Org} won ${n0(k)} federal contracts worth ${kmoney(f.total)} since ${date(since)}.` : `${Org} won a federal contract worth ${kmoney(f.total)} on ${date(since)}.`, workLine(f)];
    }
    if (l.kind === 'lobby') {
      if (f.self && (f.recent || 0) < 3) return [`${Org} registered on ${on} to lobby for itself.`, 'That usually means government affairs work is moving in house.'];
      const d = winOfKind('lobby') || 30;
      return [`${Org} registered ${plural(f.recent, 'new lobbying client')} in the last ${d} days, against ${n0(f.prior || 0)} in the ${d} days before.`, (f.recent || 0) < (f.prior || 0) ? 'That is fewer than before, but each new client still adds scheduling, filings and reporting.' : 'Each new client adds scheduling, filings and client reporting to cover.'];
    }
    if (l.kind === 'office') return [`DC issued a certificate of occupancy on ${on} for ${f.sqft ? `${n0(f.sqft)} square feet of ` : ''}office space for ${org} at ${street(l)}.`, f.newOccupant ? 'A new office needs a front desk and someone to run it.' : 'The certificate does not say the occupant is new, so ask whether the office moved or grew.'];
    if (l.kind === 'jobs') { const j = (f.jobs || [])[0] || {}; return [`${Org} posted an opening for ${anA(role(j.title))} in ${j.city || l.city} on ${date(j.date || l.date)} on its own job board.`, 'The posting was still up at this scan.']; }
    return [`Recorded on ${on}.`, ''];
  }
  // A layoff lead that also shows growth says so in the same breath.
  const whyAlso = (l) => (isLayoff(l) ? (l.f.also || []).filter((a) => !LAYOFF_KINDS.includes(a.kind)).map((a) => `${a.name ? '' : 'Also on record: '}${a.text}.`).join(' ') : '');
  // Some awarding offices have names that say nothing outside their department. Where the name is used by one department only, give that.
  const OFFICES = { 'Offices, Boards and Divisions': 'Department of Justice', 'Office of the Assistant Secretary for Administration and Management': 'Department of Labor', 'Federal Prison System / Bureau of Prisons': 'Federal Bureau of Prisons' };
  const VAGUE = /^(Office of the Secretary|Departmental Offices)$/; // several departments use these names
  // What an office-support award is for, in plain words. The award's own text is full of codes, so it stays on the record.
  const workOf = (f) => ({ events: 'event support work', 'call center': 'call center work', records: 'records and mailroom work', hr: 'human resources support work' }[f.workType] || (f.workType === 'accounting' && /account|bookkeep/i.test(f.desc) ? 'accounting and clerical work' : 'administrative support work'));
  // "the Census Bureau award", or "recent federal awards" when several agencies are behind them.
  function awardOf(f) {
    const names = [...new Set((f.awards || []).map((a) => a.agency).filter(Boolean))], n = (f.awards || []).length;
    const who = names.length === 1 && !VAGUE.test(names[0]) ? (OFFICES[names[0]] || names[0]).replace(/^the /i, '') : 'federal';
    return `${who} ${n > 1 ? 'contract awards' : 'contract award'}`;
  }
  const agencyName = (a) => { const t = OFFICES[a] || String(!a || VAGUE.test(a) ? 'a federal agency' : a); return /^(U\.S\. |(Department|National|General|Small|Federal|Food|Millennium|Social|Office|Environmental|Securities|Consumer|Library|Agency)\b)/.test(t) && !/^the /i.test(t) ? `the ${t}` : t; };

  // ------------------------------------------------------------ record facts, as [label, html]
  const ago = (l) => ` <span class="muted">(${plural(l.age, 'day')} before the scan)</span>`;
  function record(l) {
    const f = l.f, rows = [];
    const add = (k, v) => rows.push([k, v]);
    if (l.kind === 'warn') {
      add('Notice filed', date(l.date) + ago(l)); add('Filed with', esc(cap(f.agency || '')));
      add('Jobs end', f.effStart ? `${date(firstDay(l))}${ranged(l) ? ` to ${date(lastDay(l))}` : ''}` : `${f.effText ? `Published as "${esc(f.effText)}"` : 'No date on the notice'}`);
      add('Workers affected', f.workers == null ? 'Not stated on the notice' : n0(f.workers));
      add('Kind of notice', f.closure ? 'Closure: every job at the site ends' : 'Layoff'); add('Where the jobs are', esc([sites(l), count(l) < 2 && f.place && !String(f.place).startsWith(f.site) ? f.place : ''].filter(Boolean).join(', '))); if (away(l)) add('Mailing address', `${esc([l.city, l.region].filter(Boolean).join(', '))}, not the site of the jobs`);
      if ((f.notices || []).length > 1) add('Notices', f.notices.map((n) => `${esc(cap(n.agency || srcShort(n.source)))}, ${date(n.date)}${n.site ? ', ' + esc(n.site) : ''}: ${n.workers == null ? 'workers not stated' : plural(n.workers, 'worker')}${n.effStart ? `, from ${date(n.effStart)}` : ''}`).join('<br>'));
      if (f.siteNote && f.siteNote.text) add('About this site', `${esc(f.siteNote.text)}${f.siteNote.url ? ` <a href="${esc(f.siteNote.url)}" target="_blank" rel="noopener">${esc(f.siteNote.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a>` : ''}`);
    } else if (l.kind === 'restructure') { add('Reported', date(l.date) + ago(l)); add('Filing', `Form 8-K, ${plural((f.items || []).length, 'item')}: ${esc((f.items || []).join(', '))}`); add('Filed for this alone', f.only205 ? 'Yes' : 'No, the filing covers other items too');
    } else if (l.kind === 'funding') { add('Reported', date(l.date) + ago(l)); add('Raised before', f.priorFormD ? `Yes, ${plural(f.priorFormD, 'earlier Form D filing')}` : 'No earlier Form D on record'); add('Incorporated in', esc(f.incState || '')); add('SIC code', esc(f.sic || ''));
    } else if (l.kind === 'contract') {
      add('Awarded', date(l.date) + ago(l)); add('Obligated', money(f.total)); add('With options', f.potential > f.total ? money(f.potential) : '');
      { const w = work(f); add('Contract work', w.state === 'ahead' ? `Starts ${date(w.start)}` : w.state === 'underway' ? `Under way${w.start ? ` since ${date(w.start)}` : ''}${w.end ? `, to ${date(w.end)}` : ''}` : ''); }
      add('Small business', f.small === true ? 'Yes, as recorded on the award' : f.small === false ? 'No' : 'Not recorded');
      add((f.awards || []).length > 1 ? 'Awards' : 'Award', (f.awards || []).map((a) => `${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${money(a.amount)}</a>` : money(a.amount)} on ${date(a.date)}, ${esc(a.agency)}${a.start ? `, work from ${date(a.start)}${a.end ? ` to ${date(a.end)}` : ''}` : ''}<br><span class="muted">${esc(cap(say(a.desc, 240)))}</span>`).join('<br>'));
    } else if (l.kind === 'lobby') {
      const d = winOfKind('lobby') || 30;
      add('Latest registration', date(l.date) + ago(l)); if (f.self) add('Registered for itself', 'Yes');
      if (f.recent) { add('New clients', `${n0(f.recent)} in the last ${d} days, ${n0(f.prior || 0)} in the ${d} days before`); add('Clients named', esc(list((f.clients || []).map((c) => c.name)))); }
      add('Lobbyists listed', f.lobbyists ? n0(f.lobbyists) : '');
    } else if (l.kind === 'office') { add('Certificate issued', date(l.date) + ago(l)); add('Office space', f.sqft ? `${n0(f.sqft)} square feet` : 'Size not stated'); add('New occupant', f.newOccupant ? 'Yes, per the certificate' : 'Not stated'); add('Zoning use', esc(f.zoningUse ? cap(say(f.zoningUse.replace(/\s-\s?(?=\w)/g, ', '))) : ''));
    } else if (l.kind === 'jobs') { add('First posted', date(l.date) + ago(l)); add((f.jobs || []).length > 1 ? 'Office jobs open' : 'Office job open', jobLines(f)); add('Other area jobs', f.hiringHere ? n0(f.hiringHere) : ''); }
    add('Employer type', esc(f.segmentLabel || (data.segments || {})[f.segment] || ''));
    if (f.nonprofit && f.nonprofit.revenue) add('Yearly revenue', `${money(f.nonprofit.revenue)}, per the IRS`);
    return rows;
  }
  const jobLines = (f) => (f.jobs || []).map((j) => `${j.url ? `<a href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.title)}</a>` : esc(j.title)}, ${esc(j.city)}, posted ${date(j.date)}`).join('<br>');
  function also(l) {
    const f = l.f, rows = (f.also || []).map((a) => [esc(srcShort(a.source)), `${esc(a.text)}${a.url ? ` <a href="${esc(a.url)}" target="_blank" rel="noopener">Open</a>` : ''}`]);
    if (l.kind !== 'jobs' && f.jobCount) rows.push(['Job board', jobLines(f)]);
    if (l.kind !== 'jobs' && f.hiringHere) rows.push(['Other area jobs', `${n0(f.hiringHere)} open on its own job board`]);
    if (l.kind !== 'contract' && f.fedName && f.fedAmount) rows.push(['Federal contracts', `Federal contract recipient on USAspending as ${esc(f.fedName)}: ${words(f.fedAmount)} in the last 12 months`]);
    else if (l.kind !== 'contract' && f.fedContractor) rows.push(['Federal contracts', 'Its name matches a recipient in the federal awards read for this scan']);
    return rows;
  }
  // What these two records leave out, in the words the Sources tab uses.
  const recordNote = (l) => (['funding', 'restructure'].includes(l.kind) ? src(l.source).note || '' : '');

  // ------------------------------------------------------------ contacts
  // Area codes that serve Washington, its Virginia suburbs and suburban Maryland.
  const LOCAL = ['202', '771', '703', '571', '301', '240', '227'];
  function contactNote(c, l) {
    if (c.note) return c.note;
    if (c.role === 'Head office' && away(l)) return `This is the head office. The jobs are in ${sites(l)}.${l.lat ? " The map pin marks the head office." : ""}`;
    const d = String(c.phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (l.kind === 'lobby' && c.name && d.length >= 10 && !LOCAL.includes(d.slice(0, 3))) return 'This number is outside the area; the contact may sit in another office.';
    return '';
  }
  const roleLabel = (c, l) => (c.role === 'Head office' && !l.address ? 'Head office, not the local office' : c.role);
  function gaps(l) {
    const g = [];
    if (!l.address) g.push(l.kind === 'warn' && l.source === 'warn-dc' ? 'No address on the DC notice. Look up the DC office before mailing.' : 'No street address on this record. Look it up before mailing.');
    if (l.address && !l.zip) g.push('No ZIP code on this record, so it is not in the mailing list. Look it up before mailing.');
    { const home = (l.why || []).find((r) => r.id === 'c-home'); if (home) g.push(`${home.label.replace(/\.$/, '')}. Check the address before mailing.`); }
    if (l.f.addrFrom === 'same-scan') g.push('The address comes from another record for the same organization in this scan.');
    if (l.f.closure && l.address && !away(l) && ['ahead', 'far', 'under'].includes(timing(l))) g.push('This is the address of the site that is closing, so mail the letter before the jobs end.');
    if (!phoneOf(l)) g.push('No phone on this record. Call the main line.');
    return g;
  }

  // ------------------------------------------------------------ letters
  // Facts about Whitman used below are on whitmanjobs.com and listed in BRAND.md.
  const ADDRESS = '1707 L Street, NW, Suite 650, Washington, DC 20036', RESUMES = 'resumes@whitmanjobs.com', SITE = 'https://whitmanjobs.com';
  const JOBS_PERM = `${SITE}/job-seekers/permanent-placement-services/`, JOBS_TEMP = `${SITE}/job-seekers/temporary-placement-services/`, JOBS_OPEN = `${SITE}/job-seekers/job-listings/`;
  const WHO = `${CLIENT}, founded in 1972, places office support staff in and around Washington in temporary, temp-to-perm and permanent jobs.`;
  const PEOPLE = {
    'role-administrative-assistant': 'administrative assistants', 'role-executive-assistant': 'executive assistants', 'role-receptionist': 'receptionists', 'role-office-manager': 'office managers', 'role-office-administrator': 'office administrators',
    'role-human-resources': 'HR staff', 'role-quickbooks-expert': 'bookkeepers', 'role-legal-secretary': 'legal secretaries', 'role-legal-assistant': 'legal assistants', 'role-secretary': 'secretaries', 'role-membership-coordinator': 'membership coordinators',
    'role-clerical-support': 'clerical staff', 'role-project-coordinator': 'project coordinators', 'role-marketing-assistant': 'marketing assistants', 'role-communications-assistant': 'communications assistants', 'role-event-support': 'event support staff',
  };
  // A bookkeeper is offered only where the award's own text speaks of accounts.
  const offers = (l) => (l.products || []).filter((p) => !(l.kind === 'contract' && p.id === 'role-quickbooks-expert' && !/account|bookkeep/i.test(l.f.desc)));
  const rolesOf = (l) => offers(l).filter((p) => PEOPLE[p.id]).map((p) => PEOPLE[p.id]);
  const links = (items) => items.map((p) => `  - ${p.title}: ${p.url}`).join('\n');

  function layoffLetter(l, phone) {
    const f = l.f, past = l.kind === 'warn' && ['just', 'past'].includes(timing(l));
    let open, offer;
    if (l.kind === 'warn') {
      const at = sites(l) ? ` in ${sites(l)}` : '', t = timing(l);
      const when = t === 'nodate' ? `about upcoming layoffs${at}` : past ? `about the positions${at} that ended ${ranged(l) ? 'by' : 'on'} ${date(lastDay(l))}`
        : ranged(l) ? `about the positions${at} ending between ${date(firstDay(l))} and ${date(lastDay(l))}` : `about the positions${at} ending on ${date(firstDay(l))}`;
      open = `I saw the ${count(l) > 1 ? 'notices' : 'notice'} ${called(l)} filed with ${agencies(l)} ${when}.`;
      offer = past ? 'If office support staff were among the people who left, we would be glad to help them find their next job.' : 'If office support staff are among the people leaving, we would be glad to help them find their next job.';
    } else {
      open = `I read that ${called(l)} reported restructuring costs to the SEC on ${date(l.date)}.`;
      offer = 'If office support roles in the Washington area are affected, we would be glad to help the people in them find their next job.';
    }
    const roles = rolesOf(l), temp = (l.products || []).find((p) => p.id === 'temporary-staffing');
    return `${open} ${WHO}

${offer} When we place someone in a permanent job it costs them nothing: all fees are paid by the company that hires them, and they sign no contract. Anyone interested can send a resume to ${RESUMES}, or you can pass this letter along.

${roles.length ? `The people we place include ${list(roles)}. ` : ''}When there is a fit, we meet with the person, test their office software skills, check references and help them prepare for interviews.

${f.closure ? `If your team needs cover while the ${f.segment === 'nonoffice' ? 'site' : 'office'} closes` : 'If your team needs cover while positions are in transition'}, we also provide temporary office staff${temp ? `: ${temp.url}` : '.'}

You can reach me at ${phone}. I am glad to answer questions before you share this with anyone.

For the people leaving:
  - Permanent jobs: ${JOBS_PERM}
  - Temporary jobs: ${JOBS_TEMP}
  - Open jobs: ${JOBS_OPEN}
${links((l.products || []).filter((p) => PEOPLE[p.id] && p.url.startsWith(`${SITE}/job-seekers/`)))}`.trimEnd().replace('For the people leaving:', past ? 'For the people who left:' : l.kind === 'restructure' ? 'For anyone affected:' : 'For the people leaving:');
  }

  function hiringLetter(l, phone) {
    const f = l.f, org = called(l), roles = rolesOf(l), screened = 'Candidates are interviewed and tested on office software, with reference checks as needed.';
    let body;
    if (l.kind === 'funding') {
      body = `Congratulations on the new funding ${org} reported on ${date(l.date)}.

${WHO} A growing company usually needs an office manager, an executive assistant or HR support before long, and those are among the roles we fill.

Temp-to-perm is a good way to start. Someone works in your office first, and you make an offer once you have seen how they do. If you would rather hire directly, we do that too. ${screened}

Could we set up a 10-minute call next week to go over the roles you expect to need? My number is ${phone}. If it is too early, tell me when to check back.`;
    } else if (l.kind === 'contract' && f.adminWork) {
      const w = work(f), from = w.start && !w.many ? ` on ${date(w.start)}` : '';
      body = `Congratulations on the ${agencyName(f.agency).replace(/^(the|a) (?!federal agency)/i, '').replace('a federal agency', 'federal')} award for ${workOf(f)}.

${w.state === 'ahead' ? `The award ${w.many ? 'records show' : 'record shows'} the work starting${from || ' later'}. If some of the seats are still open, we can help you fill them.` : w.state === 'underway' ? `The award ${w.many ? 'records show the work has already started' : `record shows the work ${from ? `started${from}` : 'has already started'}`}, so your team may be in place. Over a contract people still leave or take time off, and seats get added. That is where we can help.` : 'If the work needs office support staff, we can help you find them.'} ${WHO} ${roles.length ? `For work like this we would look first at ${list(roles)}.` : ''}

${screened} We run the payroll for our temps, including taxes and withholdings, and we often fill temporary requests the same day. If a temp turns out to be the wrong fit, you call us and we sort it out.

${w.state === 'ahead' ? 'Which roles are still open?' : w.state === 'underway' ? 'Is there a seat to fill now, or leave to cover in the next few months?' : 'Which roles does the work need?'} Send me a short list, or call ${phone}, and I can tell you who we would put forward.`;
    } else if (l.kind === 'contract') {
      const w = work(f);
      body = `Congratulations on the ${awardOf(f)}.

${w.state === 'underway' ? `The award ${w.many ? 'records show' : 'record shows'} the work is already under way. Contract work brings its own scheduling, reporting and paperwork, and the load grows when someone leaves or a seat is added.` : 'Contract work brings its own scheduling, reporting and paperwork, and it often lands on people who are already busy.'} ${WHO} We can send ${roles.length ? list(roles) : 'project coordinators and office staff'} to take it on.

With temp-to-perm, someone can start as a temp and join your staff later if it works out. ${screened} We run the payroll for our temps, including taxes and withholdings.

${w.state === 'ahead' ? `The award ${w.many ? 'records show' : 'record shows'} the work starting ${w.start && !w.many ? `on ${date(w.start)}` : 'later'}. Which roles are still open?` : w.state === 'underway' ? 'Do you have a seat to fill now, or leave to cover?' : 'Which roles does the work need?'} You can reply here or call me at ${phone}.`;
    } else if (l.kind === 'lobby' && f.self && (f.recent || 0) < 3) {
      body = `I saw that ${org} registered on ${date(l.date)} to lobby for itself.

When that work moves in house, someone has to keep up with the calendar, the filings and the reporting. An assistant can take that on, so your policy staff can stay on the policy. ${WHO} ${roles.length ? `Our candidates include ${list(roles)}.` : ''}

${screened} You can hire directly, or bring someone in as a temp first and make an offer once you have seen how they do.

Is this a role you are planning for? I can send a few resumes for you to look at. My number is ${phone}.`;
    } else if (l.kind === 'lobby') {
      const law = f.segment === 'law';
      body = `I saw that ${org} has registered ${plural(f.recent, 'new client')} in the last ${winOfKind('lobby') || 30} days.

Each new client brings more scheduling, filings and reporting. ${WHO} ${law ? 'Law firms are among our clients, and the roles we fill include legal secretaries, legal assistants and receptionists.' : 'Government relations offices are among our clients, and the roles we fill include administrative, executive and communications assistants.'}

${screened} If you need help this month, we often fill temporary requests the same day. If you want to fill the role for good, you can work with someone first and make an offer later.

Who handles the added work now, and would another pair of hands help? I can send resumes, or we can talk for 10 minutes. My number is ${phone}.`;
    } else if (l.kind === 'office') {
      const moved = f.newOccupant;
      body = `${moved ? `Welcome to ${street(l)}. I saw that DC issued the certificate of occupancy for ${org} on ${date(l.date)}.` : `I saw that DC issued a certificate of occupancy for ${org} at ${street(l)} on ${date(l.date)}.`}

${moved ? 'A new office needs someone at the front desk and someone to run it, and a move is easier with temporary help.' : 'If you are moving in or making room for more people, temporary help makes the change easier.'} ${WHO}

A temp can greet visitors and answer phones ${moved ? 'during the move' : 'while things settle'}, for a few hours or a few months. When you are ready to fill the front desk or hire an office manager, we can send candidates for that too. ${screened} We run the payroll for our temps.

${moved ? 'When do you expect the office to be fully open?' : 'Is the office moving or growing?'} If you tell me the date and the roles, I can line people up for it. My number is ${phone}.`;
    } else { // jobs
      const j = (f.jobs || [])[0] || {}, more = (f.jobs || []).length - 1;
      body = `I saw that ${org} is hiring ${anA(role(j.title))} in ${j.city || l.city}. Is the role still open?

If it is, we can send you candidates. ${WHO} ${screened}

If the desk cannot wait, a temp can cover it until you hire. We often fill temporary requests the same day, and we run the payroll. You can also take someone on as a temp first and make the offer once you have seen how they do.${more > 0 ? ` We can help with the other ${more === 1 ? 'office job' : `${n0(more)} office jobs`} on your board as well.` : ''}

Reply with the job description, or call me at ${phone}, and I can tell you who we would put forward.`;
    }
    if (l.kind !== 'jobs' && f.jobCount) body += `\n\nI also see an opening for ${anA(jobTitle(l))} on your job board. We can send candidates for that one too.`;
    return `${body}\n\nOur pages on what is mentioned here:\n${links(offers(l))}`;
  }

  const letters = {
    recipients: (l) => [{ key: 'role', label: isLayoff(l) ? 'To Human Resources' : 'To the office manager or HR' }].concat(named(l) ? [{ key: 'person', label: `To ${named(l).name}` }] : []),
    // The contact is named in the address block. The records give no title, so the greeting names nobody.
    draft(l, who, s) {
      const p = named(l), phone = s.phone || '[Phone]', desk = isLayoff(l) ? 'Human Resources' : 'Office Manager or Human Resources';
      // With no street address on record the letter says so. A head office elsewhere is never put here.
      const at = (who === 'person' && p && p.address) || (l.address ? fullAddress(l) : ['[Street address]', fullAddress(l)].filter(Boolean).join('\n'));
      const body = isLayoff(l) ? layoffLetter(l, phone) : hiringLetter(l, phone);
      const sig = [s.name || '[Your name]', s.title || '[Your title]', CLIENT, ADDRESS, phone, s.email || '[Email]'].join('\n');
      return `${who === 'person' && p ? p.name : desk}\n${l.title}\n${at}\n\nHello,\n\n${body.replace(/ +\n/g, '\n')}\n\nSincerely,\n\n${sig}`;
    },
  };

  // ------------------------------------------------------------ list columns
  // A layoff lead is placed where the jobs are; its mailing address can be a head office elsewhere.
  const away = (l) => isLayoff(l) && !!l.f.site && !!l.city && l.f.site.toLowerCase() !== l.city.toLowerCase();
  const whereIs = (l) => (away(l) ? (String(l.f.place || '').startsWith(l.f.site) ? l.f.place : [l.f.site, l.f.place].filter(Boolean).join(', ')) : [l.city || l.f.site, l.zip].filter(Boolean).join(' ') || l.f.place || '');
  function dateCell(l) {
    const filed = `${l.kind === 'warn' ? 'notice' : 'filed'} ${short(l.date)}`;
    if (l.kind === 'warn') {
      const t = timing(l), e = l.toEnd == null ? l.toStart : l.toEnd;
      if (t === 'nodate') return two('No end date', cap(filed));
      if (t === 'under') return two(`Jobs end by ${short(lastDay(l))}`, `Under way, ${filed}`);
      if (t === 'just' || t === 'past') return two(`Jobs ended ${short(lastDay(l))}`, `${cap(inDays(e))}, ${filed}`);
      return two(`Jobs end ${short(l.f.effStart)}`, `${cap(inDays(l.toStart))}, ${filed}`);
    }
    return two(short(l.date), l.age ? inDays(-l.age) : 'Today');
  }
  const SIZE_ORDER = ['warn', 'contract', 'lobby', 'office', 'jobs'];
  function size(l) { // [number, shown, unit]
    const f = l.f;
    if (l.kind === 'warn') return f.workers == null ? [0, 'Not stated', 'workers'] : [f.workers, n0(f.workers), f.workers === 1 ? 'worker' : 'workers'];
    if (l.kind === 'contract') { const v = Math.max(f.potential || 0, f.total || 0); return [v, kmoney(v), f.potential > f.total ? 'with options' : 'obligated']; }
    if (l.kind === 'lobby') return f.recent ? [f.recent, n0(f.recent), f.recent === 1 ? 'new client' : 'new clients'] : [0, '', ''];
    if (l.kind === 'office') return f.sqft ? [f.sqft, n0(f.sqft), 'square feet'] : [0, '', ''];
    if (l.kind === 'jobs') return [f.jobCount, n0(f.jobCount), f.jobCount === 1 ? 'job open' : 'jobs open'];
    return [0, '', ''];
  }
  const contactCell = (l) => { const p = named(l), ph = phoneOf(l); return p ? two(esc(p.name), esc(ph)) : ph ? esc(ph) : `<span class="muted">${l.address ? 'Address only' : 'No address'}</span>`; };

  const gradeLabels = Object.fromEntries((data.grades || []).map((g, i, a) => [g.g, i === 0 ? `${g.g}, ${g.min} and up` : g.min < 0 ? `${g.g}, under ${a[i - 1].min}` : `${g.g}, ${g.min} to ${a[i - 1].min - 1}`]));
  const typeOrder = [...new Set(S.map((s) => (data.leads.find((l) => l.source === s.key) || {}).type).filter(Boolean))];

  // Sources this build was made without, on purpose. They are not failures and the page must not read that way.
  const LEFT = { 'warn-md': ['WARN notices, Maryland', 'Maryland layoff notices', "This copy was made without it, because the publisher asks that AI not read its notices. Montgomery and Prince George's counties have no WARN notices here."] };
  const leftOut = (M.without || []).map((k) => ({ key: k, name: (LEFT[k] || [k])[0], what: (LEFT[k] || [0, k])[1], why: (LEFT[k] || [0, 0, 'This copy was made without this source on purpose.'])[2] }));

  let desk = null;
  return {
    families, famMark, windowOf, whyParts, whyAlso, record, also, gaps, contactNote, roleLabel, leftOut, letters,
    whyNow: (l) => whyParts(l).concat(whyAlso(l)).filter(Boolean).join(' '),
    recordNote,
    bind: (core) => { desk = core; }, // lets the Status column sort by what was set in this browser
    storageKey: 'leaddesk-whitman-associates-status-v1',
    statuses: ['New', 'Letter sent', 'Emailed', 'Called', 'Meeting set', 'Staff requested', 'Not interested', 'Do not contact'],
    sender: { name: '', title: '', phone: '(202) 659-2111', email: 'staffing@whitmanjobs.com' },
    defaultSort: 'grade',
    search: (l) => [l.f.site, l.f.place, l.f.agency, l.f.desc, l.f.segmentLabel, ...(l.f.clients || []).map((c) => c.name), ...(l.f.jobs || []).map((j) => j.title), ...l.contacts.map((c) => c.phone)],

    filters: [
      { key: 'family', label: 'Lead family', get: (l) => l.f.family, order: ['layoff', 'hiring'], labels: { layoff: families.layoff.plural, hiring: families.hiring.plural } },
      { key: 'grade', label: 'Grade', get: (l) => l.grade, order: (data.grades || []).map((g) => g.g), labels: gradeLabels },
      { key: 'type', label: 'Lead type', get: (l) => l.type, order: typeOrder },
      { key: 'place', label: 'Area', get: (l) => l.f.place, order: M.places || [] },
      { key: 'source', label: 'Source', get: (l) => l.sources || [l.source], order: S.map((s) => s.key), labels: Object.fromEntries(S.map((s) => [s.key, s.short || s.name])) },
      { key: 'contact', label: 'Contact', get: contactKinds, order: ['Named contact', 'Phone', 'Address only', 'No address'] },
    ],

    columns: [
      { k: 'grade', t: 'Grade', desc: 1, v: (l) => l.score, r: (l) => `<span class="meter"><span class="g"><b>${l.grade}</b><span>${l.score}</span></span><i><u style="width:${l.score}%"></u></i></span>` },
      { k: 'title', t: 'Lead', v: (l) => l.title.toLowerCase(), r: (l) => `<button type="button" class="who">${famMark(l.f.family)}<span><span class="sr">${families[l.f.family].short} lead: </span>${esc(l.title)}</span></button><span class="l2"><span class="t2">${esc(l.type)}<br></span>${esc(whereIs(l))}</span>` },
      { k: 'type', t: 'Type', v: (l) => l.type, r: (l) => two(esc(l.type), l.kind === 'warn' ? esc(srcShort(l.source).replace(/ WARN$/, '')) : '') },
      { k: 'date', t: 'Date', desc: 1, v: (l) => l.f.effStart || l.date, r: dateCell },
      { k: 'size', t: 'Size', num: 1, desc: 1, v: (l) => { const n = size(l)[0]; return n ? (SIZE_ORDER.length - SIZE_ORDER.indexOf(l.kind)) * 1e12 + n : 0; }, r: (l) => { const s = size(l); return s[1] ? two(s[1] === 'Not stated' ? '<span class="muted">Not stated</span>' : s[1], s[2]) : ''; } },
      { k: 'contact', t: 'Contact', v: (l) => (named(l) || {}).name || phoneOf(l) || (l.address ? 'y' : 'z'), r: contactCell },
      { k: 'status', t: 'Status', v: (l) => (desk ? desk.statuses.indexOf(desk.statusOf(l)) : 0), r: (l, core) => { const s = core.statusOf(l); return `${s === core.statuses[0] ? `<span class="muted">${s}</span>` : `<span class="worked">${esc(s)}</span>`}`; } },
    ],

    figures(leads, statusOf) {
      const c = (t) => leads.filter(t).length, n = (t) => `<b>${n0(c(t))}</b>`, verb = (t, v) => `${n(t)} ${v}${c(t) === 1 ? 's' : ''}`, of = (k) => leads.filter((l) => l.f.family === k).length;
      return `${famMark('layoff')} <b>${n0(of('layoff'))}</b> ${families.layoff.count[of('layoff') === 1 ? 0 : 1]} and ${famMark('hiring')} <b>${n0(of('hiring'))}</b> ${families.hiring.count[of('hiring') === 1 ? 0 : 1]}, ${n((l) => l.grade === 'A')} of them grade A. ${verb(named, 'name')} a contact, ${verb(phoneOf, 'give')} a phone, and you have worked ${n((l) => statusOf(l) !== 'New')}.`;
    },
    footer: () => `<p><b>Use.</b> These are public records. Contact organizations at their published addresses, honor every request to stop, and check any phone number against the National Do Not Call Registry before calling.</p><p><b>Sources.</b> ${[...new Set(S.map((s) => esc(s.publisher)))].join('; ')}. Details are on the <a href="#sources">Sources</a> tab.</p>`,

    // The map opens on these; the place names show only while the street map is missing.
    mapCenter: [38.93, -77.05],
    places: [['Washington', 38.9, -77.02], ['Arlington', 38.875, -77.11], ['Alexandria', 38.805, -77.06], ['Bethesda', 38.985, -77.1], ['Rockville', 39.084, -77.15], ['Silver Spring', 39.02, -77.02], ['Gaithersburg', 39.145, -77.21], ['Tysons', 38.92, -77.23], ['Reston', 38.958, -77.35], ['Ashburn', 39.044, -77.49], ['Leesburg', 39.116, -77.565], ['Fairfax', 38.846, -77.306], ['Springfield', 38.78, -77.19], ['Manassas', 38.751, -77.475], ['Woodbridge', 38.658, -77.25], ['College Park', 38.985, -76.93], ['Bowie', 38.95, -76.74], ['Upper Marlboro', 38.816, -76.75], ['Laurel', 39.1, -76.85]],

    sourceFamily: (s) => (LAYOFF_KINDS.includes(s.kind) ? 'layoff' : 'hiring'),
    // Which family a rule can apply to, read from its id.
    ruleFamily: (id) => (/^(w-.*|e-warn|e-close|e-8k.*|s-(100|50|25|10|u10|na)|x-8k)$/.test(id) ? ['layoff'] : /^(t\d+|f-(top|named|office|low)|c-(mail|suite|phone|person|home))$/.test(id) ? ['layoff', 'hiring'] : ['hiring']),

    csv: {
      head: ['Lead family', 'Grade', 'Score', 'Lead type', 'Lead', 'Record date', 'Days old', 'Effective date', 'Last effective date', 'Workers affected', 'Size', 'Employer type', 'Address', 'City', 'Region', 'ZIP', 'Area', 'Contact name', 'Contact role', 'Phone', 'Address from', 'Head office address', 'Why now', 'Also on record', 'Suggested services', 'Sources', 'Record link', 'Status', 'Notes', 'Score reasons'],
      row: (l, { statusOf, noteOf }) => { const p = named(l) || l.contacts[0] || {}, s = size(l), warn = l.kind === 'warn';
        return [families[l.f.family].short, l.grade, l.score, l.type, l.title, l.date, l.age, warn ? firstDay(l) || l.f.effText || '' : '', warn && ranged(l) ? lastDay(l) : '', warn && l.f.workers != null ? l.f.workers : '', warn ? '' : [s[1], s[2]].filter(Boolean).join(' '), l.f.segmentLabel || '', l.address, l.city, l.region, l.zip, l.f.place, p.name || '', p.role || '', phoneOf(l),
          { record: 'The record', 'same-scan': 'Another record in this scan', 'dc-certificate': 'DC certificate of occupancy' }[l.f.addrFrom] || '', (headOffice(l) || {}).address || '', whyParts(l).join(' '), (l.f.also || []).map((a) => a.text).join('; '), (l.products || []).map((x) => x.title).join('; '), (l.sources || [l.source]).map(srcShort).join('; '), ((l.links || [])[0] || {}).url || '', statusOf(l), noteOf(l), (l.why || []).map((r) => `${r.label} (${r.pts > 0 ? '+' : ''}${r.pts})`).join('; ')]; },
    },
    mail: {
      head: ['Attention', 'Named contact', 'Organization', 'Address', 'City', 'Region', 'ZIP', 'Lead family', 'Lead type', 'Grade', 'Address is'],
      rows: (l) => (l.address && l.zip ? [[isLayoff(l) ? 'Human Resources' : 'Office Manager or Human Resources', (named(l) || {}).name || '', l.title, l.address, l.city, l.region, l.zip || '', families[l.f.family].short, l.type, l.grade, (l.contacts.find((c) => c.address && c.address.startsWith(l.address)) || l.contacts[0] || {}).role || '']] : []),
    },

    // Publisher statements in the publisher's own words, then the limits of each source. Returns HTML.
    statements() {
      const a = (u, text) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text)), rows = [];
      for (const s of S) {
        const st = s.statement, cr = s.credit, parts = [];
        if (st && st.text) parts.push(`"${esc(st.text)}" ${a(st.url, st.from || s.publisher)}. Read ${date(s.retrieved ? new Date(s.retrieved).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : M.asOf)}.`);
        if (cr && cr.text) parts.push(`${esc(cr.text)} ${a(cr.url, 'License')}.`);
        if (s.note) parts.push(esc(s.note));
        if (s.kind === 'contract' && s.lag) parts.push(esc(s.lag));
        if (parts.length) rows.push([s.name, parts.join(' ')]);
      }
      return rows;
    },
    howBuilt: [
      '<b>Two families.</b> A layoff lead is an employer that has told a labor agency or the SEC that jobs are ending. A hiring lead is an employer with a dated sign of growth.',
      '<b>One lead per organization.</b> Records for the same organization are combined. The others are listed on the record as "Also on record".',
      '<b>Layoffs come first.</b> An employer with both a layoff record and a growth record is one layoff lead, so it gets one letter and it is the careful one.',
      '<b>People.</b> Two kinds of contact are named, both published by a government body in a business role: the contact on a Virginia WARN notice and the contact on a lobbying registration. The contact on a lobbying registration is the one the registration gives, and can be one of the firm\'s lobbyists. Other lobbyists are only counted. Owners and officers are not read.',
      '<b>Filled addresses.</b> DC layoff notices give no address. Where a DC certificate of occupancy gives one, the lead uses it and shows its date. A head office from the DC corporate register is listed as a contact and is never used as the local address.',
    ],
    scoringNotes: ['A layoff lead is timed by the date the jobs end. Every other lead is timed by the date of its record.', 'New funding and restructuring leads have no Size points, because the amount raised and the number of jobs are in filings this page does not read.'],
    outreach: [
      '<b>Layoff Leads.</b> Write to Human Resources before the date the jobs end. Lead with placing the people who are leaving, at no cost to them. Offer temp cover in one line.',
      '<b>Restructuring.</b> Ask first. The record does not say which jobs or which offices.',
      '<b>New funding.</b> Call while the record is fresh and ask which roles come first.',
      '<b>Contracts.</b> See on the record whether the work has started. Before it starts, ask which roles are still open. Once it is under way, ask about added seats, turnover and cover.',
      '<b>Lobbying clients.</b> The registration names a contact with a phone. Say how many new clients you saw.',
      '<b>New offices.</b> Ask when the office is fully open, then offer help for that week and a front desk after it.',
      '<b>Open jobs.</b> Ask whether the role is still open before you offer candidates.',
    ],
  };
};
