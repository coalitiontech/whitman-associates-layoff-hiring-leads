// Organization names: one key per organization, readable capitals, and the name tests that
// KEEP and the employer type use.
const KEEP_UPPER = new Set('LLC LLP LP PLLC PC PA II III IV VI USA US DC VA MD NW NE SW SE AI IT JV ICF IBM KPMG CBRE BDO RSM PWC EY AARP NAACP YMCA YWCA AFL CIO SEC FCC FDA NASA GSA NIH HHS DHS DOD DOE DOI DOJ DOL DOT EPA FBI FEMA IRS OPM OIG USAID USDA VHA CMS CDC NIST NOAA NSF SSA TSA CBP ICE USCIS DLA DISA DARPA USACE NRC FAA FTC FDIC HUD HR HVAC ADA ID UK EU UN TV PR CPA CPAS MD DDS DMD ESQ FY GIS API SAAS ERP CRM FOIA PMO SETA'.split(' '));
const NO_VOWEL_WORDS = new Set('ST DR MR MRS MS LTD BLVD PKWY SVCS MGMT INTL DEPT GRP TRL HWY CT PL RD SQ LN BLDG FL STE APT BY MY FLY SKY DRY'.split(' '));
const SHORT_WORDS = new Set('THE AND FOR ART ARC ONE TWO SIX TEN NEW OLD BAY BIG SUN SEA AIR ICE CAR VAN BOX BAR FOX LEE KIM MAX RED TOP WAY WEB LAW TAX OIL GAS OAK ELM ASH BEE HUB INN SPA GYM PET CAT DOG EGG EYE EAR KEY KID MAP MED MEN NET NOW OUR OUT PAN PEN PIE POP PRO RAY RIO ROW SAN DEL DES LAS LOS LIV SOL TEA TIN TOY TRI UNI USE VET WAR WIN ZEN ZOO ACE ACT ADD AGE ALL ANY ARM BED BEN CAP CUP DAY EAT END FAR FIT FLY FUN GEM GOD GUN HAT HOT ICY INK IVY JAM JET JOB JOY LAB LAP LEG LET LIP LOT LOW MIX MUD NUT ODD OFF OWL OWN PAD PAY PIN PIT POD POT PUB PUT RAW RIB ROD RUN SAM SAY SEE SET SIP SIR SIT SKI SON SOY SUM TAP TIE TIP TOM TON TUB TUG VIA WAX WET WHO WHY YES YET YOU ZIP ALE AMY ANN BOB DAN JIM JOE KEN LEO MAE MAY NED PAT PAM RON ROY SUE TED TIM INC LTD AVE ADA BUS HIS HER ITS NOT ARE HAS WAS'.split(' '));
const SMALL = new Set('of and the for to in on at by a an or from with'.split(' '));

// Names with capitals no rule can guess.
const BRANDS = { SPACEX: 'SpaceX', COMPTIA: 'CompTIA' };
const brand = (t) => t.replace(/\b(spacex|comptia)\b/gi, (w) => BRANDS[w.toUpperCase()]);
// "us department" in an award description is the country, not the pronoun.
const country = (t) => t.replace(/\bus department of( the)? (\w+)/gi, (m, the, w) => `US Department of${the || ''} ${w[0].toUpperCase()}${w.slice(1)}`).replace(/\bus (?=(department|government|army|navy|air force|marine corps|coast guard|senate|house of|embassy|citizenship|customs|census|geological|patent)\b)/gi, 'US ');
// Readable capitals for sources that publish in capitals. Mixed-case names are left alone.
export function properName(s, street = false) {
  const t = String(s || '').replace(/\s+/g, ' ').trim(); if (!t || /[a-z]{2}/.test(t)) return brand(t);
  return brand(t.split(' ').map((w, i) => w.replace(/[A-Z0-9'’]+/g, (x, at) => {
    if (KEEP_UPPER.has(x)) return x;
    if (/\d/.test(x)) return /^\d+(ST|ND|RD|TH)$/.test(x) ? x.toLowerCase() : x;
    if (!/[AEIOUY]/.test(x) && x.length <= 5 && x.length > 1 && !NO_VOWEL_WORDS.has(x)) return x;
    if (x.length === 1 || (!street && x.length === 3 && !SHORT_WORDS.has(x))) return x; // FTI, ABT
    const l = x.toLowerCase(); if (i > 0 && at === 0 && SMALL.has(l)) return l;
    if (/^mc[a-z]{3,}$/.test(l)) return 'Mc' + l[2].toUpperCase() + l.slice(3);
    if (/^o['’][a-z]+$/.test(l)) return "O'" + l[2].toUpperCase() + l.slice(3);
    return l[0].toUpperCase() + l.slice(1);
  })).join(' '));
}
// A city: "MC LEAN" is how some agencies file McLean.
export const properCity = (s) => properName(String(s || '').toUpperCase().replace(/\s+/g, ' ').trim().replace(/^MC (?=[A-Z])/, 'MC'), true);
export const properAddress = (s) => properName(String(s || '').toUpperCase(), true).replace(/\bP\.?\s?O\.? (?=Box)/gi, 'PO ').replace(/\bNy (?=Ave)/, 'NY ').replace(/\b(Ste|Suite)\.?\s*#?\s*/i, 'Suite ').replace(/\bAvenue Nw\b/g, 'Avenue NW').replace(/\s+,/g, ',').trim();
// Award descriptions: sentence case, agency names and codes kept in capitals.
export function sentence(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim(); if (!t || /[a-z]{3}/.test(t)) return t;
  const low = t.split(' ').map((w) => { const x = w.replace(/['’]S\b/, '').replace(/[^A-Z0-9]/g, ''); return (KEEP_UPPER.has(x) && !['IT', 'US', 'PA', 'ID', 'ICE'].includes(x)) || /\d/.test(x) || (x.length > 1 && x.length <= 5 && !/[AEIOUY]/.test(x) && !NO_VOWEL_WORDS.has(x)) ? w : w.toLowerCase(); }).join(' ').replace(/(['’])S\b/g, '$1s');
  return country(low[0].toUpperCase() + low.slice(1));
}
export const unescapeHtml = (s) => String(s || '').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
  .replace(/&(amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|ndash|mdash|eacute|reg|trade);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '-', mdash: '-', eacute: 'é', reg: '', trade: '' }[e]));

const ENTITY_TAIL = /\s(INC|INCORPORATED|LLC|LLP|LP|PLLC|PC|PA|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|HOLDINGS)$/;
// One key per organization, for merging records from different publishers. '' never merges.
export function orgWords(name, whole = false) {
  let s = ' ' + unescapeHtml(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase() + ' ';
  s = s.replace(/\([^)]*\)/g, ' ').replace(/\s\/[A-Z]{2,3}\/?\s/g, ' ').replace(/(?:\bD\/B\/A\b|\bDBA\b|\bT\/A\b|\bD\.B\.A\.?)[\s\S]*$/, ' ');
  s = s.replace(/[&@+]/g, ' AND ').replace(/['’.]/g, '').replace(/[^A-Z0-9]+/g, ' ').replace(/\bAND\b/g, ' ').replace(/\s+/g, ' ').trim().replace(/^THE /, '');
  while (!whole && ENTITY_TAIL.test(s)) s = s.replace(ENTITY_TAIL, '').trim();
  return s;
}
export function orgKey(name) { const k = orgWords(name).replace(/ /g, ''); return k.length < 4 ? '' : k; }
// Name groups known to be one employer (sources/same-employer.json): a function from a name to
// its merge key. Names are cleaned as usual, with no minimum length, because a person listed them.
export function employerKey(groups = []) {
  const tight = (n) => orgWords(n).replace(/ /g, ''), known = new Map(groups.flatMap((g) => g.names.map((n) => [tight(n), `=${tight(g.names[0])}`])));
  return (name) => known.get(tight(name)) || orgKey(name);
}
// The first word of a name when it can point to one employer: 3 or more letters and not a word,
// place or institution that many names open with. '' otherwise.
const COMMON = new Set(('THE AMERICAN NATIONAL GLOBAL GENERAL UNITED FIRST CAPITAL CAPITOL WASHINGTON POTOMAC INTERNATIONAL WORLD UNIVERSAL FEDERAL PUBLIC COMMUNITY CENTRAL METRO METROPOLITAN ATLANTIC PACIFIC EASTERN WESTERN NORTHERN SOUTHERN NORTH SOUTH EAST WEST MID NEW OLD ONE '
  + 'ADVANCED APPLIED INTEGRATED STRATEGIC PREMIER PROFESSIONAL MANAGEMENT CONSULTING BUSINESS FINANCIAL TECHNOLOGY TECHNOLOGIES TECHNICAL SYSTEMS SOLUTIONS SERVICES DATA DIGITAL CYBER INFORMATION SOFTWARE CLOUD DEFENSE SECURITY ENERGY HEALTH HEALTHCARE MEDICAL EDUCATION LEGAL LAW '
  + 'ALLIANCE ASSOCIATION ASSOCIATED CENTER COALITION COUNCIL COMMITTEE DEPARTMENT FOUNDATION INSTITUTE SOCIETY UNIVERSITY COLLEGE SCHOOL BANK DEMOCRATIC REPUBLICAN '
  + 'VIRGINIA MARYLAND COLUMBIA DISTRICT ARLINGTON ALEXANDRIA FAIRFAX RESTON HERNDON TYSONS BETHESDA ROCKVILLE MONTGOMERY PRINCE GEORGETOWN DULLES CHESAPEAKE').split(' '));
export const tellingWord = (name) => { const w = orgWords(name).split(' ')[0]; return /^[A-Z]{3,}$/.test(w) && !COMMON.has(w) ? w : ''; };
// The key for the federal recipient lookup: a name too short to merge on ("DCS Corporation") is kept whole.
export const fedKey = (name) => orgKey(name) || orgWords(name, true).replace(/ /g, '');
// The same organization, for a check between two names that should already match: names too
// short for a key ("EAB") are compared whole.
export const sameOrg = (a, b) => (orgKey(a) ? orgKey(a) === orgKey(b) : !!orgWords(a, true) && orgWords(a, true) === orgWords(b, true));
// A street line without its suite, in one spelling: "7171 Wimsatt Road" and "7171 WIMSATT RD." match.
const SHORT = { STREET: 'ST', AVENUE: 'AVE', ROAD: 'RD', BOULEVARD: 'BLVD', DRIVE: 'DR', LANE: 'LN', PLACE: 'PL', COURT: 'CT', PARKWAY: 'PKWY', HIGHWAY: 'HWY', CIRCLE: 'CIR', PIKE: 'PIKE', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHWEST: 'NW', NORTHEAST: 'NE', SOUTHWEST: 'SW', SOUTHEAST: 'SE' };
export const streetKey = (s) => String(s || '').toUpperCase().replace(/\b(SUITE|STE|FLOOR|FL|UNIT|ROOM|RM)\b.*$|#.*$/, '').replace(/[^A-Z0-9 ]+/g, ' ').trim().split(/\s+/).map((w) => SHORT[w] || w).join(' ');

// ------------------------------------------------------------ name tests
const U = (s) => ` ${String(s || '').toUpperCase().replace(/[.,'’]/g, '').replace(/[^A-Z0-9&]+/g, ' ').trim()} `;
const MEMBER = /\b(ASSOCIATION|ASSN|SOCIETY|FEDERATION|FOUNDATION|COALITION|LEAGUE|INSTITUTE|UNION)\b/;
export const isGovernment = (n) => { const s = U(n); return !MEMBER.test(s) && /\b(DEPARTMENT OF|DEPT OF|US (GOVERNMENT|ARMY|NAVY|AIR FORCE|HOUSE|SENATE|COURTS?|DISTRICT COURT)|UNITED STATES(?! [A-Z]+ (INC|LLC|CORP))|GSA|DHS|CISA|USDA|USAID|PENTAGON|GENERAL SERVICES ADMINISTRATION|GOVERNMENT OF|DISTRICT OF COLUMBIA|DC (GOVERNMENT|GOVT|DEPARTMENT|PUBLIC SCHOOLS|PUBLIC LIBRARY|HOUSING AUTHORITY|WATER)|(ARLINGTON|FAIRFAX|MONTGOMERY|LOUDOUN|PRINCE WILLIAM|PRINCE GEORGES) COUNTY( GOVERNMENT| PUBLIC SCHOOLS| SCHOOLS| BOARD| SHERIFFS?)?(?= $)|COUNTY (GOVERNMENT|OF)|CITY OF|TOWN OF|COMMONWEALTH OF|STATE OF|EMBASSY|CONSULATE|WMATA|WASHINGTON METROPOLITAN AREA TRANSIT|PUBLIC SCHOOLS|POLICE DEPARTMENT|METROPOLITAN POLICE|FIRE DEPARTMENT|FIRE AND EMS|SHERIFFS? OFFICE|PUBLIC DEFENDER SERVICE|SUPERIOR COURT|DC COURTS|ADVISORY NEIGHBORHOOD COMMISSION|(HOUSING|AIRPORTS|TRANSIT) AUTHORITY|OFFICE OF THE (MAYOR|ATTORNEY GENERAL|CHIEF FINANCIAL OFFICER|INSPECTOR GENERAL)|FEDERAL BUREAU|LIBRARY OF CONGRESS|SOCIAL SECURITY ADMINISTRATION|BUREAU OF (?!NATIONAL AFFAIRS))\b/.test(s); };
export const isStaffing = (n) => /\b(STAFFING|RECRUIT(ING|ERS?|MENT)|TALENT (SOLUTIONS|ACQUISITION|GROUP|PARTNERS)|TEMPORARY (SERVICES|HELP)|TEMPS|EMPLOYMENT (AGENCY|SERVICES)|PERSONNEL (SERVICES|AGENCY)|ROBERT HALF|CONTEMPORARIES|ADECCO|RANDSTAD|MANPOWER|KELLY SERVICES|AEROTEK|TEKSYSTEMS|INSIGHT GLOBAL|KFORCE|SEARCH GROUP|EXECUTIVE SEARCH)\b/.test(U(n));
const FIRST = new Set('JAMES JOHN ROBERT MICHAEL WILLIAM DAVID RICHARD JOSEPH THOMAS CHARLES CHRISTOPHER DANIEL MATTHEW ANTHONY DONALD STEVEN PAUL ANDREW JOSHUA KENNETH KEVIN BRIAN TIMOTHY RONALD GEORGE JASON EDWARD JEFFREY JACOB GARY NICHOLAS ERIC JONATHAN STEPHEN LARRY JUSTIN SCOTT BRANDON BENJAMIN SAMUEL GREGORY FRANK PATRICK RAYMOND JACK DENNIS JERRY TYLER AARON JOSE ADAM NATHAN HENRY PETER KYLE WALTER ETHAN JEREMY HAROLD KEITH CHRISTIAN ROGER NOAH GERALD CARL TERRY SEAN ARTHUR LAWRENCE JESSE DYLAN BRYAN JOE BILLY BRUCE ALBERT WILLIE GABRIEL ALAN JUAN WAYNE ROY RALPH RANDY EUGENE VINCENT RUSSELL LOUIS PHILIP BOBBY MARY PATRICIA JENNIFER LINDA ELIZABETH BARBARA SUSAN JESSICA SARAH KAREN LISA NANCY BETTY SANDRA MARGARET ASHLEY KIMBERLY EMILY DONNA MICHELLE CAROL AMANDA MELISSA DEBORAH STEPHANIE REBECCA SHARON LAURA CYNTHIA DOROTHY AMY KATHLEEN ANGELA SHIRLEY EMMA BRENDA PAMELA NICOLE ANNA SAMANTHA KATHERINE CHRISTINE HELEN DEBRA RACHEL CAROLYN JANET MARIA CATHERINE HEATHER DIANE OLIVIA JULIE JOYCE RUTH VIRGINIA LAUREN KELLY CHRISTINA JOAN EVELYN JUDITH ANDREA HANNAH MEGAN CHERYL JACQUELINE MARTHA TERESA GLORIA SARA JANICE ANN KATHRYN SOPHIA FRANCES JEAN ALICE JUDY ISABELLA JULIA GRACE AMBER DENISE DANIELLE MARILYN BEVERLY THERESA DIANA NATALIE BRITTANY DORIS KAYLA ALEXIS LORI MOHAMMED MOHAMED AHMED ALI FATIMA AISHA CARLOS LUIS MIGUEL ANA ROSA TED TIM MARK MIKE STEVE DAVE DAN MATT CHRIS JEFF GREG KEN BOB JIM TOM RICK BILL ED TONY ALEX'.split(' '));
const BUSINESS = /\b(INC|LLC|LLP|LP|PLLC|PC|PA|CORP|CORPORATION|CO|COMPANY|LTD|GROUP|PARTNERS|ASSOCIATES?|STUDIOS?|DESIGNS?|CONSULTING|CONSULTANTS?|SERVICES?|SOLUTIONS|SYSTEMS|LAW|OFFICES?|FIRM|CENTER|INSTITUTE|FOUNDATION|SOCIETY|COUNCIL|MEDIA|MEDICAL|DENTAL|THERAPY|HEALTH|CAPITAL|STRATEGIES|GLOBAL|INTERNATIONAL|ENTERPRISES?|AGENCY|SCHOOL|ACADEMY|CHURCH|TRUST|BANK|REALTY|PROPERTIES|MANAGEMENT|TECHNOLOG\w+|ADVISORS?|AND)\b|&|\d/;
// A name that is only a person's: two or three plain words opening with a common first name.
export function looksPersonal(n) {
  const s = U(n).replace(/\b(MR|MRS|MS|DR|MD|PHD|ESQ|JR|SR|II|III|CPA|DDS|LCSW|LICSW)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || BUSINESS.test(s)) return false; const w = s.split(' ');
  return w.length >= 2 && w.length <= 3 && FIRST.has(w[0]) && w.slice(1).every((x) => /^[A-Z-]+$/.test(x));
}
const tokens = (n) => U(n).replace(/\b(MR|MRS|MS|DR|HON|ESQ|JR|SR|II|III|INC|LLC|PC|PLLC|[A-Z])\b/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
export const samePerson = (a, b) => !!tokens(a) && tokens(a) === tokens(b);

// ------------------------------------------------------------ employer type
// Whole words in any case, tested in this order: the first that matches wins.
const WORDS = [
  ['nonoffice', /\b(RESTAURANTS?|GRILL|CAFE|PIZZA|KITCHENS?|SALON|BARBER|SPA|JANITORIAL|CLEANING|CONSTRUCTION|BUILDERS|CONTRACTING|LANDSCAPING|TRUCKING|AUTO|TOWING|HVAC|PLUMBING|ELECTRIC|ROOFING|LAUNDRY|BREWING|FARMS|FOODS|MANUFACTURING|WAREHOUSE|LOGISTICS|HOTEL)\b/],
  ['law', /\b(LAW|ATTORNEYS|LEGAL)\b/],
  ['association', /\b(ASSOCIATION|SOCIETY|COUNCIL|FEDERATION|CHAMBER|LEAGUE|ALLIANCE|COALITION)\b/],
  ['nonprofit', /\b(FOUNDATION|INSTITUTE|TRUSTEES)\b/],
  ['health', /\b(MEDICAL|DENTAL|HEALTH|CLINIC|SURGERY|THERAPY|PHARMA|PHARMACEUTICALS|THERAPEUTICS)\b/],
  ['education', /\b(UNIVERSITY|COLLEGE|SCHOOL|ACADEMY)\b/],
  ['govrel', /\b(PUBLIC AFFAIRS|GOVERNMENT RELATIONS|GOVERNMENT AFFAIRS|ADVOCACY|STRATEGIES|POLICY)\b/],
  ['marketing', /\b(MEDIA|COMMUNICATIONS|MARKETING|PUBLIC RELATIONS|ADVERTISING)\b/],
  ['finance', /\b(CAPITAL|BANK|FINANCIAL|SECURITIES|INSURANCE|WEALTH|MORTGAGE)\b/],
  ['property', /\b(REALTY|REAL ESTATE|PROPERTY MANAGEMENT)\b/],
  ['tech', /\b(TECHNOLOGY|TECHNOLOGIES|SOFTWARE|SYSTEMS|DATA|CYBER|AI|LABS|DIGITAL|ANALYTICS|CLOUD)\b/],
  ['consulting', /\b(CONSULTING|CONSULTANTS|ADVISORS|ADVISORY|ARCHITECTS|ENGINEERS|ENGINEERING|ACCOUNTING|CPA|PARTNERS)\b/],
];
// forProfit: the name belongs to a company that sells securities, so "league" or "society" in it
// is a brand, not a membership body. LLC, LP and LLP in the name say the same.
export function segmentByName(n, forProfit = false) {
  const s = U(n), company = forProfit || /\b(LLC|LLP|LP|LLLP)\b/.test(s); const hit = WORDS.filter(([k]) => !company || (k !== 'association' && k !== 'nonprofit')).find(([k, re]) => re.test(s) || (k === 'nonprofit' && /\.org\b/i.test(String(n).trim()))); return hit ? hit[0] : '';
}
const pick = (table, code) => { const hit = table.find(([re]) => re.test(code)); return hit ? hit[1] : ''; };
// A NAICS code on a notice describes the site that is closing, so a plant or a store is nonoffice.
const NAICS = [[/^5411/, 'law'], [/^(5415|5112|518|519)/, 'tech'], [/^5418/, 'marketing'], [/^(541|5611|5614|55)/, 'consulting'], [/^52/, 'finance'], [/^531/, 'property'], [/^61/, 'education'], [/^62/, 'health'], [/^8139/, 'association'], [/^813/, 'nonprofit'], [/^(11|21|22|23|31|32|33|42|44|45|48|49|5613|5616|5617|562|71|72|81)/, 'nonoffice']];
export const segmentByNaics = (c) => (/^\d{2,6}$/.test(String(c || '')) ? pick(NAICS, String(c)) : '');
// An SIC code describes a company whose head office is in the area: outside the list it is an office.
const SIC = [[/^8111/, 'law'], [/^737/, 'tech'], [/^(80|2834|2836|8731)/, 'health'], [/^87[0-4]/, 'consulting'], [/^65/, 'property'], [/^6[0-7]/, 'finance'], [/^82/, 'education'], [/^86/, 'association'], [/./, 'office']];
export const segmentBySic = (c) => { const n = String(c || '').trim(); return /^\d{3,4}$/.test(n) && +n ? pick(SIC, n.padStart(4, '0')) : ''; };
