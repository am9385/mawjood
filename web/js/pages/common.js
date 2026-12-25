// Pieces shared by more than one user type.
import { call, pub } from '../api.js?v=44';
import { esc, when, ago, $ } from '../ui.js?v=44';
import { icon } from '../icons.js?v=44';

// in-app notifications = what the Notification Service pushes to the phone
export async function notifications(el) {
  const list = await call('my_notifications');
  el.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p class="sub">Messages the system sent to your phone.</p></div></div>
    ${list.length ? `<div class="table-wrap">${list.map(n => `<div class="msg"><span class="msg-i">${icon('bell', 18)}</span>
      <div style="flex:1;min-width:0"><div class="row"><strong>${esc(n.title)}</strong><span class="spacer"></span>
      <span class="muted small" title="${esc(when(n.at))}">${ago(n.at)}</span></div><div>${esc(n.body)}</div></div></div>`).join('')}</div>`
      : `<div class="empty">${icon('bell', 30)}<strong>No notifications yet</strong>Reservation decisions and restock alerts will show up here.</div>`}`;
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
