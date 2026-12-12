// Pages for visitors: home, log in, create account, verify phone, forgot password, register a pharmacy.
import { pub, session } from '../api.js';
import { $, esc, toast, busy, values, readImage, phoneOk } from '../ui.js';
import { smsBox, loadSms, makeMap } from './common.js';
import { PLACES } from '../config.js';

const HOME = { patient: '/patient/search', pharmacist: '/pharmacist/requests', admin: '/admin/pharmacies' };

export function home(el) {
  el.innerHTML = `
  <section class="hero">
    <div>
      <h1>Find your medicine in the nearest pharmacy, before you go out.</h1>
      <p>Mawjood shows which nearby pharmacies have a scarce medicine right now, lets you reserve it for 2 hours,
         and tells you when it comes back in stock.</p>
      <div class="row"><a class="btn" href="#/register">Create a patient account</a><a class="btn ghost" href="#/login">Log in</a></div>
    </div>
    <div class="hero-card">
      <h3 style="margin-top:0">How it works</h3>
      <ol><li>Search by trade name or active ingredient.</li><li>See the pharmacies on a list or a map.</li>
      <li>Reserve 1 to 3 packs and wait for the pharmacist.</li><li>Show your pickup code within 2 hours.</li></ol>
    </div>
  </section>
  <section class="grid roles">
    <div class="card"><h3>Patients</h3><p class="muted">Search, reserve, restock alerts and wrong-stock reports.</p></div>
    <div class="card"><h3>Pharmacists</h3><p class="muted">Update the stock (or upload a file), accept reservations and see the local demand.
      <br><a href="#/register-pharmacy">Register your pharmacy</a></p></div>
    <div class="card"><h3>Admin</h3><p class="muted">Verify pharmacies, manage the medicine catalog, reports and the monthly shortage report.</p></div>
  </section>
  <div class="card note small"><strong>Demo accounts</strong> (password <code>Mawjood2026</code>):
    patient 01000000001, pharmacist 01000000002, admin 01000000003.</div>`;
}

function afterLogin(r) {
  session.set({ token: r.token, role: r.role, name: r.name });
  toast(`Welcome, ${r.name}.`);
  location.hash = '#' + HOME[r.role];
}

export function login(el) {
  el.innerHTML = `<h1>Log in</h1><p class="sub">Patients, pharmacists and the admin use the same page.</p>
  <form class="card form" id="f">
    <label>Phone number</label><input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
    <label>Password</label><input name="password" type="password" required>
    <button type="submit">Log in</button>
    <p class="small"><a href="#/forgot">Forgot your password?</a> · <a href="#/register">Create an account</a></p>
  </form>`;
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    busy(e.submitter, async () => {
      try { afterLogin(await pub('login', { p_phone: v.phone.trim(), p_password: v.password })); }
      catch (err) {
        if (err.data?.verify) { location.hash = `#/verify?phone=${encodeURIComponent(v.phone.trim())}`; }
        throw err;
      }
    });
  };
}

export function register(el) {
  el.innerHTML = `<h1>Create a patient account</h1><p class="sub">We send a 6-digit code to your phone to check the number.</p>
  <form class="card form" id="f">
    <label>Full name</label><input name="name" required>
    <label>Phone number</label><input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
    <label>Area</label><select name="area">${Object.keys(PLACES).map(p => `<option>${p.replace(/ \(.*/, '')}</option>`).join('')}</select>
    <label>Password (at least 8 characters)</label><input name="password" type="password" minlength="8" required>
    <button type="submit">Create account</button>
  </form>`;
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    if (!phoneOk(v.phone.trim())) return toast('The phone number must be 11 digits and start with 01.', true);
    busy(e.submitter, async () => {
      await pub('register_patient', { p_name: v.name, p_phone: v.phone.trim(), p_area: v.area, p_password: v.password });
      toast('Account created. Enter the code we sent.');
      location.hash = `#/verify?phone=${encodeURIComponent(v.phone.trim())}`;
    });
  };
}

export function verify(el, params) {
  const phone = params.phone || '';
  el.innerHTML = `<h1>Verify your phone</h1><p class="sub">Enter the 6-digit code sent to ${esc(phone)}. It expires after 5 minutes.</p>
  <div class="grid"><form class="card form" id="f">
    <label>Code</label><input name="code" inputmode="numeric" maxlength="6" required>
    <button type="submit">Verify</button>
    <button type="button" class="ghost" id="resend" style="width:100%;margin-top:8px">Send a new code</button>
  </form>${smsBox(phone)}</div>`;
  loadSms(phone);
  $('#smsrefresh').onclick = () => loadSms(phone);
  $('#resend').onclick = e => busy(e.target, async () => {                     // 1.3
    await pub('resend_code', { p_phone: phone }); toast('A new code was sent.'); loadSms(phone);
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    busy(e.submitter, async () => afterLogin(await pub('verify_phone', { p_phone: phone, p_code: values(e.target).code.trim() })));
  };
}

export function forgot(el) {
  el.innerHTML = `<h1>Reset your password</h1><p class="sub">We send a 6-digit code to your registered phone.</p>
  <div class="grid"><form class="card form" id="f">
    <label>Phone number</label><input name="phone" id="phone" inputmode="numeric" required>
    <button type="button" class="ghost" id="send" style="width:100%;margin-top:12px">Send code</button>
    <label>Code</label><input name="code" inputmode="numeric" maxlength="6">
    <label>New password</label><input name="password" type="password" minlength="8">
    <button type="submit">Save new password</button>
  </form>${smsBox('')}</div>`;
  const phone = () => $('#phone').value.trim();
  loadSms('');
  $('#smsrefresh').onclick = () => loadSms(phone());
  $('#send').onclick = e => busy(e.target, async () => {
    await pub('request_reset', { p_phone: phone() }); toast('If the number is registered, a code was sent.'); loadSms(phone());
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    busy(e.submitter, async () => {
      await pub('reset_password', { p_phone: v.phone.trim(), p_code: v.code.trim(), p_password: v.password });
      toast('Password changed. You can log in now.'); location.hash = '#/login';
    });
  };
}

export function registerPharmacy(el) {
  el.innerHTML = `<h1>Register a pharmacy</h1><p class="sub">The admin checks the license before the pharmacy appears in search.</p>
  <form class="card" id="f"><div class="grid">
    <div><label>Pharmacy name</label><input name="name" required>
      <label>Address</label><input name="address" required>
      <label>Area</label><select name="area">${Object.keys(PLACES).map(p => `<option>${p.replace(/ \(.*/, '')}</option>`).join('')}</select>
      <label>Pharmacy phone</label><input name="pphone" required>
      <label>Working hours</label><input name="hours" placeholder="9 AM - 2 AM" required></div>
    <div><label>Pharmacist name</label><input name="owner" required>
      <label>Your mobile (used to log in)</label><input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
      <label>Password (at least 8 characters)</label><input name="password" type="password" minlength="8" required>
      <label>Copy of the pharmacy license (image)</label><input name="license" type="file" accept="image/*" required></div>
  </div>
  <label>Pin the pharmacy location on the map (click on the map)</label>
  <div id="pinmap" class="map small-map"></div><p class="muted small" id="pin">No location yet.</p>
  <button type="submit">Send registration</button></form>`;
  let pos = null, marker = null;
  const [lat, lng] = PLACES['New Alamein'];
  const map = makeMap('pinmap', lat, lng, 13);
  map.on('click', ev => {                                                     // 4.2
    pos = ev.latlng;
    if (marker) marker.setLatLng(pos); else marker = L.marker(pos).addTo(map);
    $('#pin').textContent = `Location: ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
  });
  $('#f').onsubmit = e => {
    e.preventDefault();
    const v = values(e.target);
    if (!phoneOk(v.phone.trim())) return toast('The mobile number must be 11 digits and start with 01.', true);
    busy(e.submitter, async () => {
      const license = await readImage(e.target.license.files[0], 1200);         // 4.3
      await pub('register_pharmacy', { p_owner_name: v.owner, p_phone: v.phone.trim(), p_password: v.password, p_name: v.name,
        p_address: v.address, p_pharmacy_phone: v.pphone, p_hours: v.hours, p_area: v.area,
        p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_license: license });
      el.innerHTML = `<div class="card"><h1>Registration sent</h1><p>Your pharmacy is waiting for the admin to check the license.
        You can log in now with your mobile number to see the status.</p><a class="btn" href="#/login">Log in</a></div>`;
    });
  };
}
