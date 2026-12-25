// The codes themselves: limits, storage, and what happens to old sessions.
import { dbTest, assert, fails, accountTools, PASSWORD } from './helper.mjs';

const PHONE = '01234567890';
const wrong = code => String((+code + 1) % 1000000).padStart(6, '0');
const later = t => t.sql("update sms_codes set created_at = created_at - interval '2 minutes'");

// an account with a confirmed email that just asked for a reset code
async function askedForReset(t) {
  const tools = accountTools(t);
  await t.user(PHONE);
  await t.sql("update users set email = 'sara@example.com', email_verified = true where phone = $1", PHONE);
  assert.deepEqual(await tools.act('request_reset', { p_phone: PHONE }), { ok: true });
  return tools;
}

dbTest('a code dies after 5 wrong tries', async t => {
  const { act, code } = await askedForReset(t), good = code();
  const reset = c => t.call('reset_password', { p_phone: PHONE, p_code: c, p_password: 'another-password' });
  for (let i = 1; i <= 4; i++) assert.match((await reset(wrong(good))).error, /not correct/);
  assert.match((await reset(wrong(good))).error, /5 times/);
  assert.ok((await reset(good)).error, 'the right code must not work any more');
  assert.ok((await t.call('login', { p_phone: PHONE, p_password: PASSWORD })).token, 'the old password still works');
  await later(t);
  await act('request_reset', { p_phone: PHONE });                                // a new code has its own 5 tries
  assert.deepEqual(await reset(code()), { ok: true });
});

dbTest('a code works once, and only for 5 minutes', async t => {
  const { act, code } = await askedForReset(t);
  await t.sql("update sms_codes set created_at = now() - interval '6 minutes'");
  const reset = () => t.call('reset_password', { p_phone: PHONE, p_code: code(), p_password: 'another-password' });
  assert.match((await reset()).error, /older than 5 minutes/);
  await act('request_reset', { p_phone: PHONE });
  assert.deepEqual(await reset(), { ok: true });
  assert.match((await reset()).error, /not correct/);
});

dbTest('a phone gets one code a minute, 5 an hour and 10 a day; an unknown phone answers the same', async t => {
  const { act, mails } = await askedForReset(t);
  const ask = p_phone => act('request_reset', { p_phone });
  for (const phone of [PHONE, '01099999999']) {
    if (phone !== PHONE) assert.deepEqual(await ask(phone), { ok: true });
    assert.match((await ask(phone)).error, /Please wait \d+ seconds/);
    for (let i = 2; i <= 5; i++) { await later(t); assert.deepEqual(await ask(phone), { ok: true }); }
    await later(t);
    assert.match((await ask(phone)).error, /Too many codes/);
    for (let i = 6; i <= 10; i++) { await t.sql("update sms_codes set created_at = created_at - interval '61 minutes'"); assert.deepEqual(await ask(phone), { ok: true }); }
    await t.sql("update sms_codes set created_at = created_at - interval '61 minutes'");
    assert.match((await ask(phone)).error, /Too many codes/);
  }
  assert.equal(mails.length, 10);                                                // only the real account got mails
});

dbTest('one email address can not be flooded through many phone numbers', async t => {
  const { act } = accountTools(t);
  const reg = n => act('register_patient', { p_name: 'X', p_phone: '0123456780' + n, p_area: 'Smouha', p_password: 'long-password', p_email: 'sara@example.com' });
  for (let i = 0; i < 5; i++) assert.deepEqual(await reg(i), { ok: true });
  assert.match((await reg(5)).error, /Too many codes/);
});

dbTest('the code is saved only as a hash', async t => {
  const { code } = await askedForReset(t);
  const [row] = await t.sql('select to_jsonb(c)::text as txt from sms_codes c where phone = $1', PHONE);
  assert.ok(!row.txt.includes(code())); assert.match(row.txt, /\$2a\$/);
  const src = await t.sql("select prosrc from pg_proc where proname in ('_new_code', '_new_session', '_check_code')");
  assert.ok(src.length === 3 && src.every(f => !/random\(\)/.test(f.prosrc)));
});

dbTest('a password reset ends every session of the account', async t => {
  const { code } = await askedForReset(t);
  const a = await t.token(PHONE), b = await t.token(PHONE);
  await t.call('reset_password', { p_phone: PHONE, p_code: code(), p_password: 'another-password' });
  for (const p_token of [a, b]) await fails(t.call('me', { p_token }), /log in again/);
});
