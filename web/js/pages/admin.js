// Admin pages: verify pharmacies (5), medicine catalog (18), wrong-stock reports (19), shortage report (20).
import { call } from '../api.js';
import { $, $$, esc, when, toast, busy, modal, closeModal } from '../ui.js';
import { makeMap } from './common.js';

export async function pharmacies(el) {                                       // 5.1 - 5.3
  const list = await call('pending_pharmacies');
  el.innerHTML = `<h1>Pharmacy registrations</h1><p class="sub">Check the license, then approve or reject. A rejection reason is sent to the pharmacist by SMS.</p>
    ${list.length ? list.map((p, i) => `<div class="card"><div class="grid">
      <div><h2 style="margin-top:0">${esc(p.name)}</h2>
        <div class="small">${esc(p.address)} · ${esc(p.area)}</div><div class="small">Phone ${esc(p.phone)} · ${esc(p.hours)}</div>
        <div class="small">Pharmacist: ${esc(p.owner)} (${esc(p.owner_phone)})</div><div class="muted small">Sent ${when(p.created_at)}</div>
        <div id="m${i}" class="map small-map" style="margin-top:10px"></div></div>
      <div><strong>License copy</strong><br><img class="photo" src="${p.license}" alt="License copy of ${esc(p.name)}">
        <div class="row" style="margin-top:12px"><button data-ok="${p.id}">Approve</button><button class="danger" data-no="${p.id}">Reject</button></div></div>
    </div></div>`).join('') : '<div class="card empty">No registration is waiting.</div>'}`;
  list.forEach((p, i) => { const m = makeMap('m' + i, p.lat, p.lng, 15); L.marker([p.lat, p.lng]).addTo(m); });
  $$('[data-ok]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('verify_pharmacy', { p_id: b.dataset.ok, p_approve: true, p_reason: null });
    toast('Pharmacy approved. It appears in search now.'); pharmacies(el);
  })));
  $$('[data-no]').forEach(b => (b.onclick = () => {
    const box = modal(`<h2 style="margin-top:0">Reject registration</h2><form id="rf"><label>Reason (sent by SMS)</label>
      <input name="reason" required placeholder="e.g. the license copy is not clear"><div class="row" style="margin-top:12px">
      <button type="submit" class="danger">Reject</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    $('#rf', box).onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        await call('verify_pharmacy', { p_id: b.dataset.no, p_approve: false, p_reason: e.target.reason.value });
        closeModal(); toast('Registration rejected. The reason was sent by SMS.'); pharmacies(el);
      });
    };
  }));
}

export async function catalog(el, params) {                                  // 18.1 - 18.3
  const q = params.q || '';
  const list = await call('list_medicines', { p_query: q }, false);
  el.innerHTML = `<div class="row"><div><h1>Medicine catalog</h1><p class="sub">${list.length} medicines. Pharmacies can only stock medicines from this list.</p></div>
    <span class="spacer"></span><button id="add">Add medicine</button></div>
    <form class="card row" id="sf"><input name="q" value="${esc(q)}" placeholder="Search by trade name or active ingredient" style="flex:1"><button type="submit">Search</button></form>
    <div class="table-wrap"><table><tr><th>Trade name</th><th>Active ingredient</th><th>Strength</th><th>Form</th><th>Prescription</th><th></th></tr>
    ${list.map(m => `<tr><td><strong>${esc(m.trade_name)}</strong></td><td>${esc(m.active_ingredient)}</td><td>${esc(m.strength)}</td>
      <td>${esc(m.form)}</td><td>${m.rx_only ? 'Yes' : 'No'}</td><td><button class="small ghost" data-edit="${m.id}">Edit</button></td></tr>`).join('')}
    </table></div>`;
  $('#sf').onsubmit = e => { e.preventDefault(); location.hash = `#/admin/catalog?q=${encodeURIComponent(e.target.q.value)}`; };
  $('#add').onclick = () => editDialog(null, el, params);
  $$('[data-edit]').forEach(b => (b.onclick = () => editDialog(list.find(m => m.id == b.dataset.edit), el, params)));
}

function editDialog(m, el, params) {
  const box = modal(`<h2 style="margin-top:0">${m ? 'Edit medicine' : 'Add medicine'}</h2><form id="mf">
    <label>Trade name</label><input name="trade" value="${esc(m?.trade_name)}" required>
    <label>Active ingredient</label><input name="active" value="${esc(m?.active_ingredient)}" required>
    <label>Strength</label><input name="strength" value="${esc(m?.strength)}" placeholder="500 mg" required>
    <label>Form</label><select name="form">${['Tablets', 'Capsules', 'Syrup', 'Vial', 'Pen', 'Inhaler', 'Cream', 'Drops']
      .map(f => `<option ${m?.form === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
    <label><input type="checkbox" name="rx" style="width:auto" ${m?.rx_only ? 'checked' : ''}> Prescription-only medicine</label>
    <div class="row" style="margin-top:12px"><button type="submit">Save</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  $('#mf', box).onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(e.submitter, async () => {
      await call('save_medicine', { p_id: m?.id ?? null, p_trade: f.trade.value, p_active: f.active.value, p_strength: f.strength.value,
        p_form: f.form.value, p_rx: f.rx.checked });
      closeModal(); toast('Saved.'); catalog(el, params);
    });
  };
}

export async function reports(el) {                                          // 19.2 - 19.4
  const list = await call('open_reports');
  el.innerHTML = `<h1>Wrong-stock reports</h1><p class="sub">Confirm or dismiss. A pharmacy is hidden from search after 3 confirmed reports within 30 days.</p>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Pharmacy</th><th>Medicine</th><th>Patient note</th><th>Sent</th><th>Confirmed (30 days)</th><th></th></tr>
    ${list.map(r => `<tr><td>${esc(r.pharmacy)}</td><td>${esc(r.medicine || '-')}</td><td>${esc(r.note || '-')}</td><td>${when(r.created_at)}</td>
      <td>${r.confirmed_30d} / 3</td><td class="row"><button class="small" data-y="${r.id}">Confirm</button><button class="small ghost" data-n="${r.id}">Dismiss</button></td></tr>`).join('')}
    </table></div>` : '<div class="card empty">No open reports.</div>'}`;
  const act = (b, confirmIt) => busy(b, async () => {
    const r = await call('review_report', { p_id: Number(b.dataset.y || b.dataset.n), p_confirm: confirmIt });
    toast(r.pharmacy_hidden ? 'Confirmed. The pharmacy now has 3 confirmed reports and is hidden from search.' : confirmIt ? 'Report confirmed.' : 'Report dismissed.');
    reports(el);
  });
  $$('[data-y]').forEach(b => (b.onclick = () => act(b, true)));
  $$('[data-n]').forEach(b => (b.onclick = () => act(b, false)));
}

export async function shortage(el, params) {                                 // 20.1 - 20.3
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const month = params.m || `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  const rep = await call('shortage_report', { p_month: month + '-01' });
  const areas = [...new Set(rep.rows.map(r => r.area))];
  el.innerHTML = `<div class="row no-print"><h1>Monthly shortage report</h1><span class="spacer"></span>
      <form id="mf" class="row inline"><input type="month" name="m" value="${month}"><button type="submit">Show</button></form>
      <button class="ghost" id="pdf">Export PDF</button></div>
    <div class="card"><h2 style="margin-top:0">Shortage report · ${esc(rep.month)}</h2>
      <p class="muted small">Medicines that patients searched for and did not find, per area, from the saved searches. Made by Mawjood on ${now.toLocaleDateString('en-GB')}.</p>
      ${areas.length ? areas.map(a => `<h2>${esc(a)}</h2><div class="table-wrap"><table><tr><th>Medicine</th><th>Searches</th><th>Not found</th></tr>
        ${rep.rows.filter(r => r.area === a).map(r => `<tr><td>${esc(r.medicine)}</td><td>${r.searches}</td><td><strong>${r.not_found}</strong></td></tr>`).join('')}
        </table></div>`).join('') : '<div class="empty">No shortages in this month.</div>'}</div>`;
  $('#mf').onsubmit = e => { e.preventDefault(); location.hash = `#/admin/shortage?m=${e.target.m.value}`; };
  $('#pdf').onclick = () => window.print();                                  // 20.2: the browser saves the page as PDF
}
