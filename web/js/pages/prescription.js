// Prescription page: photo -> list of medicines (read by AI, checked by the patient) -> the nearest pharmacy that has
// everything, or the fewest pharmacies, -> reserve all. Missing medicines get the same ingredient and strength.
import { call, session, readPrescription, learnMedicine, sendPhoto } from '../api.js?v=76';
import { openTag, $, $$, esc, toast, busy, readImage } from '../ui.js?v=76';
import { askAi } from './account.js?v=76';
import { icon } from '../icons.js?v=76';
import { medPhoto } from '../photo.js?v=76';
import { typedFits } from '../stockfile.js?v=76';
import { swapAmount } from '../amount.js?v=76';
import { loc, whereField, whereLineBox, wireWhere, myCity } from '../where.js?v=76';
import { egp, unitText, routeDialog, deliveryFee, govText, daysText } from './patient.js?v=76';

let CATALOG = null;
const rx = { photo: '', items: [], plan: null, how: 'pickup', address: '' };
try { rx.address = localStorage.getItem('mawjood.address') || ''; } catch { /* private mode */ }          // kept while the patient moves between pages
addEventListener('mawjood:leave', () => Object.assign(rx, { photo: '', items: [], plan: null, how: 'pickup', address: '' }));
const norm = t => String(t || '').toLowerCase().trim();
const byId = id => CATALOG.find(m => m.id === id);

function find(q) {
  const n = norm(q);
  if (!n) return [];
  return CATALOG.filter(m => norm(m.trade_name).includes(n) || norm(m.active_ingredient).includes(n) || (m.name_ar || '').includes(q.trim()) || typedFits(q, m))
    .sort((a, b) => (norm(b.trade_name).startsWith(n) - norm(a.trade_name).startsWith(n)) || a.trade_name.localeCompare(b.trade_name)).slice(0, 8);
}

export async function prescription(el) {
  el.innerHTML = `<h1 class="page-title">Order a prescription</h1>
    <p class="muted" style="margin-top:-4px">Take a photo of the prescription. We list the medicines on it, then find the nearest pharmacy that has all of them.</p>
    <ol class="steps-mini rx-steps" aria-label="Steps"><li class="now" data-s="1"><span>1</span>Photo</li><li data-s="2"><span>2</span>Check the list</li><li data-s="3"><span>3</span>Pharmacies</li></ol>
    <div id="rx-body"></div>`;
  CATALOG = CATALOG || await call('list_medicines', { p_query: '' }, false);
  if (rx.plan) return drawPlan(); if (rx.items.length) return drawList(); drawPhoto();
}

function step(n) { $$('.rx-steps li').forEach(li => { const s = Number(li.dataset.s); li.className = s < n ? 'done' : s === n ? 'now' : ''; }); }

function drawPhoto() {
  step(1);
  $('#rx-body').innerHTML = `<div class="card rx-drop">
      <label class="rx-file" for="rxf">${rx.photo ? `<img src="${rx.photo}" alt="Your prescription">` : `${icon('camera', 34)}<b>Choose or take a photo</b><span>The writing must be clear. Cover the names on the prescription.</span>`}
        <input id="rxf" type="file" accept="image/*" hidden></label>
      <div class="row" style="margin-top:14px"><button id="read" ${rx.photo ? '' : 'disabled'}>${icon('search', 18)} Read the prescription</button>
        <button class="ghost" id="hand">Add the medicines by hand</button></div>
      <p class="hint" style="margin-top:12px">Reading takes up to a minute. You check the list before anything is sent to a pharmacy.</p>
      <p class="hint"><span>Google Gemini reads the photo.</span> <a href="#/privacy">Your privacy</a></p>
</div>`;
  $('#rxf').onchange = async e => {
    try { rx.photo = await readImage(e.target.files[0], 1600); drawPhoto(); } catch (err) { toast(err.message, true); }
  };
  $('#hand').onclick = () => { rx.items = []; drawList(); };
  $('#read').onclick = e => busy(e.currentTarget, async () => {
    if (!(await call('my_account')).ai_consent && !await askAi()) return;
    $('#read').innerHTML = `<span class="spin"></span> Reading the prescription…`;
    try {
      const res = await readPrescription(rx.photo);
      if (!res.is_prescription) throw new Error('This photo does not look like a prescription. Try a clearer photo, or add the medicines by hand.');
      rx.items = res.items.map(it => ({ ...it, unit: 'pack', qty: it.packs }));
      if (!rx.items.length) toast('No medicine was found on the photo. Add them by hand.', true);
      drawList();
    } finally { const b = $('#read'); if (b) b.innerHTML = `${icon('search', 18)} Read the prescription`; }
  });
}

function drawList() {
  step(2);
  const rows = rx.items.map((it, i) => {
    const m = it.medicine_id ? byId(it.medicine_id) : null;
    if (it.medicine_id && !m) {                                   // in our catalog but not on the market now
      return `<li class="rx-item warn"><span class="ph-none sm">${icon('warn', 18)}</span><div class="rx-main">
        <b data-noi18n>${esc([it.name, it.strength].filter(Boolean).join(' '))}</b> <span class="pill-no">Not on the market now</span>
        <div class="small muted">We will show you medicines with the same active ingredient and strength.</div></div>
        <button class="ghost icon-btn" data-del="${i}" title="Remove" aria-label="Remove">${icon('x', 18)}</button></li>`;
    }
    return `<li class="rx-item ${!m ? 'bad' : !it.sure ? 'warn' : ''}">
      ${m ? medPhoto(m, true) : `<span class="ph-none sm">${icon('warn', 18)}</span>`}
      <div class="rx-main">
        ${m ? `<b>${esc(m.trade_name)} ${esc(m.strength)}</b> <span class="muted small">${esc(m.form)}</span>${m.rx_only ? ' <span class="rx-tag">Rx</span>' : ''}`
            : `<b data-noi18n>${esc(it.name || it.written)}</b> <span class="pill-no">Not in our list</span>`}
        ${it.written ? `<div class="small muted">On the prescription: <bdi data-noi18n>${esc(it.written)}</bdi></div>` : ''}
        ${m && !it.sure ? '<div class="small warn-text">Check this one: the handwriting was not clear.</div>' : ''}
        ${!m && it.learn === 'busy' ? `<div class="small muted learning-line"><span class="spin"></span> Looking for it on the web: name, price and pack photo…</div>` : ''}
        ${!m && it.learn === 'fail' ? `<div class="small warn-text">We could not find it on the web. Search our list for the right medicine. <button type="button" class="link" data-relearn="${i}">Try again</button></div>` : ''}
        ${!m && it.learn === 'fail' && it.ingredient ? `<div class="small muted">Active ingredient: <bdi data-noi18n>${esc(it.ingredient)}</bdi></div>
          ${it.same?.length ? `<div class="small" style="margin-top:4px">Same active ingredient in our list:</div><div class="row" style="gap:6px;margin-top:4px">${it.same.map(id => byId(id)).filter(Boolean)
            .map(x => `<button type="button" class="ghost mini-btn" data-same="${i}" data-id="${x.id}">${esc(x.trade_name)} ${esc(x.strength)}</button>`).join('')}</div>`
            : '<div class="small muted">It is not on the official list of medicines sold in Egypt, so no pharmacy on Mawjood lists it, in Alexandria, Cairo or the other governorates. No medicine in our list has the same active ingredient. Ask the pharmacist or the doctor for another one.</div>'}` : ''}
        ${!m ? `<div class="rx-fix"><input data-fix="${i}" placeholder="Search our list for the right medicine" autocomplete="off"><ul class="suggest" data-sug="${i}" hidden></ul></div>` : ''}
      </div>
      ${m ? `<div class="rx-qty">
        ${m.strips_per_pack ? `<div class="seg mini" role="group" aria-label="Pack or strip">
          <button type="button" data-unit="${i}" data-u="pack" class="${it.unit === 'pack' ? 'on' : ''}">Pack</button>
          <button type="button" data-unit="${i}" data-u="strip" class="${it.unit === 'strip' ? 'on' : ''}">Strip</button></div>` : ''}
        <div class="stepper mini"><button type="button" class="ghost" data-qs="${i}" data-d="-1" aria-label="Less">${icon('minus', 16)}</button>
          <input data-qty="${i}" type="number" inputmode="numeric" min="1" max="${it.unit === 'strip' ? 30 : 10}" value="${it.qty}" aria-label="How many ${it.unit === 'strip' ? 'strips' : 'packs'}">
          <button type="button" class="ghost" data-qs="${i}" data-d="1" aria-label="More">${icon('plus', 16)}</button></div>
        <span class="muted small">${it.unit === 'strip' ? 'strips' : 'packs'}</span>
      </div>` : ''}
      <button class="ghost icon-btn" data-del="${i}" title="Remove" aria-label="Remove">${icon('x', 18)}</button></li>`;
  }).join('');
  $('#rx-body').innerHTML = `<div class="rx-grid">
    <div>
      <div class="card"><h2 style="margin-top:0">Medicines on the prescription <span class="count">${rx.items.length}</span></h2>
        ${rx.items.length ? `<p class="hint" style="margin-top:-6px">Check each line against the paper before you continue. You can change the amount, or remove a line.</p>` : ''}
        <ul class="rx-list">${rows || '<li class="muted">No medicines yet. Add them below.</li>'}</ul>
        <div class="rx-fix add"><div class="field">${icon('plus', 18)}<input id="add" placeholder="Add a medicine, e.g. Concor" autocomplete="off"></div><ul class="suggest" id="add-sug" hidden></ul></div>
      </div>
    </div>
    <aside class="card rx-side">
      ${rx.photo ? `<img class="rx-thumb" src="${rx.photo}" alt="Your prescription">` : ''}
      <div class="filters" style="margin:0 0 6px">${whereField()}</div>${whereLineBox()}
      <button id="plan" style="width:100%;margin-top:14px" ${rx.items.some(i => i.medicine_id) ? '' : 'disabled'}>${icon('store', 18)} Find the pharmacies</button>
      <button class="ghost" id="newphoto" style="width:100%;margin-top:8px">${rx.photo ? 'Use another photo' : 'Add a photo of the prescription'}</button>
    </aside></div>`;

  wireWhere(() => {});
  learnMissing();
  $$('[data-same]').forEach(b => (b.onclick = () => { const id = Number(b.dataset.id);
    if (rx.items.some(x => x.medicine_id === id)) return toast('This medicine is already on the list.', true);
    Object.assign(rx.items[Number(b.dataset.same)], { medicine_id: id, sure: true }); drawList(); }));
  $$('[data-relearn]').forEach(b => (b.onclick = () => { rx.items[Number(b.dataset.relearn)].learn = undefined; drawList(); }));
  $$('[data-del]').forEach(b => (b.onclick = () => { rx.items.splice(Number(b.dataset.del), 1); drawList(); }));
  const cap = it => (it.unit === 'strip' ? 30 : 10);
  const setQty = (i, n) => { const it = rx.items[i]; it.qty = Math.min(cap(it), Math.max(1, Math.round(Number(n)) || 1)); return it.qty; };
  $$('[data-qty]').forEach(inp => (inp.onchange = () => { inp.value = setQty(Number(inp.dataset.qty), inp.value); }));
  $$('[data-qs]').forEach(b => (b.onclick = () => { const i = Number(b.dataset.qs);
    $(`[data-qty="${i}"]`).value = setQty(i, rx.items[i].qty + Number(b.dataset.d)); }));
  $$('[data-unit]').forEach(b => (b.onclick = () => { const it = rx.items[Number(b.dataset.unit)]; it.unit = b.dataset.u;
    it.qty = Math.min(it.qty, it.unit === 'strip' ? 30 : 10); drawList(); }));
  const picker = (input, list, onPick) => {
    let found = [];
    input.oninput = () => {
      found = find(input.value);
      list.innerHTML = found.map((m, i) => `<li data-i="${i}">${medPhoto(m, true)}<div><b>${esc(m.trade_name)}</b> <span>${esc(m.strength)} · ${esc(m.form)}</span></div></li>`).join('')
        || `<li class="none">No medicine in our list matches "${esc(input.value)}".</li>`;
      list.hidden = !input.value.trim();
    };
    input.onblur = () => setTimeout(() => (list.hidden = true), 150);
    list.onmousedown = e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); onPick(found[Number(li.dataset.i)]); } };
  };
  picker($('#add'), $('#add-sug'), m => {
    if (rx.items.some(i => i.medicine_id === m.id)) return toast('This medicine is already on the list.', true);
    rx.items.push({ medicine_id: m.id, qty: 1, unit: 'pack', sure: true, written: '' }); drawList(); $('#add').focus();
  });
  $$('[data-fix]').forEach(inp => picker(inp, $(`[data-sug="${inp.dataset.fix}"]`), m => {
    Object.assign(rx.items[Number(inp.dataset.fix)], { medicine_id: m.id, sure: true }); drawList();
  }));
  $('#newphoto').onclick = () => { rx.plan = null; drawPhoto(); };
  $('#plan').onclick = e => busy(e.currentTarget, async () => {
    const items = rx.items.filter(i => i.medicine_id); rx.check = false;
    rx.plan = await call('prescription_plan', { p_items: items.map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
    drawPlan();
  });
}

// 6.5: a medicine on the prescription that is not in our list is looked up on the web and added, one at a time
let LEARNING = false;
async function learnMissing() {
  if (LEARNING) return;
  const it = rx.items.find(x => !x.medicine_id && !x.learn && (x.name || x.written));
  if (!it) return;
  LEARNING = true; it.learn = 'busy'; drawList();
  try {
    var q = [it.name, it.strength].filter(Boolean).join(' ') || it.written;
    const r = await learnMedicine(q);
    if (r.medicine_id) {
      CATALOG = await call('list_medicines', { p_query: '' }, false);
      if (!rx.items.some(x => x !== it && x.medicine_id === r.medicine_id)) Object.assign(it, { medicine_id: r.medicine_id, sure: true });
      it.learn = 'done';
    } else it.learn = 'fail';
  } catch (e) {
    it.learn = 'fail';
    // the web knows what it is made of: offer medicines in our list with the same active ingredient (8.1, 41.1)
    const hint = await call('lookup_hint', { p_query: q }).catch(() => ({}));
    it.ingredient = hint.active_ingredient || e.info?.active_ingredient || '';
    const ing = norm(it.ingredient).split(/[+,(]/)[0].trim();
    it.same = hint.same?.length ? hint.same : ing.length >= 4 ? CATALOG.filter(m => norm(m.active_ingredient).includes(ing)).slice(0, 4).map(m => m.id) : [];
  }
  LEARNING = false;
  if (rx.items.includes(it) && !rx.plan && $('.rx-list')) drawList();      // drawList starts the next one
}

const itemOf = id => rx.items.find(i => i.medicine_id === id);
const lineCost = m => { const it = itemOf(m.medicine_id); if (m.price == null) return null;
  return (it.unit === 'strip' && m.strips_per_pack ? m.price / m.strips_per_pack : Number(m.price)) * it.qty; };

const deliverable = ph => ph.delivers !== false && Number(ph.distance_km) <= Number(ph.delivery_km ?? 7);
const PHS = {};                                             // pharmacies on the plan, by id, for the buttons

function groupCard(ph, medIds, best, ship) {
  PHS[ph.pharmacy_id] = ph;
  const meds = medIds.map(id => rx.plan.items.find(m => m.medicine_id === id)).filter(Boolean);
  const costs = meds.map(lineCost); const total = costs.every(c => c != null) ? costs.reduce((a, b) => a + b, 0) : null;
  return `<div class="card rx-ph ${best ? 'best' : ''}">
    <div class="rx-ph-head"><div><h3>${esc(ph.name)}${ship ? ` <span class="gov-tag">${esc(ph.governorate)}</span>` : ''}</h3><div class="muted small">${icon('pin', 15)} ${esc(ph.address)} · ${icon('clock', 15)} <span>${esc(ph.hours || '')}</span></div>${openTag(ph.open)}</div>
      <div class="dist"><b>${Number(ph.distance_km) < 10 ? Number(ph.distance_km).toFixed(1) : Math.round(ph.distance_km)}</b><span>km</span></div></div>
    <ul class="rx-mini">${meds.map(m => { const it = itemOf(m.medicine_id); const c = lineCost(m);
      return `<li>${medPhoto(m, true)}<span class="nm"><b>${esc(m.trade_name)} ${esc(m.strength)}</b></span><span class="muted">${unitText(it.qty, it.unit)}</span>${c != null ? `<span>${egp(c)}</span>` : ''}</li>`; }).join('')}</ul>
    ${ship ? `<div class="small">${icon('truck', 14)} Shipping <span>${egp(ph.ship_fee)}</span> · arrives in ${daysText(ph.ship_days)}</div>` : rx.how === 'delivery' ? (deliverable(ph) ? `<div class="small muted">${icon('truck', 14)} Delivery fee <span>${egp(deliveryFee(ph.distance_km))}</span></div>`
        : `<div class="small warn-text">${icon('warn', 14)} ${ph.delivers === false ? 'This pharmacy does not deliver.' : `This pharmacy delivers within ${Number(ph.delivery_km)} km only.`} You can pick it up.</div>`) : ''}
    <div class="rx-ph-foot">${total != null ? `<span>Total: <b>${egp(total + (ship ? Number(ph.ship_fee) : rx.how === 'delivery' && deliverable(ph) ? deliveryFee(ph.distance_km) : 0))}</b></span>` : '<span></span>'}
      <div class="row" style="gap:8px">${ship ? '' : `<button class="ghost" data-dir="${esc(ph.pharmacy_id)}">${icon('route', 17)} Directions</button>`}
      <button data-resv="${esc(ph.pharmacy_id)}" data-ids="${medIds.join(',')}" ${ship ? 'data-ship="1"' : ''}>${icon(ship ? 'truck' : 'ticket', 17)} ${ship
        ? `Order ${meds.length === 1 ? 'it' : `all ${meds.length}`} with shipping` : `Reserve ${meds.length === 1 ? 'it' : `all ${meds.length}`} here`}</button></div></div></div>`;
}

function drawPlan() {
  step(3);
  const p = rx.plan, found = p.items.filter(m => m.found).length;
  const farGroups = p.far_groups || [], notLocal = p.not_local || [];
  const needAddr = rx.how === 'delivery' || farGroups.length;
  const city = p.city || myCity();
  let html = found ? `<div class="card rx-how"><b>How do you want to get the medicines?</b>
    <div class="seg" role="group" aria-label="Pickup or delivery">
      <button type="button" data-how="pickup" class="${rx.how === 'pickup' ? 'on' : ''}">${icon('store', 16)} Pick up</button>
      <button type="button" data-how="delivery" class="${rx.how === 'delivery' ? 'on' : ''}">${icon('truck', 16)} Delivery</button></div>
    ${needAddr ? `<label for="rx-addr" style="margin-top:10px">${rx.how === 'delivery' ? 'Delivery address' : 'Your address (for the medicines shipped from other cities)'}</label>
      <textarea id="rx-addr" rows="2" placeholder="Street, building, floor, flat, a landmark">${esc(rx.address)}</textarea>
      <div class="hint">Pay cash at the door. Give the code to the delivery person.</div>` : '<div class="hint">Show your code at the pharmacy within 2 hours.</div>'}</div>` : '';
  // every medicine and where it comes from, so the patient sees that nothing is left behind (40.1)
  const where = m => { if (!m.found) return ['bad', 'Not found anywhere now']; if (m.local) return ['ok', `In ${city}`];
    const g = farGroups.find(f => f.medicine_ids.includes(m.medicine_id)); return ['warn', g ? `Shipped from ${g.governorate}` : `Outside ${city}`]; };
  html += `<div class="card rx-cover"><b>Your prescription: ${p.items.filter(m => m.found).length} of ${p.items.length} medicines found</b>
    <ul class="rx-cover-list">${p.items.map(m => { const [k, t] = where(m);
      return `<li class="${k}">${icon(k === 'ok' ? 'check' : k === 'warn' ? 'truck' : 'x', 15)}<span><b>${esc(m.trade_name)} ${esc(m.strength)}</b></span><span class="muted small">${t}</span></li>`; }).join('')}</ul></div>`;
  if (p.all_in_one.length) {
    html += `<div class="rx-banner ok">${icon('check', 20)}<span><b>${esc(p.all_in_one[0].name)}</b> ${(n => n === 1 ? 'has the medicine' : `has all ${n} medicines`)(p.items.filter(m => m.local !== false && m.found).length)} you can get in ${esc(city)}, ${Number(p.all_in_one[0].distance_km).toFixed(1)} km from ${loc.where === 'me' ? 'you' : esc(loc.where)}.</span></div>`;
    html += groupCard(p.all_in_one[0], p.all_in_one[0].medicine_ids, true);
    // the pharmacy with everything can be far; if the nearest pharmacy for each medicine is clearly closer, offer that too
    const far = Number(p.all_in_one[0].distance_km), near = Math.max(...(p.closer || []).map(c => Number(c.distance_km)));
    if ((p.closer || []).length > 1 && near + 2 < far) {
      html += `<h3 class="rx-sub">Or closer, from ${p.closer.length} pharmacies</h3>
        <p class="hint" style="margin-top:-4px">Each medicine from the pharmacy nearest to you, all within ${near.toFixed(1)} km.</p>`
        + p.closer.map(ph => groupCard(ph, ph.medicine_ids)).join('');
    }
    if (p.all_in_one.length > 1) html += `<h3 class="rx-sub">Other pharmacies with everything</h3>` + p.all_in_one.slice(1).map(ph => groupCard(ph, ph.medicine_ids)).join('');
  } else if (p.split.length) {
    html += `<div class="rx-banner warn">${icon('warn', 20)}<span>No single pharmacy has all of them. You can get them from <b>${p.split.length} pharmacies</b>:</span></div>`;
    html += p.split.map((ph, i) => groupCard(ph, ph.medicine_ids, i === 0)).join('');
  }
  if (notLocal.length) {
    html += `<h2 class="rx-sub">Not in ${esc(city)} now (${notLocal.length})</h2>` + notLocal.map(n => `<div class="card rx-miss">
      <div><b>${esc(n.trade_name)} ${esc(n.strength)}</b> <span class="pill-no">No pharmacy in ${esc(city)} has it now</span></div>
      ${n.local_alts.length ? `<p class="small" style="margin:10px 0 6px"><b>${icon('store', 15)} The pharmacist's suggestion: the same active ingredient and strength near you</b></p>
        <ul class="rx-alts">${n.local_alts.map(a => `<li>
          <span><b>${esc(a.trade_name)} ${esc(a.strength)}</b> <span class="muted small">${esc(a.form)}</span>${a.price != null ? ` · <span>${egp(a.price)}</span>` : ''}</span>
          <span class="muted small"><bdi data-noi18n>${esc(a.pharmacy)}</bdi>, ${Number(a.distance_km).toFixed(1)} km</span>
          <button class="small" data-swap="${n.medicine_id}" data-to="${a.id}">Use this instead</button></li>`).join('')}</ul>
        <p class="hint">Ask your doctor or pharmacist before you change the medicine.</p>` : ''}
      ${n.far.length ? `<p class="small" style="margin:10px 0 6px"><b>${icon('truck', 15)} ${n.local_alts.length ? 'Or the same medicine from another city' : 'The same medicine in other cities, nearest first'}</b></p>
        <ul class="rx-alts">${n.far.map(f => `<li><span><b data-noi18n>${esc(f.name)}</b> <span class="gov-tag">${esc(f.governorate)}</span></span>
          <span class="muted small">${Math.round(f.distance_km)} km · shipping <span>${egp(f.ship_fee)}</span> · ${daysText(f.ship_days)}</span></li>`).join('')}</ul>` : ''}</div>`).join('');
  }
  if (farGroups.length) {
    html += `<h3 class="rx-sub">${icon('truck', 18)} Shipped to you from other cities</h3>
      <p class="hint" style="margin-top:-4px">The nearest pharmacy outside ${esc(city)} for each medicine. Pay cash when it arrives.</p>`
      + farGroups.map(ph => groupCard(ph, ph.medicine_ids, false, true)).join('');
  }
  if (p.missing.length) {
    html += `<h2 class="rx-sub">Not found ${p.missing.length > 1 ? `(${p.missing.length})` : ''}</h2>` + p.missing.map(ms => `<div class="card rx-miss">
      <div><b>${esc(ms.trade_name)} ${esc(ms.strength)}</b> <span class="pill-no">${ms.reason === 'off_market' ? 'Not on the market now' : ms.reason === 'not_checked' ? 'New in Mawjood, not checked yet' : 'No pharmacy in Egypt on Mawjood has it now'}</span></div>
      ${ms.alternatives.length ? `<p class="small" style="margin:10px 0 6px"><b>Same active ingredient and strength:</b></p><ul class="rx-alts">${ms.alternatives.map(a => `<li>
          <span><b>${esc(a.trade_name)} ${esc(a.strength)}</b> <span class="muted small">${esc(a.form)}</span>${a.price != null ? ` · <span>${egp(a.price)}</span>` : ''}</span>
          <span class="muted small">${a.pharmacy ? `Nearest: <bdi data-noi18n>${esc(a.pharmacy)}</bdi>, ${govText(a.governorate)}${Number(a.distance_km) < 10 ? Number(a.distance_km).toFixed(1) : Math.round(a.distance_km)} km` : 'not available now'}</span>
          <button class="ghost small" data-swap="${ms.medicine_id}" data-to="${a.id}">Use this instead</button></li>`).join('')}</ul>
          <p class="hint">Ask your doctor or pharmacist before you change the medicine.</p>`
        : ms.reason === 'not_checked' ? '<p class="muted small" style="margin:8px 0 0">Our team is still checking this medicine, so it can not be ordered yet.</p>'
        : '<p class="muted small" style="margin:8px 0 0">There is no other medicine with the same active ingredient and strength.</p>'}
      ${(ms.other_strengths || []).length ? `<p class="small" style="margin:10px 0 6px"><b>Same active ingredient, another strength</b></p>
        <p class="note small warn-note">${icon('warn', 14)} A different strength changes the dose. Use one only if your doctor says so.</p>
        <ul class="rx-alts">${ms.other_strengths.map(a => `<li><span><b>${esc(a.trade_name)} ${esc(a.strength)}</b> <span class="muted small">${esc(a.form)}</span></span>
          <span class="muted small">${a.pharmacy ? `<bdi data-noi18n>${esc(a.pharmacy)}</bdi>, ${govText(a.governorate)}${Math.round(a.distance_km)} km` : 'not available now'}</span></li>`).join('')}</ul>` : ''}
      ${ms.reason === 'not_available' ? (ms.alerted ? `<p class="ok-text small" style="margin:10px 0 0">${icon('alarm', 15)} We turned on an alert: you get a notification when any pharmacy on Mawjood has it.</p>`
        : `<button class="ghost small" data-alert="${ms.medicine_id}">${icon('alarm', 16)} Notify me when it is available</button>`) : ''}</div>`).join('');
  }
  if (!found && !p.missing.length) html += '<div class="empty">Nothing to show.</div>';
  html += `<div class="row" style="margin-top:18px"><button class="ghost" id="back">Change the list</button></div>`;
  $('#rx-body').innerHTML = (rx.check ? `<div class="note" role="status">${icon('warn', 17)} <span>The new medicine comes in another pack size. Check the amount before you order.</span></div>` : '') + html;

  $('#back').onclick = () => { rx.plan = null; rx.check = false; drawList(); };
  $$('[data-swap]').forEach(b => (b.onclick = () => busy(b, async () => {
    const it = itemOf(Number(b.dataset.swap));
    const { unit, qty, check } = swapAmount(it, byId(it.medicine_id), byId(Number(b.dataset.to)));
    rx.check = !!check || unit !== it.unit;
    Object.assign(it, { unit, qty, medicine_id: Number(b.dataset.to), sure: true });
    rx.plan = await call('prescription_plan', { p_items: rx.items.filter(i => i.medicine_id).map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
    toast('Changed. Here are the pharmacies again.'); drawPlan();
  })));
  $$('[data-alert]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('create_alert', { p_medicine: Number(b.dataset.alert), p_lat: loc.lat, p_lng: loc.lng, p_radius_km: 2000 });
    toast('Alert on. You will find it under Notifications.'); b.disabled = true;
  })));
  $$('[data-resv]').forEach(b => (b.onclick = () => reserveAll(b)));
  $$('[data-how]').forEach(b => (b.onclick = () => { rx.how = b.dataset.how; drawPlan(); if (rx.how === 'delivery') $('#rx-addr')?.focus(); }));
  const ad = $('#rx-addr'); if (ad) ad.oninput = () => { rx.address = ad.value; };
  $$('[data-dir]').forEach(b => (b.onclick = () => routeDialog(PHS[b.dataset.dir])));
}

async function reserveAll(btn) {
  const ids = btn.dataset.ids.split(',').map(Number);
  const meds = ids.map(id => rx.plan.items.find(m => m.medicine_id === id));
  if (meds.some(m => m.rx_only) && !rx.photo) { toast('Some of these medicines need a prescription. Add a photo of the prescription first.', true); return; }
  const how = btn.dataset.ship ? 'shipping' : rx.how === 'delivery' && deliverable(PHS[btn.dataset.resv]) ? 'delivery' : 'pickup';
  if (how !== 'pickup' && !rx.address.trim()) { toast('Write your address first.', true); $('#rx-addr')?.focus(); return; }
  await busy(btn, async () => {
    if (how !== 'pickup') { try { localStorage.setItem('mawjood.address', rx.address.trim()); } catch { /* private mode */ } }
    const photo = meds.some(m => m.rx_only) ? await sendPhoto(await shrink(rx.photo)) : null;   // one photo for all the orders
    const done = [], failed = [];
    for (const m of meds) {
      const it = itemOf(m.medicine_id);
      try {
        await call('place_order', { p_pharmacy: btn.dataset.resv, p_medicine: m.medicine_id, p_qty: it.qty, p_photo: m.rx_only ? photo : null,
          p_unit: it.unit, p_fulfil: how, p_address: how !== 'pickup' ? rx.address.trim() : null, p_lat: loc.lat, p_lng: loc.lng });
        done.push(m);
      } catch (e) { failed.push(`${m.trade_name}: ${e.message}`); }
    }
    if (done.length) toast(`${done.length} order${done.length > 1 ? "s" : ""} confirmed. Your codes are in My reservations.`);
    if (failed.length) toast(failed.join(' · '), true);
    if (!done.length) return;
    rx.items = rx.items.filter(i => !done.some(m => m.medicine_id === i.medicine_id));
    const left = rx.items.filter(i => i.medicine_id);
    // medicines are left (the patient chose a group from several pharmacies): show the plan for the rest, otherwise go to the reservations
    if (left.length && rx.plan.items.some(m => m.found && left.some(i => i.medicine_id === m.medicine_id))) {
      rx.plan = await call('prescription_plan', { p_items: left.map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
      toast(`${done.length} order${done.length > 1 ? "s" : ""} confirmed. Now reserve the rest.`); drawPlan(); scrollTo(0, 0);
    } else { rx.plan = null; rx.items = []; rx.photo = ''; location.hash = '#/patient/reservations'; }
  });
}

// the pharmacy only needs a smaller copy of the photo
function shrink(dataUrl) {
  return new Promise(res => { const img = new Image(); img.onload = () => {
    const k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    res(c.toDataURL('image/jpeg', 0.8)); }; img.src = dataUrl; });
}

export const _test = { rx };
