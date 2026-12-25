import { dbTest, assert, fails, PATIENT, PHARMACIST, HERE } from './helper.mjs';

dbTest('pickup: order, code, the pharmacist closes it', async ({ call, token, shelf }) => {
  const { order } = await shelf('Abimol 500 mg', 20), pat = await token(PATIENT), pha = await token(PHARMACIST);
  const r = await call('place_order', { p_token: pat, ...order, p_qty: 2 });
  assert.match(r.code, /^\d{4}$/);
  const [mine] = await call('my_reservations', { p_token: pat });
  assert.equal(mine.status, 'accepted'); assert.equal(mine.pickup_code, r.code); assert.equal(mine.total, 48);
  const [theirs] = await call('pending_requests', { p_token: pha });
  assert.equal(theirs.id, r.id); assert.equal(theirs.packs, 2); assert.ok(!('pickup_code' in theirs), 'the pharmacist must ask the patient for the code');
  await fails(call('confirm_pickup', { p_token: pha, p_code: r.code === '1111' ? '2222' : '1111' }), /No open order has this code/);
  assert.equal((await call('confirm_pickup', { p_token: pha, p_code: r.code })).fulfil, 'pickup');
  assert.equal((await call('my_reservations', { p_token: pat }))[0].status, 'picked_up');
});

dbTest('amount limits: 10 packs, 30 strips, and never more than the pharmacy has', async ({ call, token, shelf }) => {
  const p_token = await token(PATIENT);
  const { order, medicine } = await shelf('Abimol 500 mg', 40);
  assert.equal(medicine.strips_per_pack, 2);
  const go = x => call('place_order', { p_token, ...order, ...x });
  for (const p_qty of [0, -1, null]) await fails(go({ p_qty }), /how many you need/);
  await fails(go({ p_qty: 11 }), /up to 10 packs/);
  await fails(go({ p_qty: 31, p_unit: 'strip' }), /up to 30 strips/);
  await shelf('Abimol 500 mg', 3, 'low');
  await fails(go({ p_qty: 4 }), /up to 3 packs/);
  await fails(go({ p_qty: 7, p_unit: 'strip' }), /up to 6 strips/);
  await go({ p_qty: 3 });
  await fails(go({}), /already have an open order|not available/);
});

dbTest('a medicine without strips is sold as a pack only, and an empty shelf sells nothing', async ({ call, token, shelf }) => {
  const p_token = await token(PATIENT);
  let { order } = await shelf('Avamys 27.5 mcg', 5);
  await fails(call('place_order', { p_token, ...order, p_unit: 'strip', p_photo: null }), /whole pack only/);
  ({ order } = await shelf('Abimol 500 mg', 0, 'out'));
  await fails(call('place_order', { p_token, ...order }), /not available/);
});

dbTest('a prescription medicine needs the photo, and the pharmacist sees it', async ({ call, token, shelf, photo }) => {
  const p_token = await token(PATIENT), { order } = await shelf('Ator 20 mg', 10);
  await fails(call('place_order', { p_token, ...order }), /needs a prescription photo/);
  const p_photo = await photo(p_token);
  await call('place_order', { p_token, ...order, p_photo });
  const [r] = await call('pending_requests', { p_token: await token(PHARMACIST) });
  assert.equal(r.rx_only, true); assert.equal(r.photo_id, p_photo);
});

dbTest('delivery: address, distance, fee, sent out, closed with the code', async ({ call, token, shelf }) => {
  const pat = await token(PATIENT), pha = await token(PHARMACIST), { order } = await shelf('Abimol 500 mg', 20);
  const go = x => call('place_order', { p_token: pat, ...order, p_fulfil: 'delivery', p_address: '12 Test St', ...x });
  await fails(go({ p_address: ' ' }), /delivery address/);
  await fails(go({ p_lat: 31.0905, p_lng: 29.76 }), /delivers within 7(\.0)? km only/);
  const r = await go();
  assert.equal(r.fee, 15);
  await call('send_out', { p_token: pha, p_id: r.id });
  await fails(call('send_out', { p_token: pha, p_id: r.id }), /not waiting to be sent/);
  await fails(call('cancel_reservation', { p_token: pat, p_id: r.id }), /can not be cancelled/);
  assert.equal((await call('my_reservations', { p_token: pat }))[0].total, 39);
  assert.equal((await call('confirm_pickup', { p_token: pha, p_code: r.code })).fulfil, 'delivery');
  assert.equal((await call('my_reservations', { p_token: pat }))[0].status, 'delivered');
});

dbTest('shipping only from another governorate, with its fee and days', async ({ call, token, shelf }) => {
  const p_token = await token(PATIENT), { order } = await shelf('Abimol 500 mg', 20);
  const go = x => call('place_order', { p_token, ...order, p_fulfil: 'shipping', p_address: '12 Test St', ...x });
  await fails(go(), /in your city/);
  const r = await go({ p_lat: 30.0459, p_lng: 31.2421 });                          // the patient is in Cairo, about 180 km away
  assert.equal(r.ship_days, 2); assert.equal(r.fee, 75);
  const [o] = await call('pending_requests', { p_token: await token(PHARMACIST) });
  assert.equal(o.patient_city, 'Cairo'); assert.equal(o.fulfil, 'shipping');
});

dbTest('a pickup that nobody took expires after 2 hours', async ({ call, token, shelf, sql }) => {
  const p_token = await token(PATIENT), { order } = await shelf('Abimol 500 mg', 20);
  const r = await call('place_order', { p_token, ...order });
  await sql("update reservations set accepted_at = now() - interval '119 minutes' where id = $1", r.id);
  assert.equal((await call('my_reservations', { p_token }))[0].status, 'accepted');
  await sql("update reservations set accepted_at = now() - interval '121 minutes' where id = $1", r.id);
  assert.equal((await call('my_reservations', { p_token }))[0].status, 'expired');
  await fails(call('confirm_pickup', { p_token: await token(PHARMACIST), p_code: r.code }), /No open order/);
  assert.equal((await call('my_notifications', { p_token }))[0].title.includes('expired'), true);
});

dbTest('the pharmacist cancels with a reason; another patient can not touch the order', async ({ call, token, shelf, user }) => {
  const p_token = await token(PATIENT), pha = await token(PHARMACIST), { order } = await shelf('Abimol 500 mg', 20);
  const r = await call('place_order', { p_token, ...order });
  await user('01234567890');
  await fails(call('cancel_reservation', { p_token: await token('01234567890'), p_id: r.id }), /can not be cancelled/);
  await fails(call('cancel_order', { p_token: pha, p_id: r.id, p_reason: ' ' }), /write the reason/);
  await call('cancel_order', { p_token: pha, p_id: r.id, p_reason: 'sold' });
  const [o] = await call('my_reservations', { p_token });
  assert.equal(o.status, 'rejected'); assert.equal(o.reason, 'sold'); assert.equal(o.pickup_code, null);
});
