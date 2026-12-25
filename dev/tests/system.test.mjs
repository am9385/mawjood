// The log of failed calls (no personal data) and the usage numbers on the admin page "System".
import { dbTest, assert, ADMIN, PATIENT, HERE } from './helper.mjs';
const say = (t, p_place, p_message) => t.call('report_error', { p_place, p_message, p_version: '64' });

dbTest('a failed call is counted once a day per kind, and personal data never gets in', async t => {
  await t.sql('delete from error_log');
  const bad = 'invalid input syntax for type uuid: "Mona Ali 01012345678"';
  await say(t, 'rpc place_order', bad); await say(t, 'rpc place_order', 'invalid input syntax for type uuid: "Someone Else 01199999999"');
  await say(t, 'page /patient/search', 'mail to mona@example.com failed, token 9f8e7d6c5b4a39281706, phone 01012345678, رقم ٠١٠١٢٣٤٥٦٧٨');
  const { errors } = await t.call('system_info', { p_token: await t.token(ADMIN) });
  assert.equal(errors.length, 2);
  const order = errors.find(e => e.place === 'rpc place_order'); assert.equal(order.n, 2); assert.equal(order.version, '64');
  assert.ok(!/Mona|mona|0101|9f8e|Someone|٠١٠١/.test(JSON.stringify(errors)), JSON.stringify(errors));
});

dbTest('the log can not be filled: long texts are cut, 200 kinds a day, 30 days', async t => {
  await t.sql('delete from error_log');
  await say(t, 'x'.repeat(5000) + '<b>', 'y'.repeat(50000)); await say(t, null, null); await say(t, '', '');
  const [r] = await t.sql('select length(place) p, length(message) m from error_log'); assert.ok(r.p <= 80 && r.m <= 200);
  assert.equal((await t.sql('select 1 from error_log')).length, 1);
  await t.sql("insert into error_log (day, place, message) select current_date, 'p' || g, 'm' from generate_series(1, 250) g");
  await say(t, 'one more', 'new'); assert.equal((await t.sql("select 1 from error_log where place = 'one more'")).length, 0);
  await t.sql("update error_log set day = current_date - 31 where place = 'p1'"); await t.sql("delete from settings where key = 'forget'");
  await t.sql('select _forget_old()'); assert.equal((await t.sql("select 1 from error_log where place = 'p1'")).length, 0);
});

dbTest('usage counts searches, found and orders of real people; the demo accounts are not counted', async t => {
  const admin = await t.token(ADMIN), usage = async () => (await t.call('system_info', { p_token: admin })).usage.find(u => u.days === 7);
  const { pharmacy, medicine, order } = await t.shelf('Abimol 500 mg', 5);
  await t.sql("update users set phone = '01255550002' where id = $1", pharmacy.owner_id);
  const before = await usage(), search = (p_token, q) => t.call('search_medicine', { p_token, p_query: q.id ? '' : q, p_medicine: q.id ?? null, ...HERE, p_radius_km: 50 });
  await t.user('01155550001'); const me = await t.token('01155550001');
  await search(me, medicine); await search(me, 'zzqqxx'); await search(await t.token(PATIENT), medicine);
  await t.call('place_order', { p_token: me, ...order });
  const after = await usage(), more = k => after[k] - before[k];
  assert.deepEqual([more('searches'), more('found'), more('orders'), more('patients')], [2, 1, 1, 1]);
  await assert.rejects(t.call('system_info', { p_token: me }), /only for the admin/);
});
