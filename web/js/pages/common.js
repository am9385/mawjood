// Pieces shared by more than one user type.
import { call, pub } from '../api.js';
import { esc, when, $ } from '../ui.js';

// in-app notifications = what the Notification Service pushes to the phone
export async function notifications(el) {
  const list = await call('my_notifications');
  el.innerHTML = `<h1>Notifications</h1><p class="sub">Messages that the system pushed to you.</p>
    ${list.length ? list.map(n => `<div class="card"><div class="row"><strong>${esc(n.title)}</strong><span class="spacer"></span>
      <span class="muted small">${when(n.at)}</span></div><div>${esc(n.body)}</div></div>`).join('')
      : '<div class="card empty">No notifications yet.</div>'}`;
}

// the SMS Gateway is simulated in this demo: this box shows the last SMS sent to a phone
export function smsBox(phone) {
  return `<div class="card info" id="smsbox"><strong>Demo SMS inbox</strong>
    <div class="muted small">The real app sends this by SMS. In the demo the message is shown here.</div>
    <div id="smslist" class="small">Loading...</div><button type="button" class="ghost small" id="smsrefresh" style="margin-top:8px">Refresh</button></div>`;
}
export async function loadSms(phone) {
  const box = $('#smslist');
  if (!box) return;
  if (!phone) { box.textContent = 'Write the phone number first.'; return; }
  const msgs = await pub('demo_sms_inbox', { p_phone: phone });
  box.innerHTML = msgs.length ? msgs.map(m => `<div class="sms">${esc(m.body)}<div class="muted">${when(m.at)}</div></div>`).join('') : 'No SMS yet.';
}

// small Leaflet map helper
export function makeMap(id, lat, lng, zoom = 13) {
  const map = L.map(id).setView([lat, lng], zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}
