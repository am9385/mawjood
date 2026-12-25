// Pieces shared by more than one user type.
import { call, pub } from '../api.js?v=63';
import { esc, when, ago, $, $$, filePick } from '../ui.js?v=63';
import { pushCard } from '../push.js?v=63';
import { icon } from '../icons.js?v=63';
import { PLACES, CITIES, DEFAULT_PLACE } from '../config.js?v=63';

// in-app notifications = what the Notification Service pushes to the phone
export async function notifications(el) {
  const list = await call('my_notifications');
  el.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="sub">Messages about your orders and your pharmacy.</p></div></div><div id="push"></div>
    ${list.length ? `<div class="table-wrap">${list.map(n => `<div class="msg"><span class="msg-i">${icon('bell', 18)}</span>
      <div style="flex:1;min-width:0"><div class="row"><strong>${esc(n.title)}</strong><span class="spacer"></span>
      <span class="muted small" title="${esc(when(n.at))}">${ago(n.at)}</span></div><div>${esc(n.body)}</div></div></div>`).join('')}</div>`
      : `<div class="empty">${icon('bell', 30)}<strong>No notifications yet</strong>Reservation decisions and restock alerts will show up here.</div>`}`;
  pushCard($('#push'), 'You hear about a new order at once, also when the site is closed.');
}

export const areaOptions = sel => Object.entries(CITIES).map(([c, ps]) => `<optgroup label="${c}">${Object.keys(ps).map(p => `<option value="${p}" ${p === sel ? 'selected' : ''}>${p}</option>`).join('')}</optgroup>`).join('');

// Opening times: from, to and the days off. Used in the registration and on the page "My pharmacy".
const DAYS = [[6, 'Saturday'], [0, 'Sunday'], [1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday']];
export function hoursField(p = {}) {
  const all = !!p.opens && p.opens === p.closes, off = p.closed_days || [];
  return `<fieldset class="hours"><legend>Opening times</legend>
    <label class="check"><input type="checkbox" name="all_day" ${all ? 'checked' : ''}> <span>Open 24 hours</span></label>
    <div class="times" ${all ? 'hidden' : ''}><label><span>From</span><input type="time" name="opens" value="${esc(all ? '' : (p.opens || '').slice(0, 5))}"></label>
      <label><span>To</span><input type="time" name="closes" value="${esc(all ? '' : (p.closes || '').slice(0, 5))}"></label></div>
    <div class="hint">A time after midnight is fine, for example 9:00 AM to 2:00 AM.</div>
    <div class="hint" style="margin-top:10px">Days off (press the days when the pharmacy is closed)</div>
    <div class="days">${DAYS.map(([d, n]) => `<label><input type="checkbox" name="closed" value="${d}" ${off.includes(d) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>`;
}
export function wireHours(form) { form.all_day.onchange = () => { $('.times', form).hidden = form.all_day.checked; }; }
export function readHours(form) {
  const all = form.all_day.checked;
  return { p_opens: all ? '00:00' : form.opens.value, p_closes: all ? '00:00' : form.closes.value, p_closed_days: $$('[name=closed]:checked', form).map(i => Number(i.value)) };
}

// The fields of a pharmacy with its map pin and the license photo. pinMap gives a function that returns the chosen place.
export const pharmacyFields = (p = {}) => `<label for="n">Pharmacy name</label><input id="n" name="name" value="${esc(p.name || '')}" required>
      <label for="a">Address</label><input id="a" name="address" placeholder="Street, district" value="${esc(p.address || '')}" required>
      <label for="ar">District</label><select id="ar" name="area">${areaOptions(p.area || DEFAULT_PLACE)}</select>
      <label for="pp">Pharmacy phone</label><input id="pp" name="pphone" inputmode="tel" value="${esc(p.phone || '')}" required>
      ${hoursField(p)}`;
export const licenseField = (required, hint = '') => `<label for="lc">Copy of the pharmacy license (image)</label>${filePick({ id: 'lc', name: 'license', label: 'Choose the license photo', required })}${hint}`;
export const pinField = `<label>Pin the pharmacy on the map</label>
  <div id="pinmap" class="map small-map"></div><p class="hint" id="pin">Click on the map where the pharmacy is. Choosing the district moves the map there.</p>`;
export function pinMap(p = {}) {
  let pos = p.lat != null ? { lat: p.lat, lng: p.lng } : null, marker = null;
  const [lat, lng] = pos ? [pos.lat, pos.lng] : PLACES[DEFAULT_PLACE];
  const map = makeMap('pinmap', lat, lng, pos ? 16 : 14);
  if (pos) marker = L.marker(pos).addTo(map);
  $('#ar').onchange = e => map.setView(PLACES[e.target.value], 15);
  map.on('click', ev => {                                                     // 4.2
    pos = ev.latlng;
    if (marker) marker.setLatLng(pos); else marker = L.marker(pos).addTo(map);
    $('#pin').textContent = `Location saved: ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`;
  });
  return () => pos;
}

// small Leaflet map helper
export function makeMap(id, lat, lng, zoom = 13) {
  const map = L.map(id, { scrollWheelZoom: false }).setView([lat, lng], zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

// map pins: blue drop with the status color in the middle
export function pinIcon(status = 'available', big = false) {
  const c = { available: '#11774A', low: '#A15C00', out: '#B3362A' }[status] || '#1B3A8C';
  const s = big ? 40 : 32;
  return L.divIcon({ className: '', iconSize: [s, s], iconAnchor: [s / 2, s], popupAnchor: [0, -s + 4],
    html: `<svg width="${s}" height="${s}" viewBox="0 0 32 32"><path d="M16 31s-11-9.6-11-18a11 11 0 0 1 22 0c0 8.4-11 18-11 18z" fill="#1B3A8C" stroke="#fff" stroke-width="2"/><circle cx="16" cy="13" r="5" fill="${c}" stroke="#fff" stroke-width="2"/></svg>` });
}
export function meIcon() {
  return L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11],
    html: '<span style="display:block;width:22px;height:22px;border-radius:50%;background:#F4C430;border:4px solid #1B3A8C;box-shadow:0 0 0 6px rgba(27,58,140,.18)"></span>' });
}
