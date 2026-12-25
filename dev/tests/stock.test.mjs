// Stock and orders together: an order holds its amount, a cancelled or expired one gives it back.
import { test } from 'node:test';
import { dbTest, assert, fails, connect, PATIENT, PHARMACIST, HERE } from './helper.mjs';

const P2 = '01234567801';
const row = async (t, x) => t.one('select status, quantity, strips from stock where pharmacy_id = $1 and medicine_id = $2', x.pharmacy.id, x.medicine.id);

dbTest('two patients can not both get the last packs', async t => {
  const x = await t.shelf('Abimol 500 mg', 10); await t.user(P2);
  const a = await t.token(PATIENT), b = await t.token(P2);
  await t.call('place_order', { p_token: a, ...x.order, p_qty: 7 });
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 3, strips: 0 });
  await fails(t.call('place_order', { p_token: b, ...x.order, p_qty: 4 }), /up to 3 packs/);
  await t.call('place_order', { p_token: b, ...x.order, p_qty: 3 });
  assert.deepEqual(await row(t, x), { status: 'out', quantity: 0, strips: 0 });
  await t.user('01234567802');
  await fails(t.call('place_order', { p_token: await t.token('01234567802'), ...x.order }), /not available/);
  const found = await t.call('search_medicine', { p_token: a, p_query: 'Abimol', p_medicine: x.medicine.id, ...HERE, p_radius_km: 50 });
  assert.ok(!found.results.some(r => r.pharmacy_id === x.pharmacy.id), 'an empty shelf is not in the search');
});

dbTest('cancel and expiry give the stock back once, and tell the waiting patients', async t => {
  const x = await t.shelf('Abimol 500 mg', 2); await t.user(P2);
  const a = await t.token(PATIENT), b = await t.token(P2), pha = await t.token(PHARMACIST);
  const go = () => t.call('place_order', { p_token: a, ...x.order, p_qty: 2 });
  let r = await go();
  await t.call('create_alert', { p_token: b, p_medicine: x.medicine.id, ...HERE, p_radius: 50 }).catch(() => null);
  await t.sql('insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select id, $1, 31.2192, 29.9425, 50 from users where phone = $2 and not exists (select 1 from alerts)', x.medicine.id, P2);
  await t.call('cancel_reservation', { p_token: a, p_id: r.id });
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 2, strips: 0 });
  assert.match((await t.call('my_notifications', { p_token: b }))[0].title, /is available/);
  r = await go();
  await t.call('cancel_order', { p_token: pha, p_id: r.id, p_reason: 'mistake' });
  assert.equal((await row(t, x)).quantity, 2);
  r = await go();
  await t.sql("update reservations set accepted_at = now() - interval '121 minutes' where id = $1", r.id);
  await t.sql('select expire_old()'); await t.sql('select expire_old()');
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 2, strips: 0 });
});

dbTest('a picked up order does not come back', async t => {
  const x = await t.shelf('Abimol 500 mg', 5), a = await t.token(PATIENT);
  const r = await t.call('place_order', { p_token: a, ...x.order, p_qty: 2 });
  await t.call('confirm_pickup', { p_token: await t.token(PHARMACIST), p_code: r.code });
  assert.equal((await row(t, x)).quantity, 3);
});

dbTest('the pharmacist can cancel without putting the medicine back', async t => {
  const x = await t.shelf('Abimol 500 mg', 5);
  const r = await t.call('place_order', { p_token: await t.token(PATIENT), ...x.order, p_qty: 2 });
  await t.call('cancel_order', { p_token: await t.token(PHARMACIST), p_id: r.id, p_reason: 'not on the shelf', p_restock: false });
  assert.equal((await row(t, x)).quantity, 3);
});

dbTest('when the pharmacist says it ran out, a cancelled order does not open it again', async t => {
  const x = await t.shelf('Abimol 500 mg', 5), a = await t.token(PATIENT);
  const r = await t.call('place_order', { p_token: a, ...x.order, p_qty: 2 });
  await t.call('set_stock', { p_token: await t.token(PHARMACIST), p_medicine: x.medicine.id, p_status: 'out', p_quantity: 0 });
  await t.call('cancel_reservation', { p_token: a, p_id: r.id });
  assert.deepEqual(await row(t, x), { status: 'out', quantity: 0, strips: 0 });
});

dbTest('strips: loose strips first, then a pack is opened; a cancel closes the pack again', async t => {
  const x = await t.shelf('Concor 5 mg', 2); await t.user(P2);                    // 3 strips in a pack
  const spp = x.medicine.strips_per_pack; assert.equal(spp, 3);
  const a = await t.token(PATIENT), b = await t.token(P2), pha = await t.token(PHARMACIST);
  const go = (p_token, p_qty, p_unit = 'strip') => t.call('place_order', { p_token, ...x.order, p_qty, p_unit, p_photo: 'data:image/jpeg;base64,AAAA' });
  const r1 = await go(a, 1);
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 1, strips: 2 });
  const r2 = await go(b, 3);                                                     // the 2 loose ones and 1 from a new pack
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 0, strips: 2 });
  await t.user('01234567802'); const c = await t.token('01234567802');
  await fails(go(c, 1, 'pack'), /Only single strips/);
  await fails(go(c, 3), /up to 2 strips/);
  const list = (await t.call('stock_list', { p_token: pha, p_query: 'Concor' })).find(m => m.medicine_id === x.medicine.id);
  assert.equal(list.strips, 2); assert.equal(list.strips_per_pack, 3); assert.equal(list.held_strips, 4); assert.equal(list.held_packs, 0);
  await t.call('cancel_reservation', { p_token: b, p_id: r2.id });
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 1, strips: 2 });
  await t.call('cancel_reservation', { p_token: a, p_id: r1.id });
  assert.deepEqual(await row(t, x), { status: 'available', quantity: 2, strips: 0 });
});

dbTest('available or low needs an amount', async t => {
  const x = await t.shelf('Concor 5 mg', 2), p_token = await t.token(PHARMACIST);
  const set = (p_status, p_quantity, p_strips) => t.call('set_stock', { p_token, p_medicine: x.medicine.id, p_status, p_quantity, ...(p_strips == null ? {} : { p_strips }) });
  await fails(set('available', 0), /how many/); await fails(set('low', -3), /how many/);
  await set('low', 0, 2); assert.deepEqual(await row(t, x), { status: 'low', quantity: 0, strips: 2 });
  await set('out', 9, 9); assert.deepEqual(await row(t, x), { status: 'out', quantity: 0, strips: 0 });
  const pack = await t.shelf('Avamys 27.5 mcg', 5);
  await t.call('set_stock', { p_token, p_medicine: pack.medicine.id, p_status: 'low', p_quantity: 1, p_strips: 4 });
  assert.equal((await row(t, pack)).strips, 0);                                  // this one has no strips
});

dbTest('the stock file: strips are optional, and a row without an amount is reported', async t => {
  const p_token = await t.token(PHARMACIST), x = await t.shelf('Concor 5 mg', 9), y = await t.shelf('Abimol 500 mg', 9);
  const up = (p_rows, extra = []) => t.call('upload_stock', { p_token, p_columns: ['trade_name', 'strength', 'status', 'quantity', ...extra], p_rows });
  let r = await up([{ trade_name: 'Concor', strength: '5 mg', status: 'Low', quantity: 1, strips: 2 }, { trade_name: 'Abimol', strength: '500 mg', status: 'Available', quantity: '' },
    { trade_name: 'Nothing', strength: '1 mg', status: 'Low', quantity: 1 }], ['strips']);
  assert.equal(r.updated, 1); assert.equal(r.not_matched, 1); assert.deepEqual(r.bad_rows, ['Abimol 500 mg']);
  assert.deepEqual(await row(t, x), { status: 'low', quantity: 1, strips: 2 }); assert.equal((await row(t, y)).quantity, 9);
  r = await up([{ trade_name: 'Abimol', strength: '500 mg', status: 'Out of stock', quantity: '' }, { trade_name: 'Concor', strength: '5 mg', status: 'Many', quantity: 2 }]);
  assert.equal(r.updated, 1); assert.deepEqual(r.bad_rows, ['Concor 5 mg']);
  assert.equal((await row(t, y)).status, 'out');
});

dbTest('the total of an order stays when the price changes', async t => {
  const x = await t.shelf('Concor 5 mg', 10), a = await t.token(PATIENT);
  await t.sql('update medicines set price = 72 where id = $1', x.medicine.id);
  await t.call('place_order', { p_token: a, ...x.order, p_qty: 2, p_unit: 'strip', p_photo: 'data:image/jpeg;base64,AAAA', p_fulfil: 'delivery', p_address: '1 Test St' });
  const totals = async () => [(await t.call('my_reservations', { p_token: a }))[0].total, (await t.call('pending_requests', { p_token: await t.token(PHARMACIST) }))[0].total];
  assert.deepEqual(await totals(), [63, 63]);                                     // 2 x 24 + 15 delivery
  await t.sql('update medicines set price = 144 where id = $1', x.medicine.id);
  assert.deepEqual(await totals(), [63, 63]);
});

dbTest('the code is unique among the open orders of the pharmacy', async t => {
  const x = await t.shelf('Abimol 500 mg', 5), y = await t.shelf('Antinal 200 mg', 5), a = await t.token(PATIENT);
  // every code is taken by an open order, except 0042
  await t.sql(`insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, pickup_code, accepted_at)
    select (select id from users where phone = $1), $2, $3, 1, 'accepted', lpad(g::text, 4, '0'), now() from generate_series(0, 9999) g where g <> 42`, PATIENT, x.pharmacy.id, y.medicine.id);
  await t.user(P2);
  assert.equal((await t.call('place_order', { p_token: await t.token(P2), ...x.order })).code, '0042');
  await assert.rejects(t.sql('savepoint s').then(() => t.sql("update reservations set pickup_code = '0001' where pickup_code = '0002' and pharmacy_id = $1", x.pharmacy.id)), /duplicate key/);
  await t.sql('rollback to savepoint s');
  const src = await t.sql("select proname from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ 'random\\(\\)'");
  assert.deepEqual(src, []);
  assert.ok(a);
});

dbTest('a delivery needs the place of the patient, and a patient has at most 20 open orders', async t => {
  const x = await t.shelf('Abimol 500 mg', 40), a = await t.token(PATIENT);
  await fails(t.call('place_order', { p_token: a, ...x.order, p_fulfil: 'delivery', p_address: 'far away', p_lat: null, p_lng: null }), /Choose your place/);
  await t.sql(`insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, accepted_at)
    select (select id from users where phone = $1), $2, (select id from medicines order by id desc limit 1), 1, 'accepted', now() from generate_series(1, 20)`, PATIENT, x.pharmacy.id);
  await fails(t.call('place_order', { p_token: a, ...x.order }), /20 open orders/);
});

test('two orders at the same moment: the second waits for the first', async () => {
  const [a, b] = [await connect(), await connect()];
  try {
    const { rows: [s] } = await a.query(`select s.pharmacy_id, s.medicine_id from stock s join pharmacies p on p.id = s.pharmacy_id join medicines m on m.id = s.medicine_id
      where s.quantity >= 5 and p.status = 'approved' and not m.rx_only and not exists (select 1 from reservations r where r.pharmacy_id = p.id and r.medicine_id = m.id) limit 1`);
    const order = async (c, phone) => {
      await c.query('begin');
      const { rows: [{ r }] } = await c.query('select login($1, $2) r', [phone, 'Mawjood2026']);
      return () => c.query('select place_order($1, $2, $3, 2, null)', [r.token, s.pharmacy_id, s.medicine_id]);
    };
    await (await order(a, PATIENT))();                                          // done, but not committed yet
    await b.query("select set_config('lock_timeout', '400ms', false)");
    await b.query('begin');
    await b.query("insert into users (full_name, phone, area, role, pass_hash, phone_verified) select 'Second', '01234567809', area, 'patient', pass_hash, true from users where phone = $1", [PATIENT]);
    const { rows: [{ r }] } = await b.query('select login($1, $2) r', ['01234567809', 'Mawjood2026']);
    await assert.rejects(b.query('select place_order($1, $2, $3, 2, null)', [r.token, s.pharmacy_id, s.medicine_id]), /lock timeout/);
  } finally { for (const c of [a, b]) { await c.query('rollback').catch(() => {}); await c.end(); } }
});
