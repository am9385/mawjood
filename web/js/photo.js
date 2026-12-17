// Real photos of the medicine pack (from the price source). When a medicine has no photo yet we say so;
// we never draw a pack that pretends to be the real one.
import { esc, modal } from './ui.js?v=32';
import { icon } from './icons.js?v=32';

const FORM_ICON = f => (/(syrup|suspension|solution|drops|spray)/i.test(f) ? 'flask' : /(cream|ointment|gel)/i.test(f) ? 'tube'
  : /(inhaler|nebuliser)/i.test(f) ? 'inhaler' : /(vial|ampoule|syringe|pen)/i.test(f) ? 'syringe' : 'pill');

function noPhoto(m, small) {
  return `<span class="ph-none ${small ? 'sm' : ''}" title="No photo yet">${icon(FORM_ICON(m.form), small ? 18 : 34)}${small ? '' : '<span>No photo yet</span>'}</span>`;
}

// one photo; if the link breaks, the "no photo" box shows instead
export function medPhoto(m, small = false, i = 0) {
  const src = (m.images || [])[i];
  if (!src) return noPhoto(m, small);
  return `<span class="ph ${small ? 'sm' : ''}"><img src="${esc(src)}" alt="${esc(m.trade_name)} ${esc(m.strength)} pack" loading="lazy"
    referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('broken')">${noPhoto(m, small)}</span>`;
}

// big photo + small ones under it (each side of the pack the source has)
export function gallery(m) {
  const imgs = m.images || [];
  if (!imgs.length) return `<div class="gallery">${noPhoto(m)}</div>`;
  return `<div class="gallery"><button type="button" class="g-main" data-zoom="0" aria-label="Open the photo">${medPhoto(m, false, 0)}</button>
    ${imgs.length > 1 ? `<div class="g-thumbs">${imgs.map((s, i) => `<button type="button" class="g-thumb ${i === 0 ? 'on' : ''}" data-g="${i}"
      aria-label="Photo ${i + 1} of ${imgs.length}">${medPhoto(m, true, i)}</button>`).join('')}</div>` : ''}
    <span class="g-credit">Photo: ${esc(sourceName(imgs[0]))}</span></div>`;
}

export function wireGallery(root, m) {
  let cur = 0;
  const main = root.querySelector('.g-main');
  if (!main) return;
  const show = i => {
    cur = i;
    main.innerHTML = medPhoto(m, false, i);
    main.dataset.zoom = i;
    root.querySelectorAll('.g-thumb').forEach((t, k) => t.classList.toggle('on', k === i));
    const c = root.querySelector('.g-credit');
    if (c) c.textContent = 'Photo: ' + sourceName(m.images[i]);
  };
  root.querySelectorAll('.g-thumb').forEach(t => (t.onclick = () => show(Number(t.dataset.g))));
  main.onclick = () => lightbox(m, cur);
}

function lightbox(m, start) {
  let i = start;
  const imgs = m.images;
  const box = modal(`<div class="lb"><div class="lb-img" id="lbi"></div>
    <div class="row" style="justify-content:space-between;margin-top:12px">
      <button type="button" class="ghost small" id="lbp" ${imgs.length < 2 ? 'hidden' : ''}>Previous</button>
      <span class="muted small" id="lbn"></span>
      <button type="button" class="ghost small" id="lbx" ${imgs.length < 2 ? 'hidden' : ''}>Next</button></div>
    <div class="row" style="margin-top:12px"><button type="button" data-close>Close</button></div></div>`);
  const paint = () => {
    box.querySelector('#lbi').innerHTML = `<img src="${esc(imgs[i])}" alt="${esc(m.trade_name)} pack, photo ${i + 1}" referrerpolicy="no-referrer">`;
    box.querySelector('#lbn').textContent = `${i + 1} of ${imgs.length} · Photo: ${sourceName(imgs[i])}`;
  };
  box.querySelector('#lbp').onclick = () => { i = (i - 1 + imgs.length) % imgs.length; paint(); };
  box.querySelector('#lbx').onclick = () => { i = (i + 1) % imgs.length; paint(); };
  paint();
}

export function sourceName(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('chefaa')) return 'chefaa.com';
    if (h.includes('dwaprices')) return 'dwaprices.com';
    if (url.startsWith('data:')) return 'uploaded by the admin';
    return h;
  } catch { return url.startsWith('data:') ? 'uploaded by the admin' : 'source'; }
}
