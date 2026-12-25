// The demo switch: the sample pharmacies, the shared logins and their robots live only while it is on.
import { dbTest, assert, PATIENT, PHARMACIST, ADMIN, HERE, PASSWORD } from './helper.mjs';
const found = async (t, token, m) => (await t.call('search_medicine', { p_token: token, p_query: '', p_medicine: m.id, ...HERE, p_radius_km: 50 })).results?.length ?? 0;

dbTest('off: sample pharmacies are gone, the shared logins are refused, the admin stays', async t => {
  const admin = await t.token(ADMIN), demo = await t.token(PATIENT);
  await t.user('01155550001'); const real = await t.token('01155550001');
  const { medicine } = await t.shelf('Abimol 500 mg', 5);
  assert.ok(await found(t, real, medicine) > 0); assert.equal((await t.call('site_info')).demo, true);
  await assert.rejects(t.call('set_demo', { p_token: real, p_on: false }), /only for the admin/);
  await t.call('set_demo', { p_token: admin, p_on: false });
  assert.equal((await t.call('site_info')).demo, false);
  assert.equal(await found(t, real, medicine), 0);
  for (const p of [PATIENT, PHARMACIST]) assert.match((await t.call('login', { p_phone: p, p_password: PASSWORD })).error, /demo is off/);
  await assert.rejects(t.call('my_account', { p_token: demo }), /log in again/);
  assert.ok(await t.token(ADMIN)); assert.ok((await t.call('system_info', { p_token: admin })).demo.pharmacies > 0);
});

dbTest('off and on again: only the sample pharmacies that were open come back', async t => {
  const admin = await t.token(ADMIN), { pharmacy } = await t.shelf('Abimol 500 mg', 5);
  const other = await t.one("select p.id from pharmacies p join users u on u.id = p.owner_id where _is_demo(u.phone) and p.id <> $1 and p.status = 'approved' limit 1", pharmacy.id);
  await t.sql("update pharmacies set status = 'hidden' where id = $1", other.id);       // hidden by the admin after wrong stock reports
  await t.call('set_demo', { p_token: admin, p_on: false }); await t.call('set_demo', { p_token: admin, p_on: false });
  assert.equal((await t.one('select status from pharmacies where id = $1', pharmacy.id)).status, 'hidden');
  await t.call('set_demo', { p_token: admin, p_on: true });
  assert.equal((await t.one('select status from pharmacies where id = $1', pharmacy.id)).status, 'approved');
  assert.equal((await t.one('select status from pharmacies where id = $1', other.id)).status, 'hidden');
  assert.ok(await t.token(PHARMACIST));
});

dbTest('off: open orders of the demo end, the real side gets a message, the stock is right again', async t => {
  const admin = await t.token(ADMIN); const id = await t.user('01155550001'), real = await t.token('01155550001');
  const { pharmacy, medicine, order } = await t.shelf('Abimol 500 mg', 5);
  await t.call('place_order', { p_token: real, ...order });
  await t.call('set_demo', { p_token: admin, p_on: false });
  assert.equal((await t.one('select status from reservations where patient_id = $1', id)).status, 'cancelled');
  assert.equal((await t.one('select quantity from stock where pharmacy_id = $1 and medicine_id = $2', pharmacy.id, medicine.id)).quantity, 5);
  assert.match((await t.one("select body from notifications where user_id = $1 and title = 'Order ended'", id)).body, /was a sample pharmacy\. You paid nothing/);
});

dbTest('off: the robots do nothing and the demo inbox is empty', async t => {
  const admin = await t.token(ADMIN), { pharmacy } = await t.shelf('Abimol 500 mg', 5);
  await t.sql("insert into sms_outbox (phone, body) values ($1, 'x')", PATIENT);
  assert.equal((await t.call('demo_sms_inbox', { p_phone: PATIENT })).length, 1);
  await t.call('set_demo', { p_token: admin, p_on: false });
  await t.sql("update stock set updated_at = now() - interval '50 hours' where pharmacy_id = $1", pharmacy.id);
  await t.sql('select _demo_refresh_stock()');
  assert.equal(+(await t.one("select count(*) n from stock where pharmacy_id = $1 and updated_at > now() - interval '40 hours'", pharmacy.id)).n, 0);
  assert.equal((await t.one('select _demo_autoreply() n')).n, 0);
  assert.equal((await t.call('demo_sms_inbox', { p_phone: PATIENT })).length, 0);
  await t.sql("select _sms($1, 'y')", PATIENT); assert.equal(+(await t.one("select count(*) n from sms_outbox where body = 'y'")).n, 0);
});

dbTest('a real pharmacy is never touched by the switch, and a sample one can not open while it is off', async t => {
  const admin = await t.token(ADMIN), { pharmacy } = await t.shelf('Abimol 500 mg', 5);
  await t.sql("update users set phone = '01255550002' where id = $1", pharmacy.owner_id);
  await t.call('set_demo', { p_token: admin, p_on: false });
  assert.equal((await t.one('select status from pharmacies where id = $1', pharmacy.id)).status, 'approved');
  assert.ok(await t.token('01255550002'));
  await assert.rejects(t.sql("update pharmacies p set status = 'approved' from users u where u.id = p.owner_id and p.demo_off"), /Turn the demo on first/);
});
