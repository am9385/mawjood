// Pharmacist pages: reservations (11, 12), stock (13, 15), upload file (14), local demand (16).
import { call, sendPhoto, photoUrl } from '../api.js?v=76';
import { $, $$, esc, pill, when, ago, clock, readImage, values, toast, busy, modal, closeModal, filePick } from '../ui.js?v=76';
import { pushCard } from '../push.js?v=76';
import { icon } from '../icons.js?v=76';
import { hoursField, wireHours, readHours, pharmacyFields, licenseField, pinField, pinMap } from './common.js?v=76';
import { egp } from './patient.js?v=76';
import { medPhoto } from '../photo.js?v=76';
import { findColumns, pickSheet, readStockFile, rowsToSave, typedFits } from '../stockfile.js?v=76';

async function pharmacyBanner() {
  const p = await call('my_pharmacy');
  if (!p) return { p, html: '<div class="card note">No pharmacy is linked to this account.</div>' };
  if (p.status === 'approved') return { p, html: '' };
  if (p.status === 'pending') return { p, html: `<div class="note" style="margin-bottom:18px">${icon('clock', 17)} Your pharmacy is waiting for the admin to approve it. <a href="#/pharmacist/requests">See your registration</a></div>` };
  const msg = { pending: 'Your pharmacy is waiting for the admin to check the license. It does not appear in search yet.',
    rejected: `Your registration was rejected. Reason: ${esc(p.reject_reason)}`,
    hidden: 'Your pharmacy is hidden from search after 3 confirmed wrong-stock reports. Please contact the admin.' }[p.status];
  return { p, html: `<div class="note" style="margin-bottom:18px"><div class="row"><strong>${esc(p.name)}</strong> ${pill(p.status)}</div>${msg}</div>` };
}

// 4.3, 5.1 - 5.3: while the admin has not approved the pharmacy, the Orders page shows the request and its steps.
// It checks again every 15 seconds, so the page opens by itself as soon as the admin approves.
let statusTimer = null;
function statusPage(el, p) {
  const step = { pending: 2, approved: 3, rejected: 3, hidden: 3 }[p.status] || 2;
  const dot = (n, label, sub) => `<li class="${n < step || (n === step && p.status !== 'pending') ? 'done' : n === step ? 'now' : ''}"><b>${label}</b><span class="muted small">${sub}</span></li>`;
  el.innerHTML = `<div class="page-head"><div><h1>Your registration</h1><p class="sub">${esc(p.name)}, ${esc(p.area)}</p></div></div>
    <div class="card reg-status">
      <div class="row"><strong>${esc(p.name)}</strong> ${pill(p.status)}</div>
      ${p.status === 'rejected' ? `<p>Your registration was rejected. Reason: <bdi data-noi18n>${esc(p.reject_reason || '')}</bdi></p><p class="muted small">Correct the details, then send them again from this account.</p>
        <a class="btn" href="#/pharmacist/pharmacy">Correct and send again</a>`
        : p.status === 'hidden' ? '<p>Your pharmacy is hidden from search after 3 confirmed wrong-stock reports. Please contact the admin.</p>'
        : `<ol class="reg-steps">${dot(1, 'Registration sent', 'Your details and the license photo reached Mawjood.')}
             ${dot(2, 'The admin checks the license', 'This page opens by itself when the admin approves.')}
             ${dot(3, 'Your pharmacy is live', 'Then you can update your stock and receive orders.')}</ol>`}
    </div>`;
  clearInterval(statusTimer);
  if (p.status === 'pending') statusTimer = setInterval(async () => {
    const here = () => $('.reg-status', el) && location.hash.startsWith('#/pharmacist/requests');   // not over another page
    if (!here()) return clearInterval(statusTimer);
    const now = await call('my_pharmacy').catch(() => null);
    if (now && now.status !== 'pending' && here()) {
      clearInterval(statusTimer);
      if (now.status === 'approved') toast('Your pharmacy was approved. Patients can find it now.');
      requests(el);
    }
  }, 15000);
}

// My pharmacy: the opening times. After a rejection the same page corrects the registration and sends it again.
export async function myPharmacy(el) {
  const p = await call('my_pharmacy');
  if (!p) { el.innerHTML = '<div class="card note">No pharmacy is linked to this account.</div>'; return; }
  if (p.status === 'rejected') {
    el.innerHTML = `<div class="page-head"><div><h1>Correct your registration</h1><p class="sub">Change what is wrong, then send it to the admin again.</p></div></div>
      <div class="note" style="margin-bottom:16px">${icon('warn', 17)} <span>Reason of the rejection:</span> <bdi data-noi18n>${esc(p.reject_reason || '')}</bdi></div>
      <form class="panel" id="f"><div class="grid"><div>${pharmacyFields(p)}</div>
        <div>${licenseField(!p.has_license, p.has_license ? '<div class="hint">Leave it empty to keep the photo you sent before.</div>' : '')}${pinField}</div></div>
      <button type="submit" style="margin-top:14px">Send again</button></form>`;
    const form = $('#f'), place = pinMap(p); wireHours(form);
    form.onsubmit = e => {
      e.preventDefault();
      const v = values(form);
      busy(e.submitter, async () => {
        const file = form.license.files[0];
        await call('resubmit_pharmacy', { p_name: v.name, p_address: v.address, p_pharmacy_phone: v.pphone, p_area: v.area, p_lat: place()?.lat ?? null, p_lng: place()?.lng ?? null,
          ...readHours(form), p_license: file ? await sendPhoto(await readImage(file, 1200), 'license') : null });
        toast('Sent again. The admin checks it now.'); location.hash = '#/pharmacist/requests';
      });
    };
    return;
  }
  el.innerHTML = `<div class="page-head"><div><h1>My pharmacy</h1><p class="sub">Patients see if you are open now, and the 2 hours of a pickup count only while you are open.</p></div></div>
    <div class="card" style="margin-bottom:16px"><div class="row"><strong>${esc(p.name)}</strong> ${pill(p.status)}</div>
      <div class="muted small" style="margin-top:6px">${icon('pin', 14)} ${esc(p.address)}</div><div class="muted small">${icon('phone', 14)} ${esc(p.phone)}</div>
      <div class="muted small">${icon('clock', 14)} <span>${esc(p.working_hours)}</span></div></div>
    <form class="panel" id="f">${hoursField(p)}<button type="submit" style="margin-top:14px">Save the times</button></form>`;
  const form = $('#f'); wireHours(form);
  form.onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => { await call('set_opening_times', readHours(form)); toast('Saved. Patients see the new times now.'); myPharmacy(el); });
  };
}

const amount = r => `${r.packs} ${r.unit === 'strip' ? (r.packs === 1 ? 'strip' : 'strips') : (r.packs === 1 ? 'pack' : 'packs')}`;

// Orders: they come in confirmed. The pharmacist prepares them, sends deliveries out, can cancel one with a reason,
// and closes each one with the code the patient (or the delivery person) gives.
export async function requests(el) {                                         // 11.1 - 11.3, 12.1
  const { p, html } = await pharmacyBanner();
  if (p && p.status !== 'approved') return statusPage(el, p);
  const list = p ? await call('pending_requests') : [];
  const waiting = list.filter(r => r.status === 'waiting');
  const deliveries = list.filter(r => r.fulfil !== 'pickup' && r.status !== 'waiting');
  const pickups = list.filter(r => r.fulfil === 'pickup' && r.status === 'accepted');
  const old = p ? (await call('stock_list', { p_query: '' })).filter(x => x.outdated).length : 0;
  const orderCard = r => `<div class="req"><div class="row">${medPhoto({ ...r, trade_name: r.medicine, strength: '' }, true)}
      <strong style="font-size:16px">${esc(r.medicine)}</strong><span class="muted">${amount(r)}</span>
      ${r.rx_only ? '<span class="pill rx">Prescription</span>' : ''}
      ${r.status === 'on_the_way' ? pill('on_the_way', 'on the way') : ''}<span class="spacer"></span><span class="muted small">${ago(r.created_at)}</span></div>
    <div class="muted small" style="margin-top:4px">${esc(r.patient)} · <a href="tel:${esc(r.patient_phone)}">${esc(r.patient_phone)}</a></div>
    ${r.total != null ? `<div class="small" style="margin-top:4px"><span>Cash to take</span> <b>${egp(r.total)}</b></div>` : ''}
    ${r.fulfil !== 'pickup' ? `<div class="small" style="margin-top:4px">${r.fulfil === 'shipping' ? `<span class="gov-tag">${icon('truck', 13)} Ship to ${esc(r.patient_city || '')}</span> ` : ''}${icon('pin', 14)} <bdi data-noi18n>${esc(r.delivery_address || '')}</bdi></div>` : ''}
    ${r.fulfil === 'pickup' && r.status === 'accepted' ? `<div class="barcell" style="margin-top:8px"><div class="bar"><i style="width:${Math.max(3, Math.min(100, r.minutes_left / 120 * 100))}%"></i></div><span class="small">${r.minutes_left > 120 ? `Pickup until ${clock(r.pickup_by)}` : `${r.minutes_left} minutes left to pick it up`}</span></div>` : ''}
    ${r.hours_left != null ? `<div class="small muted" style="margin-top:6px">${icon('clock', 14)} <span>${r.hours_left === 1 ? 'Send it within 1 hour, or the order ends.' : `Send it within ${r.hours_left} hours, or the order ends.`}</span></div>` : ''}
    ${r.late ? `<div class="warn-text" style="margin-top:6px">${icon('warn', 14)}<span>This order is late. Call the patient, then enter the code or cancel the order.</span></div>` : ''}
    <div class="row" style="margin-top:12px">${r.photo_id ? `<button class="small ghost" data-photo="${esc(r.photo_id)}">View prescription</button>` : ''}
      ${r.fulfil !== 'pickup' && r.status === 'accepted' ? `<button class="small" data-out="${r.id}">${icon('truck', 16)} ${r.fulfil === 'shipping' ? 'Hand to the courier' : 'Send out for delivery'}</button>` : ''}
      ${r.status === 'waiting' ? `<button class="small" data-acc="${r.id}">${icon('check', 16)} Confirm</button>` : ''}
      <button class="small ghost" data-rej="${r.id}">Cancel order</button></div></div>`;
  el.innerHTML = `<div class="page-head"><div><h1>Orders</h1>
    <p class="sub">${p ? esc(p.name) + ', ' + esc(p.area) + '. ' : ''}Orders come in confirmed. Prepare them, send deliveries out, and enter the patient's code when they get the medicine.</p></div>
    <button class="ghost" id="ref">${icon('refresh', 17)} Refresh</button></div>${html}<div id="push"></div>
    ${old ? `<div class="note" style="margin-bottom:14px">${icon('warn', 17)} ${old === 1 ? '1 medicine was' : old + ' medicines were'} not updated in 48 hours.
      Patients see a warning on ${old === 1 ? 'it' : 'them'}. <a href="#/pharmacist/stock">Update stock</a></div>` : ''}
    <form class="pickup" id="pk"><strong>Enter the code</strong>
      <input name="code" inputmode="numeric" maxlength="4" placeholder="0000" aria-label="4-digit code" autocomplete="off">
      <button type="submit" class="yellow">${icon('check', 18)} Confirm</button><span class="muted small">The code the patient shows you at the counter or gives the delivery person.</span></form>
    ${waiting.length ? `<h2>Older requests <span class="count">${waiting.length}</span></h2>${waiting.map(orderCard).join('')}` : ''}
    <h2>${icon('truck', 20)} Deliveries <span class="count">${deliveries.length}</span></h2>
    ${deliveries.length ? deliveries.map(orderCard).join('')
      : `<div class="empty">${icon('truck', 30)}<strong>No deliveries now</strong>Delivery orders appear here with the address.</div>`}
    <h2>${icon('store', 20)} Pickups <span class="count">${pickups.length}</span></h2>
    ${pickups.length ? pickups.map(orderCard).join('')
      : `<div class="empty">${icon('ticket', 30)}<strong>Nothing waiting for pickup</strong>Pickup orders stay here until the patient comes or 2 opening hours pass.</div>`}`;
  $('#ref').onclick = () => requests(el);
  pushCard($('#push'), 'You hear about a new order at once, also when the site is closed.', true);
  const byId = id => list.find(r => r.id === id);
  $$('[data-photo]').forEach(b => (b.onclick = () => busy(b, async () => {
    const url = await photoUrl(b.dataset.photo);
    modal(`<h2>Prescription photo</h2>
      <img class="photo" src="${esc(url)}" alt="Prescription photo"><div style="margin-top:12px"><button data-close>Close</button></div>`);
  })));
  $$('[data-acc]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('decide', { p_id: b.dataset.acc, p_accept: true, p_reason: null });
    toast('Confirmed. The patient got a code.'); requests(el);
  })));
  $$('[data-out]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('send_out', { p_id: b.dataset.out });
    toast('Sent out. The patient was told it is on the way.'); requests(el);
  })));
  $$('[data-rej]').forEach(b => (b.onclick = () => {
    const box = modal(`<h2>Cancel order</h2><form id="rj"><label>Reason (sent to the patient)</label>
      <input name="reason" required placeholder="e.g. the last pack was sold">
      <label class="check"><input type="checkbox" name="restock" checked> <span>The medicine is still here: put it back in the stock</span></label><div class="row" style="margin-top:12px">
      <button type="submit" class="danger">Cancel order</button><button type="button" class="ghost" data-close>Back</button></div></form>`);
    $('#rj', box).onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        await call('cancel_order', { p_id: b.dataset.rej, p_reason: e.target.reason.value, p_restock: e.target.restock.checked });
        closeModal(); toast('Order cancelled. The patient was notified.'); requests(el);
      });
    };
  }));
  $('#pk').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => {
      const r = await call('confirm_pickup', { p_code: e.target.code.value });
      toast(r.fulfil !== 'pickup' ? 'Delivery confirmed.' : 'Pickup confirmed.'); requests(el);
    });
  };
}

export async function stock(el, params) {                                    // 13.1 - 13.3, 15.2, 15.3
  const { p, html } = await pharmacyBanner();
  const q = params.q || '';
  const cat = params.c || '';
  let [all, meds] = await Promise.all([call('stock_list', { p_query: q }), call('list_medicines', { p_query: '' }, false)]);
  if (q && !all.length) all = (await call('stock_list', { p_query: '' })).filter(s => typedFits(q, s));   // "Concor 5"
  const catOf = Object.fromEntries(meds.map(m => [m.id, m.category]));
  const medOf = Object.fromEntries(meds.map(m => [m.id, m]));
  const cats = [...new Set(meds.map(m => m.category).filter(Boolean))].sort();
  const list = cat ? all.filter(s => catOf[s.medicine_id] === cat) : all;
  const old = list.filter(s => s.outdated).length;
  el.innerHTML = `<div class="page-head"><div><h1>Stock</h1><p class="sub">Write what is free to sell, then press Save on that row. Medicines held for open orders are already taken out: do not count them again.</p></div></div>${html}
    ${stockTabs('stock')}
    <form class="stock-search" id="sf" role="search"><input name="q" value="${esc(q)}" placeholder="Find a medicine in your stock" aria-label="Find a medicine">
      <select name="c" aria-label="Category" style="max-width:240px"><option value="">All categories</option>${cats.map(c => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button type="submit" class="ghost">${icon('search', 17)} Find</button></form>
    ${old ? `<div class="note" style="margin-bottom:14px">${icon('warn', 17)} ${old === 1 ? '1 medicine was' : old + ' medicines were'} not updated in the last 48 hours. Patients see a warning on these. They are marked in the table.</div>` : ''}
    <div class="table-wrap"><table class="stock-table"><tr><th>Medicine</th><th>Status</th><th>Free to sell</th><th>Last update</th><th></th></tr>
    ${list.map(s => `<tr class="${s.outdated ? 'old' : ''}"><td><div class="row" style="flex-wrap:nowrap;gap:10px">${medPhoto(medOf[s.medicine_id] || s, true)}<div><strong>${esc(s.trade_name)}</strong> ${esc(s.strength)}<div class="muted small">${esc(s.form)}${medOf[s.medicine_id]?.price != null ? ' · ' + Number(medOf[s.medicine_id].price) + ' EGP' : ''}</div></div></div></td>
      <td><select data-st="${s.medicine_id}" aria-label="Status of ${esc(s.trade_name)}" style="min-width:150px">${['available', 'low', 'out'].map(x => `<option value="${x}" ${x === s.status ? 'selected' : ''}>${x === 'out' ? 'Out of stock' : x === 'low' ? 'Low (few left)' : 'Available'}</option>`).join('')}</select></td>
      <td><div class="qty-cell"><label><input type="number" min="0" inputmode="numeric" value="${s.quantity}" data-qty="${s.medicine_id}" aria-label="Packs of ${esc(s.trade_name)}"><span>packs</span></label>
        ${s.strips_per_pack ? `<label><input type="number" min="0" inputmode="numeric" value="${s.strips}" data-strips="${s.medicine_id}" aria-label="Single strips of ${esc(s.trade_name)}"><span>strips</span></label>` : ''}</div>
        ${s.held_packs || s.held_strips ? `<div class="held">${icon('ticket', 14)} <span>Held for orders</span> <b>${[[s.held_packs, 'pack'], [s.held_strips, 'strip']].filter(x => x[0]).map(([n, u]) => `<span>${amount({ packs: n, unit: u })}</span>`).join(' + ')}</b></div>` : ''}</td>
      <td>${s.updated_at ? ago(s.updated_at) : 'never'} ${s.outdated ? `<div class="warn-text">${icon('warn', 14)}Not updated in 48 h</div>` : ''}</td>
      <td><button class="small" data-save="${s.medicine_id}" disabled ${p?.status === 'approved' ? '' : 'data-locked'}>Save</button></td></tr>`).join('')}
    </table></div>`;
  $('#sf').onsubmit = e => { e.preventDefault(); location.hash = `#/pharmacist/stock?q=${encodeURIComponent(e.target.q.value)}&c=${encodeURIComponent(e.target.c.value)}`; };
  $('#sf').c.onchange = () => $('#sf').requestSubmit();
  // Save turns on only for a row that was changed, so it is clear what is not saved yet
  $$('[data-st], [data-qty], [data-strips]').forEach(inp => (inp.oninput = () => {
    const id = inp.dataset.st || inp.dataset.qty || inp.dataset.strips; const b = $(`[data-save="${id}"]`);
    if (!b.hasAttribute('data-locked')) { b.disabled = false; b.closest('tr').classList.add('changed'); }
  }));
  $$('[data-save]').forEach(b => (b.onclick = () => busy(b, async () => {
    const id = b.dataset.save;
    const r = await call('set_stock', { p_medicine: Number(id), p_status: $(`[data-st="${id}"]`).value, p_quantity: Number($(`[data-qty="${id}"]`).value),
      p_strips: Number($(`[data-strips="${id}"]`)?.value || 0) });
    toast(r.alerts_sent ? `Saved. ${r.alerts_sent} waiting patient(s) were notified.` : 'Saved.');
    stock(el, params);
  })));
}

const COLUMNS = ['trade_name', 'strength', 'status', 'quantity', 'strips'];      // strips (single strips of opened packs) can be left out
// Stock and Upload are two ways to do the same job, so they share one menu item with two tabs
const stockTabs = on => `<div class="tabs" role="tablist">
  <a href="#/pharmacist/stock" role="tab" class="${on === 'stock' ? 'on' : ''}" aria-selected="${on === 'stock'}">${icon('box', 17)} Edit one by one</a>
  <a href="#/pharmacist/upload" role="tab" class="${on === 'upload' ? 'on' : ''}" aria-selected="${on === 'upload'}">${icon('upload', 17)} Upload a file</a></div>`;

// the Excel library is big and only this page needs it. The hash stops a changed file from running.
let xlsx = null;
const loadXlsx = () => (xlsx ??= new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    integrity: 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT', crossOrigin: 'anonymous' });
  s.onload = () => ok(window.XLSX);
  s.onerror = () => { xlsx = null; s.remove(); no(new Error('The Excel reader could not load. Check the internet and try again.')); };
  document.head.append(s);
}));

export async function upload(el) {                                           // 14.1 - 14.4
  const { html } = await pharmacyBanner();
  el.innerHTML = `<div class="page-head"><div><h1>Stock</h1>
    <p class="sub">Update the whole stock at once from the file of your pharmacy program, or from our template.</p></div></div>${html}
    ${stockTabs('upload')}
    <div class="grid" style="align-items:start">
      <div class="panel"><h3>No program? Use our template</h3><p class="muted">It already has your medicines and their current status.
        <span>Columns:</span> <bdi dir="ltr" data-noi18n>${COLUMNS.join(', ')}</bdi></p>
        <p class="muted small">Status is Available, Low or Out of stock.</p><p class="muted small">Quantity is whole packs. Strips is the single strips of opened packs, and can stay empty. Do not count what is held for open orders.</p>
        <button class="ghost" id="tpl">${icon('file', 17)} Download the Excel template</button></div>
      <div class="panel" style="order:-1"><h3>Upload your file</h3>
        <p class="muted">Take the stock report from your program as Excel or CSV. You see what we understood before anything is saved.</p>
        <div class="dropzone">${icon('upload', 30)}<p class="muted" style="margin:8px 0 12px">A file of your program, or our filled template (.xlsx, .xls or .csv)</p>
          ${filePick({ id: 'file', accept: '.xlsx,.xls,.csv', label: 'Choose the stock file' })}</div>
        <button id="go" style="margin-top:14px;width:100%">Read the file</button></div></div>
    <div id="res" style="margin-top:16px"></div>`;
  loadXlsx().catch(() => { /* tried again on the button */ });
  $('#tpl').onclick = e => busy(e.currentTarget, async () => {
    const XLSX = await loadXlsx();
    const list = await call('stock_list', { p_query: '' });
    const rows = list.map(s => ({ trade_name: s.trade_name, strength: s.strength, status: s.status === 'out' ? 'Out of stock' : s.status, quantity: s.quantity, strips: s.strips_per_pack ? s.strips : '' }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: COLUMNS }), 'stock');
    XLSX.writeFile(wb, 'mawjood_stock_template.xlsx');
  });
  $('#go').onclick = e => busy(e.target, async () => {
    const f = $('#file').files[0];
    if (!f) throw new Error('Choose a file first.');
    const XLSX = await loadXlsx();
    const wb = await readBook(XLSX, f), sheets = wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }));
    const at = pickSheet(sheets), sheet = wb.Sheets[wb.SheetNames[at]];          // the first sheet can be a cover page
    const cells = sheets[at], header = (cells[0] || []).map(h => String(h).trim().toLowerCase());
    if (!COLUMNS.slice(0, 4).every(c => header.includes(c))) return checkFile($('#res'), cells, await call('stock_list', { p_query: '' }));
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    const r = await call('upload_stock', { p_columns: header, p_rows: rows.map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k.trim().toLowerCase(), v]))) });
    $('#res').innerHTML = `<div class="stats"><div class="stat"><b style="color:var(--ok)">${r.updated}</b><span>rows updated</span></div>
      <div class="stat ${r.not_matched ? 'alert' : ''}"><b>${r.not_matched}</b><span>rows not matched</span></div></div>
      ${r.not_matched ? `<div class="note small">Not matched: ${r.not_matched_rows.map(esc).join(', ')}. Check that the trade name and strength are written as in the template.</div>` : ''}
      ${r.bad_rows.length ? `<div class="note small" style="margin-top:10px">${icon('warn', 15)} <span>These rows were not saved. Write Available or Low with a quantity above 0, or Out of stock:</span> <bdi data-noi18n>${r.bad_rows.map(esc).join(', ')}</bdi></div>` : ''}`;
  });
}

// old programs save CSV in the Windows Arabic code page
async function readBook(XLSX, f) {
  const bytes = await f.arrayBuffer();
  if (!/\.(csv|txt)$/i.test(f.name)) return XLSX.read(bytes);
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1256').decode(bytes); }
  return XLSX.read(text, { type: 'string', raw: true });
}

// The file of another program: show what we understood, the pharmacist corrects it, and only then it is saved.
function checkFile(box, cells, list) {
  const cols = findColumns(cells);
  const width = Math.max(0, ...cells.slice(0, 30).map(r => r.length)), head = cells[cols.head] || [];
  if (width < 2) throw new Error('This file has no table we can read. Export the stock report as Excel or CSV and try again.');
  const pick = (id, label, on) => `<label>${label}<select id="${id}"><option value="-1">Choose the column</option>${Array.from({ length: width }, (_, i) =>
    `<option value="${i}" ${i === on ? 'selected' : ''} data-noi18n>${esc(String(head[i] ?? '').trim() || '#' + (i + 1))}</option>`).join('')}</select></label>`;
  box.innerHTML = `<div class="panel"><h3>Check before saving</h3>
    <div class="grid">${pick('c-name', 'Column of the medicine name', cols.name)}${pick('c-amount', 'Column of the quantity', cols.amount)}</div><div id="found"></div></div>`;
  const draw = () => {
    cols.name = +$('#c-name').value; cols.amount = +$('#c-amount').value;
    const out = $('#found');
    if (cols.name < 0 || cols.amount < 0 || cols.name === cols.amount) { out.innerHTML = '<div class="note">Choose the column of the name and the column of the quantity.</div>'; return; }
    const r = readStockFile(cells, cols, list), sure = r.items.filter(i => i.sure), ask = r.items.filter(i => !i.sure), all = [...sure, ...ask];
    const row = (i, n) => `<tr><td><input type="checkbox" id="m${n}" data-n="${n}" ${i.sure ? 'checked' : ''}></td>
      <td><label for="m${n}"><strong><bdi dir="ltr" data-noi18n>${esc(i.medicine.trade_name)} ${esc(i.medicine.strength)}</bdi></strong></label><div class="muted small"><bdi data-noi18n>${i.names.map(esc).join(' + ')}</bdi></div></td>
      <td>${pill(i.status)}<div class="small"><span>${i.packs} packs</span>${i.strips ? ` + <span>${i.strips} strips</span>` : ''}</div></td></tr>`;
    const table = (items, from) => `<div class="table-wrap"><table><tr><th style="width:44px"></th><th>Medicine</th><th>Quantity</th></tr>${items.map((i, k) => row(i, from + k)).join('')}</table></div>`;
    out.innerHTML = all.length ? `<p class="muted small">The amounts in the file are read as whole packs. A medicine that is not in the file stays as it is.</p>
      ${sure.length ? table(sure, 0) : ''}
      ${ask.length ? `<h3 style="margin-top:18px">We are not sure about these</h3><p class="muted small">Tick only the rows where the medicine, the strength and the form are the same.</p>${table(ask, sure.length)}` : ''}
      ${r.unread.length ? `<div class="note small" style="margin-top:12px"><span>The quantity of these is not clear, so they were left out:</span> <bdi data-noi18n>${r.unread.map(esc).join(', ')}</bdi></div>` : ''}
      <p class="muted small">${r.unknown} other rows are not in the medicine list of Mawjood.</p>
      <button id="save" style="width:100%"></button>`
      : '<div class="note">No medicine of Mawjood was found in this file. Check the column of the name.</div>';
    if (!all.length) return;
    const ticked = () => rowsToSave($$('#found input:checked').map(b => all[+b.dataset.n]));
    const count = () => { const n = ticked().length; $('#save').textContent = `Save ${n} medicines`; $('#save').disabled = !n; };
    out.onchange = count; count();
    $('#save').onclick = e => busy(e.target, async () => {
      const s = await call('upload_stock', { p_columns: ['medicine_id', ...COLUMNS], p_rows: ticked() });
      box.innerHTML = `<div class="stats"><div class="stat"><b style="color:var(--ok)">${s.updated}</b><span>medicines updated</span></div></div>
        ${s.held ? `<div class="note small" style="margin-bottom:10px">${icon('ticket', 15)} <span>Some of these are held for open orders, so we took that amount out of what is free to sell.</span></div>` : ''}
        ${s.bad_rows.length || s.not_matched ? `<div class="note small"><span>These were not saved:</span> <bdi data-noi18n>${[...s.bad_rows, ...s.not_matched_rows].map(esc).join(', ')}</bdi></div>` : ''}`;
    });
  };
  $('#c-name').onchange = $('#c-amount').onchange = draw;
  draw();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export async function demand(el) {                                           // 16.1, 16.2
  const list = await call('local_demand');
  const max = Math.max(1, ...list.map(d => d.searches));
  el.innerHTML = `<div class="page-head"><div><h1>Local demand</h1><p class="sub">The 10 medicines that patients searched for and did not find within 3 km of your pharmacy in the last 7 days. Good ones to stock.</p></div></div>
    ${list.length ? `<div class="table-wrap"><table><tr><th style="width:56px">Rank</th><th>Medicine</th><th>Searches not found</th></tr>
      ${list.map((d, i) => `<tr><td class="rank">${i + 1}</td><td><strong>${esc(d.medicine)}</strong></td>
        <td><div class="barcell"><div class="bar"><i style="width:${d.searches / max * 100}%"></i></div><b>${d.searches}</b></div></td></tr>`).join('')}</table></div>`
      : `<div class="empty">${icon('chart', 30)}<strong>No missing medicines near you</strong>Nobody searched for a missing medicine within 3 km in the last 7 days.</div>`}`;
}
