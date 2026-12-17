// view.js: the render layer for the `map-list` layout in DESIGN-BRIEF.md.
// Filters run across the top. The list is on the left. The right column holds the map and,
// below it, the open record. State, filters, sorting, status, notes and CSV come from core.js;
// columns, facts, why-now lines and letters come from config.js.
// The map is drawn here, so the page has no map library to load from somewhere else.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const data = window.__DATA__ || { meta: {}, leads: [], sources: [], rules: [], grades: [] };
  const fmt = LeadCore.formatters(data.meta || {});
  const cfg = window.LEAD_CONFIG(data, fmt);
  const core = LeadCore.create(data, cfg); cfg.bind(core);
  const { esc, n0, date, short } = fmt;
  const M = data.meta || {};
  const S = data.sources || [];
  const FAM = cfg.families, fam = cfg.famMark;
  const LIMIT = 250;
  let rows = [], limit = LIMIT, selected = null, place = null; // place: the map point the list is narrowed to
  const stacked = window.matchMedia('(max-width: 900px)');
  const plural = (n, one, many) => `${n0(n)} ${n === 1 ? one : many || one + 's'}`;

  // ------------------------------------------------------------ source health (meta.health from collect.mjs)
  const HL = M.health || null;
  const LEVEL = { ok: 'ok', partial: 'note', delayed: 'note', capped: 'wait', paused: 'wait', down: 'bad', auth: 'bad', manual: 'manual' };
  const SHORT = { ok: 'Connected', partial: 'Some lookups deferred', delayed: 'Delayed', capped: 'Rate limited', paused: 'Waiting', down: 'Not responding', auth: 'Request refused', manual: 'Manual' };
  // Every time is shown in the client's zone, which is also the zone of the scan date, whoever reads the page.
  const when = (t) => (t ? `${new Date(t).toLocaleString(M.locale || 'en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET` : 'never');
  const localTimes = (t) => String(t || '').replace(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/g, (m, d, h) => when(`${d}T${h}:00Z`));
  const differs = (a, b) => a && b && Math.abs(Date.parse(a) - Date.parse(b)) > 60e3;
  const mark = (status) => `<i class="st st-${LEVEL[status] || 'manual'}" aria-hidden="true"></i>`;
  function healthLine() {
    if (!HL || !HL.sources) return '';
    const auto = HL.sources.filter((x) => x.status !== 'manual');
    const n = (lv) => auto.filter((x) => LEVEL[x.status] === lv).length;
    const late = auto.filter((x) => x.status === 'delayed').length;
    const [st, text] = n('bad') ? ['down', `${plural(n('bad'), 'source')} not responding`]
      : n('wait') ? ['capped', `${plural(n('wait'), 'source')} rate limited, earlier pull shown`]
        : late ? ['delayed', `Sources connected, ${n0(late)} may be delayed`]
          : n('note') ? ['partial', 'Sources connected, some lookups deferred'] : ['ok', 'Sources connected'];
    return `<a href="#sources">${mark(st)}${text}</a><br>Checked ${when(HL.at)}`;
  }

  // ------------------------------------------------------------ header and meta
  function renderMeta() {
    document.title = `${M.title || 'Lead desk'} | ${M.name || ''}`;
    $('h1').textContent = M.title || 'Lead desk';
    $('sub').textContent = M.subtitle || M.name || '';
    $('asof').innerHTML = healthLine() || `Records up to ${date(M.asOf)}`;
    document.querySelectorAll('[data-footer]').forEach((f) => { f.innerHTML = cfg.footer(); });
    if (M.sample) { // built with --sample: said on every screen, in every record and in the tab title
      $('sample').hidden = false;
      $('sample').innerHTML = '<b>Sample data.</b> Every name, contact and record on this page is invented to check the layout. Real records replace it when the sources are read.';
      document.title = 'Sample data | ' + document.title;
    }
  }

  // ------------------------------------------------------------ filters
  const group = (k) => core.groups.find((g) => g.key === k);
  const label = (g, k) => (g.labels && g.labels[k]) || k;
  const isDefault = (g) => { const d = g.def || g.order, s = core.F.sets[g.key]; return d.length === s.size && d.every((v) => s.has(v)); };
  const PICKERS = () => core.groups.filter((g) => g.key !== 'family' && g.key !== 'grade');
  function buildFilters() {
    $('pickers').innerHTML = PICKERS().map((g) => `<details class="pick" data-pick="${esc(g.key)}"><summary>${esc(g.label)}</summary><div class="pop">
      <div class="all"><button type="button" class="link" data-all="${esc(g.key)}">Select all</button><button type="button" class="link" data-none="${esc(g.key)}">Clear</button></div>${g.key === 'source' ? '<p class="hint">Counts every lead a source appears on.</p>' : ''}
      ${g.order.map((k) => `<label class="opt"><input type="checkbox" data-g="${esc(g.key)}" value="${esc(k)}"><span>${esc(label(g, k))}</span><span class="n"></span></label>`).join('')}</div></details>`).join('')
      + '<details class="pick" data-pick="dates"><summary>Record date</summary><div class="pop"><div class="dates"><label for="dfrom">From</label><input type="date" id="dfrom"><label for="dto">To</label><input type="date" id="dto"></div></div></details>';
  }
  function paint(el, html) { // keep keyboard focus on the same button after a repaint
    const a = document.activeElement, i = a && el.contains(a) ? [...el.children].indexOf(a) : -1;
    el.innerHTML = html; if (i >= 0 && el.children[i]) el.children[i].focus();
  }
  // Menus are updated in place, never rebuilt, so an open menu keeps its focus and scroll position.
  function renderFilters() {
    const fg = group('family'), fc = core.counts('family'), fs = core.F.sets.family;
    const all = fs.size === fg.order.length;
    const famButtons = [['', 'All', Object.values(fc).reduce((a, b) => a + b, 0), all]].concat(fg.order.map((k) => [k, FAM[k].plural, fc[k] || 0, !all && fs.has(k)]));
    paint($('family'), famButtons.map(([k, t, n, on]) => `<button type="button" data-fam="${k}" aria-pressed="${on}">${k ? fam(k) : ''}${esc(t)} <span class="n">${n0(n)}</span></button>`).join(''));
    const gg = group('grade'), gc = core.counts('grade');
    paint($('grades'), gg.order.map((k) => `<button type="button" data-grade="${k}" aria-pressed="${core.F.sets.grade.has(k)}" title="${esc(label(gg, k))}" aria-label="Grade ${esc(label(gg, k))}, ${n0(gc[k] || 0)} leads">${k} <span class="n">${n0(gc[k] || 0)}</span></button>`).join(''));
    for (const g of PICKERS()) {
      const el = $('pickers').querySelector(`[data-pick="${g.key}"]`), c = core.counts(g.key), s = core.F.sets[g.key];
      el.classList.toggle('set', !isDefault(g));
      el.querySelector('summary').textContent = isDefault(g) ? g.label : `${g.label}: ${s.size === 1 ? label(g, [...s][0]) : `${s.size} of ${g.order.length}`}`;
      el.querySelectorAll('input').forEach((i) => { i.checked = s.has(i.value); const n = c[i.value] || 0; i.parentNode.querySelector('.n').textContent = n0(n); i.parentNode.classList.toggle('zero', !n); });
    }
    $('pickers').querySelector('[data-pick="dates"]').classList.toggle('set', !!(core.F.dfrom || core.F.dto));
    $('reset').hidden = core.groups.every(isDefault) && !core.F.q && !core.F.dfrom && !core.F.dto;
  }
  const doReset = () => { $('q').value = ''; $('dfrom').value = ''; $('dto').value = ''; limit = LIMIT; place = null; core.reset(); };

  // ------------------------------------------------------------ list
  const pinKey = (l) => (l.lat && l.lon ? `${(+l.lat).toFixed(4)},${(+l.lon).toFixed(4)}` : '');
  const inPlace = (l) => !place || (place.none ? !pinKey(l) : place.keys.has(pinKey(l)));
  function renderHead() {
    $('head').innerHTML = cfg.columns.map((c) => `<th scope="col" class="c-${c.k}${c.num ? ' num' : ''}"${core.sort.k === c.k ? ` aria-sort="${core.sort.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}><button type="button" data-k="${c.k}">${esc(c.t)}</button></th>`).join('');
  }
  const trOf = (id) => $('rows').querySelector(`tr[data-id="${CSS.escape(id)}"]`);
  const btnOf = (id) => { const tr = trOf(id); return tr && tr.querySelector('.who'); };
  function rove(id) { // one tab stop for the list; arrow keys move between rows
    const all = [...$('rows').querySelectorAll('.who')], at = (id && btnOf(id)) || all[0];
    all.forEach((b) => { b.tabIndex = b === at ? 0 : -1; });
  }
  function renderRows() {
    const show = rows.slice(0, limit), focusRow = document.activeElement && document.activeElement.closest('#rows tr');
    const hadFocus = focusRow && focusRow.dataset.id;
    $('rows').innerHTML = show.map((l) => `<tr data-id="${esc(l.id)}" class="${selected === l.id ? 'sel ' : ''}${core.statusOf(l) !== core.statuses[0] ? 'done' : ''}">` +
      cfg.columns.map((c) => `<td class="c-${c.k}${c.k === 'title' ? ' leadcell' : ''}${c.num ? ' num' : ''}">${c.r(l, core)}</td>`).join('') + '</tr>').join('')
      || `<tr><td colspan="${cfg.columns.length}" class="empty">No leads match these filters. <button type="button" class="link" data-reset>Reset filters</button></td></tr>`;
    rove(hadFocus || selected);
    if (hadFocus) { const b = btnOf(hadFocus); if (b) b.focus(); }
    $('more').innerHTML = rows.length > limit ? `Showing the first ${n0(limit)}. <button type="button" class="link" id="showall">Show all ${n0(rows.length)}</button>` : '';
  }
  const NO_MAIL = ['Not interested', 'Do not contact']; // the statuses core.js keeps out of the mailing list
  function renderCounts(v) {
    $('figs').innerHTML = cfg.figures(data.leads, core.statusOf);
    const n = `<b>${n0(rows.length)}</b>`, total = data.leads.length;
    $('count').innerHTML = place ? `${n} ${rows.length === 1 ? 'lead' : 'leads'} ${place.none ? 'with no ZIP code' : `at <b>${esc(place.label)}</b>`}. <button type="button" class="link" data-unplace>Show every place</button>`
      : `${n}${rows.length === total ? ' leads' : ` of ${n0(total)} leads`}. Days are counted from the scan of ${short(M.asOf)}.`;
    const mailable = rows.filter((l) => !NO_MAIL.includes(core.statusOf(l))).reduce((k, l) => k + cfg.mail.rows(l).length, 0);
    $('mail').textContent = `Mailing list, ${n0(mailable)} (CSV)`; $('csv').textContent = `Export leads, ${n0(rows.length)} (CSV)`;
    const off = v.filter((l) => !pinKey(l)).length, same = v.every((l) => !!pinKey(l) === !!cfg.mail.rows(l).length);
    $('notes').innerHTML = place || !rows.length ? '' : off ? `${n0(off)} ${off === 1 ? 'has' : 'have'} no ZIP code${same ? ', so no pin and no mailing list row' : ' and no pin'}. <button type="button" class="link" data-nopin>Show ${off === 1 ? 'it' : 'them'}</button>` : rows.length === 1 ? 'It has a pin on the map.' : 'All have a pin on the map.';
  }
  function render() {
    const v = core.view();
    if (place && !v.some(inPlace)) place = null;
    rows = v.filter(inPlace);
    renderFilters(); renderHead(); renderRows(); renderCounts(v); map.setLeads(v);
  }
  function setPlace(p) { place = p; limit = LIMIT; render(); $('scroll').scrollTop = 0; }

  // ------------------------------------------------------------ tooltip (map pins and charts)
  const tip = $('tip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false; const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(6, Math.min(x + 12, innerWidth - r.width - 6)) + 'px';
    tip.style.top = (y + 18 + r.height > innerHeight ? y - r.height - 10 : y + 18) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };

  // ------------------------------------------------------------ map
  // Web Mercator tiles from OpenStreetMap under pins drawn by this page. Pins work without tiles:
  // if the street map cannot load, place names stand in for it.
  const map = (function () {
    const el = $('map'), T = 256, MINZ = 8, MAXZ = 15, NEAR = 11, C = cfg.mapCenter;
    const X = (lon, z) => ((lon + 180) / 360) * T * 2 ** z;
    const Y = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * T * 2 ** z; };
    const icon = (d) => `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="${d}"/></svg>`;
    el.tabIndex = 0; el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Map. Arrow keys move it, plus and minus zoom. Each pin is a button that narrows the list to its leads.');
    el.innerHTML = `<div class="tiles"></div><div class="pins"></div>
      <div class="zoom"><button type="button" data-z="1" aria-label="Zoom in">${icon('M7 1v12M1 7h12')}</button><button type="button" data-z="-1" aria-label="Zoom out">${icon('M1 7h12')}</button><button type="button" data-z="0" aria-label="Show all pins" title="Show all pins">${icon('M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9')}</button></div>
      <div class="mapkey">${Object.keys(FAM).map((k) => `<span>${fam(k)}${esc(FAM[k].plural)}</span>`).join('')}<span><i class="dbl"></i>Several ZIP codes</span></div>
      <div class="attr">Map data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors</div>`;
    const tilesEl = el.querySelector('.tiles'), pinsEl = el.querySelector('.pins');
    let z = 10, cx = X(C[1], 10), cy = Y(C[0], 10), w = 0, h = 0, pts = [], clusters = [], streets = false, ox = 0, oy = 0, moved = false, seen = '';
    const tiles = new Map();

    function setZoom(nz, ax = w / 2, ay = h / 2) { // keeps the point under (ax, ay) in place
      nz = Math.max(MINZ, Math.min(MAXZ, nz)); if (nz === z) return;
      const px = cx - w / 2 + ax, py = cy - h / 2 + ay, k = 2 ** (nz - z);
      z = nz; cx = px * k - ax + w / 2; cy = py * k - ay + h / 2;
      clearTiles(); cluster(); draw();
    }
    function clearTiles() { tilesEl.textContent = ''; tiles.clear(); }
    function draw() {
      ox = Math.round(w / 2 - cx); oy = Math.round(h / 2 - cy);
      pinsEl.style.transform = tilesEl.style.transform = `translate(${ox}px, ${oy}px)`;
      const [zin, zout] = el.querySelectorAll('.zoom button'); zin.disabled = z >= MAXZ; zout.disabled = z <= MINZ;
      if (!streets || !w) return;
      const x0 = Math.floor(-ox / T), x1 = Math.floor((-ox + w) / T), y0 = Math.floor(-oy / T), y1 = Math.floor((-oy + h) / T), want = new Set();
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const k = `${z}/${x}/${y}`; want.add(k); if (tiles.has(k)) continue;
          const i = new Image(); i.alt = ''; i.draggable = false; i.referrerPolicy = 'strict-origin-when-cross-origin';
          i.style.left = x * T + 'px'; i.style.top = y * T + 'px'; i.onerror = () => i.remove();
          i.src = `https://tile.openstreetmap.org/${k}.png`;
          tiles.set(k, i); tilesEl.appendChild(i);
        }
      }
      for (const [k, i] of tiles) if (!want.has(k)) { i.remove(); tiles.delete(k); }
    }
    // Pins that would cover each other at this zoom are drawn as one, at the busiest ZIP code.
    function cluster() {
      const bw = 78, bh = 31; clusters = [];
      for (const p of pts) {
        const x = X(p.lon, z), y = Y(p.lat, z);
        let best = null, bd = 1e9;
        for (const c of clusters) { const dx = Math.abs(c.x - x), dy = Math.abs(c.y - y); if (dx < bw && dy < bh && dx + dy < bd) { best = c; bd = dx + dy; } }
        if (best) best.pts.push(p); else clusters.push({ x, y, pts: [p] });
      }
      const a = document.activeElement, had = a && pinsEl.contains(a) && a.dataset.first;
      pinsEl.innerHTML = (cfg.places || []).map(([t, la, lo]) => `<span class="place" style="left:${X(lo, z)}px;top:${Y(la, z)}px">${esc(t)}</span>`).join('') + clusters.map((c, i) => {
        c.leads = c.pts.flatMap((p) => p.leads); c.keys = new Set(c.pts.map((p) => p.key));
        c.n = {}; c.leads.forEach((l) => { c.n[l.f.family] = (c.n[l.f.family] || 0) + 1; });
        const here = Object.keys(FAM).filter((k) => c.n[k]);
        c.label = c.pts.length === 1 ? c.pts[0].name : `${c.pts.length} ZIP codes around ${c.pts[0].name}`;
        c.text = here.map((k) => plural(c.n[k], ...FAM[k].count)).join(', ');
        return `<button type="button" class="pin${c.pts.length > 1 ? ' many' : ''}" data-i="${i}" data-first="${esc(c.pts[0].key)}" style="left:${c.x}px;top:${c.y}px" aria-label="${esc(`${c.label}: ${c.text}`)}">${here.map((k) => `<span class="p-${k}">${fam(k)}${n0(c.n[k])}</span>`).join('')}</button>`;
      }).join('');
      if (had) { const b = pinsEl.querySelector(`[data-first="${had}"]`); if (b) b.focus({ preventScroll: true }); }
      marks();
    }
    const pinOf = (id) => { const l = id && core.byId(id), k = l && pinKey(l), i = k ? clusters.findIndex((c) => c.keys.has(k)) : -1; return i < 0 ? null : pinsEl.querySelector(`[data-i="${i}"]`); };
    function marks() {
      el.classList.toggle('focus', !!(place && place.keys));
      pinsEl.querySelectorAll('.pin').forEach((b) => { const c = clusters[b.dataset.i]; b.classList.remove('sel'); b.classList.toggle('in', !!(place && place.keys && [...c.keys].some((k) => place.keys.has(k)))); });
      const s = pinOf(selected); if (s) s.classList.add('sel', 'in');
    }
    function hot(id) { pinsEl.querySelectorAll('.hot').forEach((b) => b.classList.remove('hot')); const b = pinOf(id); if (b) b.classList.add('hot'); }
    function fit(list, maxz = 13) {
      if (!list.length || !w) return;
      const la = list.map((p) => p.lat), lo = list.map((p) => p.lon), box = [Math.min(...lo), Math.max(...la), Math.max(...lo), Math.min(...la)];
      let nz = maxz;
      while (nz > MINZ && (X(box[2], nz) - X(box[0], nz) > w - 100 || Y(box[3], nz) - Y(box[1], nz) > h - 70)) nz--;
      z = nz; cx = (X(box[0], z) + X(box[2], z)) / 2; cy = (Y(box[1], z) + Y(box[3], z)) / 2;
      clearTiles(); cluster(); draw();
    }
    function show(id) { // bring the pin of a lead into the middle part of the map
      const l = core.byId(id); if (!l || !pinKey(l) || !w) return marks();
      if (!moved && z < NEAR) { z = NEAR; center(id); clearTiles(); cluster(); draw(); return marks(); }
      const x = X(l.lon, z) + ox, y = Y(l.lat, z) + oy;
      if (x < 90 || x > w - 90 || y < 44 || y > h - 44) { cx = X(l.lon, z); cy = Y(l.lat, z); draw(); }
      marks();
    }
    function center(id) { const l = core.byId(id); if (l && pinKey(l)) { cx = X(l.lon, z); cy = Y(l.lat, z); } }
    function setLeads(list) {
      const by = new Map();
      for (const l of list) {
        const k = pinKey(l); if (!k) continue;
        if (!by.has(k)) by.set(k, { key: k, lat: +l.lat, lon: +l.lon, leads: [], zip: '', town: '' });
        const p = by.get(k); p.leads.push(l); p.zip = p.zip || l.zip || ''; p.town = p.town || l.city || '';
      }
      pts = [...by.values()].sort((a, b) => b.leads.length - a.leads.length || a.key.localeCompare(b.key));
      pts.forEach((p) => { p.name = [p.zip, p.town].filter(Boolean).join(' ') || 'this point'; });
      const now = pts.map((p) => p.key).join(); const changed = now !== seen; seen = now;
      cluster(); if (!moved && w && changed) fit(pts); else draw();
    }

    // ---- pointer, wheel and keyboard
    let drag = null, pinch = 0, justDragged = false; const touches = new Map();
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.zoom, .attr') || (e.pointerType === 'mouse' && e.button)) return;
      touches.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY, cx, cy, on: false };
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || !touches.has(e.pointerId)) return;
      touches.set(e.pointerId, e);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = el.getBoundingClientRect();
        if (d > pinch * 1.45 || d < pinch / 1.45) { moved = true; setZoom(z + (d > pinch ? 1 : -1), (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); pinch = d; }
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.hypot(dx, dy) < 5) return; drag.on = true; el.setPointerCapture(e.pointerId); el.classList.add('drag'); hideTip(); }
      moved = true; cx = drag.cx - dx; cy = drag.cy - dy; draw();
    });
    const up = (e) => { touches.delete(e.pointerId); if (drag && drag.on) { justDragged = true; setTimeout(() => { justDragged = false; }, 0); } drag = null; el.classList.remove('drag'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    window.addEventListener('pointerup', (e) => { if (touches.has(e.pointerId)) up(e); });
    let wheel = 0, wheelAt = 0;
    el.addEventListener('wheel', (e) => {
      if (stacked.matches && !e.ctrlKey) return; // on a stacked page the wheel scrolls the page
      e.preventDefault(); wheel += e.deltaY * (e.deltaMode ? 30 : 1);
      if (Math.abs(wheel) < 60 || Date.now() - wheelAt < 90) return;
      const r = el.getBoundingClientRect(); moved = true; setZoom(z + (wheel < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top); wheel = 0; wheelAt = Date.now();
    }, { passive: false });
    el.addEventListener('dblclick', (e) => { if (e.target.closest('button, a')) return; const r = el.getBoundingClientRect(); moved = true; setZoom(z + 1, e.clientX - r.left, e.clientY - r.top); });
    el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[e.key];
      if (step) { cx += step[0]; cy += step[1]; draw(); } else if (e.key === '+' || e.key === '=') setZoom(z + 1); else if (e.key === '-') setZoom(z - 1); else return;
      moved = true; e.preventDefault();
    });
    el.addEventListener('click', (e) => {
      if (justDragged) return;
      const b = e.target.closest('[data-z]');
      if (b) { if (b.dataset.z === '0') { moved = false; fit(pts); } else { moved = true; setZoom(z + +b.dataset.z); } return; }
      const p = e.target.closest('.pin'); if (!p) return;
      const c = clusters[p.dataset.i]; hideTip();
      setPlace({ keys: c.keys, label: c.label });
      if (c.pts.length > 1) { moved = true; fit(c.pts, MAXZ); }
      if (c.leads.length === 1) openRecord(c.leads[0].id);
    });
    const over = (e) => {
      document.querySelectorAll('#rows tr.hot').forEach((t) => t.classList.remove('hot'));
      const p = e.target.closest && e.target.closest('.pin'); if (!p) return hideTip();
      const c = clusters[p.dataset.i], r = p.getBoundingClientRect();
      c.leads.forEach((l) => { const t = trOf(l.id); if (t) t.classList.add('hot'); });
      showTip(`<b>${esc(c.label)}</b>${esc(c.text)}. ${c.leads.length === 1 ? 'Select to open it.' : c.pts.length > 1 ? 'Select to list them and zoom in.' : 'Select to list them.'}`, r.right - 12, r.bottom - 12);
    };
    pinsEl.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') over(e); });
    pinsEl.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) over(e); });
    pinsEl.addEventListener('pointerleave', () => over({ target: el })); pinsEl.addEventListener('focusout', () => over({ target: el }));

    new ResizeObserver(() => {
      const r = el.getBoundingClientRect(); if (!r.width) { w = 0; return; } // hidden, by a tab or by an open record: start from the full view when it returns
      if (r.width === w && r.height === h) return;
      const first = !w; w = r.width; h = r.height;
      const l = selected && core.byId(selected), at = l && pinKey(l);
      if (!moved && !place && (first || !at)) fit(pts); else { if (at) center(selected); draw(); }
      if (at) show(selected); else marks();
    }).observe(el);
    // One tile is asked for first. OpenStreetMap answers a refused request with a picture of an error,
    // so the reply code is read before any tile is drawn. A page opened from a disk sends no Referer: skip.
    async function probe() {
      if (streets || location.protocol === 'file:') return;
      try {
        const r = await fetch(`https://tile.openstreetmap.org/10/${Math.floor(X(C[1], 10) / T)}/${Math.floor(Y(C[0], 10) / T)}.png`, { referrerPolicy: 'strict-origin-when-cross-origin' });
        if (r.ok) { streets = true; el.classList.add('streets'); draw(); }
      } catch (e) { /* pins and place names stay */ }
    }
    probe(); window.addEventListener('online', probe);
    return { setLeads, show, hot, marks };
  })();

  // ------------------------------------------------------------ record
  const dl = (pairs) => { const p = pairs.filter((x) => x && x[1] !== '' && x[1] != null && x[1] !== false); return p.length ? '<dl>' + p.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('') + '</dl>' : ''; };
  const out = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const sign = (p) => `${p > 0 ? '+' : ''}${p}`;
  function openRecord(id, from) {
    const l = core.byId(id); if (!l) return;
    selected = id;
    document.querySelectorAll('#rows tr').forEach((tr) => tr.classList.toggle('sel', tr.dataset.id === id)); rove(id);
    const contacts = l.contacts.map((c) => `<div class="contact"><h4>${esc(cfg.roleLabel(c, l))}</h4>${dl([
      ['Name', esc(c.name || '')], ['Organization', esc(c.org || '')], ['Address', esc(c.address || '')],
      ['Phone', c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(c.phone)}</a>` : ''],
      ['Email', c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''],
      ['Website', c.url ? out(c.url, c.url.replace(/^https?:\/\//, '')) : ''],
    ])}${cfg.contactNote(c, l) ? `<p class="note">${esc(cfg.contactNote(c, l))}</p>` : ''}</div>`).join('');
    const gaps = cfg.gaps(l), also = cfg.also(l), [why, reason] = cfg.whyParts(l), recips = cfg.letters.recipients(l), rec = $('record');
    rec.innerHTML = `
      <header class="rechead"><div><h2>${fam(l.f.family)} ${esc(l.title)}</h2><p>${esc(l.type)}${l.f.place ? ', ' + esc(l.f.place) : ''}. Grade ${l.grade}, score ${l.score}.${M.sample ? ' <b>Sample data.</b>' : ''}</p></div>
        <select data-status aria-label="Outreach status">${core.statuses.map((s) => `<option${core.statusOf(l) === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <button type="button" class="x" data-close aria-label="Close the record"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1l12 12M13 1L1 13"/></svg></button></header>
      <div class="why ${esc(l.f.family)}"><p>${esc(why)} <b>${esc(reason)}</b></p>${cfg.whyAlso(l) ? `<p class="also">${esc(cfg.whyAlso(l))}</p>` : ''}</div>
      <section><h3>On the record</h3>${dl(cfg.record(l))}${cfg.recordNote(l) ? `<p class="note">${esc(cfg.recordNote(l))}</p>` : ''}</section>
      ${also.length ? `<section><h3>Also on record</h3>${dl(also)}</section>` : ''}
      <section><h3>Who to reach</h3>${contacts}${gaps.map((g) => `<p class="note">${esc(g)}</p>`).join('')}</section>
      ${(l.products || []).length ? `<section><h3>What to offer</h3><ul class="offer">${l.products.map((p) => `<li>${out(p.url, p.title)}${p.summary ? `<p>${esc(p.summary)}</p>` : ''}</li>`).join('')}</ul></section>` : ''}
      <section><h3>Draft letter</h3>
        ${recips.length > 1 ? `<div class="seg" id="lseg" role="group" aria-label="Letter recipient">${recips.map((r, i) => `<button type="button" data-w="${r.key}" aria-pressed="${!i}">${esc(r.label)}</button>`).join('')}</div>` : ''}
        <textarea class="letter" id="letter" aria-label="Draft letter" spellcheck="false"></textarea>
        <div class="acts"><button class="btn" type="button" data-copy>Copy letter</button><button class="btn line" type="button" data-sender aria-expanded="false">Sender details</button></div>
        <div class="sender" id="senderbox" hidden>${[['Your name', 'name'], ['Title', 'title'], ['Phone', 'phone'], ['Email', 'email']].map(([k, f]) => `<label>${k}<input type="text" data-s="${f}" value="${esc(core.sender[f] || '')}"></label>`).join('')}<p class="muted">Saved in this browser and used in every letter.</p></div></section>
      <section><h3>Notes</h3><textarea class="notes" data-note rows="3" placeholder="Saved in this browser" aria-label="Notes">${esc(core.noteOf(l))}</textarea></section>
      <section><h3>Why grade ${l.grade}</h3><ol class="points">${(l.why || []).map((r) => `<li><b class="${r.pts < 0 ? 'neg' : ''}">${sign(r.pts)}</b><span>${esc(r.label)}</span></li>`).join('')}<li class="sum"><b>${l.score}</b><span>Score out of 100</span></li></ol></section>
      <section><h3>Public record</h3>${(l.links || []).length ? `<p>${l.links.map((k) => out(k.url, k.label)).join('<br>')}</p>` : '<p>No link was published for this record.</p>'}</section>`;
    rec.hidden = false; document.querySelector('.side').classList.add('open'); rec.scrollTop = 0;
    document.body.classList.toggle('locked', stacked.matches);
    let who = recips[0].key;
    const ta = $('letter'), fill = () => { ta.value = cfg.letters.draft(l, who, core.sender); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 4 + 'px'; };
    fill();
    rec.querySelector('[data-close]').onclick = closeRecord;
    if ($('lseg')) $('lseg').onclick = (e) => { const b = e.target.closest('[data-w]'); if (!b) return; who = b.dataset.w; $('lseg').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); fill(); };
    rec.querySelector('[data-copy]').onclick = async (e) => {
      const b = e.target; let ok = true;
      try { await navigator.clipboard.writeText(ta.value); } catch (err) { ta.select(); ok = document.execCommand('copy'); }
      b.textContent = ok ? 'Copied' : 'Select and copy by hand'; setTimeout(() => { b.textContent = 'Copy letter'; }, 1800);
    };
    rec.querySelector('[data-sender]').onclick = (e) => { const s = $('senderbox'); s.hidden = !s.hidden; e.target.setAttribute('aria-expanded', !s.hidden); if (!s.hidden) s.querySelector('input').focus(); };
    rec.querySelectorAll('[data-s]').forEach((i) => { i.oninput = () => { core.setSender(i.dataset.s, i.value); fill(); }; });
    rec.querySelector('[data-status]').onchange = (e) => core.setStatus(l, e.target.value);
    rec.querySelector('[data-note]').oninput = (e) => core.setNote(l, e.target.value);
    map.show(id);
    if (stacked.matches) rec.querySelector('[data-close]').focus();
    else if (from !== 'list') { const tr = trOf(id); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
  }
  function closeRecord() {
    if ($('record').hidden) return;
    const id = selected; selected = null; $('record').hidden = true;
    document.querySelector('.side').classList.remove('open'); document.body.classList.remove('locked');
    document.querySelectorAll('#rows tr.sel').forEach((x) => x.classList.remove('sel')); map.marks();
    const b = id && btnOf(id); if (b) b.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ Sources tab
  const host = (u) => String(u || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const byFamily = (list) => Object.keys(FAM).map((k) => [k, list.filter((s) => cfg.sourceFamily(s) === k)]).filter((x) => x[1].length);
  const DAY = 864e5, dayNo = (d) => Math.round(Date.parse(d + 'T12:00:00Z') / DAY);
  function daily() { // leads per day, one small chart per source, all on the same two scales
    const end = dayNo(M.asOf), span = Math.max(...S.map((s) => cfg.windowOf(s) || 0), M.days || 0, 1), per = {};
    for (const s of S) per[s.key] = new Array(span + 1).fill(0);
    let older = 0;
    for (const l of data.leads) { const i = span - (end - dayNo(l.date)); if (i < 0 || i > span || !per[l.source]) older++; else per[l.source][i]++; }
    const max = Math.max(1, ...Object.values(per).flat()), W = 240, H = 54, top = 14, slot = W / (span + 1), iso = (i) => new Date((end - span + i) * DAY).toISOString().slice(0, 10);
    const fig = (s, k) => {
      const d = per[s.key], win = cfg.windowOf(s) || span, off = Math.max(0, span - win) * slot, sum = d.reduce((a, b) => a + b, 0);
      const bars = d.map((n, i) => (n ? `<rect class="b-${k}" x="${(i * slot + 0.4).toFixed(1)}" y="${(top + H - (H * n) / max).toFixed(1)}" width="${Math.max(1.6, slot - 1).toFixed(1)}" height="${((H * n) / max).toFixed(1)}"/>` : '')).join('');
      const hits = d.map((n, i) => (i * slot >= off - 0.01 ? `<rect class="hit" data-tip="${esc(`<b>${short(iso(i))}</b>${plural(n, 'lead')}`)}" x="${(i * slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H + top}"/>` : '')).join('');
      return `<figure><figcaption>${fam(k)}${esc(s.short || s.name)}<span>${plural(sum, 'lead')}</span></figcaption><svg viewBox="0 0 ${W} ${H + top + 18}" role="img" aria-label="${esc(`${s.name}: ${plural(sum, 'lead')} over ${win} days`)}">
        ${off > 1 ? `<rect class="off" x="0" y="${top}" width="${off.toFixed(1)}" height="${H}"/>${off > 110 ? `<text x="8" y="${top + H / 2 + 4}">before its window</text>` : ''}` : ''}
        <line class="grid" x1="0" x2="${W}" y1="${top}" y2="${top}"/><text x="${W}" y="${top - 3}" text-anchor="end">${max}</text>${bars}<line class="base" x1="0" x2="${W}" y1="${top + H}" y2="${top + H}"/>
        <text x="0" y="${H + top + 14}">${short(iso(0))}</text><text x="${W}" y="${H + top + 14}" text-anchor="end">${short(M.asOf)}</text>${hits}</svg></figure>`;
    };
    const weeks = []; for (let e = span; e >= 0; e -= 7) weeks.push([Math.max(0, e - 6), e]);
    return `<h3>Leads per day by source</h3><p>By record date, with each lead under its main source. Every chart covers the same ${n0(span)} days and tops out at ${plural(max, 'lead')} a day. A grey field marks the days before a source's own window.${older ? ` ${plural(older, 'older notice is', 'older notices are')} left off the charts because ${older === 1 ? 'its jobs had' : 'their jobs had'} not all ended by the scan date.` : ''}</p>
      <div class="multi">${byFamily(S).flatMap(([k, list]) => list.map((s) => fig(s, k))).join('')}</div>
      <details><summary>The same counts by week, as a table</summary><div class="tw"><table><thead><tr><th>Week</th>${S.map((s) => `<th class="num">${esc(s.short || s.name)}</th>`).join('')}</tr></thead><tbody>${weeks.map(([a, b]) => `<tr><td class="nw">${short(iso(a))} to ${short(iso(b))}</td>${S.map((s) => `<td class="num">${n0(per[s.key].slice(a, b + 1).reduce((x, y) => x + y, 0))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  }
  function renderHealth() {
    if (!HL || !HL.sources) return '';
    const names = Object.fromEntries(S.map((x) => [x.key, x.short || x.name]));
    const body = HL.sources.map((x) => `<tr><td>${esc(x.name)}</td><td class="state">${mark(x.status)}${esc(localTimes(x.label))}</td>
      <td class="nw">${x.status === 'manual' ? '' : when(x.lastOk)}${x.status !== 'manual' && differs(x.dataFrom, x.lastOk) ? `<br><span class="muted">showing the pull of ${when(x.dataFrom)}</span>` : ''}</td>
      <td class="num">${n0(x.leads)}</td><td>${esc(localTimes(x.detail))}${x.calls ? `${x.detail ? '<br>' : ''}<span class="muted">${plural(x.calls, 'request')} this scan${x.waited ? `, ${n0(x.waited)} s waiting` : ''}</span>` : ''}</td></tr>`).join('');
    const left = cfg.leftOut.map((x) => `<tr><td>${esc(x.name)}</td><td class="state">${mark('manual')}Left out</td><td></td><td class="num"></td><td>${esc(x.why)}</td></tr>`).join('');
    const keys = HL.sources.map((x) => x.key), wider = cfg.leftOut.filter((x) => (HL.runs || []).some((r) => r.s[x.key]));
    const runs = (HL.runs || []).map((r) => `<tr><td class="nw">${when(r.at)}</td>${keys.map((k) => `<td class="nw">${r.s[k] ? mark(r.s[k]) + esc(SHORT[r.s[k]] || r.s[k]) : ''}</td>`).join('')}<td class="num">${n0(r.leads)}</td></tr>`).join('');
    return `<h3>Source status</h3><p>${esc(HL.schedule || '')} Last scan ${when(HL.at)}. When a source is down or over its limit, the page keeps the records from its last good pull and says so here. The Leads column counts every lead a source appears on, as the Source filter does, so a lead with two sources is counted under both.</p>
      <div class="tw"><table><thead><tr><th>Source</th><th>Status</th><th>Last good pull</th><th class="num">Leads</th><th>Detail</th></tr></thead><tbody>${body}${left}</tbody></table></div>
      ${runs ? `<h3>Recent scans</h3>${wider.length ? `<p>Some of these scans also read ${esc(fmt.list(wider.map((x) => x.what)))}, so their lead counts can be higher than the list on this page.</p>` : ''}<div class="tw"><table><thead><tr><th>Scan</th>${keys.map((k) => `<th>${esc(names[k] || k)}</th>`).join('')}<th class="num">Leads</th></tr></thead><tbody>${runs}</tbody></table></div>` : ''}`;
  }
  function renderSources() {
    const used = byFamily(S).map(([k, list]) => `<tr class="grp"><td colspan="6">${fam(k)}<b>${esc(FAM[k].plural)}</b></td></tr>` + list.map((s) => `<tr><td>${esc(s.name)}${s.area ? `<br><span class="muted">${esc(s.area)}</span>` : ''}</td>
      <td>${esc(s.publisher)}${[...new Set([s.url, s.url2].filter(Boolean))].map((u) => `<br><a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u).split(/[/?]/)[0])}</a>`).join('')}</td>
      <td>${esc(s.provides)}</td><td>${esc(s.contact)}</td><td>${cfg.windowOf(s) ? `${n0(cfg.windowOf(s))} days. ` : ''}${esc(s.lag || '')}</td><td class="num">${n0(s.count)}${s.error ? `<br><span class="muted">${esc(s.error)}</span>` : ''}</td></tr>`).join('')).join('');
    const dropped = (M.dropped || []).filter((d) => d.n).sort((a, b) => b.n - a.n);
    const late = S.filter((s) => s.error);
    const checked = (data.checked || []).map((s) => `<tr><td>${s.url ? out(s.url, s.name) : esc(s.name)}</td><td>${esc(s.why)}</td></tr>`).join('');
    const nopin = data.leads.filter((l) => !pinKey(l)).length;
    $('view-sources').innerHTML = `<h2>Sources</h2>
      <p>${plural(data.leads.length, 'lead')} from ${plural(S.length, 'public source')}, read up to ${date(M.asOf)}. Each source has its own window, shown under Sources used.${cfg.leftOut.length ? ` ${esc(fmt.list(cfg.leftOut.map((x) => x.what)))} are left out of this copy.` : ''}</p>
      ${late.length ? `<p>Not fresh in this scan: ${esc(fmt.list(late.map((s) => s.name)))}. The page shows the last good pull for ${late.length > 1 ? 'these' : 'it'}.</p>` : ''}
      ${renderHealth()}
      ${daily()}
      <h3>Sources used</h3><p>The Leads column here and the charts above count each lead once, under its main source.</p><div class="tw"><table><thead><tr><th>Source</th><th>Publisher</th><th>What it provides</th><th>Contact fields</th><th>Window and freshness</th><th class="num">Leads</th></tr></thead><tbody>${used}</tbody></table></div>
      <h3>Publisher statements and limits</h3><dl class="statements">${cfg.statements().map(([t, d]) => `<dt>${esc(t)}</dt><dd>${d}</dd>`).join('')}<dt>Map</dt><dd>Pins sit at the center of each lead's ZIP code, not at the street address. ${nopin ? `${plural(nopin, 'lead has', 'leads have')} no ZIP code and ${nopin === 1 ? 'is' : 'are'} listed but not mapped.` : 'Every lead has a pin.'} The street map comes from OpenStreetMap when the page opens. If it does not load, the pins still work.${M.mapCredit ? ` ${esc(M.mapCredit)}.` : ''}</dd></dl>
      ${dropped.length ? `<h3>Left out of the list</h3><div class="tw"><table class="narrow"><thead><tr><th class="num">Records</th><th>What they were</th></tr></thead><tbody>${dropped.map((d) => `<tr><td class="num">${n0(d.n)}</td><td>${esc(d.text.charAt(0).toUpperCase() + d.text.slice(1))}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${checked ? `<h3>Checked and not used</h3><div class="tw"><table><thead><tr><th>Source</th><th>Why it is not used</th></tr></thead><tbody>${checked}</tbody></table></div>` : ''}
      <h3>How a lead is built</h3><ul>${cfg.howBuilt.map((x) => `<li>${x}</li>`).join('')}</ul><div class="footer">${cfg.footer()}</div>`;
  }

  // ------------------------------------------------------------ Scoring tab (generated from data.rules)
  function renderScoring() {
    const G = data.grades || [], total = data.leads.length || 1;
    const n = (list, g) => list.filter((l) => l.grade === g).length, max = Math.max(1, ...G.map((g) => n(data.leads, g.g)));
    const gradeRows = G.map((g, i) => `<tr><td><b>${g.g}</b></td><td class="nw">${g.min < 0 ? 0 : g.min} to ${i ? G[i - 1].min - 1 : 100}</td><td>${esc(g.action || '')}</td><td><span class="bar"><i style="width:${Math.round((140 * n(data.leads, g.g)) / max)}px"></i>${n0(n(data.leads, g.g))}</span></td></tr>`).join('');
    const line = (t, list, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td${cls ? '' : ' class="sub"'}>${t}</td>${G.map((g) => `<td class="num">${n0(n(list, g.g))}</td>`).join('')}<td class="num">${n0(list.length)}</td></tr>`;
    const bySrc = byFamily(S).map(([k, list]) => line(`${fam(k)}<b>${esc(FAM[k].plural)}</b>`, data.leads.filter((l) => l.f.family === k), 'grp') + list.map((s) => line(esc(s.name), data.leads.filter((l) => l.source === s.key))).join('')).join('');
    const groups = [...new Set((data.rules || []).map((r) => r.group))];
    const ruleRows = groups.map((g) => `<tr class="grp"><td colspan="4"><b>${esc(g)}</b>${esc((data.groups || {})[g] || '')}</td></tr>` + data.rules.filter((r) => r.group === g).map((r) => `<tr><td>${esc(r.label)}</td><td class="nw">${cfg.ruleFamily(r.id).map((k) => `${fam(k)} ${esc(FAM[k].short)}`).join(' &nbsp; ')}</td><td class="num${r.pts < 0 ? ' neg' : ''}">${sign(r.pts)}</td><td class="num nw">${n0(r.n)} <span class="muted">(${Math.round((100 * r.n) / total)}%)</span></td></tr>`).join('')).join('');
    const ex = data.leads[0];
    $('view-scoring').innerHTML = `<h2>Scoring</h2>
      <p>Each lead scores from 0 to 100. The points of every rule it matches are added up, and the total is held between 0 and 100. This page is made from the scoring code, so it matches the grades on the Leads tab.</p>
      <h3>Grades</h3><div class="tw"><table class="narrow"><thead><tr><th>Grade</th><th>Score</th><th>What to do</th><th>Leads now</th></tr></thead><tbody>${gradeRows}</tbody></table></div>
      <h3>Grades by lead family and source</h3><p>Each lead is counted once, under its main source.</p><div class="tw"><table class="narrow"><thead><tr><th>Source</th>${G.map((g) => `<th class="num">${g.g}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${bySrc}</tbody></table></div>
      <h3>Rules</h3>${cfg.scoringNotes.map((x) => `<p>${esc(x)}</p>`).join('')}<div class="tw"><table class="narrow"><thead><tr><th>Rule</th><th>Applies to</th><th class="num">Points</th><th class="num">Leads matching</th></tr></thead><tbody>${ruleRows}</tbody></table></div>
      ${ex ? `<h3>Worked example</h3><p>${esc(ex.title)}: ${esc(ex.type)}, recorded ${date(ex.date)}.</p><div class="tw"><table class="narrow"><tbody>${(ex.why || []).map((r) => `<tr><td>${esc(r.label)}</td><td class="num${r.pts < 0 ? ' neg' : ''}">${sign(r.pts)}</td></tr>`).join('')}<tr><td><b>Score, grade ${ex.grade}</b></td><td class="num"><b>${ex.score}</b></td></tr></tbody></table></div>` : ''}
      <h3>How to work each kind</h3><ul>${cfg.outreach.map((x) => `<li>${x}</li>`).join('')}</ul><div class="footer">${cfg.footer()}</div>`;
  }

  // ------------------------------------------------------------ Services tab
  function renderServices() {
    const seen = new Map(), use = {}; (data.services || []).forEach((p) => seen.set(p.id, p));
    for (const l of data.leads) {
      for (const p of l.products || []) { if (!seen.has(p.id)) seen.set(p.id, p); const u = (use[p.id] = use[p.id] || {}); u[l.f.family] = (u[l.f.family] || 0) + 1; }
    }
    const all = [...seen.values()], sum = (p) => Object.values(use[p.id] || {}).reduce((a, b) => a + b, 0);
    const table = (type, t, text) => {
      const list = all.filter((p) => ((p.type || 'role') === 'service') === (type === 'service')).sort((a, b) => sum(b) - sum(a));
      return list.length ? `<h3>${t}</h3><p>${text}</p><div class="tw"><table><thead><tr><th>${type === 'service' ? 'Service' : 'Role'}</th><th>What the page says</th>${Object.keys(FAM).map((k) => `<th class="num nw">${fam(k)} ${esc(FAM[k].plural)}</th>`).join('')}</tr></thead><tbody>${list.map((p) => `<tr><td class="nw">${out(p.url, p.title)}</td><td>${esc(p.summary || '')}</td>${Object.keys(FAM).map((k) => `<td class="num">${n0((use[p.id] || {})[k] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    };
    $('view-services').innerHTML = `<h2>Services</h2><p>What each lead is offered comes from these pages on ${esc(host(M.site).replace(/^www\./, ''))}. The counts are the leads each one is suggested for. Whitman publishes no fees, so none are shown.</p>
      ${table('service', 'Services', 'The ways Whitman places staff.')}${table('role', 'Roles', 'For a layoff lead these are the kinds of departing staff Whitman places. For a hiring lead they are the roles the employer is likely to need.')}<div class="footer">${cfg.footer()}</div>`;
  }

  // ------------------------------------------------------------ tabs and events
  const TABS = ['leads', 'sources', 'scoring', 'services'];
  const lock = () => document.body.classList.toggle('locked', stacked.matches && !$('record').hidden && !$('view-leads').hidden);
  function showTab() {
    const t = location.hash.slice(1), tab = TABS.includes(t) ? t : 'leads';
    TABS.forEach((k) => { $('view-' + k).hidden = k !== tab; });
    document.querySelectorAll('#tabs a').forEach((x) => { const on = x.dataset.tab === tab; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    lock(); window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', showTab); stacked.addEventListener('change', lock);
  const setAll = (key, on) => { const s = core.F.sets[key]; s.clear(); if (on) group(key).order.forEach((v) => s.add(v)); core.emit(); };
  $('filters').addEventListener('change', (e) => {
    const t = e.target; limit = LIMIT;
    if (t.dataset.g) core.toggle(t.dataset.g, t.value, t.checked); else if (t.id === 'dfrom' || t.id === 'dto') core.setDates($('dfrom').value, $('dto').value);
  });
  $('filters').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; limit = LIMIT;
    if (b.dataset.fam !== undefined) { if (b.dataset.fam) core.only('family', b.dataset.fam); else setAll('family', true); }
    else if (b.dataset.grade) core.toggle('grade', b.dataset.grade, !core.F.sets.grade.has(b.dataset.grade));
    else if (b.dataset.all) setAll(b.dataset.all, true);
    else if (b.dataset.none) setAll(b.dataset.none, false);
  });
  const picks = () => [...document.querySelectorAll('.pick[open]')];
  document.addEventListener('click', (e) => picks().forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
  $('filters').addEventListener('toggle', (e) => {
    const d = e.target; if (!d.open) return;
    picks().forEach((x) => { if (x !== d) x.open = false; });
    d.classList.remove('right'); d.classList.toggle('right', d.querySelector('.pop').getBoundingClientRect().right > innerWidth - 8);
  }, true);
  let qt; $('q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { limit = LIMIT; core.setQuery(e.target.value); }, 120); });
  $('head').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; core.setSort(k); $('head').querySelector(`[data-k="${k}"]`).focus(); };
  $('reset').onclick = doReset;
  $('rows').onclick = (e) => { if (e.target.closest('[data-reset]')) return doReset(); const tr = e.target.closest('tr[data-id]'); if (tr && !String(getSelection())) openRecord(tr.dataset.id, 'list'); };
  $('rows').onkeydown = (e) => {
    const dir = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!dir) return;
    const all = [...$('rows').querySelectorAll('.who')], n = all[all.indexOf(document.activeElement) + dir];
    if (n) { e.preventDefault(); all.forEach((b) => { b.tabIndex = b === n ? 0 : -1; }); n.focus(); }
  };
  const rowOf = (e) => { const tr = e.target.closest('tr[data-id]'); return tr && tr.dataset.id; };
  $('rows').addEventListener('mouseover', (e) => map.hot(rowOf(e))); $('rows').addEventListener('mouseleave', () => map.hot(null));
  $('rows').addEventListener('focusin', (e) => map.hot(rowOf(e))); $('rows').addEventListener('focusout', () => map.hot(null));
  $('more').onclick = (e) => { if (e.target.id === 'showall') { limit = 1e6; renderRows(); } };
  $('count').onclick = (e) => { if (e.target.closest('[data-unplace]')) setPlace(null); };
  $('notes').onclick = (e) => { if (e.target.closest('[data-nopin]')) setPlace({ none: true }); };
  $('csv').onclick = () => core.exportLeads(rows);
  $('mail').onclick = () => core.exportMail(rows);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const p = picks(); if (p.length) p.forEach((d) => { d.open = false; d.querySelector('summary').focus(); }); else closeRecord();
  });
  const charts = $('view-sources');
  charts.addEventListener('pointermove', (e) => { const h = e.target.closest('.hit'); if (h) showTip(h.dataset.tip, e.clientX, e.clientY); else hideTip(); }); charts.addEventListener('pointerleave', hideTip);

  core.on(render);
  renderMeta(); buildFilters(); renderSources(); renderScoring(); renderServices(); showTab(); render();
})();
