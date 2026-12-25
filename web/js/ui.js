// Small helpers used by all pages.
import { report, BROKEN } from './api.js?v=69';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function pill(status, text) {
  const t = String(text || String(status).replace('_', ' '));
  return `<span class="pill ${esc(status)}">${esc(t.charAt(0).toUpperCase() + t.slice(1))}</span>`;
}

export function when(t) {
  if (!t) return 'never';
  const d = new Date(t);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function ago(t) {
  if (!t) return 'never';
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

// a time of the pharmacy, always on the clock of Egypt: "2:00 AM", with the day when it is not today
export function clock(t) {
  const d = new Date(t), tz = { timeZone: 'Africa/Cairo' }, day = x => x.toLocaleDateString('en-US', { weekday: 'long', ...tz });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...tz }).replace(/\s/g, ' ');
  return day(d) === day(new Date()) ? time : `${day(d)} ${time}`;
}
// open or closed now; nothing when the times of the pharmacy are not known
export function openTag(o) {
  if (!o) return '';
  return o.open ? `<span class="open-tag on">${o.until ? `Open until ${clock(o.until)}` : 'Open now'}</span>`
    : `<span class="open-tag off">Closed now, opens ${clock(o.until)}</span>`;
}

let toastTimer;
export function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), 3800);
}

export function modal(html) {
  // a close (X) button at the top corner of every window: top right in English, top left in Arabic
  $('#modal-box').innerHTML = `<button type="button" class="modal-x" data-close aria-label="Close">&times;</button>` + html;
  $('#modal').classList.remove('hidden');
  return $('#modal-box');
}
export function closeModal() { $('#modal').classList.add('hidden'); }
document.addEventListener('click', e => {
  if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal();
});

// a file box that looks like the rest of the app (the browser's own "Choose File / No file chosen" can not be translated)
export function filePick({ id, name = '', accept = 'image/*', label = 'Choose a photo', required = false }) {
  return `<div class="filepick"><input class="vh" type="file" id="${id}" ${name ? `name="${name}"` : ''} accept="${accept}" ${required ? 'required' : ''}>
    <label for="${id}" class="btn ghost small">${label}</label><span class="fp-name muted small">No file chosen yet</span></div>`;
}
document.addEventListener('change', e => {
  const i = e.target; if (!i.matches || !i.matches('.filepick input[type=file]')) return;
  const n = i.closest('.filepick').querySelector('.fp-name');
  n.textContent = i.files[0] ? i.files[0].name : 'No file chosen yet';
  n.classList.toggle('muted', !i.files[0]);
});

// runs an async action on a button: disables it, shows backend errors as a red message
// The place of one page. When the user has gone to another page, a slow answer stops here: it neither draws over the new page nor touches its buttons.
export class Left extends Error {}
export function pagePlace(app) {
  const el = document.createElement('div'), html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(el, 'innerHTML', { get: () => html.get.call(el), set: v => { if (!el.isConnected) throw new Left('left the page'); html.set.call(el, v); } });
  app.replaceChildren(el);
  return el;
}
export function plain(e) {
  if (e?.constructor === Error) return e.message;
  report('code ' + location.hash.split('?')[0].slice(1), `${e?.name}: ${e?.message}`); console.error(e);
  return BROKEN;
}
export async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { if (!(e instanceof Left)) toast(plain(e), true); return undefined; } finally { if (btn) btn.disabled = false; }
}

// form values as an object
export function values(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// reads an image file and makes it smaller (max 900 px) so it can be saved in the database
export function readImage(file, max = 900) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    const r = new FileReader();
    r.onerror = reject;
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.75));
      };
      img.onerror = () => reject(new Error('This file is not an image.'));
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

export function phoneOk(p) { return /^01[0-9]{9}$/.test(p); }

// every password box gets a show / hide button, so the user can check what he typed before he confirms
export function passwordToggles(root = document) {
  root.querySelectorAll('input[type=password]:not([data-pw])').forEach(inp => {
    inp.dataset.pw = '1';
    const wrap = document.createElement('div');
    wrap.className = 'pw';
    inp.replaceWith(wrap);
    wrap.append(inp);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pw-eye';
    b.setAttribute('aria-label', 'Show password');
    b.setAttribute('aria-pressed', 'false');
    const eye = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const off = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.6 6.6A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    b.innerHTML = eye;
    b.onclick = () => {
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.innerHTML = show ? off : eye;
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      b.setAttribute('aria-pressed', String(show));
      inp.focus();
    };
    wrap.append(b);
  });
}
