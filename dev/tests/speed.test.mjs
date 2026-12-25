// 4B.5: the rules behind the fixes of the load test. The numbers themselves come from "node dev/load.mjs".
import { dbTest, assert } from './helper.mjs';

dbTest('the hourly clean-up takes the old searches in parts, the oldest first, and finishes them later', async t => {
  await t.sql('delete from searches');
  await t.sql("insert into searches (query, lat, lng, found, created_at) select 'x', 31, 29, true, now() - interval '91 days' - make_interval(mins => g) from generate_series(1, 6000) g");
  await t.sql("insert into searches (query, lat, lng, found) values ('new', 31, 29, true)");
  const run = async () => { await t.sql("delete from settings where key = 'forget'"); await t.sql('select _forget_old()'); };
  const left = async () => (await t.one("select count(*) n from searches where query = 'x' and lat is not null")).n;
  await run();
  assert.equal(await left(), 1000);
  assert.ok((await t.one("select min(created_at) filter (where lat is not null) > max(created_at) filter (where lat is null) ok from searches where query = 'x'")).ok, 'the oldest first');
  await run();
  assert.equal(await left(), 0);
  assert.equal((await t.one("select lat from searches where query = 'new'")).lat, 31);
});

dbTest('the codes of a pharmacy stay free ones, also when most of them are taken', async t => {
  const s = await t.shelf('Panadol 500 mg', 5);
  const u = await t.user('01200000000');
  await t.sql(`insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, pickup_code, accepted_at) select $1, $2, $3, 1, 'accepted', lpad(g::text, 4, '0'), now() from generate_series(0, 9989) g`,
    u, s.pharmacy.id, s.medicine.id);
  for (let i = 0; i < 5; i++) assert.match((await t.one('select _order_code($1) c', s.pharmacy.id)).c, /^999\d$/);
});

dbTest('a search finds the last change of a pharmacy without reading its whole stock', async t => {
  await t.sql('set local enable_seqscan = off');
  const plan = (await t.sql('explain select max(updated_at) from stock where pharmacy_id = (select id from pharmacies limit 1)')).map(r => r['QUERY PLAN']).join('\n');
  assert.match(plan, /stock_last_touch/);
});
