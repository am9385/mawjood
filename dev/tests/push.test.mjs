// Notifications on the phone: the encryption, who gets a message, and what the service worker does with it.
import { test } from 'node:test';
import vm from 'node:vm'; import fs from 'node:fs';
import { dbTest, assert, fails, PATIENT, PHARMACIST, PASSWORD, HERE } from './helper.mjs';
import { handle } from '../../supabase/functions/push/core.js';
import { b64, unb64, encrypt, vapid, newKeys } from '../../supabase/functions/push/webpush.js';

test('the encryption gives exactly the example of RFC 8291', async () => {
  const body = await encrypt('When I grow up, I want to be a watermelon',
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, unb64('DGv6ra1nlYgDCS1FRnbzlw'),
    { pub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', priv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' });
  assert.equal(b64(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('the signature is right and names the push server', async () => {
  const k = await newKeys(), head = await vapid('https://fcm.googleapis.com/fcm/send/abc', { ...k, subject: 'https://example.com' });
  const [, t, pub] = /^vapid t=(.+), k=(.+)$/.exec(head), [h, c, s] = t.split('.'); assert.equal(pub, k.pub);
  const raw = unb64(k.pub), key = await crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(s), new TextEncoder().encode(`${h}.${c}`)));
  const claims = JSON.parse(Buffer.from(c, 'base64url')); assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 86400);
});

// a browser that can open its own messages, to read what really arrives
async function phone(t, token, name, lang = 'ar') {
  const k = await newKeys(), auth = b64(crypto.getRandomValues(new Uint8Array(16))), endpoint = 'https://fcm.googleapis.com/fcm/send/' + name;
  await t.call('push_subscribe', { p_token: token, p_endpoint: endpoint, p_p256dh: k.pub, p_auth: auth, p_lang: lang });
  return { endpoint, open: async body => {
    const salt = body.slice(0, 16), from = body.slice(21, 86), raw = unb64(k.pub), text = s => new TextEncoder().encode(s), EC = { name: 'ECDH', namedCurve: 'P-256' };
    const d = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: k.priv }, EC, false, ['deriveBits']);
    const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', from, EC, false, []) }, d, 256);
    const hkdf = async (s, ikm, info, n) => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8);
    const ikm = await hkdf(unb64(auth), secret, Buffer.concat([text('WebPush: info\0'), raw, from]), 32);
    const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const plain = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12) }, key, body.slice(86)));
    assert.equal(plain.at(-1), 2); return JSON.parse(plain.subarray(0, -1).toString());
  } };
}
async function server(t, status = 201) {
  const got = [], keys = { ...await newKeys(), subject: 'https://example.com' };
  const send = () => handle({ action: 'send' }, { rpc: t.service, keys, fetch: async (url, o) => { got.push({ url, ...o }); return { ok: status < 300, status }; } });
  return { got, send };
}

dbTest('a new order reaches the phone of the pharmacist once, without the medicine or the patient', async t => {
  await t.sql('delete from notifications');
  const x = await t.shelf('Abimol 500 mg', 10), pat = await t.token(PATIENT), pha = await t.token(PHARMACIST), { got, send } = await server(t);
  const p = await phone(t, pha, 'pharmacist');
  await t.call('place_order', { p_token: pat, ...x.order });
  assert.deepEqual(await send(), { sent: 1 }); assert.deepEqual(await send(), { sent: 0 });
  assert.equal(got[0].url, p.endpoint); assert.equal(got[0].headers['Content-Encoding'], 'aes128gcm');
  const m = await p.open(got[0].body);
  assert.deepEqual([m.title, m.lang, m.url], ['طلب جديد', 'ar', '#/pharmacist/requests']); assert.ok(!/Abimol|Ahmed/.test(JSON.stringify(m)));
});

dbTest('"available again" and "on the way" reach the patient in his language; his own click sends nothing', async t => {
  await t.sql('delete from notifications');
  const x = await t.shelf('Abimol 500 mg', 0, 'out'), pat = await t.token(PATIENT), pha = await t.token(PHARMACIST), { got, send } = await server(t);
  const p = await phone(t, pat, 'patient', 'en');
  await t.sql('insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select id, $2, $3, $4, 50 from users where phone = $1', PATIENT, x.medicine.id, HERE.p_lat, HERE.p_lng);
  await t.call('set_stock', { p_token: pha, p_medicine: x.medicine.id, p_status: 'available', p_quantity: 5 });
  await send(); assert.equal((await p.open(got.pop().body)).title, 'It is available again');
  const o = await t.call('place_order', { p_token: pat, ...x.order, p_fulfil: 'delivery', p_address: '1 Test St' });
  await send(); assert.equal(got.length, 0);
  await t.call('send_out', { p_token: pha, p_id: o.id }); await send();
  assert.equal((await p.open(got.pop().body)).title, 'Your order is on the way');
});

dbTest('a phone that is gone is forgotten; log out and a deleted account stop the messages', async t => {
  const id = await t.user('01234567802'), token = await t.token('01234567802'), n = async () => (await t.one('select count(*)::int n from push_subscriptions where user_id = $1', id)).n;
  const news = () => t.sql("insert into notifications (user_id, title, body) values ($1, 'On the way', 'x')", id);
  const a = await phone(t, token, 'a'); await news(); await (await server(t, 410)).send(); assert.equal(await n(), 0);
  await phone(t, token, 'a'); await news(); await (await server(t, 500)).send(); assert.equal(await n(), 1);   // a sick push server is not a lost phone
  await t.call('push_unsubscribe', { p_token: token, p_endpoint: a.endpoint }); assert.equal(await n(), 0);
  await phone(t, token, 'a'); const other = await t.token(PATIENT); await phone(t, other, 'a'); assert.equal(await n(), 0);   // the same browser, another user
  await phone(t, token, 'b'); await t.call('delete_account', { p_token: token, p_password: PASSWORD }); assert.equal(await n(), 0);
});

dbTest('only the addresses of real push servers are saved, and 5 phones for one user', async t => {
  const token = await t.token(PATIENT), k = await newKeys(), auth = b64(crypto.getRandomValues(new Uint8Array(16)));
  const sub = (p_endpoint, o) => t.call('push_subscribe', { p_token: token, p_endpoint, p_p256dh: k.pub, p_auth: auth, p_lang: 'ar', ...o });
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.example/fcm.googleapis.com/', 'https://localhost:8787/', 'https://fcm.googleapis.com.evil.example/x', 'https://a@evil.example/', null])
    await fails(sub(bad), /can not get notifications/);
  await fails(sub('https://fcm.googleapis.com/x', { p_p256dh: 'short' }), /can not get notifications/);
  for (const ok of ['https://fcm.googleapis.com/fcm/send/1', 'https://updates.push.services.mozilla.com/wpush/v2/1', 'https://web.push.apple.com/1', 'https://wns2-par02p.notify.windows.com/w/?token=1']) await sub(ok);
  for (const i of [2, 3, 4]) await sub('https://fcm.googleapis.com/fcm/send/' + i);
  const left = await t.sql('select endpoint from push_subscriptions s join users u on u.id = s.user_id where phone = $1 order by s.id', PATIENT);
  assert.equal(left.length, 5); assert.ok(left.at(-1).endpoint.endsWith('/4'));
});

test('without the keys the button stays hidden and nothing is sent', async () => {
  assert.deepEqual(await handle({ action: 'key' }, { keys: null }), { key: null });
  assert.deepEqual(await handle({ action: 'send' }, { keys: null }), { sent: 0 });
});

test('the service worker shows the message and opens the right page', async () => {
  const on = {}, shown = [], opened = []; let wait;
  const page = { url: 'https://x.test/web/#/patient/search', focus: async () => { opened.push('focus'); return page; }, navigate: async u => { opened.push(u); } };
  let open = [page];
  const self = { registration: { scope: 'https://x.test/web/', showNotification: async (...a) => { shown.push(a); } }, addEventListener: (n, f) => { on[n] = f; },
    clients: { matchAll: async () => open, openWindow: async u => { opened.push(u); }, claim: async () => {} }, skipWaiting: async () => {}, location: new URL('https://x.test/web/sw.js') };
  vm.runInNewContext(fs.readFileSync(new URL('../../web/sw.js', import.meta.url), 'utf8'), { self, URL, caches: {}, fetch: async () => {}, Response, Promise, console });
  const m = { title: 'طلب جديد', body: 'مريض', url: '#/pharmacist/requests', lang: 'ar' };
  on.push({ data: { json: () => m }, waitUntil: p => { wait = p; } }); await wait;
  assert.equal(shown[0][0], 'طلب جديد'); assert.equal(shown[0][1].dir, 'rtl');
  const click = async () => { on.notificationclick({ notification: { data: shown[0][1].data, close() {} }, waitUntil: p => { wait = p; } }); await wait; };
  await click(); assert.deepEqual(opened.splice(0), ['https://x.test/web/#/pharmacist/requests', 'focus']);
  open = []; await click(); assert.deepEqual(opened, ['https://x.test/web/#/pharmacist/requests']);
});
