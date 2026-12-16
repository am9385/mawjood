// A 3D medicine pack drawn with CSS: the user drags it to see every side.
// It is a Mawjood design for the medicine (name, strength, form), not the maker's real box.
import { esc } from './ui.js?v=8';

// one color per category, so packs of the same kind look related
const TONE = {
  'Pain and fever': '#C2410C', 'Antibiotics': '#0F766E', 'Fungal, viral and worm infections': '#4D7C0F', 'Diabetes': '#1D4ED8',
  'Heart and blood pressure': '#B91C1C', 'Blood thinners and circulation': '#9F1239', 'Cholesterol': '#A16207',
  'Stomach and digestion': '#047857', 'Allergy': '#7C3AED', 'Chest, cough and cold': '#0369A1', 'Thyroid': '#BE185D',
  'Nerves and epilepsy': '#4338CA', 'Mental health': '#6D28D9', 'Vitamins and supplements': '#CA8A04', 'Skin': '#C2410C',
  'Eye and ear': '#0E7490', "Women's health": '#DB2777', 'Urology and men': '#1E40AF', 'Bones and joints': '#57534E',
};
const tone = m => TONE[m.category] || '#1B3A8C';

// size of the pack (width, height, depth in px at scale 1) by its form
function shape(form) {
  const f = (form || '').toLowerCase();
  if (/syrup|suspension|solution/.test(f)) return { w: 70, h: 150, d: 70, kind: 'bottle' };
  if (/drops|eye|ear|nasal/.test(f)) return { w: 54, h: 120, d: 54, kind: 'bottle' };
  if (/cream|ointment|gel/.test(f)) return { w: 150, h: 60, d: 34, kind: 'tube' };
  if (/inhaler|nebuliser/.test(f)) return { w: 80, h: 130, d: 46, kind: 'box' };
  if (/pen|syringe/.test(f)) return { w: 160, h: 50, d: 34, kind: 'box' };
  if (/vial|ampoule/.test(f)) return { w: 110, h: 90, d: 60, kind: 'box' };
  return { w: 150, h: 96, d: 40, kind: 'box' };              // tablets, capsules, sachets, effervescent
}

function faces(m, s) {
  const c = tone(m), name = esc(m.trade_name), str = esc(m.strength), form = esc(m.form);
  const rx = m.rx_only ? '<span class="pk-rx">Rx</span>' : '';
  const small = s.w < 90;
  return {
    front: `<div class="pk-band" style="background:${c}"></div><div class="pk-body">
      <b class="pk-name" style="font-size:${small ? 13 : 19}px">${name}</b><span class="pk-str">${str}</span>
      <span class="pk-form">${form}</span>${rx}</div><span class="pk-brand">Mawjood</span>`,
    back: `<div class="pk-body pk-back"><span class="pk-ar" lang="ar">${esc(m.name_ar || '')}</span>
      <span>${esc(m.active_ingredient)}</span><span class="pk-note">Keep out of reach of children.</span></div>
      <div class="pk-band" style="background:${c}"></div>`,
    left: `<div class="pk-side" style="background:${c}"><span>${name}</span></div>`,
    right: `<div class="pk-side pk-side-light"><span>${str}</span></div>`,
    top: `<div class="pk-cap" style="background:${s.kind === 'bottle' ? '#E5E7EB' : c}"></div>`,
    bottom: `<div class="pk-cap" style="background:#E5E7EB"></div>`,
  };
}

// the 3D object. scale shrinks it for small places.
export function pack3d(m, scale = 1) {
  const s = shape(m.form);
  const w = s.w * scale, h = s.h * scale, d = s.d * scale;
  const f = faces(m, s);
  const face = (name, fw, fh, t) => `<div class="pk-face pk-${name}" style="width:${fw}px;height:${fh}px;margin:${-fh / 2}px 0 0 ${-fw / 2}px;transform:${t}">
    <div class="pk-inner" style="width:${fw / scale}px;height:${fh / scale}px;transform:scale(${scale})">${f[name]}</div></div>`;
  return `<div class="pk-stage" style="width:${Math.max(w, h) + 40 * scale}px;height:${Math.max(w, h) + 40 * scale}px">
    <div class="pk pk-${s.kind}" data-rx="-14" data-ry="-28" style="transform:rotateX(-14deg) rotateY(-28deg)">
      ${face('front', w, h, `translateZ(${d / 2}px)`)}
      ${face('back', w, h, `rotateY(180deg) translateZ(${d / 2}px)`)}
      ${face('right', d, h, `rotateY(90deg) translateZ(${w / 2}px)`)}
      ${face('left', d, h, `rotateY(-90deg) translateZ(${w / 2}px)`)}
      ${face('top', w, d, `rotateX(90deg) translateZ(${h / 2}px)`)}
      ${face('bottom', w, d, `rotateX(-90deg) translateZ(${h / 2}px)`)}
    </div></div>`;
}

// a flat front face, for lists
export function packThumb(m) {
  return `<span class="pk-thumb" aria-hidden="true"><span class="pk-band" style="background:${tone(m)}"></span>
    <b>${esc(m.trade_name.slice(0, 10))}</b><i>${esc(m.strength)}</i></span>`;
}

// drag to turn it; buttons jump to a side. The turn follows the pointer 1:1 and keeps going a little after release.
export function makeTurnable(root) {
  const pk = root.querySelector('.pk');
  if (!pk) return;
  let rx = Number(pk.dataset.rx), ry = Number(pk.dataset.ry), drag = null, vx = 0, vy = 0, raf = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const set = () => { pk.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`; };
  const stopSpin = () => cancelAnimationFrame(raf);
  root.addEventListener('pointerdown', e => {
    stopSpin(); pk.classList.remove('pk-anim');
    drag = { x: e.clientX, y: e.clientY, t: performance.now() };
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now(), dt = Math.max(1, now - drag.t);
    ry += dx * 0.6; rx = Math.max(-80, Math.min(80, rx - dy * 0.6));
    vx = (dx * 0.6) / dt; vy = (-dy * 0.6) / dt;
    drag = { x: e.clientX, y: e.clientY, t: now };
    set();
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    if (reduce) return;
    let last = performance.now();
    const step = now => {                                   // momentum that slows down
      const dt = now - last; last = now;
      ry += vx * dt; rx = Math.max(-80, Math.min(80, rx + vy * dt));
      vx *= Math.pow(0.992, dt); vy *= Math.pow(0.992, dt);
      set();
      if (Math.abs(vx) + Math.abs(vy) > 0.01) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('keydown', e => {
    const k = { ArrowLeft: [0, -30], ArrowRight: [0, 30], ArrowUp: [15, 0], ArrowDown: [-15, 0] }[e.key];
    if (!k) return;
    e.preventDefault(); stopSpin(); pk.classList.add('pk-anim');
    rx = Math.max(-80, Math.min(80, rx + k[0])); ry += k[1]; set();
  });
  return side => {                                          // turn to a named side
    stopSpin(); pk.classList.add('pk-anim');
    const to = { front: [-14, -28], back: [-14, 152], left: [-10, 70], right: [-10, -110], top: [-70, -20] }[side];
    const turns = Math.round((ry - to[1]) / 360);
    rx = to[0]; ry = to[1] + turns * 360; set();
  };
}
