// Consent before a prescription goes to the AI, how long personal data stays, and deleting an account.
import { dbTest, assert, fails, PATIENT, PHARMACIST, ADMIN, PASSWORD, HERE } from './helper.mjs';

const ME = '01234567802', DOC = '01234567803';

dbTest('the AI reads a prescription only after the patient agreed, and he can take it back', async t => {
  await t.user(ME); const p_token = await t.token(ME);
  await fails(t.service('rx_read_start', { p_token }), /agree first/);
  assert.equal((await t.one('select count(*)::int n from prescription_reads r join users u on u.id = r.patient_id where phone = $1', ME)).n, 0);
  assert.equal((await t.call('my_account', { p_token })).ai_consent, false);
  await t.call('set_ai_consent', { p_token, p_agree: true });
  assert.equal((await t.call('my_account', { p_token })).ai_consent, true);
  assert.ok((await t.service('rx_read_start', { p_token })).length > 100);
  await t.call('set_ai_consent', { p_token, p_agree: false });
  await fails(t.service('rx_read_start', { p_token }), /agree first/);
});

dbTest('a patient deletes the account: nothing personal stays, the pharmacy keeps a nameless order', async t => {
  const x = await t.shelf('Cipralex 10 mg', 10), id = await t.user(ME); let p_token = await t.token(ME);
  await t.sql("update users set email = 'me@example.com', full_name = 'Sara Test' where id = $1", id);
  await t.call('save_location', { p_token, p_where: 'x', p_lat: 31.2, p_lng: 29.9, p_label: 'home' });
  await t.call('search_medicine', { p_token, p_query: 'Panadol', ...HERE, p_radius_km: 5 });
  await t.sql('insert into alerts (patient_id, medicine_id, lat, lng) values ($1, $2, 31.2, 29.9)', id, x.medicine.id);
  const photo = await t.photo(p_token);
  const o = await t.call('place_order', { p_token, ...x.order, p_photo: photo, p_fulfil: 'delivery', p_address: '7 Secret St' });
  const del = p_password => t.call('delete_account', { p_token, p_password });
  await fails(del('wrong-password'), /password is not right/);
  await fails(del(PASSWORD), /open order/);
  await t.call('cancel_reservation', { p_token, p_id: o.id });
  assert.deepEqual(await del(PASSWORD), { ok: true });

  await fails(t.call('my_account', { p_token }), /log in again/);
  await fails(t.call('login', { p_phone: ME, p_password: PASSWORD }), /Wrong phone/);
  const u = await t.one('select * from users where id = $1', id);
  assert.deepEqual([u.full_name, u.phone, u.email, u.area, u.loc_lat, u.loc_label, u.pass_hash], ['Deleted account', null, null, null, null, null, '']);
  const r = await t.one('select * from reservations where id = $1', o.id);
  assert.deepEqual([r.delivery_address, r.photo_id, r.status], [null, null, 'cancelled']);
  for (const table of ['sessions where user_id', 'alerts where patient_id', 'notifications where user_id', 'prescription_reads where patient_id', 'searches where patient_id', 'medicine_lookups where patient_id'])
    assert.equal((await t.one(`select count(*)::int n from ${table} = $1`, id)).n, 0, table);
  await t.sql("delete from settings where key = 'photos_tidy'"); await t.photos('tidy', {}); assert.equal(t.store.size, 0);

  await t.user(ME); p_token = await t.token(ME);                                  // the number is free again, and the new account is empty
  assert.deepEqual(await t.call('my_reservations', { p_token }), []);
});

dbTest('a pharmacist deletes the account: the pharmacy leaves the search, the orders of patients stay', async t => {
  const pat = await t.token(PATIENT), doc = await t.token(PHARMACIST), x = await t.shelf('Abimol 500 mg', 10);
  await t.sql('update users set phone = $1 where phone = $2', DOC, PHARMACIST);   // the demo number itself can not be deleted
  const o = await t.call('place_order', { p_token: pat, ...x.order });
  const del = () => t.call('delete_account', { p_token: doc, p_password: PASSWORD });
  await fails(del(), /open order/);
  await t.call('cancel_reservation', { p_token: pat, p_id: o.id });
  await del();
  const p = await t.one('select * from pharmacies where id = $1', x.pharmacy.id);
  assert.deepEqual([p.status, p.license_id], ['hidden', null]);
  assert.equal((await t.one('select count(*)::int n from stock where pharmacy_id = $1', x.pharmacy.id)).n, 0);
  const s = await t.call('search_medicine', { p_token: pat, p_query: 'Abimol', ...HERE, p_radius_km: 50 });
  assert.ok(!s.results.some(r => r.pharmacy_id === x.pharmacy.id));
  assert.ok((await t.call('my_reservations', { p_token: pat })).some(r => r.id === o.id));
});

dbTest('the shared demo accounts and the admin can not be deleted', async t => {
  await fails(t.call('delete_account', { p_token: await t.token(PATIENT), p_password: PASSWORD }), /demo account/);
  await fails(t.call('delete_account', { p_token: await t.token(ADMIN), p_password: PASSWORD }), /admin/);
});

dbTest('personal data is forgotten after its time', async t => {
  const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT), { id } = await t.one('select id from users where phone = $1', PATIENT);
  const o = await t.call('place_order', { p_token, ...x.order, p_fulfil: 'delivery', p_address: '7 Secret St' });
  await t.sql("insert into searches (patient_id, query, area, lat, lng, found, created_at) select $1, 'zz' || d, 'Smouha', 31.2, 29.9, true, now() - make_interval(days => d) from unnest(array[89, 91]) d", id);
  await t.sql("insert into notifications (user_id, title, body, created_at) select $1, 'zz' || d, 'b', now() - make_interval(days => d) from unnest(array[89, 91]) d", id);
  const run = async () => { await t.sql("delete from settings where key = 'forget'"); await t.sql('select expire_old()'); };
  await run();
  const rows = await t.sql("select query, patient_id is null as gone, lat is null as nowhere, area from searches where query in ('zz89', 'zz91') order by 1");
  assert.deepEqual(rows, [{ query: 'zz89', gone: false, nowhere: false, area: 'Smouha' }, { query: 'zz91', gone: true, nowhere: true, area: 'Smouha' }]);
  assert.deepEqual((await t.sql("select title from notifications where title like 'zz%'")).map(n => n.title), ['zz89']);
  const address = async () => (await t.one('select delivery_address a from reservations where id = $1', o.id)).a;
  assert.equal(await address(), '7 Secret St');
  await t.call('cancel_reservation', { p_token, p_id: o.id });
  await t.sql("update reservations set closed_at = now() - interval '29 days' where id = $1", o.id); await run(); assert.equal(await address(), '7 Secret St');
  await t.sql("update reservations set closed_at = now() - interval '31 days' where id = $1", o.id); await run(); assert.equal(await address(), null);
});
