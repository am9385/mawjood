// Pharmacist pages: reservations (11, 12), stock (13, 15), upload file (14), local demand (16).
import { call } from '../api.js';
import { $, $$, esc, pill, when, toast, busy, modal, closeModal } from '../ui.js';

async function pharmacyBanner() {
  const p = await call('my_pharmacy');
  if (!p) return { p, html: '<div class="card note">No pharmacy is linked to this account.</div>' };
  if (p.status === 'approved') return { p, html: '' };
  const msg = { pending: 'Your pharmacy is waiting for the admin to check the license. It does not appear in search yet.',
    rejected: `Your registration was rejected. Reason: ${esc(p.reject_reason)}`,
    hidden: 'Your pharmacy is hidden from search after 3 confirmed wrong-stock reports. Please contact the admin.' }[p.status];
  return { p, html: `<div class="card note"><strong>${esc(p.name)}</strong> ${pill(p.status)}<br>${msg}</div>` };
}

export async function requests(el) {                                         // 11.1 - 11.3, 12.1
  const { p, html } = await pharmacyBanner();
  const list = p ? await call('pending_requests') : [];
  const waiting = list.filter(r => r.status === 'waiting');
  const accepted = list.filter(r => r.status === 'accepted');
  el.innerHTML = `<div class="row"><div><h1>Reservations ${p ? '· ' + esc(p.name) : ''}</h1>
    <p class="sub">Accept or reject new requests. Accepted reservations expire after 2 hours.</p></div>
    <span class="spacer"></span><button class="ghost" id="ref">Refresh</button></div>${html}
    <form class="card row" id="pk"><strong>Confirm a pickup</strong><input name="code" inputmode="numeric" maxlength="4" placeholder="4-digit code" style="width:160px">
      <button type="submit">Confirm pickup</button><span class="muted small">Enter the code the patient shows you.</span></form>
    <h2>New requests (${waiting.length})</h2>
    ${waiting.length ? waiting.map(r => `<div class="card"><div class="row"><strong>${esc(r.medicine)}</strong> × ${r.packs}
        ${r.rx_only ? '<span class="pill pending">Prescription</span>' : ''}<span class="spacer"></span><span class="muted small">${when(r.created_at)}</span></div>
      <div class="muted small">${esc(r.patient)} · ${esc(r.patient_phone)}</div>
      <div class="row" style="margin-top:10px">${r.photo ? `<button class="small ghost" data-photo="${r.id}">View prescription</button>` : ''}
        <button class="small" data-acc="${r.id}">Accept</button><button class="small danger" data-rej="${r.id}">Reject</button></div></div>`).join('')
      : '<div class="card empty">No new requests.</div>'}
    <h2>Accepted, waiting for pickup (${accepted.length})</h2>
    ${accepted.length ? `<div class="table-wrap"><table><tr><th>Medicine</th><th>Packs</th><th>Patient</th><th>Time left</th></tr>
      ${accepted.map(r => `<tr><td>${esc(r.medicine)}</td><td>${r.packs}</td><td>${esc(r.patient)}</td><td>${r.minutes_left} min</td></tr>`).join('')}</table></div>`
      : '<div class="card empty">Nothing waiting for pickup.</div>'}`;
  $('#ref').onclick = () => requests(el);
  const byId = id => list.find(r => r.id === id);
  $$('[data-photo]').forEach(b => (b.onclick = () => modal(`<h2 style="margin-top:0">Prescription photo</h2>
    <img class="photo" src="${byId(b.dataset.photo).photo}" alt="Prescription photo"><div style="margin-top:12px"><button data-close>Close</button></div>`)));
  $$('[data-acc]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('decide', { p_id: b.dataset.acc, p_accept: true, p_reason: null });
    toast('Accepted. The patient got a pickup code.'); requests(el);
  })));
  $$('[data-rej]').forEach(b => (b.onclick = () => {
    const box = modal(`<h2 style="margin-top:0">Reject reservation</h2><form id="rj"><label>Reason (sent to the patient)</label>
      <input name="reason" required placeholder="e.g. the last pack was sold"><div class="row" style="margin-top:12px">
      <button type="submit" class="danger">Reject</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    $('#rj', box).onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        await call('decide', { p_id: b.dataset.rej, p_accept: false, p_reason: e.target.reason.value });
        closeModal(); toast('Rejected. The patient was notified.'); requests(el);
      });
    };
  }));
  $('#pk').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      await call('confirm_pickup', { p_code: e.target.code.value });
      toast('Pickup confirmed.'); requests(el);
    });
  };
}

export async function stock(el, params) {                                    // 13.1 - 13.3, 15.2, 15.3
  const { p, html } = await pharmacyBanner();
  const q = params.q || '';
  const list = await call('stock_list', { p_query: q });
  const old = list.filter(s => s.outdated).length;
  el.innerHTML = `<h1>Stock</h1><p class="sub">Change the status or the quantity and press Save. Patients see the change at once.</p>${html}
    <form class="card row" id="sf"><input name="q" value="${esc(q)}" placeholder="Search your stock by medicine name" style="flex:1">
      <button type="submit">Search</button></form>
    ${old ? `<div class="note" style="margin-bottom:12px">${old === 1 ? '1 medicine was' : old + ' medicines were'} not updated in the last 48 hours (marked below).</div>` : ''}
    <div class="table-wrap"><table><tr><th>Medicine</th><th>Status</th><th>Quantity</th><th>Last update</th><th></th></tr>
    ${list.map(s => `<tr><td><strong>${esc(s.trade_name)}</strong> ${esc(s.strength)}<div class="muted small">${esc(s.form)}</div></td>
      <td><select data-st="${s.medicine_id}">${['available', 'low', 'out'].map(x => `<option value="${x}" ${x === s.status ? 'selected' : ''}>${x === 'out' ? 'Out of stock' : x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select></td>
      <td><input type="number" min="0" value="${s.quantity}" data-qty="${s.medicine_id}" style="width:90px"></td>
      <td>${s.updated_at ? when(s.updated_at) : 'never'} ${s.outdated ? '<div class="warn-text">Not updated in 48 h</div>' : ''}</td>
      <td><button class="small" data-save="${s.medicine_id}" ${p?.status === 'approved' ? '' : 'disabled'}>Save</button></td></tr>`).join('')}
    </table></div>`;
  $('#sf').onsubmit = e => { e.preventDefault(); location.hash = `#/pharmacist/stock?q=${encodeURIComponent(e.target.q.value)}`; };
  $$('[data-save]').forEach(b => (b.onclick = () => busy(b, async () => {
    const id = b.dataset.save;
    const r = await call('set_stock', { p_medicine: Number(id), p_status: $(`[data-st="${id}"]`).value, p_quantity: Number($(`[data-qty="${id}"]`).value) });
    toast(r.alerts_sent ? `Saved. ${r.alerts_sent} waiting patient(s) were notified.` : 'Saved.');
    stock(el, params);
  })));
}

const COLUMNS = ['trade_name', 'strength', 'status', 'quantity'];

export async function upload(el) {                                           // 14.1 - 14.4
  const { html } = await pharmacyBanner();
  el.innerHTML = `<h1>Update the whole stock from a file</h1><p class="sub">Upload an Excel (.xlsx) or CSV file that follows the template.</p>${html}
    <div class="card"><div class="row"><button class="ghost" id="tpl">Download the Excel template</button>
      <span class="muted small">Columns: ${COLUMNS.join(', ')}. Status is Available, Low or Out of stock.</span></div>
      <label>Stock file</label><input type="file" id="file" accept=".xlsx,.xls,.csv">
      <button id="go" style="margin-top:12px">Upload</button></div><div id="res"></div>`;
  $('#tpl').onclick = async () => {
    const list = await call('stock_list', { p_query: '' });
    const rows = list.map(s => ({ trade_name: s.trade_name, strength: s.strength, status: s.status === 'out' ? 'Out of stock' : s.status, quantity: s.quantity }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: COLUMNS }), 'stock');
    XLSX.writeFile(wb, 'mawjood_stock_template.xlsx');
  };
  $('#go').onclick = e => busy(e.target, async () => {
    const f = $('#file').files[0];
    if (!f) throw new Error('Choose a file first.');
    const wb = XLSX.read(await f.arrayBuffer());
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    const header = (XLSX.utils.sheet_to_json(sheet, { header: 1 })[0] || []).map(h => String(h).trim().toLowerCase());
    const r = await call('upload_stock', { p_columns: header, p_rows: rows.map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k.trim().toLowerCase(), v]))) });
    $('#res').innerHTML = `<div class="card"><strong>${r.updated} rows were updated, ${r.not_matched} rows were not matched.</strong>
      ${r.not_matched ? `<div class="muted small">Not matched: ${r.not_matched_rows.map(esc).join(', ')}</div>` : ''}</div>`;
  });
}

export async function demand(el) {                                           // 16.1, 16.2
  const list = await call('local_demand');
  el.innerHTML = `<h1>Local demand</h1><p class="sub">The 10 medicines most searched and not found within 3 km of your pharmacy in the last 7 days.</p>
    ${list.length ? `<div class="table-wrap"><table><tr><th>#</th><th>Medicine</th><th>Searches not found</th></tr>
      ${list.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.medicine)}</td><td><strong>${d.searches}</strong></td></tr>`).join('')}</table></div>`
      : '<div class="card empty">No searches yet: no missing medicines near you in the last 7 days.</div>'}`;
}
