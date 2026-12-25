// Codes by email: the edge function "account" (its core.js) with the real database and a mailbox that is only a list.
import { dbTest, assert, fails, PATIENT, ADMIN, PASSWORD } from './helper.mjs';
import { handle } from '../../supabase/functions/account/core.js';

const PHONE = '01234567890', EMAIL = 'sara@example.com';
export function accountTools(t, ready = true) {
  const mails = [];
  const mailer = { ready, send: async m => { mails.push(m); } };
  return { mails, act: (action, args) => handle({ action, args }, { rpc: t.service, mailer }),
    code: () => mails.at(-1)?.text.match(/\d{6}/)[0] };
}
const sara = { p_name: 'Sara', p_phone: PHONE, p_area: 'Smouha', p_password: 'long-password', p_email: ' Sara@Example.com ' };

dbTest('sign-up sends the code by email, and only that code opens the account', async t => {
  const { act, mails, code } = accountTools(t);
  const r = await act('register_patient', sara);
  assert.deepEqual(r, { ok: true });                                            // the answer never has the code
  assert.equal(mails.length, 1); assert.equal(mails[0].to, EMAIL);
  assert.equal((await t.call('login', { p_phone: PHONE, p_password: 'long-password' })).verify, true);
  assert.ok((await t.call('verify_account', { p_phone: PHONE, p_code: code() === '111111' ? '222222' : '111111' }).catch(e => ({ error: e.message }))).error);
  const s = await t.call('verify_account', { p_phone: PHONE, p_code: code() });
  assert.equal(s.role, 'patient'); assert.equal(s.needs_email, false);
  assert.equal((await t.call('me', { p_token: s.token })).email, EMAIL);
});

dbTest('nobody can read a code of a real phone', async t => {
  const { act, code } = accountTools(t);
  await act('register_patient', sara);
  await t.call('verify_account', { p_phone: PHONE, p_code: code() });
  await t.sql("update sms_codes set created_at = now() - interval '2 minutes'");
  await act('request_reset', { p_phone: PHONE });
  const secret = code();
  await t.sql("insert into sms_outbox (phone, body) values ($1, 'code ' || $2)", PHONE, secret);   // even if an old message is still there
  assert.deepEqual(await t.call('demo_sms_inbox', { p_phone: PHONE }), []);
  for (const f of ['request_reset', 'register_patient', 'resend_code', 'start_email']) await fails(t.call(f, {}), /no function/);
});

dbTest('forgot password: the code goes to the email of the account', async t => {
  const { act, mails, code } = accountTools(t);
  await act('register_patient', sara);
  await t.call('verify_account', { p_phone: PHONE, p_code: code() });
  await t.sql("update sms_codes set created_at = now() - interval '2 minutes'");
  assert.deepEqual(await act('request_reset', { p_phone: PHONE }), { ok: true });
  assert.equal(mails.length, 2); assert.equal(mails[1].to, EMAIL);
  await t.call('reset_password', { p_phone: PHONE, p_code: code(), p_password: 'another-password' });
  assert.ok((await t.call('login', { p_phone: PHONE, p_password: 'another-password' })).token);
  // an unknown phone and an account without an email get the same answer, and no mail
  await t.user('01111111111');
  for (const p_phone of ['01099999999', '01111111111']) assert.deepEqual(await act('request_reset', { p_phone }), { ok: true });
  assert.equal(mails.length, 2);
});

dbTest('an account without an email adds one after login', async t => {
  const { act, code } = accountTools(t);
  await t.user(PHONE);
  const s = await t.call('login', { p_phone: PHONE, p_password: PASSWORD });
  assert.equal(s.needs_email, true);
  assert.match((await act('start_email', { p_token: s.token, p_email: 'not an email' })).error, /email address/);
  await act('start_email', { p_token: s.token, p_email: EMAIL });
  assert.equal((await t.call('me', { p_token: s.token })).needs_email, true);          // not before the code
  await t.call('confirm_email', { p_token: s.token, p_code: code() });
  const me = await t.call('me', { p_token: s.token });
  assert.equal(me.email, EMAIL); assert.equal(me.needs_email, false);
});

dbTest('without a mail key nothing is created and the message says why', async t => {
  const { act, mails } = accountTools(t, false);
  assert.deepEqual(await act('status'), { ready: false });
  for (const [a, args] of [['register_patient', sara], ['request_reset', { p_phone: PHONE }]]) {
    const r = await act(a, args);
    assert.match(r.error, /not available yet/); assert.ok(!/\d{6}/.test(JSON.stringify(r)));
  }
  assert.equal(mails.length, 0);
  assert.equal((await t.sql('select 1 from users where phone = $1', PHONE)).length, 0);
});

dbTest('a wrong email can be corrected: an account that was never opened can be registered again', async t => {
  const { act, mails } = accountTools(t);
  await act('register_patient', { ...sara, p_email: 'typo@example.com' });
  await t.sql("update sms_codes set created_at = now() - interval '2 minutes'");
  assert.deepEqual(await act('register_patient', sara), { ok: true });
  assert.equal(mails.at(-1).to, EMAIL);
  await t.user('01111111111');
  assert.match((await act('register_patient', { ...sara, p_phone: '01111111111' })).error, /already has an account/);
});

dbTest('the demo accounts keep working without an email and can not be taken over', async t => {
  const { act, mails } = accountTools(t);
  for (const p_phone of [PATIENT, ADMIN]) {
    assert.equal((await t.call('login', { p_phone, p_password: PASSWORD })).needs_email, false);
    assert.match((await act('request_reset', { p_phone })).error, /demo account/);
  }
  assert.match((await act('register_patient', { ...sara, p_phone: '01000000099' })).error, /demo/);
  assert.equal(mails.length, 0);
});

dbTest('a mail that fails says so and does not leak the code', async t => {
  const r = await handle({ action: 'register_patient', args: sara }, { rpc: t.service, mailer: { ready: true, send: async () => { throw new Error('secret 123456'); } } });
  assert.match(r.error, /could not be sent/); assert.ok(!r.error.includes('123456'));
});
