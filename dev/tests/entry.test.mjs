// 4B.3: the entry files (index.ts) of the edge functions. Deno is not on this computer, so this is NOT a test in Deno: Node reads the real index.ts,
// "Deno" is a small stand-in, and supabase-js is replaced by a client that speaks to the local database. It proves the wiring: the names of the secrets,
// the answers to the browser (CORS), the calls and the errors. It does not prove the npm: import or the permissions of Deno.
import { test } from 'node:test';
import module from 'node:module';
import { connect, tools, assert, PHOTO, PATIENT } from './helper.mjs';
import { newKeys } from '../../supabase/functions/push/webpush.js';

const can = module.registerHooks && process.features.typescript;                  // Node 22.18 or newer
const skip = can ? false : 'needs Node 22.18 or newer';
const SECRETS = { SUPABASE_URL: 'http://local', SUPABASE_SERVICE_ROLE_KEY: 'local-service', MAIL_KEY: 'local-mail', MAIL_FROM: 'from@example.com' };
const imports = new Set(), asked = new Set();
let current;                                                                      // the tools of the running test

if (can) {
  module.registerHooks({
    resolve(spec, ctx, next) {
      if (!spec.startsWith('npm:')) return next(spec, ctx);
      imports.add(spec);
      return { url: 'data:text/javascript,export const createClient = (...a) => globalThis.fakeSupabase(...a);', shortCircuit: true };
    },
  });
  // the same shape of answers as supabase-js: { data, error }, it never throws
  globalThis.fakeSupabase = (url, key, options) => {
    assert.deepEqual([url, key, options.auth.persistSession], [SECRETS.SUPABASE_URL, SECRETS.SUPABASE_SERVICE_ROLE_KEY, false]);
    const wrap = async work => { try { return { data: await work(), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } };
    return {
      rpc: (name, args) => wrap(() => current.service(name, args)),
      storage: { from: name => { assert.equal(name, 'private'); return {
        upload: (path, bytes, o) => wrap(async () => { assert.ok(bytes instanceof Uint8Array && o.upsert); await current.bucket.put(path, bytes, o.contentType); return { path }; }),
        createSignedUrl: (path, seconds) => wrap(async () => { assert.equal(seconds, 300); return { signedUrl: await current.bucket.url(path) }; }),
        remove: paths => wrap(async () => { await current.bucket.remove(paths); return []; }),
      }; } },
    };
  };
}

// every import gives a new copy of the file, so it can be started with other secrets
let copies = 0;
async function start(name, secrets = SECRETS) {
  let handler;
  globalThis.Deno = { env: { get: k => { asked.add(k); return secrets[k]; } }, serve: h => { handler = h; } };
  await import(`../../supabase/functions/${name}/index.ts?copy=${++copies}`);
  return async (body, method = 'POST') => {
    const r = await handler(new Request('http://local/functions/v1/' + name, { method, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }));
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.match(r.headers.get('access-control-allow-headers'), /apikey/);
    const text = await r.text();
    return method === 'POST' ? JSON.parse(text) : text;
  };
}
const entry = (name, fn) => test(name, { skip }, async () => {
  const c = await connect(), realFetch = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, o) => { sent.push({ url: String(url), ...o }); return new Response('{}', { status: 201 }); };   // nothing leaves this computer
  try { await c.query('begin; delete from sms_codes'); current = tools(c); await fn(current, sent); }
  finally { globalThis.fetch = realFetch; await c.query('rollback').catch(() => {}); await c.end(); }
});

entry('entry files: every function answers the browser before its call, and a broken body with a sentence', async () => {
  for (const name of ['account', 'photos', 'push']) {
    const ask = await start(name);
    assert.equal(await ask(null, 'OPTIONS'), 'ok');
    assert.equal((await ask('not json')).error, 'This did not work. Try again in a minute.');
    assert.ok((await ask({ action: 'nothing' })).error);
  }
  assert.deepEqual([...imports], ['npm:@supabase/supabase-js@2.45.4']);
});

entry('entry file account: a new account gets its code by email', async (t, sent) => {
  const ask = await start('account');
  assert.deepEqual(await ask({ action: 'status' }), { ready: true });
  const r = await ask({ action: 'register_patient', args: { p_name: 'New', p_phone: '01234567890', p_area: 'Sidi Gaber', p_password: 'long-password', p_email: 'new@example.com' } });
  assert.ok(!r.error, r.error);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(sent[0].headers['api-key'], SECRETS.MAIL_KEY);
  const mail = JSON.parse(sent[0].body);
  assert.equal(mail.sender.email, SECRETS.MAIL_FROM);
  assert.ok((await t.call('verify_account', { p_phone: '01234567890', p_code: mail.textContent.match(/\d{6}/)[0] })).token);
  assert.ok(!JSON.stringify(r).includes(mail.textContent.match(/\d{6}/)[0]), 'the code never goes to the browser');
});

entry('entry file account: without the mail secrets it says that it is not ready', async (t, sent) => {
  const ask = await start('account', { SUPABASE_URL: SECRETS.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SECRETS.SUPABASE_SERVICE_ROLE_KEY });
  assert.deepEqual(await ask({ action: 'status' }), { ready: false });
  assert.ok((await ask({ action: 'register_patient', args: {} })).error);
  assert.equal(sent.length, 0);
});

entry('entry file photos: save, see and clean', async t => {
  const ask = await start('photos'), token = await t.token(PATIENT);
  const { id, error } = await ask({ action: 'upload', token, kind: 'rx', image: PHOTO });
  assert.ok(id, error);
  assert.equal((await ask({ action: 'view', token, id })).url, PHOTO);
  assert.match((await ask({ action: 'view', token: 'wrong', id })).error, /log in again/);
  assert.deepEqual(await ask({ action: 'tidy' }), { ok: true });
});

entry('entry file push: the key, and one message to the phone', async (t, sent) => {
  const k = await newKeys(), ask = await start('push', { ...SECRETS, VAPID_PUBLIC: k.pub, VAPID_PRIVATE: k.priv });
  assert.deepEqual(await ask({ action: 'key' }), { key: k.pub });
  const browser = await newKeys(), token = await t.token(PATIENT);
  await t.call('push_subscribe', { p_token: token, p_endpoint: 'https://fcm.googleapis.com/fcm/send/entry', p_p256dh: browser.pub, p_auth: 'BTBZMqHH6r4Tts7J_aSIgg', p_lang: 'ar' });
  await t.sql("insert into notifications (user_id, title, body) select id, 'On the way', 'x' from users where phone = $1", PATIENT);
  assert.deepEqual(await ask({ action: 'send' }), { sent: 1 });
  assert.match(sent[0].headers.Authorization, /^vapid t=/);
  const off = await start('push');
  assert.deepEqual(await off({ action: 'key' }), { key: null });
  assert.deepEqual(await off({ action: 'send' }), { sent: 0 });
  assert.deepEqual([...asked].sort(), ['MAIL_FROM', 'MAIL_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL', 'VAPID_PRIVATE', 'VAPID_PUBLIC']);
});
