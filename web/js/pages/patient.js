// Patient pages: search (6, 7, 8, 15), reserve (9), my reservations (10), restock alerts (17), wrong-stock report (19).
import { call } from '../api.js';
import { $, $$, esc, pill, ago, when, toast, busy, modal, closeModal, readImage } from '../ui.js';
import { makeMap } from './common.js';
import { PLACES } from '../config.js';

const state = { where: 'New Alamein', lat: PLACES['New Alamein'][0], lng: PLACES['New Alamein'][1], radius: 5, last: null, view: 'list' };

export async function search(el) {
  el.innerHTML = `<h1>Search for a medicine</h1><p class="sub">Write the trade name or the active ingredient, in English or Arabic.</p>
  <form class="card" id="sf">
    <div class="row">
      <input id="q" list="meds" placeholder="e.g. Augmentin or Amoxicillin" style="flex:3;min-width:220px" autocomplete="off" required>
      <select id="where" style="flex:1;min-width:170px">
        ${Object.keys(PLACES).map(p => `<option ${p === state.where ? 'selected' : ''}>${p}</option>`).join('')}
        <option value="me" ${state.where === 'me' ? 'selected' : ''}>My current location</option></select>
      <select id="radius" style="flex:0 0 120px" title="Search radius">
        ${[1, 3, 5, 10, 20].map(r => `<option value="${r}" ${r == state.radius ? 'selected' : ''}>${r} km</option>`).join('')}</select>
      <button type="submit">Search</button>
    </div>
    <datalist id="meds"></datalist>
    <div class="chips" id="recent"></div>
  </form>
  <div id="out"></div>`;

  call('list_medicines', { p_query: '' }, false).then(list => {
    $('#meds').innerHTML = list.map(m => `<option value="${esc(m.trade_name)}">${esc(m.name_ar || '')} · ${esc(m.active_ingredient)} ${esc(m.strength)}</option>`).join('');
  });
  call('recent_searches').then(list => {                                      // 6.4
    $('#recent').innerHTML = list.length ? '<span class="muted small">Last searches:</span>' +
      list.map(q => `<span class="chip" data-q="${esc(q)}">${esc(q)}</span>`).join('') : '';
    $$('#recent .chip').forEach(c => (c.onclick = () => { $('#q').value = c.dataset.q; run(); }));
  });

  $('#where').onchange = async e => {
    state.where = e.target.value;
    if (state.where === 'me') {
      if (!navigator.geolocation) return toast('Your browser can not give the location.', true);
      navigator.geolocation.getCurrentPosition(
        p => { state.lat = p.coords.latitude; state.lng = p.coords.longitude; toast('Using your current location.'); },
        () => { toast('Location is blocked. Using New Alamein.', true); state.where = 'New Alamein'; e.target.value = 'New Alamein'; });
    } else { [state.lat, state.lng] = PLACES[state.where]; }
  };
  $('#radius').onchange = e => (state.radius = Number(e.target.value));       // 7.2
  $('#sf').onsubmit = e => { e.preventDefault(); run(e.submitter); };

  async function run(btn) {
    const q = $('#q').value.trim();
    if (!q) return;
    await busy(btn, async () => {
      state.last = await call('search_medicine', { p_query: q, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius });
      state.query = q;
      draw();
    });
  }
  if (state.last) draw();
}

function draw() {
  const out = $('#out');
  const { medicine: med, results, alternatives } = state.last;
  if (!med) {
    out.innerHTML = `<div class="card empty">We could not find "${esc(state.query)}" in the medicine catalog.</div>`;
    return;
  }
  const head = `<div class="row"><h2>${esc(med.trade_name)} ${esc(med.strength)} <span class="muted small">(${esc(med.active_ingredient)}, ${esc(med.form)})</span></h2>
    ${med.rx_only ? '<span class="pill pending">Prescription needed</span>' : ''}</div>`;
  if (!results.length) {                                                     // 8.1 - 8.3, 17.1
    out.innerHTML = head + `<div class="card"><strong>No pharmacy within ${state.radius} km has this medicine now.</strong>
      <div class="row" style="margin-top:10px"><button id="notify">Notify me when it is available</button>
      <span class="muted small">The alert stays on for 30 days.</span></div></div>
      ${alternatives.length ? `<h2>Alternatives with the same active ingredient and strength</h2>
        <div class="note">Please ask your doctor before you change the medicine.</div>
        <div class="table-wrap" style="margin-top:10px"><table><tr><th>Medicine</th><th>Form</th><th>Nearby pharmacies that have it</th><th></th></tr>
        ${alternatives.map(a => `<tr><td>${esc(a.trade_name)} ${esc(a.strength)}</td><td>${esc(a.form)}</td><td>${a.pharmacies_nearby}</td>
          <td>${a.pharmacies_nearby ? `<button class="small ghost" data-alt="${esc(a.trade_name)}">Search</button>` : ''}</td></tr>`).join('')}
        </table></div>` : '<p class="muted">There is no alternative with the same active ingredient and strength.</p>'}`;
    $('#notify').onclick = e => busy(e.target, async () => {
      await call('create_alert', { p_medicine: med.id, p_lat: state.lat, p_lng: state.lng, p_radius_km: state.radius });
      toast('Alert saved. We will notify you.');
    });
    $$('[data-alt]').forEach(b => (b.onclick = () => { $('#q').value = b.dataset.alt; $('#sf').requestSubmit(); }));
    return;
  }
  out.innerHTML = head + `<div class="tabs"><button class="${state.view === 'list' ? 'on' : ''}" data-v="list">List</button>
      <button class="${state.view === 'map' ? 'on' : ''}" data-v="map">Map</button>
      <span class="muted small" style="align-self:center">${results.length} pharmacies within ${state.radius} km, nearest first</span></div>
    <div id="view"></div>`;
  $$('.tabs button').forEach(b => (b.onclick = () => { state.view = b.dataset.v; draw(); }));
  const view = $('#view');
  if (state.view === 'map') {                                                // 7.1
    view.innerHTML = '<div id="map"></div>';
    const map = makeMap('map', state.lat, state.lng, 12);
    L.circleMarker([state.lat, state.lng], { radius: 8, color: '#c0392b' }).addTo(map).bindPopup('You are here');
    const pts = [[state.lat, state.lng]];
    results.forEach(r => {
      pts.push([r.lat, r.lng]);
      L.marker([r.lat, r.lng]).addTo(map).bindPopup(`<strong>${esc(r.name)}</strong><br>${esc(r.status)} · ${r.distance_km} km<br>
        ${esc(r.hours)} · ${esc(r.phone)}<br>Stock updated ${ago(r.updated_at)}${r.outdated ? '<br><b>Stock may be outdated</b>' : ''}<br>
        <a target="_blank" rel="noopener" href="${dirs(r)}">Directions</a>`);
    });
    map.fitBounds(pts, { padding: [30, 30] });
    return;
  }
  view.innerHTML = results.map((r, i) => `<div class="card result">
      <div class="dist">${r.distance_km}<span class="muted small"> km</span></div>
      <div style="flex:1"><div class="row"><strong>${esc(r.name)}</strong>${pill(r.status)}
        ${r.outdated ? '<span class="warn-text">Stock may be outdated</span>' : ''}</div>
        <div class="muted small">${esc(r.address)} · ${esc(r.hours)} · ${esc(r.phone)} · stock updated ${ago(r.updated_at)}</div>
        <div class="row" style="margin-top:10px">
          <button class="small" data-res="${i}">Reserve</button>
          <a class="btn ghost small" target="_blank" rel="noopener" href="${dirs(r)}">Directions</a>
          <button class="small ghost" data-rep="${i}">Report wrong stock</button></div></div></div>`).join('');
  $$('[data-res]').forEach(b => (b.onclick = () => reserveDialog(med, results[b.dataset.res])));
  $$('[data-rep]').forEach(b => (b.onclick = () => reportDialog(med, results[b.dataset.rep])));
}

const dirs = r => `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;   // 7.3

function reserveDialog(med, ph) {                                            // 9.1, 9.2
  const box = modal(`<h2 style="margin-top:0">Reserve ${esc(med.trade_name)} ${esc(med.strength)}</h2>
    <p class="muted">${esc(ph.name)} · ${ph.distance_km} km</p>
    <form id="rf"><label>Number of packs</label><select name="packs"><option>1</option><option>2</option><option>3</option></select>
    ${med.rx_only ? '<label>Prescription photo (required for this medicine)</label><input type="file" name="photo" accept="image/*" required>' : ''}
    <p class="muted small">The pharmacist accepts or rejects the request. If accepted, you have 2 hours to pick it up.</p>
    <div class="row"><button type="submit">Send reservation</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  $('#rf', box).onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      const photo = med.rx_only ? await readImage(e.target.photo.files[0]) : '';
      await call('reserve', { p_pharmacy: ph.pharmacy_id, p_medicine: med.id, p_packs: Number(e.target.packs.value), p_photo: photo });
      closeModal(); toast('Reservation sent. Waiting for the pharmacist.');
      location.hash = '#/patient/reservations';
    });
  };
}

function reportDialog(med, ph) {                                             // 19.1
  const box = modal(`<h2 style="margin-top:0">Report wrong stock</h2><p class="muted">${esc(ph.name)} · ${esc(med.trade_name)}</p>
    <form id="wf"><label>What was wrong?</label><textarea name="note" rows="3" placeholder="e.g. the pharmacy said it is out of stock"></textarea>
    <div class="row" style="margin-top:12px"><button type="submit">Send report</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  $('#wf', box).onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      await call('report_wrong_stock', { p_pharmacy: ph.pharmacy_id, p_medicine: med.id, p_note: e.target.note.value });
      closeModal(); toast('Report sent. The admin will review it.');
    });
  };
}

export async function reservations(el) {                                     // 9.3, 10.2 - 10.4
  const list = await call('my_reservations');
  el.innerHTML = `<div class="row"><div><h1>My reservations</h1><p class="sub">The status changes when the pharmacist decides.</p></div>
    <span class="spacer"></span><button class="ghost" id="ref">Refresh</button></div>
    ${list.length ? list.map(r => `<div class="card"><div class="row"><strong>${esc(r.medicine)}</strong> × ${r.packs}${pill(r.status)}
      <span class="spacer"></span><span class="muted small">${when(r.created_at)}</span></div>
      <div class="muted small">${esc(r.pharmacy)} · ${esc(r.address)}</div>
      ${r.status === 'accepted' ? `<div class="row" style="margin-top:10px"><div><div class="muted small">Pickup code</div><div class="code">${esc(r.pickup_code)}</div></div>
        <div class="info">Pick it up within <strong>${r.minutes_left} minutes</strong>.</div></div>` : ''}
      ${r.status === 'waiting' ? '<p class="small">Waiting for the pharmacist to accept or reject.</p>' : ''}
      ${r.status === 'rejected' ? `<p class="small">Reason: ${esc(r.reason)}</p>` : ''}
      ${['waiting', 'accepted'].includes(r.status) ? `<button class="small ghost" data-cancel="${r.id}">Cancel reservation</button>` : ''}
    </div>`).join('') : '<div class="card empty">You have no reservations yet. <a href="#/patient/search">Search for a medicine</a>.</div>'}`;
  $('#ref').onclick = () => reservations(el);
  $$('[data-cancel]').forEach(b => (b.onclick = () => {
    if (!confirm('Cancel this reservation?')) return;
    busy(b, async () => { await call('cancel_reservation', { p_id: b.dataset.cancel }); toast('Reservation cancelled.'); reservations(el); });
  }));
}

export async function alerts(el) {                                           // 17.3 - 17.5
  const list = await call('my_alerts');
  el.innerHTML = `<h1>My restock alerts</h1><p class="sub">We notify you when a pharmacy near you changes the medicine to Available. Alerts end after 30 days.</p>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Medicine</th><th>Radius</th><th>Status</th><th>Created</th><th>Ends</th><th></th></tr>
    ${list.map(a => `<tr><td>${esc(a.medicine)}</td><td>${a.radius_km} km</td>
      <td>${a.active ? pill('active') : a.sent_at ? pill('accepted', 'notified') : new Date(a.expires_at) < new Date() ? pill('expired', 'expired') : pill('cancelled', 'cancelled')}</td>
      <td>${when(a.created_at)}</td><td>${when(a.expires_at)}</td>
      <td>${a.active ? `<button class="small ghost" data-c="${a.id}">Cancel</button>` : ''}</td></tr>`).join('')}</table></div>`
      : '<div class="card empty">No alerts. When a medicine is not found, press "Notify me".</div>'}`;
  $$('[data-c]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('cancel_alert', { p_id: Number(b.dataset.c) }); toast('Alert cancelled.'); alerts(el);
  })));
}
