// Pages for visitors: home, log in, create account, the code from the email, forgot password, register a pharmacy.
import { pub, call, session, account, mailReady, NO_MAIL } from '../api.js?v=49';
import { $, esc, when, toast, busy, values, readImage, phoneOk, filePick } from '../ui.js?v=49';
import { icon } from '../icons.js?v=49';
import { makeMap } from './common.js?v=49';
import { PLACES, CITIES, DEFAULT_PLACE } from '../config.js?v=49';

const HOME = { patient: '/patient/search', pharmacist: '/pharmacist/requests', admin: '/admin/pharmacies' };
const PENDING = 'mawjood.pendingQuery';
const keep = q => { try { sessionStorage.setItem(PENDING, q); } catch { /* private mode */ } };
const takePending = () => { try { const q = sessionStorage.getItem(PENDING); sessionStorage.removeItem(PENDING); return q; } catch { return null; } };

// the districts drawn as stops of one tram line (schematic, east to west, 3 rows)
function tramLine() {
  const names = Object.keys(CITIES.Alexandria);
  const perRow = 7, W = 580, x0 = 52, gap = (W - 2 * x0) / (perRow - 1), rowH = 92, y0 = 30;
  const pts = names.map((n, i) => {
    const r = Math.floor(i / perRow), c = i % perRow;
    const x = r % 2 === 0 ? W - x0 - c * gap : x0 + c * gap;
    return { n, x, y: y0 + r * rowH };
  });
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (a.y === b.y) d += ` L${b.x},${b.y}`;
    else { const side = a.x > W / 2 ? 1 : -1; const cx = a.x + side * 46; d += ` C${cx},${a.y} ${cx},${b.y} ${b.x},${b.y}`; }
  }
  const H = y0 + 2 * rowH + 34;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the ${names.length} Alexandria districts that Mawjood covers">
    <path d="${d}" fill="none" stroke="#F4C430" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${pts.map((p, i) => `<g class="stop ${i === 0 || i === pts.length - 1 ? 'hit' : ''}">
      <circle cx="${p.x}" cy="${p.y}" r="${i === 0 || i === pts.length - 1 ? 8 : 6}" fill="#1B3A8C" stroke="#fff" stroke-width="3"/>
      <text x="${p.x}" y="${p.y + 26}" text-anchor="middle">${esc(p.n)}</text></g>`).join('')}
  </svg>`;
}

export function home(el) {
  el.innerHTML = `
  <section class="hero">
    <div>
      <h1>Which pharmacy near you has your medicine right now?</h1>
      <p class="lead">Search once and see every pharmacy in Alexandria or Cairo that has it. Not in your city? We look in the nearest cities and ship it to you.
        Order a pack or single strips and get a code at once: pick it up, or get it delivered.</p>
      <form class="hero-search" id="hs" role="search">
        <input id="hq" placeholder="Medicine name, e.g. Concor or كونكور" aria-label="Medicine name" autocomplete="off" required>
        <button type="submit">${icon('search', 18)} Search</button>
      </form>
      <div class="hero-links"><a href="#/register">Create a patient account</a><a href="#/register-pharmacy">Register your pharmacy</a></div>
    </div>
    <div class="line-card">
      <h3>${Object.keys(PLACES).length} districts in 2 cities, one search</h3>
      <p>Mawjood searches the pharmacies of your city and shows the nearest first, then the nearest cities around it.</p>
      ${tramLine()}
      <div class="line-legend"><span><i class="dot" style="background:#F4C430"></i>Alexandria, east to west along the coast</span></div>
      <div class="city-chips"><b>Cairo</b>${Object.keys(CITIES.Cairo).map(p => `<span>${esc(p)}</span>`).join('')}</div>
    </div>
  </section>

  <ol class="steps" aria-label="How it works">
    <li><span class="n">1</span><b>Search</b><span>By trade name or active ingredient, in English or Arabic.</span></li>
    <li><span class="n">2</span><b>Compare</b><span>See the pharmacies that have it on a list or on the map, nearest first.</span></li>
    <li><span class="n">3</span><b>Order</b><span>Type how many packs or strips. The order is confirmed at once with a 4-digit code.</span></li>
    <li><span class="n">4</span><b>Pick up or delivery</b><span>Show the code at the pharmacy within 2 hours, or give it to the delivery person.</span></li>
  </ol>

  <section class="audience">
    <div>${icon('user', 26)}<h3>Patients</h3><p>Search, reserve, get a message when a missing medicine comes back, and report wrong stock.</p>
      <a href="#/register">Create an account</a></div>
    <div>${icon('store', 26)}<h3>Pharmacies</h3><p>Keep your stock up to date, upload it from Excel, handle pickup and delivery orders and see what people near you can not find.</p>
      <a href="#/register-pharmacy">Register your pharmacy</a></div>
    <div>${icon('shield', 26)}<h3>Admin</h3><p>Checks every pharmacy license, keeps the medicine list, reviews reports and reads the monthly shortage report.</p></div>
  </section>

  <div class="demo">${icon('user', 18)}<span><b style="color:var(--ink)">Try the demo.</b> Password <code>Mawjood2026</code> for
    patient <code>01000000001</code> and pharmacist <code>01000000002</code>.</span></div>`;
  $('#hs').onsubmit = e => {
    e.preventDefault();
    keep($('#hq').value.trim());
    toast('Log in as a patient to see the results.');
    location.hash = '#/login';
  };
}

function afterLogin(r) {
  session.set({ token: r.token, role: r.role, name: r.name, needs_email: !!r.needs_email });
  toast(`Welcome, ${r.name}.`);
  if (r.needs_email) { location.hash = '#/email'; return; }                   // an old account adds its email first
  const q = takePending();
  location.hash = '#' + HOME[r.role] + (r.role === 'patient' && q ? `?q=${encodeURIComponent(q)}` : '');
}

const areaOptions = sel => Object.entries(CITIES).map(([c, ps]) => `<optgroup label="${c}">${Object.keys(ps).map(p => `<option value="${p}" ${p === sel ? 'selected' : ''}>${p}</option>`).join('')}</optgroup>`).join('');

function loginForm(el, admin) {
  el.innerHTML = `<div class="auth${admin ? ' admin-auth' : ''}">
    <div class="side">${admin
      ? `<span class="admin-mark">${icon('lock', 26)}</span><h1>Mawjood admin</h1><p class="sub">This page is only for the Mawjood admin.
      From here you approve new pharmacies, keep the medicine list right and answer reports.</p>`
      : `<h1>Log in to Mawjood</h1><p class="sub">Patients and pharmacists use the same page.
      Each one goes to their own pages after logging in.</p>`}</div>
    <form class="panel form" id="f">
      <label for="ph">Phone number</label><input id="ph" name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" autocomplete="tel" required>
      <label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required>
      <button type="submit">${admin ? 'Log in as admin' : 'Log in'}</button>
      ${admin ? '<div class="auth-links"><a href="#/">Back to Mawjood</a></div>'
              : '<div class="auth-links"><a href="#/forgot">Forgot your password?</a><a href="#/register">Create an account</a></div>'}
    </form></div>`;
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    busy(e.submitter, async () => {
      let r;
      try { r = await pub('login', { p_phone: v.phone.trim(), p_password: v.password }); }
      catch (err) {
        if (err.data?.verify && !admin) { location.hash = `#/verify?phone=${encodeURIComponent(v.phone.trim())}`; }
        throw err;
      }
      if ((r.role === 'admin') !== admin) {                     // the admin has his own link, the others use the normal page
        try { await pub('logout', { p_token: r.token }); } catch { /* the session ends by itself */ }
        throw new Error(admin ? 'This page is only for the admin. Patients and pharmacists log in from the normal page.'
                              : 'Admin accounts log in from the admin page.');
      }
      afterLogin(r);
    });
  };
}

export const login = el => loginForm(el, false);
export const adminLogin = el => loginForm(el, true);

// The server has no mail key yet: say it at the top of the form, before the user fills it.
async function mailNotice(form) {
  if (await mailReady() || !document.body.contains(form)) return true;
  form.insertAdjacentHTML('afterbegin', `<div class="note" role="status">${icon('warn', 17)} <span>${NO_MAIL}</span></div>`);
  form.querySelectorAll('button[type=submit], [data-mail]').forEach(b => { b.disabled = true; });
  return false;
}
let sentTo = '';                                                              // the address of this visit, so a typing mistake is easy to see
const codeInput = (required = '') => `<label for="cd">Code from the email</label><input id="cd" name="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code"
        class="code-input" ${required}>`;
const spamHint = '<p class="hint">Not there after a minute? Look in the spam folder too.</p>';

export function register(el) {
  el.innerHTML = `<div class="auth">
    <div class="side"><h1>Create a patient account</h1><p class="sub">We send a 6-digit code to your email to open the account.
      Your district is where the search starts; you can change it at any time.</p></div>
    <form class="panel form" id="f">
      <label for="nm">Full name</label><input id="nm" name="name" autocomplete="name" required>
      <label for="ph">Phone number</label><input id="ph" name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" autocomplete="tel" required>
      <label for="em">Email</label><input id="em" name="email" type="email" maxlength="120" placeholder="name@example.com" autocomplete="email" required>
      <div class="hint">For the code now, and if you forget your password.</div>
      <label for="ar">Your district</label><select id="ar" name="area">${areaOptions(DEFAULT_PLACE)}</select>
      <label for="pw">Password</label><input id="pw" name="password" type="password" minlength="8" autocomplete="new-password" required>
      <div class="hint">At least 8 characters.</div>
      <button type="submit">Create account</button>
      <div class="auth-links"><span class="muted">Already have an account?</span><a href="#/login">Log in</a></div>
    </form></div>`;
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    if (!phoneOk(v.phone.trim())) return toast('The phone number must be 11 digits and start with 01.', true);
    busy(e.submitter, async () => {
      await account('register_patient', { p_name: v.name, p_phone: v.phone.trim(), p_area: v.area, p_password: v.password, p_email: v.email.trim() });
      sentTo = v.email.trim();
      toast('Account created. Enter the code we sent.');
      location.hash = `#/verify?phone=${encodeURIComponent(v.phone.trim())}`;
    });
  };
  mailNotice($('#f'));
}

export function verify(el, params) {
  const phone = params.phone || '';
  el.innerHTML = `<div class="auth">
    <div class="side"><h1>Check your email</h1><p class="sub">We sent a 6-digit code to the email of this account. It works for 5 minutes.</p>
      ${sentTo ? `<p><b data-noi18n dir="ltr">${esc(sentTo)}</b></p>` : ''}${spamHint}</div>
    <form class="panel form" id="f">
      ${codeInput('required')}
      <button type="submit">Verify</button>
      <button type="button" class="ghost" id="resend" style="width:100%;margin-top:10px">Send a new code</button>
      <div class="auth-links"><span class="muted">Wrong email?</span><a href="#/register${params.pharmacy ? '-pharmacy' : ''}">Register again with the same phone</a></div>
    </form></div>`;
  $('#resend').onclick = e => busy(e.target, async () => {                     // 1.3
    await account('resend_code', { p_phone: phone }); toast('A new code was sent to your email.');
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => afterLogin(await pub('verify_account', { p_phone: phone, p_code: values(e.target).code.trim() })));
  };
}

export function forgot(el) {
  el.innerHTML = `<div class="auth">
    <div class="side"><h1>Reset your password</h1><p class="sub">We send a 6-digit code to the email of your account.
      Then you choose a new password.</p>${spamHint}</div>
    <form class="panel form" id="f">
      <label for="phone">Phone number</label><input name="phone" id="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
      <button type="button" class="ghost" id="send" data-mail style="width:100%;margin-top:12px">Send the code</button>
      <div id="step2" hidden>
        ${codeInput()}
        <label for="pw">New password</label><input id="pw" name="password" type="password" minlength="8" autocomplete="new-password">
        <div class="hint">At least 8 characters.</div>
        <button type="submit">Save new password</button>
      </div>
    </form></div>`;
  mailNotice($('#f'));
  const phone = () => $('#phone').value.trim();
  $('#send').onclick = e => busy(e.target, async () => {
    if (!phoneOk(phone())) throw new Error('The phone number must be 11 digits and start with 01.');
    await account('request_reset', { p_phone: phone() });
    toast('If this number has an account with an email, the code was sent to it.');
    $('#step2').hidden = false; $('#send').textContent = 'Send a new code';
    $('#cd').focus();
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    busy(e.submitter, async () => {
      await pub('reset_password', { p_phone: v.phone.trim(), p_code: v.code.trim(), p_password: v.password });
      toast('Password saved. You can log in now.'); location.hash = '#/login';
    });
  };
}

// An account without an email (made before the email codes) adds one after login. Without it a forgotten password can not be reset.
export const LATER = 'mawjood.emailLater';
export async function addEmail(el) {
  const s = session.get();
  if (!s) { location.hash = '#/login'; return; }
  const go = () => { location.hash = '#' + HOME[s.role]; };
  if (!s.needs_email) return go();
  el.innerHTML = `<div class="auth">
    <div class="side"><h1>Add your email</h1><p class="sub">Mawjood now sends its codes by email. With a confirmed email, only you can reset the password of this account.</p>${spamHint}</div>
    <form class="panel form" id="f">
      <label for="em">Email</label><input id="em" name="email" type="email" maxlength="120" placeholder="name@example.com" autocomplete="email" required>
      <button type="button" class="ghost" id="send" data-mail style="width:100%;margin-top:12px">Send the code</button>
      <div id="step2" hidden>${codeInput()}<button type="submit">Confirm email</button></div>
    </form></div>`;
  $('#send').onclick = e => busy(e.target, async () => {
    if (!$('#em').reportValidity()) return;
    await account('start_email', { p_token: s.token, p_email: $('#em').value.trim() });
    toast('We sent a code to this email.');
    $('#step2').hidden = false; $('#send').textContent = 'Send a new code'; $('#cd').focus();
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    if ($('#step2').hidden) return $('#send').click();
    busy(e.submitter, async () => {
      await call('confirm_email', { p_code: $('#cd').value.trim() });
      session.set({ ...s, needs_email: false }); toast('Your email is confirmed.'); go();
    });
  };
  if (!await mailNotice($('#f'))) {                                            // no mail on this server: do not lock the user out
    $('#f').insertAdjacentHTML('beforeend', '<button type="button" id="later" style="margin-top:14px">Continue without email for now</button>');
    $('#later').onclick = () => { try { sessionStorage.setItem(LATER, '1'); } catch { /* private mode */ } go(); };
  }
}

// The demo phone: shows the messages of the shared demo numbers only.
export function phone(el, params) {
  el.innerHTML = `<div class="phone-wrap"><div class="phone">
    <div class="phone-top"><span>Messages</span><b id="pn">${esc(params.n || '')}</b></div>
    <form class="phone-num" id="pf"><input name="n" inputmode="numeric" placeholder="Phone number, 01xxxxxxxxx" value="${esc(params.n || '')}" aria-label="Phone number">
      <button type="submit" class="small">Open</button></form>
    <div id="msgs" class="msgs"></div>
    <button type="button" class="ghost small" id="rf" style="margin:10px auto 0;display:flex">${icon('refresh', 15)} Check for new messages</button>
  </div><p class="hint" style="text-align:center;max-width:360px;margin:14px auto 0">Only for the shared demo numbers. Real accounts get their codes by email.</p></div>`;
  const load = async () => {
    const n = $('#pf').n.value.trim();
    $('#pn').textContent = n;
    if (!phoneOk(n)) { $('#msgs').innerHTML = '<p class="muted small" style="text-align:center">Write a phone number to read its messages.</p>'; return; }
    const msgs = await pub('demo_sms_inbox', { p_phone: n });
    $('#msgs').innerHTML = msgs.length ? msgs.slice().reverse().map(m => `<div class="bubble">${esc(m.body)}<span>${when(m.at)}</span></div>`).join('')
      : '<p class="muted small" style="text-align:center">No messages for this number yet.</p>';
    $('#msgs').scrollTop = 1e6;
  };
  $('#pf').onsubmit = e => { e.preventDefault(); load(); };
  $('#rf').onclick = load;
  load();
}

export function registerPharmacy(el) {
  el.innerHTML = `<div class="page-head"><div><h1>Register your pharmacy</h1>
    <p class="sub">We send a code to your email, then the admin checks the license. After that, your pharmacy appears in the search of your city.</p></div></div>
  <form class="panel" id="f"><div class="grid">
    <div><h3>The pharmacy</h3>
      <label for="n">Pharmacy name</label><input id="n" name="name" required>
      <label for="a">Address</label><input id="a" name="address" placeholder="Street, district" required>
      <label for="ar">District</label><select id="ar" name="area">${areaOptions(DEFAULT_PLACE)}</select>
      <label for="pp">Pharmacy phone</label><input id="pp" name="pphone" inputmode="tel" required>
      <label for="h">Working hours</label><input id="h" name="hours" placeholder="9 AM - 2 AM" required></div>
    <div><h3>The pharmacist</h3>
      <label for="o">Your name</label><input id="o" name="owner" required>
      <label for="ph">Your mobile (used to log in)</label><input id="ph" name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
      <label for="em">Email</label><input id="em" name="email" type="email" maxlength="120" placeholder="name@example.com" autocomplete="email" required>
      <div class="hint">For the code now, and if you forget your password.</div>
      <label for="pw">Password</label><input id="pw" name="password" type="password" minlength="8" autocomplete="new-password" required>
      <div class="hint">At least 8 characters.</div>
      <label for="lc">Copy of the pharmacy license (image)</label>${filePick({ id: 'lc', name: 'license', label: 'Choose the license photo', required: true })}</div>
  </div>
  <label>Pin the pharmacy on the map</label>
  <div id="pinmap" class="map small-map"></div><p class="hint" id="pin">Click on the map where the pharmacy is. Choosing the district moves the map there.</p>
  <button type="submit" style="margin-top:14px">Send registration</button></form>`;
  let pos = null, marker = null;
  const [lat, lng] = PLACES[DEFAULT_PLACE];
  const map = makeMap('pinmap', lat, lng, 14);
  $('#ar').onchange = e => map.setView(PLACES[e.target.value], 15);
  map.on('click', ev => {                                                     // 4.2
    pos = ev.latlng;
    if (marker) marker.setLatLng(pos); else marker = L.marker(pos).addTo(map);
    $('#pin').textContent = `Location saved: ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    if (!phoneOk(v.phone.trim())) return toast('The mobile number must be 11 digits and start with 01.', true);
    busy(e.submitter, async () => {
      const license = await readImage(e.target.license.files[0], 1200);         // 4.3
      await account('register_pharmacy', { p_email: v.email.trim(), p_owner_name: v.owner, p_phone: v.phone.trim(), p_password: v.password, p_name: v.name,
        p_address: v.address, p_pharmacy_phone: v.pphone, p_hours: v.hours, p_area: v.area,
        p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_license: license });
      sentTo = v.email.trim();
      toast('One more step: enter the code we sent. Then the admin checks the license.');
      location.hash = `#/verify?phone=${encodeURIComponent(v.phone.trim())}&pharmacy=1`;
    });
  };
  mailNotice($('#f'));
}
