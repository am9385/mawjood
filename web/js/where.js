// Where the search starts: a district, or the patient's current location.
// For the current location we show the street and district (OpenStreetMap Nominatim) and a pin the patient can move.
import { $, esc, toast, modal, closeModal } from './ui.js?v=61';
import { icon } from './icons.js?v=61';
import { makeMap, meIcon } from './pages/common.js?v=61';
import { PLACES, CITIES, DEFAULT_PLACE, cityOf } from './config.js?v=61';
import { getLang, translate } from './i18n.js?v=61';
import { call, session } from './api.js?v=61';

export const loc = { where: DEFAULT_PLACE, lat: PLACES[DEFAULT_PLACE][0], lng: PLACES[DEFAULT_PLACE][1], label: '', accuracy: null };

export const whereName = () => (loc.where === 'me' ? 'your location' : loc.where);
// the city the patient searches in (Alexandria or Cairo)
export const myCity = () => cityOf(loc.lat, loc.lng);

// The chosen place is kept for the account: on the server (same account on any device or language)
// and in this browser (so the page opens with it at once).
const KEY = () => `mawjood.where.${session.get()?.name || ''}`;
let loadedFor = null;                                   // the session the saved place was loaded for
function apply(v) {
  if (!v || !v.where || (v.where !== 'me' && !PLACES[v.where])) return false;
  loc.where = v.where;
  if (v.where === 'me' && v.lat != null) { loc.lat = v.lat; loc.lng = v.lng; loc.label = v.label || ''; loc.accuracy = null; loc.labelLang = v.labelLang; }
  else if (v.where !== 'me') [loc.lat, loc.lng] = PLACES[v.where];
  return true;
}
function persist() {
  const v = { where: loc.where, lat: loc.lat, lng: loc.lng, label: loc.where === 'me' ? loc.label : '', labelLang: getLang() };
  try { localStorage.setItem(KEY(), JSON.stringify(v)); } catch { /* private mode */ }
  if (session.get()?.role === 'patient') call('save_location', { p_where: v.where, p_lat: v.lat, p_lng: v.lng, p_label: v.label }).catch(() => {});
}
async function loadSaved(repaint) {
  const tok = session.get()?.token || '';
  if (loadedFor === tok) return;
  loadedFor = tok;
  loc.where = DEFAULT_PLACE; [loc.lat, loc.lng] = PLACES[DEFAULT_PLACE]; loc.label = ''; loc.accuracy = null;
  try { if (apply(JSON.parse(localStorage.getItem(KEY()) || 'null'))) repaint(); } catch { /* nothing saved */ }
  if (session.get()?.role !== 'patient') return;
  const before = JSON.stringify([loc.where, loc.lat, loc.lng, loc.label]);
  try {
    const v = await call('my_location');
    if (v.where && apply({ ...v, labelLang: v.where === loc.where && loc.labelLang ? loc.labelLang : undefined })) {
      try { localStorage.setItem(KEY(), JSON.stringify({ ...v, labelLang: loc.labelLang })); } catch { /* private mode */ }
    }
  } catch { /* offline: keep what this browser has */ }
  // the address was written in the other language: write it again in this one
  if (loc.where === 'me' && loc.label && loc.labelLang !== getLang()) { await lookUp(); loc.labelLang = getLang(); persist(); }
  if (JSON.stringify([loc.where, loc.lat, loc.lng, loc.label]) !== before) repaint();
}

export function whereField() {
  return `<label class="where" for="where" style="margin:0;font-weight:500">${icon('pin', 17)} Near
    <select id="where">${Object.entries(CITIES).map(([c, ps]) => `<optgroup label="${c}">${Object.keys(ps).map(p =>
        `<option value="${p}" ${p === loc.where ? 'selected' : ''}>${p}</option>`).join('')}</optgroup>`).join('')}
      <option value="me" ${loc.where === 'me' ? 'selected' : ''}>My current location</option></select></label>`;
}
export const whereLineBox = () => '<div id="hereline" class="hereline" hidden></div>';

// nearest district, used when the street can not be found
function nearestPlace(lat, lng) {
  let best = DEFAULT_PLACE, d = 1e9;
  for (const [p, [a, b]] of Object.entries(PLACES)) { const x = (a - lat) ** 2 + (b - lng) ** 2; if (x < d) { d = x; best = p; } }
  return best;
}

async function lookUp() {
  const lang = getLang() === 'ar' ? 'ar' : 'en';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=${lang}&lat=${loc.lat}&lon=${loc.lng}`);
    const j = await r.json(); const a = j.address || {};
    const street = [a.house_number, a.road || a.pedestrian || a.footway].filter(Boolean).join(' ');
    const near = nearestPlace(loc.lat, loc.lng);
    const area = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.residential || (lang === 'ar' ? translate(near) ?? near : near);
    loc.label = [street, area].filter(Boolean).join(', ') || j.display_name?.split(',').slice(0, 2).join(',') || '';
  } catch { loc.label = ''; }
  if (!loc.label) { const p = nearestPlace(loc.lat, loc.lng); loc.label = getLang() === 'ar' ? `قريب من ${translate(p) ?? p}` : `near ${p}`; }
}

export function paintHere() {
  const box = $('#hereline');
  if (!box) return;
  if (loc.where !== 'me') { box.hidden = true; return; }
  box.hidden = false;
  if (!loc.label) { box.innerHTML = `${icon('pin', 16)}<span>Finding your location…</span>`; return; }
  box.innerHTML = `${icon('pin', 16)}<span>You are here:</span> <bdi class="here-addr" data-noi18n>${esc(loc.label)}</bdi>
    ${loc.accuracy ? `<span class="muted small">(within ${Math.round(loc.accuracy)} m)</span>` : ''}
    <button type="button" class="linkish" id="here-map">See it on the map</button>`;
  $('#here-map').onclick = () => openMap();
}

function openMap() {
  modal(`<h2 style="margin-top:0">Your location</h2>
    <p class="muted small" style="margin-top:-4px">If the pin is not exactly where you are, drag it to the right place.</p>
    <div id="here-map-box" style="height:340px;border-radius:14px;overflow:hidden"></div>
    <p class="small" id="here-addr2" style="margin:10px 0 0"><bdi data-noi18n>${esc(loc.label)}</bdi></p>
    <div class="row" style="margin-top:14px"><button id="here-save">Use this place</button><button class="ghost" id="here-cancel">Cancel</button></div>`);
  const map = makeMap('here-map-box', loc.lat, loc.lng, 17);
  if (loc.accuracy) L.circle([loc.lat, loc.lng], { radius: loc.accuracy, color: '#1B3A8C', weight: 1, fillOpacity: 0.08 }).addTo(map);
  const m = L.marker([loc.lat, loc.lng], { icon: meIcon(), draggable: true }).addTo(map);
  let moved = null;
  m.on('dragend', () => { moved = m.getLatLng(); $('#here-addr2').innerHTML = '<span class="muted">…</span>'; });
  setTimeout(() => map.invalidateSize(), 150);
  $('#here-cancel').onclick = closeModal;
  $('#here-save').onclick = async () => {
    if (moved) { loc.lat = moved.lat; loc.lng = moved.lng; loc.accuracy = null; await lookUp(); persist(); }
    closeModal(); paintHere(); loc.onChange?.();
  };
}

// wire the select; onChange runs after the place (or the current location) is known
export function wireWhere(onChange) {
  loc.onChange = onChange;
  paintHere();
  if (loadedFor !== (session.get()?.token || '')) loadSaved(() => { const sel = $('#where'); if (sel) sel.value = loc.where; paintHere(); onChange(); });
  $('#where').onchange = e => {
    loc.where = e.target.value;
    if (loc.where !== 'me') { [loc.lat, loc.lng] = PLACES[loc.where]; paintHere(); persist(); onChange(); return; }
    if (!navigator.geolocation) { toast('Your browser can not give the location.', true); return; }
    loc.label = ''; paintHere();
    navigator.geolocation.getCurrentPosition(async p => {
      loc.lat = p.coords.latitude; loc.lng = p.coords.longitude; loc.accuracy = p.coords.accuracy;
      await lookUp(); loc.labelLang = getLang(); paintHere(); persist(); onChange();
    }, () => {
      toast(`Location is blocked. Using ${DEFAULT_PLACE}.`, true);
      loc.where = DEFAULT_PLACE; e.target.value = DEFAULT_PLACE; [loc.lat, loc.lng] = PLACES[DEFAULT_PLACE]; paintHere();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };
}
