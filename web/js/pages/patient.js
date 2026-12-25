// Patient pages: search (6, 7, 8, 15), reserve (9), my reservations (10), restock alerts (17), wrong-stock report (19).
import { call, learnMedicine, sendPhoto } from '../api.js?v=76';
import { $, $$, esc, pill, ago, when, clock, openTag, toast, busy, modal, closeModal, readImage, filePick } from '../ui.js?v=76';
import { pushCard } from '../push.js?v=76';
import { icon } from '../icons.js?v=76';
import { makeMap, pinIcon, meIcon } from './common.js?v=76';
import { medPhoto, gallery, wireGallery } from '../photo.js?v=76';
import { RADII, ALL_CITY_KM } from '../config.js?v=76';
import { typedMedicine, typedFits } from '../stockfile.js?v=76';
import { loc, whereField, whereLineBox, wireWhere, whereName, myCity } from '../where.js?v=76';

const state = { radius: ALL_CITY_KM, last: null, view: 'list', query: '',
  get where() { return loc.where; }, get lat() { return loc.lat; }, get lng() { return loc.lng; } };
addEventListener('mawjood:leave', () => Object.assign(state, { radius: ALL_CITY_KM, last: null, query: '' }));
const callBtn = p => `<a class="btn small" href="tel:${esc(p)}">${icon('phone', 16)} Call the pharmacy</a>`;
const radiusText = r => (r >= ALL_CITY_KM ? `all ${myCity()}` : `${r} km`);
const radiusLabel = (r, t) => (r >= ALL_CITY_KM ? `All ${myCity()}` : t);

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
    if (typedFits(q, m)) return 5;                                             // "Concor 5"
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
      ${whereField()}
      <div class="seg" role="group" aria-label="Search distance">
        ${RADII.map(([r, t]) => `<button type="button" data-r="${r}" class="${r === state.radius ? 'on' : ''}" aria-pressed="${r === state.radius}">${radiusLabel(r, t)}</button>`).join('')}</div>
    </div>
    ${whereLineBox()}
  </form>
  <a class="rx-cta" href="#/patient/prescription">${icon('camera', 22)}<span><b>Have a prescription?</b>
    <span>Take a photo of it. We list the medicines and find the nearest pharmacy that has all of them.</span></span>${icon('chev', 18)}</a>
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

  wireWhere(() => { const b = $(`.seg [data-r="${ALL_CITY_KM}"]`); if (b) b.textContent = radiusLabel(ALL_CITY_KM); if (state.query) run(); });
  $$('.seg [data-r]').forEach(b => (b.onclick = () => {                      // 7.2
    state.radius = Number(b.dataset.r);
    $$('.seg [data-r]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    if (state.query) run();
  }));
  $('#sf').onsubmit = e => { e.preventDefault(); close(); run(e.submitter); };

  async function run(btn) {
    const q = qi.value.trim();
    if (!q) return;
    let exact = state.medId && q === state.pickedLabel ? state.medId : null;
    $('#out').innerHTML = '<div style="margin-top:18px"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    await busy(btn, async () => {
      if (!exact) exact = typedMedicine(q, await catalogReady)?.id ?? null;      // the server knows the names only, not "Concor 5 mg"
      state.last = await call('search_medicine', { p_query: exact ? '' : q, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius, p_medicine: exact });
      state.query = q;
      draw();
    });
  }
  window.mawjoodSearch = (q, id, learned) => { qi.value = q; state.medId = id || null; state.pickedLabel = q; if (learned) CATALOG = null; run(); window.scrollTo({ top: 0, behavior: 'smooth' }); };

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
  if (!med) {                                                                 // the catalog learns new medicines from the web
    const q = state.query;
    out.innerHTML = `<div class="empty learning" style="margin-top:24px">${icon('search', 30)}<strong>"${esc(q)}" is not in our medicine list yet</strong>
      <span>Looking for it on the web: name, active ingredient, official price and pack photo…</span><div class="skel" style="width:100%;margin-top:12px"></div></div>`;
    learnMedicine(q).then(r => {
      if (state.query !== q) return;
      if (r.medicine_id) window.mawjoodSearch(q, r.medicine_id, true);
    }).catch(async err => {
      if (state.query !== q) return;
      // 41.1: we may still know what it is made of, and have the same active ingredient under another name
      const hint = await call('lookup_hint', { p_query: q }).catch(() => ({}));
      const ing = hint.active_ingredient || err.info?.active_ingredient || '';
      const same = (hint.same || []).map(id => (CATALOG || []).find(m => m.id === id)).filter(Boolean);
      out.innerHTML = `<div class="empty" style="margin-top:24px">${icon('search', 30)}<strong>"${esc(q)}" is not in our medicine list</strong>
        <span>${esc(err.message)}</span> Check the spelling, or try the active ingredient instead of the trade name.</div>
        ${ing ? `<div class="panel pharmacist" style="margin-top:14px"><h3>${icon('store', 18)} The pharmacist's suggestion</h3>
          <p class="muted small">Active ingredient: <bdi data-noi18n>${esc(ing)}</bdi></p>
          ${same.length ? same.map(m => `<div class="alt-row">${medPhoto(m, true)}<div style="flex:1;min-width:0"><strong>${esc(m.trade_name)} ${esc(m.strength)}</strong>
              <div class="muted small"><span>${esc(m.form)}</span>${m.price != null ? ` · <span>${egp(m.price)}</span>` : ''}</div></div>
              <button class="small" data-same="${m.id}" data-name="${esc(m.trade_name + ' ' + m.strength)}">Open</button></div>`).join('')
            : '<p class="muted">It is not on the official list of medicines sold in Egypt, so no pharmacy on Mawjood lists it, in Alexandria, Cairo or the other governorates. No medicine in our list has the same active ingredient. Ask the pharmacist or the doctor for another one.</p>'}</div>` : ''}`;
      $$('[data-same]').forEach(b => (b.onclick = () => window.mawjoodSearch(b.dataset.name, Number(b.dataset.same))));
    });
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
        ${priceBox(med)}
        ${med.auto_added ? `<p class="hint learned-note">${icon('search', 14)} Added to Mawjood from the web when a patient searched for it.${med.needs_review ? ' Our team has not checked it yet.' : ''}</p>` : ''}</div></article>`;
  const checking = med.needs_review ? `<div class="note" style="margin:0 0 16px">${icon('shield', 17)} <span>Our team is still checking this medicine, so it can not be ordered yet.</span> <span>You can call the pharmacy, and we suggest other medicines only after the check.</span></div>` : '';
  const wirePack = () => wireGallery($('.med-card-big'), med);
  if (!results.length) {                                                     // 8.1 - 8.3, 17.1, 38.1 - 38.3
    setTimeout(() => wirePack());
    const offMarket = med.on_market === false;
    const farther = state.last.farther || [], others = state.last.other_strengths || [];
    const near = alternatives.filter(a => a.pharmacies_nearby), notNear = alternatives.filter(a => !a.pharmacies_nearby);
    const place = state.radius >= ALL_CITY_KM ? `in ${myCity()}` : `within ${state.radius} km`;
    const altRow = (a, btn) => `<div class="alt-row">${medPhoto(a, true)}
        <div style="flex:1;min-width:0"><strong>${esc(a.trade_name)} ${esc(a.strength)}</strong>${a.name_ar ? ` <span class="ar" lang="ar">${esc(a.name_ar)}</span>` : ''}
          <div class="muted small"><span>${esc(a.form)}</span>${a.price != null ? ` · <span>${egp(a.price)}</span>` : ''}</div>
          <div class="small ${a.pharmacies_nearby ? 'ok-text' : 'muted'}">${a.pharmacies_nearby ? `${a.pharmacies_nearby} ${a.pharmacies_nearby === 1 ? 'pharmacy has' : 'pharmacies have'} it near you`
            : a.nearest_name ? `Nearest: <bdi data-noi18n>${esc(a.nearest_name)}</bdi>, ${govText(a.nearest_gov)}${Math.round(a.nearest_km)} km` : 'No pharmacy has it now'}</div></div>
        ${btn}</div>`;
    const useBtn = a => `<button class="small ${a.pharmacies_nearby || a.nearest_name ? '' : 'ghost'}" data-alt="${a.id}" data-name="${esc(a.trade_name + ' ' + a.strength)}">${a.pharmacies_nearby || a.nearest_name ? 'Use this instead' : 'Open'}</button>`;
    out.innerHTML = head + checking + `<div class="notfound">
      <div class="panel nf-head"><h3>${offMarket ? `${esc(med.trade_name)} is not on the market in Egypt now` : `No pharmacy ${place} has ${esc(med.trade_name)} now`}</h3>
        <p class="muted">${offMarket ? 'Pharmacies can not get it at the moment.' : med.needs_review ? 'We tell you when a pharmacy has it and our team has checked it.' : 'Here is what a pharmacist would tell you: first a medicine with the same active ingredient near you, then the same medicine in other cities.'}</p></div>
      ${near.length ? `<div class="panel pharmacist"><h3>${icon('store', 18)} The pharmacist's suggestion</h3>
        <p class="note small" style="margin:4px 0 12px">"We don't have ${esc(med.trade_name)}, but we have the same medicine under another name": ${esc(med.active_ingredient)} ${esc(med.strength)}. Ask your doctor or pharmacist before you change the medicine.</p>
        ${near.map(a => altRow(a, useBtn(a))).join('')}</div>` : ''}
      ${!offMarket && farther.length ? `<div class="panel"><h3>${icon('truck', 18)} ${esc(med.trade_name)} in other places</h3>
        <p class="muted small" style="margin-top:2px">Nearest first. A pharmacy in another city ships it to you.</p>
        ${farther.map((f, i) => `<div class="alt-row far-row"><div class="dist"><b>${Math.round(f.distance_km)}</b><span>km</span></div>
          <div style="flex:1;min-width:0"><strong>${esc(f.name)}</strong> <span class="gov-tag">${esc(f.governorate)}</span>
            <div class="muted small">${esc(f.address)}</div>
            <div class="small">${f.outside ? `${icon('truck', 14)} Shipping <span>${egp(f.ship_fee)}</span> · arrives in ${daysText(f.ship_days)}` : `${icon('store', 14)} In ${esc(f.governorate)}, outside your search distance`}</div></div>
          ${med.needs_review ? callBtn(f.phone) : `<button class="small" data-far="${i}">${f.outside ? 'Order with shipping' : 'Reserve'}</button>`}</div>`).join('')}</div>` : ''}
      ${notNear.length ? `<div class="panel"><h3>Same active ingredient and strength</h3>
        <p class="muted small" style="margin-top:2px">Not near you now${notNear.some(a => a.nearest_name) ? ', but here is where they are' : ''}.</p>
        ${notNear.map(a => altRow(a, useBtn(a))).join('')}</div>` : ''}
      ${!near.length && !notNear.length && !med.needs_review ? `<div class="panel"><h3>Same active ingredient and strength</h3><p class="muted">There is no other medicine with ${esc(med.active_ingredient)} ${esc(med.strength)} in our list.</p></div>` : ''}
      ${others.length ? `<div class="panel"><h3>Same active ingredient, another strength</h3>
        <p class="note small warn-note" style="margin:4px 0 12px">${icon('warn', 15)} A different strength changes the dose. Use one only if your doctor says so.</p>
        ${others.map(a => altRow(a, `<button class="small ghost" data-alt="${a.id}" data-name="${esc(a.trade_name + ' ' + a.strength)}">Open</button>`)).join('')}</div>` : ''}
      ${offMarket ? '' : `<div class="panel"><h3>${icon('alarm', 18)} Tell me when it is back</h3>
        <p class="muted">We send you a notification when a pharmacy has it again. The alert stays on for 30 days.</p>
        <div class="row"><button id="notify">${icon('alarm', 18)} Notify me when it is available</button>
          ${state.radius < ALL_CITY_KM ? `<button class="ghost" id="widen">Search all ${esc(myCity())}</button>` : ''}</div></div>`}</div>`;
    if ($('#notify')) $('#notify').onclick = e => busy(e.currentTarget, async () => {
      await call('create_alert', { p_medicine: med.id, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius });
      toast('Alert on. You will find it under Notifications.');
    });
    const w = $('#widen');
    if (w) w.onclick = () => $(`.seg [data-r="${ALL_CITY_KM}"]`).click();
    $$('[data-far]').forEach(b => (b.onclick = () => orderDialog(med, farther[Number(b.dataset.far)])));
    $$('[data-alt]').forEach(b => (b.onclick = () => {
      const a = [...alternatives, ...others].find(x => x.id === Number(b.dataset.alt));
      if (a && !a.pharmacies_nearby && a.nearest_name && state.radius < ALL_CITY_KM) {   // only far away: search all the city
        state.radius = ALL_CITY_KM;
        $$('.seg [data-r]').forEach(x => { const on = Number(x.dataset.r) === ALL_CITY_KM; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      }
      window.mawjoodSearch(b.dataset.name, Number(b.dataset.alt));
    }));
    return;
  }
  const where = whereName();
  setTimeout(() => wirePack());
  out.innerHTML = head + checking + `<div class="result-meta"><span class="muted"><b style="color:var(--ink)">${results.length}
      ${results.length === 1 ? 'pharmacy has' : 'pharmacies have'} it</b> in ${radiusText(state.radius)}, nearest to ${esc(where)} first.</span>
      <span class="spacer"></span>
      <div class="seg view-toggle" role="group" aria-label="View">
        <button type="button" data-v="list" class="${state.view === 'list' ? 'on' : ''}">${icon('list', 16)} List</button>
        <button type="button" data-v="map" class="${state.view === 'map' ? 'on' : ''}">${icon('map', 16)} Map</button></div></div>
    <div class="result-layout" data-view="${state.view}">
      <div class="list-col">${results.map((r, i) => `<article class="result" id="r${i}">
        <div class="dist"><b>${Number(r.distance_km) < 10 ? Number(r.distance_km).toFixed(1) : Math.round(r.distance_km)}</b><span>km away</span></div>
        <div><div class="row" style="gap:8px"><span class="name">${esc(r.name)}</span>${pill(r.status, r.status === 'low' ? 'few left' : r.status)}</div>
          <div class="facts"><span>${icon('pin', 15)}${esc(r.address)}</span><span>${icon('clock', 15)}${esc(r.hours)}</span>${openTag(r.open)}
            <span>${icon('phone', 15)}${esc(r.phone)}</span></div>
          <div class="facts"><span>Stock updated ${ago(r.updated_at)}</span>
            ${r.outdated ? `<span class="warn-text">${icon('warn', 15)}Stock may be outdated</span>` : ''}</div>
          <div class="actions">${med.needs_review ? callBtn(r.phone) : `<button class="small" data-res="${i}">${icon('ticket', 16)} Reserve</button>`}
            <button class="ghost small" data-dir="${i}">${icon('route', 16)} Directions</button>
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
      ${r.outdated ? '<br><b>Stock may be outdated</b>' : ''}`);
    m.on('click', () => { $$('.result').forEach(x => x.classList.remove('hl')); const c = $('#r' + i); c.classList.add('hl'); c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
    return m;
  });
  map.fitBounds(pts, { padding: [36, 36], maxZoom: 15 });
  $$('.result').forEach((c, i) => (c.onmouseenter = () => markers[i].openPopup()));
  $$('[data-res]').forEach(b => (b.onclick = () => reserveDialog(med, results[b.dataset.res])));
  $$('[data-rep]').forEach(b => (b.onclick = () => reportDialog(med, results[b.dataset.rep])));
  $$('[data-dir]').forEach(b => (b.onclick = () => routeDialog(results[b.dataset.dir])));
}

// 7.3 directions: the route is drawn on our own map from where the patient is to the exact pin of the pharmacy,
// so it can not jump to a different shop with a similar address. Google Maps opens with the same two points.
// delivery fee grows with the distance: 10 EGP + 3 EGP for each km, rounded up to 5, at least 15 EGP
// (the same rule runs in the database in place_order, so the patient pays what they saw)
export const deliveryFee = km => Math.max(15, Math.ceil((10 + 3 * Number(km || 0)) / 5) * 5);
export const gmaps = (r, from) => `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${r.lat},${r.lng}&travelmode=driving`;
export function routeDialog(r) {
  const from = { lat: loc.lat, lng: loc.lng };
  modal(`<h2 style="margin-top:0">Directions to ${esc(r.name)}</h2>
    <p class="muted small" style="margin-top:-6px">${icon('pin', 14)} ${esc(r.address)}</p>
    <div id="route-map" style="height:340px;border-radius:14px;overflow:hidden"></div>
    <p id="route-info" class="route-info muted">Finding the route…</p>
    <div class="row" style="margin-top:6px"><a class="btn" target="_blank" rel="noopener" href="${gmaps(r, from)}">${icon('route', 17)} Open in Google Maps</a>
      <button class="ghost" data-close>Close</button></div>`);
  const map = makeMap('route-map', r.lat, r.lng, 14);
  L.marker([from.lat, from.lng], { icon: meIcon() }).addTo(map).bindPopup(loc.where === 'me' ? 'You are here' : `Searching from ${esc(loc.where)}`);
  L.marker([r.lat, r.lng], { icon: pinIcon('available') }).addTo(map).bindPopup(`<strong>${esc(r.name)}</strong>`).openPopup();
  map.fitBounds([[from.lat, from.lng], [r.lat, r.lng]], { padding: [40, 40], maxZoom: 16 });
  setTimeout(() => map.invalidateSize(), 150);
  fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${r.lng},${r.lat}?overview=full&geometries=geojson`)
    .then(x => x.json()).then(j => {
      const rt = j.routes?.[0]; const info = $('#route-info'); if (!rt || !info) throw 0;
      const line = L.geoJSON(rt.geometry, { style: { color: '#1B3A8C', weight: 5, opacity: 0.85 } }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [40, 40] });
      info.innerHTML = `<b>${(rt.distance / 1000).toFixed(1)} km · about ${Math.max(1, Math.round(rt.duration / 60))} min by car</b>`;
    }).catch(() => { const info = $('#route-info'); if (info) info.textContent = 'The route could not be drawn. The pin shows where the pharmacy is.'; });
}

// "Damanhour, " before the distance when the pharmacy is in another governorate
export const govText = g => (g && g !== myCity() ? `${g}, ` : '');
export const daysText = n => (Number(n) === 1 ? '1 day' : `${n} days`);
export const unitText = (n, u = 'pack') => `${n} ${u === 'strip' ? (n === 1 ? 'strip' : 'strips') : (n === 1 ? 'pack' : 'packs')}`;
export const egp = n => `${Number(n).toLocaleString('en-EG', { maximumFractionDigits: 2 })} EGP`;
function priceBox(m) {
  if (m.price == null) return '<div class="price-box none">The official price of this medicine is not listed yet.</div>';
  const checked = m.price_checked ? new Date(m.price_checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return `<div class="price-box"><span class="pb-label">Official price in Egypt</span><b>${egp(m.price)}</b>
    <span class="pb-sub">${m.price_pack ? 'for ' + esc(m.price_pack) : ''}</span>
    <span class="pb-src">${checked ? `Checked on ${checked}` : 'Checked'}${m.price_source ? ` at <a href="${esc(m.price_source)}" target="_blank" rel="noopener">${esc(srcName(m.price_source))}</a>` : ''}${
      m.price_year ? ` · price last changed ${esc(String(m.price_year).slice(0, 4))}` : ''}</span></div>`;
}
const srcName = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };

// last delivery address, kept for the account on this device
const ADDR = 'mawjood.address';
const lastAddress = () => { try { return localStorage.getItem(ADDR) || ''; } catch { return ''; } };
const keepAddress = a => { try { localStorage.setItem(ADDR, a); } catch { /* private mode */ } };

// 9.1, 9.2 order: the patient types the amount, picks pickup or delivery, and the order is confirmed at once
export function orderDialog(med, ph, done) {
  // the prescription plan does not send the quantity: then the database checks the amount
  const most = u => { const cap = u === 'strip' ? 30 : 10; if (ph.quantity == null) return cap;
    return Math.min(cap, u === 'strip' ? ph.quantity * med.strips_per_pack + (ph.strips || 0) : ph.quantity); };
  const onlyStrips = most('pack') === 0;                                        // no whole pack left, only strips of an opened one
  const canDeliver = ph.delivers !== false && (ph.delivery_km == null || Number(ph.distance_km) <= Number(ph.delivery_km));
  const box = modal(`<div class="row" style="gap:14px;flex-wrap:nowrap;align-items:center;margin-bottom:6px">${medPhoto(med, true)}
    <div><h2 style="margin:0">Reserve ${esc(med.trade_name)} ${esc(med.strength)}</h2>
    <p class="muted" style="margin:2px 0 0">${esc(ph.name)}${ph.outside ? `, ${esc(ph.governorate)}` : ''} · ${Number(ph.distance_km) < 10 ? Number(ph.distance_km).toFixed(1) : Math.round(ph.distance_km)} km · <span>${esc(ph.hours || '')}</span></p></div></div>
    ${ph.open && !ph.open.open ? `<div class="note small">${icon('clock', 15)} <span>Closed now, opens ${clock(ph.open.until)}.</span> <span>If you pick it up yourself, your 2 hours start then.</span></div>`
      : ph.open?.until && new Date(ph.open.until) - Date.now() < 72e5 ? `<div class="note small">${icon('clock', 15)} <span>The pharmacy closes ${clock(ph.open.until)}.</span> <span>The rest of your 2 hours continue when it opens again.</span></div>` : ''}
    <form id="rf" novalidate>
      ${med.strips_per_pack ? `<label>Buy a whole pack or strips?</label>
        <div class="seg unit-seg" role="group" aria-label="Pack or strip">
          <button type="button" data-u="pack" class="${onlyStrips ? '' : 'on'}" aria-pressed="${!onlyStrips}" ${onlyStrips ? 'disabled' : ''}>Whole pack</button>
          <button type="button" data-u="strip" class="${onlyStrips ? 'on' : ''}" aria-pressed="${onlyStrips}">Strips</button></div>
        <div class="hint">${onlyStrips ? 'Only single strips are left here.' : `One pack has ${med.strips_per_pack} strips.`}</div>` : ''}
      <label for="qty" id="qlabel">How many packs?</label>
      <div class="stepper"><button type="button" class="ghost" data-step="-1" aria-label="Less">${icon('minus', 18)}</button>
        <input id="qty" name="qty" type="number" inputmode="numeric" min="1" value="1" aria-describedby="qmax">
        <button type="button" class="ghost" data-step="1" aria-label="More">${icon('plus', 18)}</button></div>
      <div class="hint" id="qmax"></div>
      <label>How do you want to get it?</label>
      <div class="fulfil">
        ${ph.outside ? `<label class="opt"><input type="radio" name="how" value="shipping" checked><span>${icon('truck', 20)}<b>Shipping to you</b>
          <small>From ${esc(ph.governorate)}, ${Math.round(ph.distance_km)} km. Shipping ${egp(ph.ship_fee)}, arrives in ${daysText(ph.ship_days)}. Pay cash when it arrives.</small></span></label>` : ''}
        <label class="opt"><input type="radio" name="how" value="pickup" ${ph.outside ? '' : 'checked'}><span>${icon('store', 20)}<b>Pick up</b><small>${ph.outside ? `At the pharmacy in ${esc(ph.governorate)}, within 2 hours.` : 'Show your code at the pharmacy within 2 hours.'}</small></span></label>
        ${ph.outside ? '' : `<label class="opt ${canDeliver ? '' : 'off'}"><input type="radio" name="how" value="delivery" ${canDeliver ? '' : 'disabled'}><span>${icon('truck', 20)}<b>Delivery</b>
          <small>${ph.delivers === false ? 'This pharmacy does not deliver.' : canDeliver ? `Delivery fee ${egp(deliveryFee(ph.distance_km))} for ${Number(ph.distance_km).toFixed(1)} km. Pay cash at the door.` : `This pharmacy delivers within ${Number(ph.delivery_km)} km only.`}</small></span></label>`}
      </div>
      <div id="addr-box" hidden><label for="addr">Delivery address</label>
        <textarea id="addr" name="addr" rows="2" placeholder="Street, building, floor, flat, a landmark">${esc(lastAddress() || (loc.where === 'me' && loc.label ? loc.label + ', ' : ''))}</textarea>
        <div class="hint">The delivery person calls your phone number when they arrive.</div></div>
      ${med.rx_only ? `<label for="rx">Prescription photo</label>${filePick({ id: 'rx', name: 'photo', label: 'Choose the prescription photo' })}<div class="hint">This medicine needs a prescription. Only this pharmacy can see the photo. Keep the paper prescription: the pharmacist checks it before giving you the medicine.</div>` : ''}
      ${med.price != null ? `<div class="order-total" id="tot"></div>` : ''}
      <div class="row" style="margin-top:16px"><button type="submit" id="go">${icon('check', 18)} Confirm order</button><button type="button" class="ghost" data-close>Cancel</button></div>
      <p class="hint" style="margin-top:10px">Your order is confirmed at once and you get a code. No waiting for the pharmacist.</p></form>`);
  let unit = onlyStrips ? 'strip' : 'pack';
  const q = $('#qty', box), form = $('#rf', box);
  const how = () => form.how.value;
  const fix = () => { const m = most(unit); let n = Math.round(Number(q.value)); if (!Number.isFinite(n) || n < 1) n = 1; if (n > m) n = m; return n; };
  const total = () => {
    const m = most(unit);
    q.max = m;
    $('#qlabel', box).textContent = unit === 'strip' ? 'How many strips?' : 'How many packs?';
    $('#qmax', box).textContent = `You can order up to ${unitText(m, unit)} here.`;
    const away = how() === 'delivery' || how() === 'shipping';
    $('#addr-box', box).hidden = !away;
    const tot = $('#tot', box); if (!tot) return;
    const n = Number(q.value) >= 1 ? Math.min(Math.round(Number(q.value)), m) : 0;
    const each = unit === 'strip' ? med.price / med.strips_per_pack : Number(med.price);
    const fee = how() === 'delivery' ? deliveryFee(ph.distance_km) : how() === 'shipping' ? Number(ph.ship_fee) : 0;
    tot.innerHTML = n ? `<div><span>${unitText(n, unit)} × <span>${egp(each)}</span></span><b>${egp(each * n)}</b></div>
      ${fee ? `<div><span>${how() === 'shipping' ? 'Shipping' : 'Delivery'}</span><b>${egp(fee)}</b></div>` : ''}
      <div class="sum"><span>Total</span><b>${egp(each * n + fee)}</b></div>` : '<div class="muted">Write how many you need.</div>';
  };
  $$('[data-u]', box).forEach(b => (b.onclick = () => {
    unit = b.dataset.u;
    $$('[data-u]', box).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    q.value = fix(); total();
  }));
  $$('[data-step]', box).forEach(b => (b.onclick = () => { q.value = Math.min(most(unit), Math.max(1, fix() + Number(b.dataset.step))); total(); }));
  q.oninput = total; q.onblur = () => { q.value = fix(); total(); };
  $$('[name=how]', box).forEach(r => (r.onchange = () => { total(); if (how() !== 'pickup') $('#addr', box).focus(); }));
  total();
  form.onsubmit = e => {
    e.preventDefault();
    busy($('#go', box), async () => {
      const n = Number(q.value);
      if (!Number.isInteger(n) || n < 1) throw new Error('Write how many you need.');
      if (n > most(unit)) throw new Error(`You can order up to ${unitText(most(unit), unit)} here.`);
      const address = how() !== 'pickup' ? form.addr.value.trim() : '';
      if (how() !== 'pickup' && !address) throw new Error('Write the delivery address.');
      if (med.rx_only && !form.photo.files[0]) throw new Error('This medicine needs a prescription photo.');
      const photo = med.rx_only ? await sendPhoto(await readImage(form.photo.files[0], 1200)) : null;
      const r = await call('place_order', { p_pharmacy: ph.pharmacy_id, p_medicine: med.id, p_qty: n, p_photo: photo, p_unit: unit,
        p_fulfil: how(), p_address: address || null, p_lat: loc.lat, p_lng: loc.lng });
      if (address) keepAddress(address);
      closeModal();
      toast(how() === 'shipping' ? `Order confirmed. It arrives in ${daysText(ph.ship_days)}. Give the code ${r.code} to the courier.`
        : how() === 'delivery' ? `Order confirmed. Give the code ${r.code} to the delivery person.` : `Order confirmed. Your pickup code is ${r.code}.`);
      if (done) done(r); else location.hash = '#/patient/reservations';
    });
  };
}
const reserveDialog = (med, ph) => orderDialog(med, ph);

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
const OPEN = ['waiting', 'accepted', 'on_the_way'];
export async function reservations(el) {                                     // 9.3, 10.2 - 10.4
  clearTimeout(resTimer);
  const list = await call('my_reservations');
  list.forEach(r => {                                                        // tell the patient when something changed
    const was = lastStatus[r.id];
    if (was && was !== r.status) {
      if (r.status === 'on_the_way') toast(r.fulfil === 'shipping' ? `Your order from ${r.pharmacy} was shipped.` : `Your order from ${r.pharmacy} is on the way.`);
      if (r.status === 'delivered') toast('Your order was delivered.');
      if (r.status === 'accepted' && was === 'waiting') toast(`${r.pharmacy} accepted your reservation.`);
      if (r.status === 'rejected') toast(`${r.pharmacy} cancelled your order.`, true);
    }
    lastStatus[r.id] = r.status;
  });
  const open = list.filter(r => OPEN.includes(r.status));
  const past = list.filter(r => !OPEN.includes(r.status));
  const flow = r => r.fulfil === 'shipping'
    ? { steps: ['Confirmed', 'Shipped', 'Delivered'], at: { accepted: 1, on_the_way: 2, delivered: 3 } }
    : r.fulfil === 'delivery'
    ? { steps: ['Confirmed', 'On the way', 'Delivered'], at: { accepted: 1, on_the_way: 2, delivered: 3 } }
    : { steps: ['Confirmed', 'Picked up'], at: { waiting: 0, accepted: 1, picked_up: 2 } };
  const steps = r => {
    const f = flow(r), n = f.at[r.status];
    if (n == null) return '';
    return `<ol class="steps-mini" aria-label="Order progress">${f.steps.map((t, i) =>
      `<li class="${i < n ? 'done' : ''} ${i === n - 1 ? 'now' : ''}">${i < n ? icon('check', 14) : `<span>${i + 1}</span>`}${t}</li>`).join('')}</ol>`;
  };
  const label = s => ({ picked_up: 'picked up', on_the_way: 'on the way', accepted: 'confirmed', rejected: 'cancelled by the pharmacy' }[s] || s);
  const ticket = r => {
    if (r.fulfil !== 'pickup') return `<div class="ticket"><div class="code-side"><div class="label">Delivery code</div><div class="code">${esc(r.pickup_code)}</div></div>
      <div class="time-side"><b>${r.fulfil === 'shipping' ? (r.status === 'on_the_way' ? `Shipped from ${esc(r.governorate)}. It arrives in ${daysText(r.ship_days)}` : `The pharmacy in ${esc(r.governorate)} is preparing your order`)
        : r.status === 'on_the_way' ? 'On the way to you' : 'The pharmacy is preparing your order'}</b>
      <span class="small">${icon('pin', 14)} <bdi data-noi18n>${esc(r.delivery_address || '')}</bdi></span>
      <span class="small">Give this code to the delivery person when you get the medicine.${r.total != null ? ` Pay <b>${egp(r.total)}</b> cash, delivery included.` : ''}</span></div></div>`;
    return `<div class="ticket"><div class="code-side"><div class="label">Pickup code</div><div class="code">${esc(r.pickup_code)}</div></div>
      <div class="time-side"><b>${r.minutes_left > 120 ? `Pick it up before ${clock(r.pickup_by)}` : `${r.minutes_left} minutes left to pick it up`}</b><div class="bar"><i style="width:${Math.max(3, Math.min(100, r.minutes_left / 120 * 100))}%"></i></div>
      <span class="small">Go to the pharmacy and show this code.${r.total != null ? ` Pay <b>${egp(r.total)}</b> at the pharmacy.` : ''}</span></div></div>`;
  };
  const card = r => `<div class="res"><div class="res-top">${medPhoto({ ...r, trade_name: r.medicine, strength: '' }, true)}<span class="med">${esc(r.medicine)}</span><span class="muted">${unitText(r.packs, r.unit)}</span>
      ${pill(r.status, label(r.status))}
      <span class="fulfil-tag">${r.fulfil === 'shipping' ? `${icon('truck', 14)} Shipping` : r.fulfil === 'delivery' ? `${icon('truck', 14)} Delivery` : `${icon('store', 14)} Pickup`}</span>
      <span class="spacer"></span><span class="muted small">${when(r.created_at)}</span></div>
    <div class="where">${icon('pin', 15)}${esc(r.pharmacy)}, ${esc(r.address)}
      ${OPEN.includes(r.status) ? `<span class="res-links"><button type="button" class="linkish" data-route="${r.id}">Directions</button> · <a class="linkish" href="tel:${esc(r.pharmacy_phone || '')}">Call the pharmacy</a></span>` : ''}</div>
    ${steps(r)}
    ${['accepted', 'on_the_way'].includes(r.status) ? ticket(r) : ''}
    ${r.status === 'waiting' ? `<div class="state">${icon('clock', 17)} The pharmacy is confirming your order. This page updates by itself.</div>` : ''}
    ${r.status === 'rejected' ? `<div class="state">${icon('x', 17)} The pharmacy cancelled it: ${esc(r.reason)} <a href="#/patient/search">Find another pharmacy</a></div>` : ''}
    ${r.status === 'expired' ? `<div class="state">${icon('clock', 17)} ${r.fulfil === 'pickup' ? 'It was not picked up in time, so it expired.' : 'The pharmacy did not send it in time, so the order ended. You paid nothing.'}</div>` : ''}
    ${r.status === 'cancelled' ? `<div class="state">${icon('x', 17)} You cancelled this order.</div>` : ''}
    ${['waiting', 'accepted'].includes(r.status) ? `<div style="margin-top:10px"><button class="small text" data-cancel="${r.id}">Cancel order</button></div>` : ''}
  </div>`;
  el.innerHTML = `<div class="page-head"><div><h1>My reservations</h1><p class="sub">Your orders, their codes and where they are now.</p></div>
    <button class="ghost" id="ref">${icon('refresh', 17)} Refresh</button></div>
    ${list.length ? `${open.length ? open.map(card).join('') : `<div class="start">${icon('ticket', 28)}<div><strong>No open orders.</strong>
        <span class="muted">Your earlier orders are below.</span> <a href="#/patient/search">Find a medicine</a></div></div>`}
      ${past.length ? `<h2>Earlier</h2>${past.map(card).join('')}` : ''}`
      : `<div class="empty">${icon('ticket', 30)}<strong>No reservations yet</strong>Search for a medicine and press Reserve.<br><br>
        <a class="btn" href="#/patient/search">Find a medicine</a></div>`}`;
  $('#ref').onclick = () => reservations(el);
  $$('[data-route]').forEach(b => (b.onclick = () => { const r = list.find(x => x.id === b.dataset.route);
    routeDialog({ name: r.pharmacy, address: r.address, lat: r.lat, lng: r.lng }); }));
  $$('[data-cancel]').forEach(b => (b.onclick = () => {
    if (!confirm('Cancel this order?')) return;
    busy(b, async () => { await call('cancel_reservation', { p_id: b.dataset.cancel }); toast('Order cancelled.'); reservations(el); });
  }));
  // while an order is open, check again so a change shows up by itself (every 15 seconds for deliveries)
  if (open.length) {
    resTimer = setTimeout(() => { if (location.hash.startsWith('#/patient/reservations') && document.body.contains(el)) reservations(el); },
      open.some(r => r.status === 'waiting' || r.fulfil !== 'pickup') ? 15000 : 60000);
  }
}

// Notifications page of the patient: what the system sent (pushes) and the restock alerts he turned on (17.3 - 17.5)
export async function inbox(el) {
  const [msgs, list] = await Promise.all([call('my_notifications'), call('my_alerts')]);
  const active = list.filter(a => a.active);
  const alertState = a => (a.active ? pill('active', 'waiting') : a.sent_at ? pill('accepted', 'notified')
    : new Date(a.expires_at) < new Date() ? pill('expired', 'ended') : pill('cancelled', 'cancelled'));
  el.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="sub">Order updates and restock messages arrive here.</p></div></div><div id="push"></div>
    <h2 style="margin-top:0">Restock alerts <span class="count">${active.length}</span></h2>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Medicine</th><th>Area</th><th>Status</th><th>Ends</th><th></th></tr>
    ${list.map(a => `<tr><td><strong>${esc(a.medicine)}</strong></td><td>${Number(a.radius_km) >= 1000 ? 'Anywhere in Egypt' : Number(a.radius_km) >= ALL_CITY_KM ? 'All the city' : a.radius_km + ' km'}</td>
      <td>${alertState(a)}</td><td>${a.active ? when(a.expires_at) : '-'}</td>
      <td>${a.active ? `<button class="small text" data-c="${a.id}">Turn off</button>` : ''}</td></tr>`).join('')}</table></div>`
      : `<div class="start">${icon('alarm', 26)}<div><strong>No alerts.</strong><span class="muted">When a search finds nothing, press
        "Notify me when it is available" and we will tell you here when a pharmacy has it.</span></div></div>`}
    <h2>Messages</h2>
    ${msgs.length ? `<div class="table-wrap">${msgs.map(n => `<div class="msg"><span class="msg-i">${icon('bell', 18)}</span>
      <div style="flex:1;min-width:0"><div class="row"><strong>${esc(n.title)}</strong><span class="spacer"></span>
      <span class="muted small" title="${esc(when(n.at))}">${ago(n.at)}</span></div><div>${esc(n.body)}</div></div></div>`).join('')}</div>`
      : `<div class="start">${icon('bell', 26)}<div><strong>No messages yet.</strong><span class="muted">When your order is confirmed, sent out or cancelled, you get a message here.</span></div></div>`}`;
  pushCard($('#push'), 'You hear when your order moves or your medicine is back, also when the site is closed.');
  $$('[data-c]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('cancel_alert', { p_id: Number(b.dataset.c) }); toast('Alert turned off.'); inbox(el);
  })));
}
