// Admin pages: verify pharmacies (5), medicine catalog (18), wrong-stock reports (19), shortage report (20).
import { call, photoUrl } from '../api.js?v=76';
import { $, $$, esc, when, toast, busy, modal, closeModal, readImage, filePick, values } from '../ui.js?v=76';
import { makeMap, pinIcon } from './common.js?v=76';
import { unitText } from './patient.js?v=76';
import { icon } from '../icons.js?v=76';
import { typedFits } from '../stockfile.js?v=76';
import { medPhoto } from '../photo.js?v=76';

export async function pharmacies(el) {                                       // 5.1 - 5.3
  const list = await call('pending_pharmacies');
  el.innerHTML = `<div class="page-head"><div><h1>Pharmacy registrations <span class="count">${list.length}</span></h1><p class="sub">Check the license, then approve or reject. The pharmacist sees the reason of a rejection after logging in.</p></div></div>
    ${list.length ? list.map((p, i) => `<div class="panel" style="margin-bottom:16px"><div class="grid">
      <div><h2 style="margin-top:0">${esc(p.name)}</h2>
        <div class="small">${esc(p.address)} · ${esc(p.area)}</div><div class="small">Phone ${esc(p.phone)}</div><div class="small">${icon('clock', 14)} <span>${esc(p.hours)}</span></div>
        <div class="small">Pharmacist: ${esc(p.owner)} (${esc(p.owner_phone)})</div><div class="muted small">Sent ${when(p.created_at)}</div>
        ${p.last_reason ? `<div class="note small" style="margin-top:8px">${icon('refresh', 14)} <span>Sent again after a rejection. The reason was:</span> <bdi data-noi18n>${esc(p.last_reason)}</bdi></div>` : ''}
        <div id="m${i}" class="map small-map" style="margin-top:10px"></div></div>
      <div><strong>License copy</strong><br><div data-license="${esc(p.license_id || '')}" data-of="${esc(p.name)}"><p class="muted small">Loading the photo…</p></div>
        <div class="row" style="margin-top:14px"><button data-ok="${p.id}">${icon('check', 17)} Approve</button><button class="ghost" data-no="${p.id}">Reject</button></div></div>
    </div></div>`).join('') : `<div class="empty">${icon('store', 30)}<strong>No registration is waiting</strong>New pharmacy registrations appear here for the license check.</div>`}`;
  list.forEach((p, i) => { const m = makeMap('m' + i, p.lat, p.lng, 15); L.marker([p.lat, p.lng], { icon: pinIcon('none') }).addTo(m); });
  $$('[data-license]').forEach(async box => {
    try {
      if (!box.dataset.license) throw new Error('There is no license photo.');
      const url = await photoUrl(box.dataset.license);
      box.innerHTML = `<img class="photo" src="${esc(url)}" alt="License copy of ${esc(box.dataset.of)}">`;
    } catch (e) { box.innerHTML = `<p class="note small">${esc(e.message)}</p>`; }
  });
  $$('[data-ok]').forEach(b => (b.onclick = () => busy(b, async () => {
    await call('verify_pharmacy', { p_id: b.dataset.ok, p_approve: true, p_reason: null });
    toast('Pharmacy approved. It appears in search now.'); pharmacies(el);
  })));
  $$('[data-no]').forEach(b => (b.onclick = () => {
    const box = modal(`<h2>Reject registration</h2><form id="rf"><label>Reason (the pharmacist sees it)</label>
      <input name="reason" required placeholder="e.g. the license copy is not clear"><div class="row" style="margin-top:12px">
      <button type="submit" class="danger">Reject</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
    $('#rf', box).onsubmit = e => {
      e.preventDefault();
      busy(e.submitter, async () => {
        await call('verify_pharmacy', { p_id: b.dataset.no, p_approve: false, p_reason: e.target.reason.value });
        closeModal(); toast('Registration rejected. The pharmacist sees the reason.'); pharmacies(el);
      });
    };
  }));
}

const FORMS = ['Tablets', 'Capsules', 'Effervescent', 'Syrup', 'Suspension', 'Drops', 'Sachet', 'Vial', 'Ampoule', 'Syringe', 'Pen',
  'Inhaler', 'Nebuliser', 'Nasal spray', 'Eye drops', 'Ear drops', 'Cream', 'Ointment', 'Gel', 'Oral gel', 'Solution'];

export async function catalog(el, params) {                                  // 18.1 - 18.3
  const q = params.q || '', cat = params.c || '';
  const all = await call('list_medicines', { p_query: '' }, false);
  const cats = [...new Set(all.map(m => m.category).filter(Boolean))].sort();
  const n = t => String(t || '').toLowerCase();
  const toCheck = all.filter(m => m.needs_review).length;
  const list = all.filter(m => (cat === '_new' ? m.needs_review : !cat || m.category === cat) &&
    (!q || n(m.trade_name).includes(n(q)) || n(m.active_ingredient).includes(n(q)) || (m.name_ar || '').includes(q) || typedFits(q, m)));
  el.innerHTML = `<div class="page-head"><div><h1>Medicine catalog <span class="count">${all.length}</span></h1><p class="sub">Pharmacies can only stock medicines from this list. When a patient searches for a medicine that is not here, Mawjood finds it on the web and adds it.${toCheck ? ` <a href="#/admin/catalog?c=_new">${toCheck} new ${toCheck === 1 ? 'medicine needs' : 'medicines need'} a check.</a>` : ''}</p></div>
    <button id="add">${icon('pill', 17)} Add medicine</button></div>
    <form class="stock-search" id="sf" role="search"><input name="q" value="${esc(q)}" placeholder="Trade name, active ingredient or Arabic name" aria-label="Search the catalog">
      <select name="c" aria-label="Category" style="max-width:260px"><option value="">All categories</option>${toCheck ? `<option value="_new" ${cat === '_new' ? 'selected' : ''}>Added from the web, not checked (${toCheck})</option>` : ''}${cats.map(c => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <button type="submit" class="ghost">${icon('search', 17)} Find</button></form>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Trade name</th><th>Active ingredient</th><th>Strength and form</th><th>Category</th><th>Price</th><th>Prescription</th><th></th></tr>
    ${list.map(m => `<tr><td><div class="row" style="flex-wrap:nowrap;gap:10px">${medPhoto(m, true)}<div><strong>${esc(m.trade_name)}</strong>${m.needs_review ? ' <span class="pill low">Check</span>' : ''}${m.name_ar ? `<div class="ar small" lang="ar">${esc(m.name_ar)}</div>` : ''}</div></div></td><td>${esc(m.active_ingredient)}</td>
      <td>${esc(m.strength)}<div class="muted small">${esc(m.form)}</div></td><td class="small">${esc(m.category || '-')}</td><td>${m.price != null ? `${Number(m.price)} EGP<div class="muted small">${esc(m.price_pack || '')}</div>` : '<span class="muted">-</span>'}</td>
      <td>${m.rx_only ? '<span class="pill rx">Yes</span>' : '<span class="muted">No</span>'}</td><td><button class="small ghost" data-edit="${m.id}">Edit</button></td></tr>`).join('')}
    </table></div>` : `<div class="empty">${icon('pill', 30)}<strong>No medicine matches</strong>Change the search or the category.</div>`}`;
  $('#sf').onsubmit = e => { e.preventDefault(); location.hash = `#/admin/catalog?q=${encodeURIComponent(e.target.q.value)}&c=${encodeURIComponent(e.target.c.value)}`; };
  $('#sf').c.onchange = () => $('#sf').requestSubmit();
  $('#add').onclick = () => editDialog(null, el, params, cats);
  $$('[data-edit]').forEach(b => (b.onclick = () => editDialog(all.find(m => m.id == b.dataset.edit), el, params, cats)));
}

function editDialog(m, el, params, cats) {
  const box = modal(`<h2>${m ? 'Edit medicine' : 'Add medicine'}</h2>
    ${m?.auto_added ? `<p class="note small">Added from the web when a patient searched for "${esc(m.added_from || m.trade_name)}".
      ${/^https?:/.test(m.price_source || '') ? `Source: <a href="${esc(m.price_source)}" target="_blank" rel="noopener">${esc(m.price_source.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>.` : esc(m.price_source || '')}
      ${m.needs_review ? 'Check the details, then press Save to mark it as checked.' : 'Checked.'}</p>` : ''}<form id="mf">
    <div class="grid" style="gap:0 14px;grid-template-columns:1fr 1fr">
      <div><label for="mt">Trade name</label><input id="mt" name="trade" value="${esc(m?.trade_name)}" required></div>
      <div><label for="ma">Arabic name</label><input id="ma" name="ar" lang="ar" dir="rtl" value="${esc(m?.name_ar)}"></div></div>
    <label for="mi">Active ingredient</label><input id="mi" name="active" value="${esc(m?.active_ingredient)}" required>
    <div class="grid" style="gap:0 14px;grid-template-columns:1fr 1fr">
      <div><label for="ms">Strength</label><input id="ms" name="strength" value="${esc(m?.strength)}" placeholder="500 mg" required></div>
      <div><label for="mf2">Form</label><select id="mf2" name="form">${[...new Set([...FORMS, ...(m?.form ? [m.form] : [])])].map(f => `<option value="${esc(f)}" ${m?.form === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></div></div>
    <label for="mc">Category</label><select id="mc" name="cat"><option value="">No category</option>${cats.map(c => `<option value="${esc(c)}" ${m?.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <div class="grid" style="gap:0 14px;grid-template-columns:1fr 1fr">
      <div><label for="mp">Official price (EGP)</label><input id="mp" name="price" type="number" min="0" step="0.25" value="${m?.price ?? ''}"></div>
      <div><label for="mk">Pack</label><input id="mk" name="pack" value="${esc(m?.price_pack)}" placeholder="30 tablets"></div></div>
    <label for="ms2">Strips in one pack</label><input id="ms2" name="strips" type="number" min="2" max="20" value="${m?.strips_per_pack ?? ''}" placeholder="Empty if it is sold as a whole pack only">
    <label>Photos of the pack (front first, up to 6)</label>
    <div id="phs" class="g-thumbs"></div>
    <div class="row" style="margin-top:8px"><input type="url" id="purl" placeholder="Paste a photo link (https://...)" style="flex:1">
      <button type="button" class="ghost small" id="padd">Add link</button></div>
    <div style="margin-top:8px">${filePick({ id: 'pfile', label: 'Upload a photo from this computer' })}</div>
    <label style="font-weight:500"><input type="checkbox" name="rx" ${m?.rx_only ? 'checked' : ''}> Prescription-only medicine</label>
    <div class="row" style="margin-top:14px"><button type="submit">Save</button><button type="button" class="ghost" data-close>Cancel</button></div></form>`);
  let photos = [...(m?.images || [])];
  const paintPh = () => {
    $('#phs', box).innerHTML = photos.map((u, i) => `<span class="ph-edit">${medPhoto({ ...m, trade_name: m?.trade_name || '', images: photos }, true, i)}
      <button type="button" class="text small" data-rm="${i}" aria-label="Remove photo ${i + 1}">Remove</button></span>`).join('') || '<span class="muted small">No photos yet.</span>';
    $$('[data-rm]', box).forEach(b => (b.onclick = () => { photos.splice(Number(b.dataset.rm), 1); paintPh(); }));
  };
  paintPh();
  $('#padd', box).onclick = () => {
    const u = $('#purl', box).value.trim();
    if (!/^https:\/\//.test(u)) return toast('Paste a link that starts with https://', true);
    if (photos.length >= 6) return toast('Up to 6 photos.', true);
    photos.push(u); $('#purl', box).value = ''; paintPh();
  };
  $('#pfile', box).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (photos.length >= 6) return toast('Up to 6 photos.', true);
    photos.push(await readImage(f, 700)); e.target.value = ''; paintPh();
  };
  $('#mf', box).onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    busy(e.submitter, async () => {
      await call('save_medicine', { p_id: m?.id ?? null, p_trade: f.trade.value, p_active: f.active.value, p_strength: f.strength.value,
        p_form: f.form.value, p_rx: f.rx.checked, p_category: f.cat.value, p_name_ar: f.ar.value, p_images: photos,
        p_price: f.price.value === '' ? null : Number(f.price.value), p_price_pack: f.pack.value, p_strips: f.strips.value === '' ? null : Number(f.strips.value) });
      closeModal(); toast('Saved.'); catalog(el, params);
    });
  };
}

export async function reports(el) {                                          // 19.2 - 19.4
  const [list, late] = await Promise.all([call('open_reports'), call('late_orders')]);
  el.innerHTML = `<div class="page-head"><div><h1>Wrong-stock reports <span class="count">${list.length}</span></h1><p class="sub">Confirm or dismiss. A pharmacy is hidden from search after 3 confirmed reports within 30 days.</p></div></div>
    ${list.length ? `<div class="table-wrap"><table><tr><th>Pharmacy</th><th>Medicine</th><th>Patient note</th><th>Sent</th><th>Confirmed (30 days)</th><th></th></tr>
    ${list.map(r => `<tr><td>${esc(r.pharmacy)}</td><td>${esc(r.medicine || '-')}</td><td>${esc(r.note || '-')}</td><td>${when(r.created_at)}</td>
      <td><div class="barcell"><div class="bar" style="max-width:70px"><i style="width:${r.confirmed_30d / 3 * 100}%;background:var(--bad)"></i></div>${r.confirmed_30d} / 3</div></td><td><div class="row" style="flex-wrap:nowrap"><button class="small" data-y="${r.id}">Confirm</button><button class="small ghost" data-n="${r.id}">Dismiss</button></div></td></tr>`).join('')}
    </table></div>` : `<div class="empty">${icon('flag', 30)}<strong>No open reports</strong>Reports that patients send about wrong stock appear here.</div>`}
    <h2>Late orders <span class="count">${late.length}</span></h2>
    <p class="sub">They left the pharmacy but nobody confirmed that they arrived. Call both sides, then the pharmacist closes the order.</p>
    ${late.length ? `<div class="cards">${late.map(o => `<div class="card" style="margin-bottom:10px"><div class="row"><strong>${esc(o.medicine)}</strong><span class="muted">${unitText(o.packs, o.unit)}</span>
      <span class="spacer"></span><span class="warn-text">${icon('clock', 14)}<span>${o.days} days on the way</span></span></div>
      <div class="small" style="margin-top:6px"><span>Pharmacy</span>: <bdi data-noi18n>${esc(o.pharmacy)}</bdi> · <a href="tel:${esc(o.pharmacy_phone)}">${esc(o.pharmacy_phone)}</a></div>
      <div class="small"><span>Patient</span>: <bdi data-noi18n>${esc(o.patient)}</bdi> · <a href="tel:${esc(o.patient_phone)}">${esc(o.patient_phone)}</a></div></div>`).join('')}</div>`
      : `<div class="empty">${icon('truck', 30)}<strong>No late orders</strong>Deliveries appear here after 3 days, shipments 5 days after their date.</div>`}`;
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
      <form id="mf" class="row inline"><input type="month" name="m" value="${month}" aria-label="Month"><button type="submit">Show</button></form>
      <button class="ghost" id="pdf">${icon('file', 17)} Export PDF</button></div>
    <div class="panel" style="margin-top:16px"><h2 style="margin-top:0">Shortage report, ${esc(rep.month)}</h2>
      <p class="muted small">Medicines that patients searched for and did not find, per district of Alexandria and Cairo, from the saved searches. Made by Mawjood on ${now.toLocaleDateString('en-GB')}.</p>
      ${areas.length ? areas.map(a => `<h2>${esc(a)}</h2><div class="table-wrap"><table><tr><th>Medicine</th><th>Searches</th><th>Not found</th></tr>
        ${rep.rows.filter(r => r.area === a).map(r => `<tr><td>${esc(r.medicine)}</td><td>${r.searches}</td><td><strong>${r.not_found}</strong></td></tr>`).join('')}
        </table></div>`).join('') : '<div class="empty">No shortages in this month.</div>'}</div>`;
  $('#mf').onsubmit = e => { e.preventDefault(); location.hash = `#/admin/shortage?m=${e.target.m.value}`; };
  $('#pdf').onclick = () => window.print();                                  // 20.2: the browser saves the page as PDF
}

export async function system(el) {                                             // usage, errors and the demo switch
  const [{ demo, usage, errors }, photos] = await Promise.all([call('system_info'), call('site_photos')]);
  const pct = u => (u.searches ? Math.round(u.found / u.searches * 100) + '%' : '-');
  el.innerHTML = `<div class="page-head"><div><h1>System</h1><p class="sub">How much Mawjood is used, what broke, and the switches of the demo and the photos.</p></div></div>
    <section class="panel"><h2 style="margin-top:0">Usage</h2><p class="muted small">Demo accounts and sample pharmacies are not counted.</p>
      <div class="table-wrap"><table class="fit"><tr><th></th><th>Day</th><th>Week</th><th>Month</th></tr>
        ${[['Searches', u => u.searches], ['Found', pct], ['Orders', u => u.orders], ['Received', u => u.done], ['New patients', u => u.patients]]
    .map(([t, f]) => `<tr><td>${t}</td>${usage.map(u => `<td><strong>${f(u)}</strong></td>`).join('')}</tr>`).join('')}</table></div></section>
    <section class="panel"><h2 style="margin-top:0">What broke</h2><p class="muted small">The last 30 days, without names or phone numbers. Send these lines to the developer.</p>
      ${errors.length ? `<div class="errs">${errors.map(e => `<div><bdi dir="ltr" data-noi18n><b>${esc(e.place)}</b> ${esc(e.message)}</bdi>
        <span class="muted small"><span>${when(e.last_at)}</span> · <bdi data-noi18n>×${e.n} · v${esc(e.version)}</bdi></span></div>`).join('')}</div>` : '<div class="empty">Nothing broke.</div>'}</section>
    <section class="panel"><h2 style="margin-top:0">${demo.on ? 'The demo is on' : 'The demo is off'}</h2>
      <div class="stats"><div class="stat"><b>${demo.pharmacies}</b><span>Sample pharmacies</span></div><div class="stat"><b>${demo.real}</b><span>Real pharmacies</span></div></div>
      <p class="muted">${demo.on ? 'Patients see the sample pharmacies next to the real ones, and the shared demo accounts work. Turn it off before the first real patient.'
        : 'Patients see only real pharmacies. The sample ones are hidden and the shared demo accounts can not log in.'}</p>
      <button class="${demo.on ? 'danger' : ''}" id="demo-switch">${demo.on ? 'Turn the demo off' : 'Turn the demo on'}</button></section>
    <section class="panel"><h2 style="margin-top:0">${photos.on ? 'Photos of other sites are shown' : 'Photos of other sites are hidden'}</h2>
      <div class="stats"><div class="stat"><b>${photos.others}</b><span>Medicines with photos of other sites</span></div></div>
      <p class="muted">${photos.on ? 'Hide them if a site does not allow us to use its photos. No photo is deleted, and the photos you uploaded stay.'
        : 'These medicines show "No photo yet" or only the photos you uploaded. A new photo link is saved but stays hidden.'}</p>
      <button class="${photos.on ? 'ghost' : ''}" id="photo-switch">${photos.on ? 'Hide the photos of other sites' : 'Show the photos of other sites'}</button></section>`;
  $('#photo-switch').onclick = e => busy(e.currentTarget, async () => {
    await call('set_site_photos', { p_on: !photos.on }); toast(photos.on ? 'The photos of other sites are hidden.' : 'The photos of other sites are shown.'); system(el);
  });
  const flip = b => busy(b, async () => { await call('set_demo', { p_on: !demo.on }); closeModal(); toast(demo.on ? 'The demo is off.' : 'The demo is on.'); system(el); });
  $('#demo-switch').onclick = e => {
    if (!demo.on) return flip(e.currentTarget);
    const box = modal(`<h2>Turn the demo off?</h2><p>The sample pharmacies disappear from the search, their open orders end, and the shared demo accounts are logged out. Nothing is deleted, and you can turn it on again.</p>
      <button class="danger" id="demo-yes">Turn the demo off</button>`);
    $('#demo-yes', box).onclick = ev => flip(ev.currentTarget);
  };
}

export function account(el) {                                                 // the admin changes his own password
  el.innerHTML = `<div class="page-head"><div><h1>Change your password</h1><p class="sub">Write your current password, then the new one two times.
    After the change, any other device where the admin is logged in has to log in again.</p></div></div>
    <form class="panel form" id="pw-form" style="max-width:460px">
      <label for="old">Current password</label><input id="old" name="old" type="password" autocomplete="current-password" required>
      <label for="new1">New password</label><input id="new1" name="new1" type="password" autocomplete="new-password" minlength="8" required>
      <p class="muted small">At least 8 characters.</p>
      <label for="new2">New password again</label><input id="new2" name="new2" type="password" autocomplete="new-password" minlength="8" required>
      <button type="submit">Save the new password</button>
    </form>`;
  $('#pw-form').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    busy(e.submitter, async () => {
      if (v.new1 !== v.new2) throw new Error('The two new passwords are not the same.');
      await call('change_password', { p_old: v.old, p_new: v.new1 });
      e.target.reset();
      toast('Password saved. Use the new one next time you log in.');
    });
  };
}
