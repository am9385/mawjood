// Prescription page: photo -> list of medicines (read by AI, checked by the patient) -> the nearest pharmacy that has
// everything, or the fewest pharmacies, -> reserve all. Missing medicines get the same ingredient and strength.
import { call, session, readPrescription } from '../api.js?v=14';
import { $, $$, esc, toast, busy, readImage } from '../ui.js?v=14';
import { icon } from '../icons.js?v=14';
import { medPhoto } from '../photo.js?v=14';
import { loc, whereField, whereLineBox, wireWhere } from '../where.js?v=14';
import { egp, unitText } from './patient.js?v=14';

let CATALOG = null;
const rx = { photo: '', items: [], plan: null };          // kept while the patient moves between pages
const norm = t => String(t || '').toLowerCase().trim();
const byId = id => CATALOG.find(m => m.id === id);

function find(q) {
  const n = norm(q);
  if (!n) return [];
  return CATALOG.filter(m => norm(m.trade_name).includes(n) || norm(m.active_ingredient).includes(n) || (m.name_ar || '').includes(q.trim()))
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
      <label class="rx-file" for="rxf">${rx.photo ? `<img src="${rx.photo}" alt="Your prescription">` : `${icon('camera', 34)}<b>Choose or take a photo</b><span>The writing must be clear. The photo is only used to read the medicines.</span>`}
        <input id="rxf" type="file" accept="image/*" hidden></label>
      <div class="row" style="margin-top:14px"><button id="read" ${rx.photo ? '' : 'disabled'}>${icon('search', 18)} Read the prescription</button>
        <button class="ghost" id="hand">Add the medicines by hand</button></div>
      <p class="hint" style="margin-top:12px">Reading takes up to a minute. You check the list before anything is sent to a pharmacy.</p>
      <p class="hint rx-privacy">${icon('lock', 15)} The photo is sent to Google Gemini only to read the medicines, and Mawjood does not save it.
        You can cover your name on the paper before you take the photo.</p></div>`;
  $('#rxf').onchange = async e => {
    try { rx.photo = await readImage(e.target.files[0], 1600); drawPhoto(); } catch (err) { toast(err.message, true); }
  };
  $('#hand').onclick = () => { rx.items = []; drawList(); };
  $('#read').onclick = e => busy(e.currentTarget, async () => {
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
        ${!m ? `<div class="rx-fix"><input data-fix="${i}" placeholder="Search our list for the right medicine" autocomplete="off"><ul class="suggest" data-sug="${i}" hidden></ul></div>` : ''}
      </div>
      ${m ? `<div class="rx-qty">
        ${m.strips_per_pack ? `<div class="seg mini" role="group" aria-label="Pack or strip">
          <button type="button" data-unit="${i}" data-u="pack" class="${it.unit === 'pack' ? 'on' : ''}">Pack</button>
          <button type="button" data-unit="${i}" data-u="strip" class="${it.unit === 'strip' ? 'on' : ''}">Strip</button></div>` : ''}
        <select data-qty="${i}" aria-label="Quantity">${[1, 2, 3].map(n => `<option ${n === it.qty ? 'selected' : ''} value="${n}">${unitText(n, it.unit)}</option>`).join('')}</select>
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
  $$('[data-del]').forEach(b => (b.onclick = () => { rx.items.splice(Number(b.dataset.del), 1); drawList(); }));
  $$('[data-qty]').forEach(s => (s.onchange = () => { rx.items[Number(s.dataset.qty)].qty = Number(s.value); }));
  $$('[data-unit]').forEach(b => (b.onclick = () => { rx.items[Number(b.dataset.unit)].unit = b.dataset.u; drawList(); }));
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
    const items = rx.items.filter(i => i.medicine_id);
    rx.plan = await call('prescription_plan', { p_items: items.map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
    drawPlan();
  });
}

const itemOf = id => rx.items.find(i => i.medicine_id === id);
const lineCost = m => { const it = itemOf(m.medicine_id); if (m.price == null) return null;
  return (it.unit === 'strip' && m.strips_per_pack ? m.price / m.strips_per_pack : Number(m.price)) * it.qty; };

function groupCard(ph, medIds, best) {
  const meds = medIds.map(id => rx.plan.items.find(m => m.medicine_id === id)).filter(Boolean);
  const costs = meds.map(lineCost); const total = costs.every(c => c != null) ? costs.reduce((a, b) => a + b, 0) : null;
  return `<div class="card rx-ph ${best ? 'best' : ''}">
    <div class="rx-ph-head"><div><h3>${esc(ph.name)}</h3><div class="muted small">${icon('pin', 15)} ${esc(ph.address)} · ${icon('clock', 15)} <span class="ltr">${esc(ph.hours || '')}</span></div></div>
      <div class="dist"><b>${Number(ph.distance_km).toFixed(1)}</b><span>km</span></div></div>
    <ul class="rx-mini">${meds.map(m => { const it = itemOf(m.medicine_id); const c = lineCost(m);
      return `<li>${medPhoto(m, true)}<span class="nm"><b>${esc(m.trade_name)} ${esc(m.strength)}</b></span><span class="muted">${unitText(it.qty, it.unit)}</span>${c != null ? `<span class="ltr">${egp(c)}</span>` : ''}</li>`; }).join('')}</ul>
    <div class="rx-ph-foot">${total != null ? `<span>Total at the pharmacy: <b class="ltr">${egp(total)}</b></span>` : '<span></span>'}
      <div class="row" style="gap:8px"><a class="ghost btn" href="https://www.google.com/maps/dir/?api=1&destination=${ph.lat},${ph.lng}" target="_blank" rel="noopener">${icon('route', 17)} Directions</a>
      <button data-resv="${esc(ph.pharmacy_id)}" data-ids="${medIds.join(',')}">${icon('ticket', 17)} Reserve ${meds.length === 1 ? 'it' : `all ${meds.length}`} here</button></div></div></div>`;
}

function drawPlan() {
  step(3);
  const p = rx.plan, found = p.items.filter(m => m.found).length;
  let html = '';
  if (p.all_in_one.length) {
    html += `<div class="rx-banner ok">${icon('check', 20)}<span><b>${esc(p.all_in_one[0].name)}</b> has all ${found} medicines you can get now, ${Number(p.all_in_one[0].distance_km).toFixed(1)} km from ${loc.where === 'me' ? 'you' : esc(loc.where)}.</span></div>`;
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
  if (p.missing.length) {
    html += `<h2 class="rx-sub">Not found ${p.missing.length > 1 ? `(${p.missing.length})` : ''}</h2>` + p.missing.map(ms => `<div class="card rx-miss">
      <div><b>${esc(ms.trade_name)} ${esc(ms.strength)}</b> <span class="pill-no">${ms.reason === 'off_market' ? 'Not on the market now' : 'No pharmacy in Alexandria has it now'}</span></div>
      ${ms.alternatives.length ? `<p class="small" style="margin:10px 0 6px"><b>Same active ingredient and strength:</b></p><ul class="rx-alts">${ms.alternatives.map(a => `<li>
          <span><b>${esc(a.trade_name)} ${esc(a.strength)}</b> <span class="muted small">${esc(a.form)}</span>${a.price != null ? ` · <span class="ltr">${egp(a.price)}</span>` : ''}</span>
          <span class="muted small">${a.pharmacy ? `Nearest: <span data-noi18n>${esc(a.pharmacy)}</span>, ${Number(a.distance_km).toFixed(1)} km` : 'not available now'}</span>
          <button class="ghost small" data-swap="${ms.medicine_id}" data-to="${a.id}">Use this instead</button></li>`).join('')}</ul>
          <p class="hint">Ask your doctor or pharmacist before you change the medicine.</p>`
        : '<p class="muted small" style="margin:8px 0 0">There is no other medicine with the same active ingredient and strength.</p>'}
      ${ms.reason === 'not_available' ? `<button class="ghost small" data-alert="${ms.medicine_id}">${icon('alarm', 16)} Notify me when it is available</button>` : ''}</div>`).join('');
  }
  if (!found && !p.missing.length) html += '<div class="empty">Nothing to show.</div>';
  html += `<div class="row" style="margin-top:18px"><button class="ghost" id="back">Change the list</button></div>`;
  $('#rx-body').innerHTML = html;

  $('#back').onclick = () => { rx.plan = null; drawList(); };
  $$('[data-swap]').forEach(b => (b.onclick = () => busy(b, async () => {
    const it = itemOf(Number(b.dataset.swap));
    Object.assign(it, { medicine_id: Number(b.dataset.to), unit: 'pack', sure: true, written: it.written });
    rx.plan = await call('prescription_plan', { p_items: rx.items.filter(i => i.medicine_id).map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
    toast('Changed. Here are the pharmacies again.'); drawPlan();
  })));
  $$('[data-alert]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('create_alert', { p_medicine: Number(b.dataset.alert), p_lat: loc.lat, p_lng: loc.lng, p_radius_km: 50 });
    toast('Alert on. You will find it under Notifications.'); b.disabled = true;
  })));
  $$('[data-resv]').forEach(b => (b.onclick = () => reserveAll(b)));
}

async function reserveAll(btn) {
  const ids = btn.dataset.ids.split(',').map(Number);
  const meds = ids.map(id => rx.plan.items.find(m => m.medicine_id === id));
  if (meds.some(m => m.rx_only) && !rx.photo) { toast('Some of these medicines need a prescription. Add a photo of the prescription first.', true); return; }
  await busy(btn, async () => {
    const photo = rx.photo ? await shrink(rx.photo) : '';
    const done = [], failed = [];
    for (const m of meds) {
      const it = itemOf(m.medicine_id);
      try {
        await call('reserve', { p_pharmacy: btn.dataset.resv, p_medicine: m.medicine_id, p_packs: it.qty, p_photo: m.rx_only ? photo : '', p_unit: it.unit });
        done.push(m);
      } catch (e) { failed.push(`${m.trade_name}: ${e.message}`); }
    }
    if (done.length) toast(`${done.length} reservation${done.length > 1 ? "s" : ""} sent. Waiting for the pharmacist.`);
    if (failed.length) toast(failed.join(' · '), true);
    if (!done.length) return;
    rx.items = rx.items.filter(i => !done.some(m => m.medicine_id === i.medicine_id));
    const left = rx.items.filter(i => i.medicine_id);
    // medicines are left (the patient chose a group from several pharmacies): show the plan for the rest, otherwise go to the reservations
    if (left.length && rx.plan.items.some(m => m.found && left.some(i => i.medicine_id === m.medicine_id))) {
      rx.plan = await call('prescription_plan', { p_items: left.map(i => ({ medicine_id: i.medicine_id, qty: i.qty, unit: i.unit })), p_lat: loc.lat, p_lng: loc.lng });
      toast(`${done.length} reservation${done.length > 1 ? "s" : ""} sent. Now reserve the rest.`); drawPlan(); scrollTo(0, 0);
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
