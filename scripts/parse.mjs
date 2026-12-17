// Reading pages: WARN tables, their dates and addresses. No requests here, so every function
// can be tested alone.
import { unescapeHtml, properCity } from './names.mjs';
import { NAMES, stateCode } from './area.mjs';

// ------------------------------------------------------------ HTML tables
const cellText = (h) => unescapeHtml(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '; ').replace(/<[^>]*>/g, ' '))
  .replace(/\s+/g, ' ').replace(/\s+([;,.])/g, '$1').replace(/(;\s*)+/g, '; ').replace(/^[;\s]+|[;\s]+$/g, '').trim();
// Every row of every table, as arrays of cell text.
export const tables = (html) => [...String(html).matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((t) =>
  [...t[0].matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>|<\/tr>)/gi)].map((r) => [...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<\/t[dh]>|<t[dh]\b|$)/gi)].map((c) => cellText(c[1]))).filter((r) => r.length));
// Rows of the tables whose heading row holds every word in `need`, with columns found by a
// heading word. Returns null when no table on the page has that heading: the layout changed.
export function tableRows(html, columns) {
  const out = []; let found = false;
  for (const t of tables(html)) {
    const at = t.findIndex((r) => columns.filter(([, re]) => r.some((c) => re.test(c))).length >= Math.ceil(columns.length * 0.7)); if (at < 0) continue;
    found = true; const head = t[at], taken = new Set();
    // By heading where it matches, otherwise by position: headings carry typos.
    const idx = columns.map(([, re], i) => { let k = head.findIndex((c, j) => !taken.has(j) && re.test(c)); if (k < 0) k = i; taken.add(k); return k; });
    for (const r of t.slice(at + 1)) if (r.length >= 3) out.push(Object.fromEntries(columns.map(([key], i) => [key, r[idx[i]] || ''])));
  }
  return found ? out : null;
}

// ------------------------------------------------------------ dates and counts
const MONTH = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const iso = (y, m, d) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const t = new Date(s + 'T00:00:00Z'); return isNaN(t) || t.toISOString().slice(0, 10) !== s || y < 2000 || y > 2100 ? '' : s; };
const DATE = /(?:(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b)|(?:\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?)/gi;
// "May 19 - June 2, 2026", "September 11 - 23, 2026", "October 2, 2026 - July 31, 2027",
// "02/08/2027", "TBD". A year left out is the one that follows it; if the notice is still
// ahead of its own start, the year rolls back. Returns { start, end, text }.
export function dateRange(text) {
  const t = String(text || '').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  const found = [...t.matchAll(DATE)].map((m) => (m[1] ? { y: +m[3] < 100 ? 2000 + +m[3] : +m[3], m: +m[1], d: +m[2] } : { y: +m[6] || 0, m: MONTH.indexOf(m[4].toLowerCase()) + 1, d: +m[5] }));
  // "September 11 - 23, 2026": the second date is only a day and a year.
  const day = t.match(/[a-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?\s*(?:-|to|through)\s*(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i);
  if (found.length === 1 && day) found.push({ y: +day[2], m: found[0].m, d: +day[1] });
  if (found.length > 1 && !found[0].y) { const b = found[1]; found[0].y = b.y - (found[0].m > b.m ? 1 : 0); }
  for (const x of found) if (!x.y) x.y = (found.find((o) => o.y) || {}).y || 0;
  const ds = found.filter((x) => x.y).map((x) => iso(x.y, x.m, x.d)).filter(Boolean).sort();
  return { start: ds[0] || '', end: ds.length > 1 && ds[ds.length - 1] !== ds[0] ? ds[ds.length - 1] : '', text: t };
}
export const oneDate = (t) => dateRange(t).start;
export const count = (t) => { const m = String(t || '').replace(/,(?=\d{3})/g, '').match(/\d+/); return m ? +m[0] : null; };

// ------------------------------------------------------------ addresses on notices
const PLACE_WORDS = [...NAMES.nova, ...NAMES.mont, ...NAMES.pg, 'ARLINGTON', 'ALEXANDRIA', 'WASHINGTON', 'BALTIMORE', 'COLUMBIA'].sort((a, b) => b.length - a.length);
const STATE = /[,;\s]+(Virginia|Maryland|District of Columbia|D\.?C\.?|[A-Z]{2})\.?$/;
// "4800 Westfields Blvd; Chantilly, VA 20151" or "200 Sample Street, Suite 500 Oxon Hill, MD 20745".
export function parseAddress(text) {
  let t = String(text || '').replace(/\s+/g, ' ').replace(/[;,\s]+$/, '').trim(); const out = { address: '', city: '', region: '', zip: '' };
  const z = t.match(/[;,\s]*\b(\d{5})(-\d{4})?$/); if (z) { out.zip = z[1]; t = t.slice(0, z.index).trim(); }
  const s = t.match(STATE); if (s) { out.region = stateCode(s[1]); t = t.slice(0, s.index).trim(); }
  const parts = t.split(/\s*[;,]\s*/).filter(Boolean);
  if ((z || s) && parts.length && !/\d/.test(parts[parts.length - 1]) && !/^(suite|floor|unit)\b/i.test(parts[parts.length - 1])) out.city = parts.pop();
  else if (z || s) { const last = (parts[parts.length - 1] || ''), hit = PLACE_WORDS.find((p) => last.toUpperCase().replace(/[.']/g, '').endsWith(' ' + p)); if (hit) { out.city = last.slice(-hit.length).trim(); parts[parts.length - 1] = last.slice(0, -hit.length).trim(); } }
  out.address = parts.join(', '); out.city = properCity(out.city);
  return out;
}
// "Example Systems; 100 Sample Drive, Suite 500; Herndon, VA 20170"
export function companyAndAddress(cell) {
  const p = String(cell || '').split(';').map((x) => x.trim()).filter(Boolean); let i = 1;
  // A name split over two lines: the address starts at the first part that opens with a number or a PO box.
  while (i < p.length - 1 && !/^(\d|P\.?\s?O\.?|One |Two )/i.test(p[i])) i++;
  if (i === p.length - 1 && p.length > 1 && !/\d/.test(p[i])) i = 1;
  return { name: p.slice(0, i).join(' ').trim(), ...parseAddress(p.slice(i).join('; ')) };
}
export const fullAddress = (a, city, region, zip) => [a, city, `${region || ''} ${zip || ''}`.trim()].filter(Boolean).join(', ');
// Assigned North American area codes (US, territories, Canada, Caribbean, toll-free). A number
// under any other code is a typing error on the record, so it is left out. Numbers here are in
// no text on the page; a code added later only means its phone is not shown until it is listed.
const AREA_CODES = new Set(('201 202 203 204 205 206 207 208 209 210 212 213 214 215 216 217 218 219 220 223 224 225 226 227 228 229 231 234 235 236 239 240 242 246 248 249 250 251 252 253 254 256 257 260 262 263 264 267 268 269 270 272 274 276 279 281 283 284 289 '
  + '301 302 303 304 305 306 307 308 309 310 312 313 314 315 316 317 318 319 320 321 323 324 325 326 327 329 330 331 332 334 336 337 339 340 341 343 345 346 347 350 351 352 353 354 357 360 361 363 364 365 367 368 369 380 382 385 386 '
  + '401 402 403 404 405 406 407 408 409 410 412 413 414 415 416 417 418 419 423 424 425 428 430 431 432 434 435 436 437 438 440 441 442 443 445 447 448 450 457 458 463 464 465 468 469 470 471 472 473 474 475 478 479 480 483 484 '
  + '501 502 503 504 505 506 507 508 509 510 512 513 514 515 516 517 518 519 520 530 531 534 539 540 541 548 551 557 559 561 562 563 564 567 570 571 572 573 574 575 579 580 581 582 584 585 586 587 '
  + '601 602 603 604 605 606 607 608 609 610 612 613 614 615 616 617 618 619 620 621 623 624 626 628 629 630 631 636 639 640 641 645 646 647 649 650 651 656 657 658 659 660 661 662 664 667 669 670 671 672 678 679 680 681 682 683 684 686 689 '
  + '701 702 703 704 705 706 707 708 709 712 713 714 715 716 717 718 719 720 721 724 725 726 727 728 729 730 731 732 734 737 738 740 742 743 747 748 753 754 757 758 760 762 763 765 767 769 770 771 772 773 774 775 778 779 780 781 782 784 785 786 787 '
  + '800 801 802 803 804 805 806 807 808 809 810 812 813 814 815 816 817 818 819 820 821 825 826 828 829 830 831 832 833 835 837 838 839 840 843 844 845 847 848 849 850 854 855 856 857 858 859 860 861 862 863 864 865 866 867 868 869 870 872 873 876 877 878 879 888 '
  + '901 902 903 904 905 906 907 908 909 910 912 913 914 915 916 917 918 919 920 924 925 928 929 930 931 934 936 937 938 939 940 941 942 943 945 947 948 949 951 952 954 956 959 970 971 972 973 975 978 979 980 983 984 985 986 989').split(' '));
export const phone = (p) => { const d = String(p || '').replace(/\D/g, '').replace(/^1(?=\d{10})/, ''); return d.length === 10 && AREA_CODES.has(d.slice(0, 3)) && /[2-9]/.test(d[3]) ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : ''; };
