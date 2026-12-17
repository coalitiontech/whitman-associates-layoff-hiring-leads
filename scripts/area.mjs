// The service area: which of the client's six places a record belongs to, and where its ZIP
// sits on the map. ZIP lists and place names are the client's service area; centroids come from the
// Census ZCTA gazetteer, saved in sources/zip-centroids.json by scripts/fetch-zips.mjs.
import { readFileSync } from 'node:fs';

export const PLACES = { dc: 'Washington, DC', arl: 'Arlington County', alx: 'Alexandria', nova: 'Northern Virginia', mont: 'Montgomery County', pg: "Prince George's County" };
const nums = (s) => s.trim().split(/\s+/);
const names = (s) => s.split(',').map((x) => x.trim().toUpperCase());
const run = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));

export const ZIPS = {
  arl: run(22201, 22246),
  alx: run(22301, 22350),
  nova: nums(`20101 20102 20103 20104 20105 20108 20109 20110 20111 20112 20113 20117 20118 20120 20121 20122 20124 20129 20131 20132 20134 20136 20141 20143 20146 20147 20148 20149 20151 20152 20153 20155 20156 20158 20159 20160 20163 20164 20165 20166 20167 20168 20169 20170 20171 20172 20175 20176 20177 20178 20180 20181 20182 20184 20190 20191 20192 20194 20195 20196 20197 22003 22004 22005 22006 22007 22008 22009 22010 22011 22012 22013 22014 22015 22025 22026 22027 22030 22031 22032 22033 22034 22035 22036 22037 22038 22039 22040 22041 22042 22043 22044 22046 22060 22066 22067 22079 22081 22082 22095 22096 22101 22102 22103 22106 22107 22108 22109 22116 22118 22119 22121 22122 22124 22125 22134 22135 22150 22151 22152 22153 22158 22159 22160 22161 22172 22180 22181 22182 22183 22185 22191 22192 22193 22194 22195 22199`),
  mont: nums(`20812 20813 20814 20815 20816 20817 20818 20824 20825 20827 20830 20832 20833 20837 20838 20839 20841 20842 20847 20848 20849 20850 20851 20852 20853 20854 20855 20859 20860 20861 20862 20866 20868 20871 20872 20874 20875 20876 20877 20878 20879 20880 20882 20883 20884 20885 20886 20889 20891 20892 20894 20895 20896 20898 20899 20901 20902 20903 20904 20905 20906 20907 20908 20910 20911 20912 20913 20914 20915 20916 20918 20993 20997`),
  pg: nums(`20607 20608 20613 20623 20697 20703 20704 20705 20706 20707 20708 20709 20710 20712 20715 20716 20717 20718 20719 20720 20721 20722 20725 20726 20731 20735 20737 20738 20740 20741 20742 20743 20744 20745 20746 20747 20748 20749 20750 20752 20753 20757 20762 20768 20769 20770 20771 20772 20773 20774 20775 20781 20782 20783 20784 20785 20787 20788 20791 20792`),
};
export const NAMES = {
  nova: names(`Annandale, Fairfax, Fairfax Station, Falls Church, Vienna, Mclean, Mc Lean, Tysons, Tysons Corner, Reston, Herndon, Chantilly, Centreville, Clifton, Burke, Springfield, North Springfield, West Springfield, Lorton, Fort Belvoir, Ft Belvoir, Great Falls, Oakton, Merrifield, Dunn Loring, Newington, Mount Vernon, Oak Hill, Baileys Crossroads, Kingstowne, Ashburn, Leesburg, Sterling, Dulles, Aldie, Purcellville, Hamilton, South Riding, Stone Ridge, Brambleton, Lansdowne, Middleburg, Round Hill, Lovettsville, Waterford, Paeonian Springs, Potomac Falls, Woodbridge, Lake Ridge, Manassas, Manassas Park, Dumfries, Triangle, Quantico, Gainesville, Haymarket, Bristow, Nokesville, Occoquan, Catharpin, Dale City, Montclair`),
  mont: names(`Bethesda, Chevy Chase, Rockville, North Bethesda, North Potomac, Potomac, Gaithersburg, Montgomery Village, Germantown, Silver Spring, Wheaton, Kensington, Takoma Park, Olney, Brookeville, Sandy Spring, Ashton, Burtonsville, Spencerville, Clarksburg, Boyds, Damascus, Poolesville, Dickerson, Derwood, Garrett Park, Glen Echo, Cabin John, Barnesville, Beallsville, Washington Grove, Aspen Hill`),
  pg: names(`Beltsville, College Park, Hyattsville, Riverdale, Riverdale Park, Greenbelt, Lanham, Landover, New Carrollton, Bowie, Glenn Dale, Largo, Upper Marlboro, Mitchellville, Capitol Heights, District Heights, Forestville, Suitland, Temple Hills, Oxon Hill, Fort Washington, National Harbor, Clinton, Cheverly, Bladensburg, Brentwood, Mount Rainier, Laurel, Accokeek, Brandywine, Andrews Afb, Joint Base Andrews, Camp Springs, Hillcrest Heights, Cheltenham, Aquasco, Berwyn Heights, Adelphi, Landover Hills, Glenarden, Springdale`),
};
const BY_ZIP = new Map(Object.entries(ZIPS).flatMap(([k, zs]) => zs.map((z) => [z, k])));
const CITY = { VA: [['ARLINGTON', 'arl'], ['ALEXANDRIA', 'alx'], ...NAMES.nova.map((n) => [n, 'nova'])], MD: [...NAMES.mont.map((n) => [n, 'mont']), ...NAMES.pg.map((n) => [n, 'pg'])] };
const isDcZip = (z) => /^20[0-5]\d\d$/.test(z) && !/^201/.test(z);

// Edit distance with a swap of two neighbours counted once; stops early past `max`.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const clean = (s) => String(s || '').toUpperCase().replace(/[.']/g, '').replace(/\s+/g, ' ').trim();
export const stateCode = (s) => { const u = clean(s); return /^(DC|D C|DISTRICT OF COLUMBIA|WASHINGTON DC)$/.test(u) ? 'DC' : /^(VA|VIRGINIA)$/.test(u) ? 'VA' : /^(MD|MARYLAND)$/.test(u) ? 'MD' : u; };
export const zip5 = (z) => ((String(z || '').match(/\b\d{5}(?=\b|-|\d{4}\b)/) || [''])[0]);

// A place key from a city name and state. `fuzz` letters may differ (agencies misspell cities);
// short names must match exactly.
export function placeByCity(city, state, fuzz = 1) {
  const st = stateCode(state); let c = clean(city).replace(/,? (VA|MD|DC)$/, '');
  if (st === 'DC') return 'dc';
  const list = CITY[st] || []; const hit = list.find(([n]) => n === c);
  if (hit) return hit[1];
  if (fuzz && c.length >= 6) { const near = list.map(([n, k]) => [editDistance(n, c, fuzz), k, n]).filter(([d, , n]) => d <= fuzz && n.length >= 6).sort((a, b) => a[0] - b[0])[0]; if (near) return near[1]; }
  return '';
}
// ZIP first where there is one, otherwise the city name. Returns a PLACES key or ''.
export function placeKey({ zip, city, state, fuzz = 1 }) {
  const z = zip5(zip);
  if (z) return BY_ZIP.get(z) || (isDcZip(z) ? 'dc' : '');
  return placeByCity(city, state, fuzz);
}
export const placeOf = (x) => PLACES[placeKey(x)] || '';

// "Remote, United States; Washington, District of Columbia, United States" -> first place in
// the area, as { key, city, state }. The state has to be there: "Washington" alone could be
// the state on the other coast.
export function areaInText(text) {
  for (const part of String(text || '').split(/[;|/\n]|\bor\b/i)) {
    const t = clean(part).replace(/,? (UNITED STATES|USA|US)( OF AMERICA)?$/, '').replace(/\s*\(.*?\)/g, '');
    if (/\bWASHINGTON,? (DC|D C|DISTRICT OF COLUMBIA)\b/.test(t) || /^(DC|DISTRICT OF COLUMBIA|WASHINGTON METRO.*|DC METRO.*)$/.test(t)) return { key: 'dc', city: 'Washington', state: 'DC' };
    const m = t.match(/([A-Z .]+?),? (VIRGINIA|VA|MARYLAND|MD)\b/); if (!m) continue;
    const key = placeByCity(m[1].trim(), m[2], 0); if (key) return { key, city: m[1].trim(), state: stateCode(m[2]) };
  }
  return null;
}

// ------------------------------------------------------------ map positions
let centroids = null;
const load = () => (centroids ||= JSON.parse(readFileSync(new URL('../sources/zip-centroids.json', import.meta.url), 'utf8')).zips);
export const centroid = (zip) => { const c = load()[zip5(zip)]; return c ? { lat: c[0], lon: c[1] } : null; };
export const miles = (a, b) => { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 3959; };
export const zipKey = (z) => BY_ZIP.get(z) || (isDcZip(z) ? 'dc' : '');
