// Where the search starts: a district, or the patient's current location.
// For the current location we show the street and district (OpenStreetMap Nominatim) and a pin the patient can move.
import { $, esc, toast, modal, closeModal } from './ui.js?v=13';
import { icon } from './icons.js?v=13';
import { makeMap, meIcon } from './pages/common.js?v=13';
import { PLACES, DEFAULT_PLACE } from './config.js?v=13';
import { getLang, translate } from './i18n.js?v=13';

export const loc = { where: DEFAULT_PLACE, lat: PLACES[DEFAULT_PLACE][0], lng: PLACES[DEFAULT_PLACE][1], label: '', accuracy: null };

export const whereName = () => (loc.where === 'me' ? 'your location' : loc.where);

export function whereField() {
  return `<label class="where" for="where" style="margin:0;font-weight:500">${icon('pin', 17)} Near
    <select id="where">${Object.keys(PLACES).map(p => `<option ${p === loc.where ? 'selected' : ''}>${p}</option>`).join('')}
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
  box.innerHTML = `${icon('pin', 16)}<span>You are here:</span> <b class="here-addr" data-noi18n>${esc(loc.label || '…')}</b>
    ${loc.accuracy ? `<span class="muted small">(within ${Math.round(loc.accuracy)} m)</span>` : ''}
    <button type="button" class="linkish" id="here-map">See it on the map</button>`;
  $('#here-map').onclick = () => openMap();
}

function openMap() {
  modal(`<h2 style="margin-top:0">Your location</h2>
    <p class="muted small" style="margin-top:-4px">If the pin is not exactly where you are, drag it to the right place.</p>
    <div id="here-map-box" style="height:340px;border-radius:14px;overflow:hidden"></div>
    <p class="small" id="here-addr2" style="margin:10px 0 0"><b data-noi18n>${esc(loc.label)}</b></p>
    <div class="row" style="margin-top:14px"><button id="here-save">Use this place</button><button class="ghost" id="here-cancel">Cancel</button></div>`);
  const map = makeMap('here-map-box', loc.lat, loc.lng, 17);
  if (loc.accuracy) L.circle([loc.lat, loc.lng], { radius: loc.accuracy, color: '#1B3A8C', weight: 1, fillOpacity: 0.08 }).addTo(map);
  const m = L.marker([loc.lat, loc.lng], { icon: meIcon(), draggable: true }).addTo(map);
  let moved = null;
  m.on('dragend', () => { moved = m.getLatLng(); $('#here-addr2').innerHTML = '<span class="muted">…</span>'; });
  setTimeout(() => map.invalidateSize(), 150);
  $('#here-cancel').onclick = closeModal;
  $('#here-save').onclick = async () => {
    if (moved) { loc.lat = moved.lat; loc.lng = moved.lng; loc.accuracy = null; await lookUp(); }
    closeModal(); paintHere(); loc.onChange?.();
  };
}

// wire the select; onChange runs after the place (or the current location) is known
export function wireWhere(onChange) {
  loc.onChange = onChange;
  paintHere();
  $('#where').onchange = e => {
    loc.where = e.target.value;
    if (loc.where !== 'me') { [loc.lat, loc.lng] = PLACES[loc.where]; paintHere(); onChange(); return; }
    if (!navigator.geolocation) { toast('Your browser can not give the location.', true); return; }
    loc.label = ''; paintHere();
    navigator.geolocation.getCurrentPosition(async p => {
      loc.lat = p.coords.latitude; loc.lng = p.coords.longitude; loc.accuracy = p.coords.accuracy;
      await lookUp(); paintHere(); onChange();
    }, () => {
      toast(`Location is blocked. Using ${DEFAULT_PLACE}.`, true);
      loc.where = DEFAULT_PLACE; e.target.value = DEFAULT_PLACE; [loc.lat, loc.lng] = PLACES[DEFAULT_PLACE]; paintHere();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };
}
