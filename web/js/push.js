// "Notifications on this phone": the button, and the subscription of this browser (web push).
import { call, pushKey } from './api.js?v=61';
import { $, toast, busy } from './ui.js?v=61';
import { icon } from './icons.js?v=61';
import { getLang } from './i18n.js?v=61';

const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIphone = () => /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
export const worker = () => ('serviceWorker' in navigator ? navigator.serviceWorker.register('sw.js').catch(() => null) : Promise.resolve(null));
const current = async () => (can() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null : null);

async function turnOn(key) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in the browser settings.');
  if (!await worker()) throw new Error('This browser can not get notifications.');
  const reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let s;
  try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }); }
  catch { throw new Error('This browser can not get notifications.'); }
  const j = s.toJSON();
  await call('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lang: getLang() });
}
// before log out: the next person on this phone does not get the messages of this one
export async function pushOff() {
  try {
    const s = await current(); if (!s) return;
    await call('push_unsubscribe', { p_endpoint: s.endpoint }); await s.unsubscribe();
  } catch { /* the server forgets a phone that is gone */ }
}

// draws the card in the place, or nothing when this server or browser can not do it. quiet: only when there is something to turn on
export async function pushCard(box, why, quiet = false) {
  if (!box) return;
  const card = (title, text, button = '') => { box.innerHTML = `<div class="panel push-card">${icon('bell', 22)}<div><strong>${title}</strong><p class="muted small">${text}</p></div>${button}</div>`; };
  const key = await pushKey().catch(() => null);
  if (!key || !box.isConnected) return;
  if (!can()) {
    if (isIphone()) card('Notifications on the iPhone', 'First add Mawjood to the home screen: Share, then "Add to Home Screen". Open it from there.');
    return;
  }
  if (await current() && Notification.permission === 'granted') {
    if (quiet) { box.innerHTML = ''; return; }
    card('Notifications are on for this phone', why, '<button class="ghost small" id="push-off">Turn off</button>');
    $('#push-off').onclick = e => busy(e.currentTarget, async () => { await pushOff(); toast('Notifications are off for this phone.'); pushCard(box, why, quiet); });
  } else if (Notification.permission === 'denied') {
    if (!quiet) card('Notifications are blocked', 'Allow them for this site in the browser settings.');
  } else {
    card('Get notifications on this phone', why, '<button class="small" id="push-on">Turn on</button>');
    $('#push-on').onclick = e => busy(e.currentTarget, async () => { await turnOn(key); toast('Notifications are on.'); pushCard(box, why, quiet); });
  }
}
