// Notifications on the phone, also when the site is closed.
//   key  -> { key } the public key the browser needs, or null when the owner did not add the keys yet
//   send -> sends what is waiting. The database calls it after every new message; anybody may call it, it only empties the queue.
// The lock screen can be seen by other people, so the text never has the name of a medicine or a patient. The page has the details.
import { encrypt, vapid } from './webpush.js';

const KINDS = [
  [/^New order$/, { url: '#/pharmacist/requests', en: ['New order', 'A patient ordered from your pharmacy. Open Mawjood to prepare it.'], ar: ['طلب جديد', 'مريض طلب من صيدليتك. افتح موجود وجهّزه.'] }],
  [/ is available$/, { url: '#/patient/notifications', en: ['It is available again', 'A pharmacy near you has the medicine you wait for.'], ar: ['الدواء رجع', 'صيدلية قريبة منك عندها الدواء اللي مستنيه.'] }],
  [/^(On the way|Shipped)$/, { url: '#/patient/reservations', en: ['Your order is on the way', 'Keep the code ready for the delivery person.'], ar: ['طلبك في الطريق', 'جهّز الكود للمندوب.'] }],
  [/^Reservation accepted$/, { url: '#/patient/reservations', en: ['Your order is confirmed', 'Open Mawjood to see the code.'], ar: ['طلبك اتأكد', 'افتح موجود وشوف الكود.'] }],
  [/^(Order cancelled|Reservation rejected|Reservation expired|Order ended)$/, { url: '#/', en: ['An order ended', 'Open Mawjood to see why.'], ar: ['طلب انتهى', 'افتح موجود وشوف السبب.'] }],
  [/^(Pharmacy approved|Registration rejected)$/, { url: '#/pharmacist/requests', en: ['News about your pharmacy', 'The admin checked your registration.'], ar: ['خبر عن صيدليتك', 'الأدمن راجع تسجيلك.'] }],
];                                                                               // other messages (order confirmed, picked up) come right after the user's own click

export function wording(title, lang) {
  const kind = KINDS.find(([t]) => t.test(title))?.[1];
  if (!kind) return null;
  const [t, body] = kind[lang === 'en' ? 'en' : 'ar'];
  return { title: t, body, url: kind.url, lang: lang === 'en' ? 'en' : 'ar' };
}

export async function handle(body, { rpc, keys, fetch }) {
  if (body?.action === 'key') return { key: keys?.pub ?? null };
  if (body?.action !== 'send') return { error: 'Unknown action.' };
  if (!keys) return { sent: 0 };
  const due = await rpc('push_due', {}), gone = [];
  let sent = 0;
  await Promise.all(due.map(async d => {
    const words = wording(d.title, d.lang);
    if (!words) return;
    try {
      const r = await fetch(d.endpoint, { method: 'POST', body: await encrypt(JSON.stringify(words), d),
        headers: { Authorization: await vapid(d.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'high' } });
      if (r.status === 404 || r.status === 410) gone.push(d.endpoint);            // the user removed the site or its permission
      else if (r.ok) sent++;
      else console.error('push', new URL(d.endpoint).host, r.status);
    } catch (e) { console.error('push', e.message); }
  }));
  if (gone.length) await rpc('push_gone', { p_endpoints: gone });
  return { sent };
}
