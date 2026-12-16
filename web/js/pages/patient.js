// Patient pages: search (6, 7, 8, 15), reserve (9), my reservations (10), restock alerts (17), wrong-stock report (19).
import { call } from '../api.js?v=10';
import { $, $$, esc, pill, ago, when, toast, busy, modal, closeModal, readImage } from '../ui.js?v=10';
import { icon } from '../icons.js?v=10';
import { makeMap, pinIcon, meIcon } from './common.js?v=10';
import { medPhoto, gallery, wireGallery } from '../photo.js?v=10';
import { PLACES, DEFAULT_PLACE, RADII, ALL_CITY_KM } from '../config.js?v=10';

const state = { where: DEFAULT_PLACE, lat: PLACES[DEFAULT_PLACE][0], lng: PLACES[DEFAULT_PLACE][1], radius: ALL_CITY_KM,
  last: null, view: 'list', query: '' };
const radiusText = r => (r >= ALL_CITY_KM ? 'all Alexandria' : `${r} km`);

let CATALOG = null;                                                           // the medicine list, loaded once
const norm = t => String(t || '').toLowerCase().trim();
const medLabel = m => `${m.trade_name} ${m.strength}${['Tablets', 'Capsules'].includes(m.form) ? '' : ' ' + m.form.toLowerCase()}`;

// suggestions while typing: trade name first, then active ingredient and Arabic name
function suggest(q) {
  const n = norm(q);
  if (!n || !CATALOG) return [];
  const score = m => {
    const t = norm(m.trade_name), a = norm(m.active_ingredient), ar = m.name_ar || '';
    if (t.startsWith(n)) return 0;
    if (ar.startsWith(q.trim())) return 1;
    if (t.includes(n)) return 2;
    if (a.startsWith(n)) return 3;
    if (a.includes(n) || ar.includes(q.trim())) return 4;
    return 9;
  };
  return CATALOG.map(m => [score(m), m]).filter(([s]) => s < 9)
    .sort((x, y) => x[0] - y[0] || x[1].trade_name.localeCompare(y[1].trade_name) || x[1].id - y[1].id).slice(0, 8).map(([, m]) => m);
}

export async function search(el, params) {
  el.innerHTML = `<h1 class="page-title">Find a medicine</h1>
  <form class="searchbar" id="sf" role="search" autocomplete="off">
    <div class="q"><div class="field">${icon('search', 20)}
      <input id="q" placeholder="Medicine name, e.g. Panadol or بنادول" aria-label="Medicine name" required
        role="combobox" aria-expanded="false" aria-controls="sugg" aria-autocomplete="list">
      <ul id="sugg" class="suggest" role="listbox" hidden></ul></div>
      <button type="submit">Search</button></div>
    <div class="filters">
      <label class="where" for="where" style="margin:0;font-weight:500">${icon('pin', 17)} Near
        <select id="where">${Object.keys(PLACES).map(p => `<option ${p === state.where ? 'selected' : ''}>${p}</option>`).join('')}
          <option value="me" ${state.where === 'me' ? 'selected' : ''}>My current location</option></select></label>
      <div class="seg" role="group" aria-label="Search distance">
        ${RADII.map(([r, t]) => `<button type="button" data-r="${r}" class="${r === state.radius ? 'on' : ''}" aria-pressed="${r === state.radius}">${t}</button>`).join('')}</div>
    </div>
  </form>
  <div id="out"></div>`;

  const qi = $('#q'), box = $('#sugg');
  let items = [], active = -1;
  const close = () => { box.hidden = true; qi.setAttribute('aria-expanded', 'false'); active = -1; };
  const paint = () => {
    box.innerHTML = items.map((m, i) => `<li role="option" id="s${i}" data-i="${i}" aria-selected="${i === active}" class="${i === active ? 'on' : ''}">${medPhoto(m, true)}
      <div><b>${esc(m.trade_name)}</b> <span>${esc(m.strength)} · ${esc(m.form)}</span>${m.rx_only ? ' <span class="rx-tag">Rx</span>' : ''}
        <div class="sub-line">${esc(m.active_ingredient)}${m.price != null ? ' · ' + egp(m.price) : ''}</div></div>
      ${m.name_ar ? `<span class="ar" lang="ar">${esc(m.name_ar)}</span>` : ''}</li>`).join('')
      || `<li class="none">No medicine in our list matches "${esc(qi.value)}".</li>`;
    box.hidden = false; qi.setAttribute('aria-expanded', 'true');
    if (active >= 0) qi.setAttribute('aria-activedescendant', 's' + active); else qi.removeAttribute('aria-activedescendant');
  };
  const pick = m => { qi.value = medLabel(m); state.medId = m.id; state.pickedLabel = qi.value; close(); run(); };
  qi.oninput = () => { state.medId = null; items = suggest(qi.value); active = -1; qi.value.trim() ? paint() : close(); };
  qi.onkeydown = e => {
    if (box.hidden && e.key === 'ArrowDown' && qi.value.trim()) { items = suggest(qi.value); paint(); return; }
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(-1, active - 1); paint(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape') close();
  };
  qi.onblur = () => setTimeout(close, 120);
  box.onmousedown = e => {
    const li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); pick(items[Number(li.dataset.i)]); }
  };

  const catalogReady = (CATALOG ? Promise.resolve(CATALOG) : call('list_medicines', { p_query: '' }, false)).then(l => (CATALOG = l));

  $('#where').onchange = async e => {
    state.where = e.target.value;
    if (state.where === 'me') {
      if (!navigator.geolocation) return toast('Your browser can not give the location.', true);
      navigator.geolocation.getCurrentPosition(
        p => { state.lat = p.coords.latitude; state.lng = p.coords.longitude; toast('Using your current location.'); if (state.query) run(); },
        () => { toast(`Location is blocked. Using ${DEFAULT_PLACE}.`, true); state.where = DEFAULT_PLACE; e.target.value = DEFAULT_PLACE;
                [state.lat, state.lng] = PLACES[DEFAULT_PLACE]; });
    } else { [state.lat, state.lng] = PLACES[state.where]; if (state.query) run(); }
  };
  $$('.seg [data-r]').forEach(b => (b.onclick = () => {                      // 7.2
    state.radius = Number(b.dataset.r);
    $$('.seg [data-r]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    if (state.query) run();
  }));
  $('#sf').onsubmit = e => { e.preventDefault(); close(); run(e.submitter); };

  async function run(btn) {
    const q = qi.value.trim();
    if (!q) return;
    const exact = state.medId && q === state.pickedLabel ? state.medId : null;
    $('#out').innerHTML = '<div style="margin-top:18px"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    await busy(btn, async () => {
      state.last = await call('search_medicine', { p_query: exact ? '' : q, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius, p_medicine: exact });
      state.query = q;
      draw();
    });
  }
  window.mawjoodSearch = (q, id) => { qi.value = q; state.medId = id || null; state.pickedLabel = q; run(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  if (params?.q) { qi.value = params.q; history.replaceState(null, '', '#/patient/search'); run(); }
  else if (state.last) { qi.value = state.query; draw(); }
  else startState(catalogReady);
}

// before the first search: last searches, then the whole catalog: categories on the side, medicine cards with photo and price
async function startState(catalogReady) {
  const out = $('#out');
  const [recent, list] = await Promise.all([call('recent_searches').catch(() => []), catalogReady]);
  const cats = [...new Set(list.map(m => m.category).filter(Boolean))].sort();
  const count = c => list.filter(m => !c || m.category === c).length;
  out.innerHTML = `${recent.length ? `<div class="chips start-chips"><span class="muted small">Your last searches</span>
      ${recent.map(q => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
    <div class="browse">
      <nav class="cat-nav" aria-label="Medicine types"><h2>Medicines</h2>
        <button type="button" class="cat-link on" data-cat="">All medicines <span>${list.length}</span></button>
        ${cats.map(c => `<button type="button" class="cat-link" data-cat="${esc(c)}">${esc(c)} <span>${count(c)}</span></button>`).join('')}</nav>
      <section class="cat-main"><div class="cat-tools"><h2 id="cat-title">All medicines</h2>
        <select id="cat-sort" aria-label="Sort"><option value="name">Name A to Z</option><option value="price">Price, low to high</option>
          <option value="price-d">Price, high to low</option></select></div>
        <div id="cards" class="med-grid"></div><div id="more"></div></section></div>`;
  $$('.start-chips .chip').forEach(c => (c.onclick = () => window.mawjoodSearch(c.dataset.q)));
  let cur = '', shown = 24;
  const sorted = () => {
    const how = $('#cat-sort').value;
    const l = list.filter(m => !cur || m.category === cur);
    const p = m => (m.price == null ? Infinity : Number(m.price));
    return l.sort((a, b) => (how === 'price' ? p(a) - p(b) : how === 'price-d' ? (p(b) === Infinity ? -1 : p(a) === Infinity ? 1 : p(b) - p(a)) : 0)
      || a.trade_name.localeCompare(b.trade_name) || a.id - b.id);
  };
  const paint = () => {
    const l = sorted();
    $('#cat-title').textContent = cur || 'All medicines';
    $('#cards').innerHTML = l.slice(0, shown).map(m => `<button type="button" class="med-card" data-id="${m.id}">
        <span class="mc-photo">${medPhoto(m)}</span>
        <span class="mc-body"><b>${esc(m.trade_name)}</b><span class="mc-sub">${esc(m.strength)} · ${esc(m.form)}</span>
          ${m.name_ar ? `<span class="ar small" lang="ar">${esc(m.name_ar)}</span>` : ''}
          <span class="mc-foot"><span class="mc-price">${m.price != null ? egp(m.price) : 'No price yet'}</span>${m.rx_only ? '<span class="rx-tag">Rx</span>' : ''}</span></span></button>`).join('');
    $('#more').innerHTML = l.length > shown ? `<button type="button" class="ghost" id="morebtn" style="margin:16px auto 0;display:flex">Show more (${l.length - shown} left)</button>` : '';
    const mb = $('#morebtn'); if (mb) mb.onclick = () => { shown += 24; paint(); };
    $$('.med-card').forEach(r => (r.onclick = () => { const m = list.find(x => x.id == r.dataset.id); window.mawjoodSearch(medLabel(m), m.id); }));
  };
  $$('.cat-link').forEach(b => (b.onclick = () => { cur = b.dataset.cat; shown = 24; $$('.cat-link').forEach(x => x.classList.toggle('on', x === b)); paint(); }));
  $('#cat-sort').onchange = paint;
  paint();
}

function draw() {
  const out = $('#out');
  const { medicine: med, results, alternatives } = state.last;
  if (!med) {
    out.innerHTML = `<div class="empty" style="margin-top:24px">${icon('search', 30)}<strong>"${esc(state.query)}" is not in our medicine list</strong>
      Check the spelling, or try the active ingredient instead of the trade name.</div>`;
    return;
  }
  const head = `<article class="med-card-big">
      ${gallery(med)}
      <div class="mcb-info"><div class="row" style="gap:8px">${med.category ? `<span class="muted small">${esc(med.category)}</span>` : ''}
          ${med.rx_only ? '<span class="pill rx">Prescription needed</span>' : '<span class="pill available">No prescription needed</span>'}</div>
        <h2>${esc(med.trade_name)} ${esc(med.strength)}</h2>
        ${med.name_ar ? `<div class="ar mcb-ar" lang="ar">${esc(med.name_ar)}</div>` : ''}
        <dl class="facts-list"><div><dt>Active ingredient</dt><dd>${esc(med.active_ingredient)}</dd></div>
          <div><dt>Form</dt><dd>${esc(med.form)}</dd></div>${med.price_pack ? `<div><dt>Pack</dt><dd>${esc(med.price_pack)}</dd></div>` : ''}
          <div><dt>Sold by the strip</dt><dd>${med.strips_per_pack ? `Yes, ${med.strips_per_pack} strips in a pack` : 'No, whole pack only'}</dd></div></dl>
        ${priceBox(med)}</div></article>`;
  const wirePack = () => wireGallery($('.med-card-big'), med);
  if (!results.length) {                                                     // 8.1 - 8.3, 17.1
    setTimeout(() => wirePack());
    out.innerHTML = head + `<div class="notfound">
      <div class="panel"><h3>No pharmacy ${state.radius >= ALL_CITY_KM ? 'in Alexandria' : 'within ' + state.radius + ' km'} has it now</h3>
        <p class="muted">Turn on an alert and we will send you a notification when a pharmacy near you has it again. The alert stays on for 30 days.</p>
        <div class="row"><button id="notify">${icon('alarm', 18)} Notify me when it is available</button>
          ${state.radius < ALL_CITY_KM ? '<button class="ghost" id="widen">Search all Alexandria</button>' : ''}</div></div>
      <div class="panel"><h3>Same active ingredient and strength</h3>
        ${alternatives.length ? `<p class="note small" style="margin:4px 0 12px">Ask your doctor before you change the medicine.</p>
          ${alternatives.map(a => `<div class="row" style="padding:10px 0;border-top:1px solid var(--line)">
            <div style="flex:1"><strong>${esc(a.trade_name)} ${esc(a.strength)}</strong><div class="muted small">${esc(a.form)} ·
              ${a.pharmacies_nearby ? `${a.pharmacies_nearby} ${a.pharmacies_nearby === 1 ? 'pharmacy has' : 'pharmacies have'} it` : 'not available now'}</div></div>
            ${a.pharmacies_nearby ? `<button class="small ghost" data-alt="${a.id}" data-name="${esc(a.trade_name + ' ' + a.strength)}">Search</button>` : ''}</div>`).join('')}`
          : '<p class="muted">There is no other medicine with the same active ingredient and strength.</p>'}</div></div>`;
    $('#notify').onclick = e => busy(e.currentTarget, async () => {
      await call('create_alert', { p_medicine: med.id, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius });
      toast('Alert on. You will find it under Notifications.');
    });
    const w = $('#widen');
    if (w) w.onclick = () => $(`.seg [data-r="${ALL_CITY_KM}"]`).click();
    $$('[data-alt]').forEach(b => (b.onclick = () => window.mawjoodSearch(b.dataset.name, Number(b.dataset.alt))));
    return;
  }
  const where = state.where === 'me' ? 'your location' : state.where;
  setTimeout(() => wirePack());
  out.innerHTML = head + `<div class="result-meta"><span class="muted"><b style="color:var(--ink)">${results.length}
      ${results.length === 1 ? 'pharmacy has' : 'pharmacies have'} it</b> in ${radiusText(state.radius)}, nearest to ${esc(where)} first.</span>
      <span class="spacer"></span>
      <div class="seg view-toggle" role="group" aria-label="View">
        <button type="button" data-v="list" class="${state.view === 'list' ? 'on' : ''}">${icon('list', 16)} List</button>
        <button type="button" data-v="map" class="${state.view === 'map' ? 'on' : ''}">${icon('map', 16)} Map</button></div></div>
    <div class="result-layout" data-view="${state.view}">
      <div class="list-col">${results.map((r, i) => `<article class="result" id="r${i}">
        <div class="dist"><b>${Number(r.distance_km) < 10 ? Number(r.distance_km).toFixed(1) : Math.round(r.distance_km)}</b><span>km away</span></div>
        <div><div class="row" style="gap:8px"><span class="name">${esc(r.name)}</span>${pill(r.status, r.status === 'low' ? 'few left' : r.status)}</div>
          <div class="facts"><span>${icon('pin', 15)}${esc(r.address)}</span><span>${icon('clock', 15)}${esc(r.hours)}</span>
            <span>${icon('phone', 15)}${esc(r.phone)}</span></div>
          <div class="facts"><span>Stock updated ${ago(r.updated_at)}</span>
            ${r.outdated ? `<span class="warn-text">${icon('warn', 15)}Stock may be outdated</span>` : ''}</div>
          <div class="actions"><button class="small" data-res="${i}">${icon('ticket', 16)} Reserve</button>
            <a class="btn ghost small" target="_blank" rel="noopener" href="${dirs(r)}">${icon('route', 16)} Directions</a>
            <button class="small text" data-rep="${i}">Report wrong stock</button></div></div></article>`).join('')}</div>
      <div class="map-col"><div id="map"></div></div></div>`;
  $$('.view-toggle button').forEach(b => (b.onclick = () => {
    state.view = b.dataset.v; $('.result-layout').dataset.view = state.view;
    $$('.view-toggle button').forEach(x => x.classList.toggle('on', x === b));
    if (state.view === 'map') setTimeout(() => map.invalidateSize(), 30);
  }));
  // 7.1 map with the same results
  const map = makeMap('map', state.lat, state.lng, 12);
  L.marker([state.lat, state.lng], { icon: meIcon() }).addTo(map).bindPopup(state.where === 'me' ? 'You are here' : `Searching from ${esc(state.where)}`);
  const pts = [[state.lat, state.lng]];
  const markers = results.map((r, i) => {
    pts.push([r.lat, r.lng]);
    const m = L.marker([r.lat, r.lng], { icon: pinIcon(r.status) }).addTo(map).bindPopup(`<strong>${esc(r.name)}</strong><br>${r.distance_km} km ·
      ${r.status === 'low' ? 'few left' : esc(r.status)}<br>${esc(r.hours)} · ${esc(r.phone)}<br>Stock updated ${ago(r.updated_at)}
      ${r.outdated ? '<br><b>Stock may be outdated</b>' : ''}<br><a target="_blank" rel="noopener" href="${dirs(r)}">Directions</a>`);
    m.on('click', () => { $$('.result').forEach(x => x.classList.remove('hl')); const c = $('#r' + i); c.classList.add('hl'); c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    return m;
  });
  map.fitBounds(pts, { padding: [36, 36], maxZoom: 15 });
  $$('.result').forEach((c, i) => (c.onmouseenter = () => markers[i].openPopup()));
  $$('[data-res]').forEach(b => (b.onclick = () => reserveDialog(med, results[b.dataset.res])));
  $$('[data-rep]').forEach(b => (b.onclick = () => reportDialog(med, results[b.dataset.rep])));
}

const dirs = r => `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;   // 7.3

export const unitText = (n, u = 'pack') => `${n} ${u === 'strip' ? (n === 1 ? 'strip' : 'strips') : (n === 1 ? 'pack' : 'packs')}`;
const egp = n => `${Number(n).toLocaleString('en-EG', { maximumFractionDigits: 2 })} EGP`;
function priceBox(m) {
  if (m.price == null) return '<div class="price-box none">The official price of this medicine is not listed yet.</div>';
  const checked = m.price_checked ? new Date(m.price_checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return `<div class="price-box"><span class="pb-label">Official price in Egypt</span><b>${egp(m.price)}</b>
    <span class="pb-sub">${m.price_pack ? 'for ' + esc(m.price_pack) : ''}</span>
    <span class="pb-src">${checked ? `Checked on ${checked}` : 'Checked'}${m.price_source ? ` at <a href="${esc(m.price_source)}" target="_blank" rel="noopener">${esc(srcName(m.price_source))}</a>` : ''}${
      m.price_year ? ` · price last changed ${esc(String(m.price_year).slice(0, 4))}` : ''}</span></div>`;
}
const srcName = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };

function reserveDialog(med, ph) {                                            // 9.1, 9.2
  const box = modal(`<div class="row" style="gap:14px;flex-wrap:nowrap;align-items:center;margin-bottom:6px">${medPhoto(med, true)}
    <div><h2 style="margin:0">Reserve ${esc(med.trade_name)} ${esc(med.strength)}</h2>
    <p class="muted" style="margin:2px 0 0">${esc(ph.name)} · ${ph.distance_km} km · ${esc(ph.hours)}</p></div></div>
    <form id="rf">
      ${med.strips_per_pack ? `<label>Buy a whole pack or strips?</label>
        <div class="seg unit-seg" role="group" aria-label="Pack or strip">
          <button type="button" data-u="pack" class="on" aria-pressed="true">Whole pack</button>
          <button type="button" data-u="strip" aria-pressed="false">Strips</button></div>
        <div class="hint">One pack has ${med.strips_per_pack} strips.</div>` : ''}
      <label id="qlabel">How many packs?</label>
      <div class="packs">${[1, 2, 3].map(n => `<label><input type="radio" name="packs" value="${n}" ${n === 1 ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
      ${med.price != null ? `<p class="price-line" id="tot" style="margin:10px 0 0"></p>` : ''}
    ${med.rx_only ? '<label for="rx">Prescription photo</label><input id="rx" type="file" name="photo" accept="image/*" required><div class="hint">This medicine needs a prescription. Only this pharmacy can see the photo.</div>' : ''}
    <div class="info small" style="margin-top:16px">The pharmacist accepts or rejects your request. If accepted, you get a pickup code and have 2 hours to collect it.</div>
    <div class="row" style="margin-top:18px"><button type="submit">Send reservation</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  let unit = 'pack';
  const tot = $('#tot', box);
  const total = () => {
    $('#qlabel', box).textContent = unit === 'strip' ? 'How many strips?' : 'How many packs?';
    if (!tot) return;
    const n = Number($('#rf', box).packs.value);
    const each = unit === 'strip' ? med.price / med.strips_per_pack : Number(med.price);
    tot.innerHTML = `You pay at the pharmacy: <b>${egp(each * n)}</b> for ${unitText(n, unit)}${unit === 'strip' ? ' (about ' + egp(each) + ' a strip)' : ''}`;
  };
  $$('[data-u]', box).forEach(b => (b.onclick = () => {
    unit = b.dataset.u;
    $$('[data-u]', box).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    total();
  }));
  $$('[name=packs]', box).forEach(r => (r.onchange = total)); total();
  $('#rf', box).onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      const photo = med.rx_only ? await readImage(e.target.photo.files[0]) : '';
      await call('reserve', { p_pharmacy: ph.pharmacy_id, p_medicine: med.id, p_packs: Number(e.target.packs.value), p_photo: photo, p_unit: unit });
      closeModal(); toast('Reservation sent. Waiting for the pharmacist.');
      location.hash = '#/patient/reservations';
    });
  };
}

function reportDialog(med, ph) {                                             // 19.1
  const box = modal(`<h2>Report wrong stock</h2><p class="muted" style="margin-top:-6px">${esc(ph.name)} · ${esc(med.trade_name)}</p>
    <form id="wf"><label for="nt">What was wrong?</label><textarea id="nt" name="note" rows="3" placeholder="e.g. the pharmacy said it is out of stock"></textarea>
    <div class="row" style="margin-top:16px"><button type="submit">Send report</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  $('#wf', box).onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      await call('report_wrong_stock', { p_pharmacy: ph.pharmacy_id, p_medicine: med.id, p_note: e.target.note.value });
      closeModal(); toast('Report sent. The admin will review it.');
    });
  };
}

let resTimer = 0, lastStatus = {};
export async function reservations(el) {                                     // 9.3, 10.2 - 10.4
  clearTimeout(resTimer);
  const list = await call('my_reservations');
  list.forEach(r => {                                                        // tell the patient when the pharmacy answered
    const was = lastStatus[r.id];
    if (was === 'waiting' && r.status === 'accepted') toast(`${r.pharmacy} accepted your reservation.`);
    if (was === 'waiting' && r.status === 'rejected') toast(`${r.pharmacy} rejected your reservation.`, true);
    lastStatus[r.id] = r.status;
  });
  const open = list.filter(r => ['waiting', 'accepted'].includes(r.status));
  const past = list.filter(r => !['waiting', 'accepted'].includes(r.status));
  const STEPS = ['Sent', 'Accepted', 'Picked up'];
  const reached = { waiting: 1, accepted: 2, picked_up: 3 };
  const steps = r => {
    const n = reached[r.status];
    if (!n) return '';
    return `<ol class="steps-mini" aria-label="Reservation progress">${STEPS.map((t, i) =>
      `<li class="${i < n ? 'done' : ''} ${i === n - 1 ? 'now' : ''}">${i < n ? icon('check', 14) : `<span>${i + 1}</span>`}${t}</li>`).join('')}</ol>`;
  };
  const next = {
    waiting: `${icon('clock', 17)} Next: the pharmacist accepts or rejects, usually within a few minutes. This page updates by itself.`,
    rejected: r => `${icon('x', 17)} The pharmacy rejected it: ${esc(r.reason)} <a href="#/patient/search">Find another pharmacy</a>`,
    expired: () => `${icon('clock', 17)} It was not picked up within 2 hours, so it expired.`,
    cancelled: () => `${icon('x', 17)} You cancelled this reservation.`,
  };
  const card = r => `<div class="res"><div class="res-top"><span class="med">${esc(r.medicine)}</span><span class="muted">${unitText(r.packs, r.unit)}</span>
      ${pill(r.status, r.status === 'picked_up' ? 'picked up' : r.status)}<span class="spacer"></span><span class="muted small">${when(r.created_at)}</span></div>
    <div class="where">${icon('pin', 15)}${esc(r.pharmacy)}, ${esc(r.address)}</div>
    ${['waiting', 'accepted'].includes(r.status) ? steps(r) : ''}
    ${r.status === 'accepted' ? `<div class="ticket"><div class="code-side"><div class="label">Pickup code</div><div class="code">${esc(r.pickup_code)}</div></div>
      <div class="time-side"><b>${r.minutes_left} minutes left to pick it up</b><div class="bar"><i style="width:${Math.max(3, Math.min(100, r.minutes_left / 120 * 100))}%"></i></div>
      <span class="small">Go to the pharmacy and show this code.</span></div></div>` : ''}
    ${r.status === 'waiting' ? `<div class="state">${next.waiting}</div>` : ''}
    ${['rejected', 'expired', 'cancelled'].includes(r.status) ? `<div class="state">${next[r.status](r)}</div>` : ''}
    ${['waiting', 'accepted'].includes(r.status) ? `<div style="margin-top:10px"><button class="small text" data-cancel="${r.id}">Cancel reservation</button></div>` : ''}
  </div>`;
  el.innerHTML = `<div class="page-head"><div><h1>My reservations</h1><p class="sub">The status changes when the pharmacist decides.</p></div>
    <button class="ghost" id="ref">${icon('refresh', 17)} Refresh</button></div>
    ${list.length ? `${open.length ? open.map(card).join('') : `<div class="start">${icon('ticket', 28)}<div><strong>No open reservations.</strong>
        <span class="muted">Your earlier reservations are below.</span> <a href="#/patient/search">Find a medicine</a></div></div>`}
      ${past.length ? `<h2>Earlier</h2>${past.map(card).join('')}` : ''}`
      : `<div class="empty">${icon('ticket', 30)}<strong>No reservations yet</strong>Search for a medicine and press Reserve.<br><br>
        <a class="btn" href="#/patient/search">Find a medicine</a></div>`}`;
  $('#ref').onclick = () => reservations(el);
  $$('[data-cancel]').forEach(b => (b.onclick = () => {
    if (!confirm('Cancel this reservation?')) return;
    busy(b, async () => { await call('cancel_reservation', { p_id: b.dataset.cancel }); toast('Reservation cancelled.'); reservations(el); });
  }));
  // while a reservation waits, check again every 10 seconds, so the answer shows up by itself
  if (list.some(r => r.status === 'waiting') || list.some(r => r.status === 'accepted')) {
    resTimer = setTimeout(() => { if (location.hash.startsWith('#/patient/reservations') && document.body.contains(el)) reservations(el); },
      list.some(r => r.status === 'waiting') ? 10000 : 60000);
  }
}

// Notifications page of the patient: what the system sent (pushes) and the restock alerts he turned on (17.3 - 17.5)
export async function inbox(el) {
  const [msgs, list] = await Promise.all([call('my_notifications'), call('my_alerts')]);
  const active = list.filter(a => a.active);
  const alertState = a => (a.active ? pill('active', 'waiting') : a.sent_at ? pill('accepted', 'notified')
    : new Date(a.expires_at) < new Date() ? pill('expired', 'ended') : pill('cancelled', 'cancelled'));
  el.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="sub">Reservation decisions and restock messages arrive here.</p></div></div>
    <h2 style="margin-top:0">Restock alerts <span class="count">${active.length}</span></h2>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Medicine</th><th>Area</th><th>Status</th><th>Ends</th><th></th></tr>
    ${list.map(a => `<tr><td><strong>${esc(a.medicine)}</strong></td><td>${Number(a.radius_km) >= ALL_CITY_KM ? 'All Alexandria' : a.radius_km + ' km'}</td>
      <td>${alertState(a)}</td><td>${a.active ? when(a.expires_at) : '-'}</td>
      <td>${a.active ? `<button class="small text" data-c="${a.id}">Turn off</button>` : ''}</td></tr>`).join('')}</table></div>`
      : `<div class="start">${icon('alarm', 26)}<div><strong>No alerts.</strong><span class="muted">When a search finds nothing, press
        "Notify me when it is available" and we will tell you here when a pharmacy has it.</span></div></div>`}
    <h2>Messages</h2>
    ${msgs.length ? `<div class="table-wrap">${msgs.map(n => `<div class="msg"><span class="msg-i">${icon('bell', 18)}</span>
      <div style="flex:1;min-width:0"><div class="row"><strong>${esc(n.title)}</strong><span class="spacer"></span>
      <span class="muted small" title="${esc(when(n.at))}">${ago(n.at)}</span></div><div>${esc(n.body)}</div></div></div>`).join('')}</div>`
      : `<div class="start">${icon('bell', 26)}<div><strong>No messages yet.</strong><span class="muted">When a pharmacist accepts or rejects your reservation, you get a message here.</span></div></div>`}`;
  $$('[data-c]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('cancel_alert', { p_id: Number(b.dataset.c) }); toast('Alert turned off.'); inbox(el);
  })));
}
