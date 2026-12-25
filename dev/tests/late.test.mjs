// Deliveries and shipments that nobody sent, or that never arrived. And the saved place of a patient.
import { dbTest, assert, fails, PATIENT, PHARMACIST, ADMIN } from './helper.mjs';

const CAIRO = { p_lat: 30.0459, p_lng: 31.2421 };
const stockOf = async (t, x) => (await t.one('select quantity from stock where pharmacy_id = $1 and medicine_id = $2', x.pharmacy.id, x.medicine.id)).quantity;
const age = (t, id, column, text) => t.sql(`update reservations set ${column} = now() - $2::interval where id = $1`, id, text);

for (const [fulfil, place, alive, dead] of [['delivery', {}, '23 hours', '25 hours'], ['shipping', CAIRO, '47 hours', '49 hours']]) {
  dbTest(`a ${fulfil} that is not sent out ends after ${fulfil === 'delivery' ? 24 : 48} hours`, async t => {
    const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT), pha = await t.token(PHARMACIST);
    const r = await t.call('place_order', { p_token, ...x.order, ...place, p_qty: 2, p_fulfil: fulfil, p_address: '1 Test St' });
    const status = async () => (await t.call('my_reservations', { p_token }))[0].status;
    await age(t, r.id, 'accepted_at', alive); assert.equal(await status(), 'accepted');
    assert.equal((await t.call('pending_requests', { p_token: pha }))[0].hours_left, 1);
    await age(t, r.id, 'accepted_at', dead); assert.equal(await status(), 'expired');
    assert.equal(await stockOf(t, x), 10);
    const [n] = await t.call('my_notifications', { p_token });
    assert.match(n.title, /Order ended/); assert.match(n.body, new RegExp(`did not send it in ${fulfil === 'delivery' ? 24 : 48} hours`));
    assert.match((await t.call('my_notifications', { p_token: pha }))[0].title, /Order ended/);
  });

  dbTest(`a ${fulfil} on the way never closes alone; the admin sees it when it is late`, async t => {
    const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT), pha = await t.token(PHARMACIST), admin = await t.token(ADMIN);
    const r = await t.call('place_order', { p_token, ...x.order, ...place, p_fulfil: fulfil, p_address: '1 Test St' });
    await t.call('send_out', { p_token: pha, p_id: r.id });
    const late = () => t.call('late_orders', { p_token: admin });
    const days = fulfil === 'delivery' ? 3 : r.ship_days + 5;
    await age(t, r.id, 'accepted_at', '30 days');
    await age(t, r.id, 'out_at', `${days} days -1 hours`); assert.deepEqual(await late(), []);
    await age(t, r.id, 'out_at', `${days} days 1 hours`);
    const [l] = await late();
    assert.equal(l.id, r.id); assert.equal(l.days, days); assert.equal(l.patient_phone, PATIENT); assert.ok(l.pharmacy_phone);
    assert.equal((await t.call('my_reservations', { p_token }))[0].status, 'on_the_way');
    assert.equal((await t.call('pending_requests', { p_token: pha }))[0].late, true);
    await fails(t.call('late_orders', { p_token: pha }), /admin/);
    await t.call('confirm_pickup', { p_token: pha, p_code: r.code }); assert.deepEqual(await late(), []);
  });
}

dbTest('an old request that nobody answered ends after 24 hours', async t => {
  const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT);
  await t.sql("insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, created_at) select id, $2, $3, 1, 'waiting', now() - interval '25 hours' from users where phone = $1", PATIENT, x.pharmacy.id, x.medicine.id);
  assert.equal((await t.call('my_reservations', { p_token }))[0].status, 'expired');
  assert.equal(await stockOf(t, x), 10);                                          // it never held anything
});

dbTest('a patient can save a place anywhere in Egypt', async t => {
  const p_token = await t.token(PATIENT), save = (p_lat, p_lng) => t.call('save_location', { p_token, p_where: 'me', p_lat, p_lng, p_label: 'x' });
  for (const [a, b] of [[31.2192, 29.9425], [30.0459, 31.2421], [24.09, 32.9]]) { await save(a, b); assert.equal((await t.call('my_location', { p_token })).lat, a); }
  for (const [a, b] of [[51.5, 0], [null, 31]]) await fails(save(a, b), /outside Egypt/);
});
