// Private photos (prescriptions and licenses): who may see one, which files are refused, and when they are deleted.
import { dbTest, accountTools, assert, fails, PATIENT, PHARMACIST, ADMIN, PASSWORD, PHOTO } from './helper.mjs';

const RX = 'Cipralex 10 mg';                                                    // needs a prescription
const rxOrder = async t => {
  const x = await t.shelf(RX, 10), pat = await t.token(PATIENT), pha = await t.token(PHARMACIST);
  assert.equal(x.medicine.rx_only, true);
  const photo = await t.photo(pat), r = await t.call('place_order', { p_token: pat, ...x.order, p_photo: photo });
  return { x, pat, pha, photo, order: r.id };
};
const tidy = async t => { await t.sql("delete from settings where key = 'photos_tidy'"); await t.photos('tidy', {}); return t.store.size; };
const see = (t, token, id) => t.photos('view', { token, id });

dbTest('only the pharmacy of the order and the patient see a prescription photo', async t => {
  const { pat, pha, photo } = await rxOrder(t);
  const [r] = await t.call('pending_requests', { p_token: pha });
  assert.equal(r.photo_id, photo); assert.equal(r.photo, undefined);             // the page gets a number, not the picture
  assert.equal((await see(t, pha, photo)).url, PHOTO); assert.equal((await see(t, pat, photo)).url, PHOTO);
  await t.user('01234567802'); await t.user('01234567803', 'pharmacist');
  for (const other of [await t.token('01234567802'), await t.token('01234567803'), await t.token(ADMIN)])
    assert.match((await see(t, other, photo)).error, /can not see this photo/);
  assert.match((await see(t, 'wrong', photo)).error, /log in again/i);
  assert.match((await see(t, pha, 'not-an-id')).error, /can not see this photo/);
  await fails(t.call('photo_view', { p_token: pha, p_id: photo }), /no function/);   // the path is never given to the browser
});

dbTest('a prescription order needs a photo that this patient sent', async t => {
  const x = await t.shelf(RX, 10), pat = await t.token(PATIENT);
  await t.user('01234567802'); const other = await t.photo(await t.token('01234567802'));
  for (const p_photo of [null, '', PHOTO, 'x', other]) await fails(t.call('place_order', { p_token: pat, ...x.order, p_photo }), /needs a prescription photo/);
});

dbTest('a file that is not a real photo is refused', async t => {
  const token = await t.token(PATIENT), up = (image, kind = 'rx') => t.photos('upload', { token, kind, image });
  for (const bad of ['', 'hello', 'data:text/html;base64,PGI+', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,PGI+aGVsbG88L2I+', 'data:image/jpeg;base64,/9j/' + 'A'.repeat(4_200_000)])
    assert.match((await up(bad)).error, /photo/i);
  assert.match((await up(PHOTO, 'license')).error, /pharmacist/);
  assert.match((await t.photos('upload', { token: 'wrong', kind: 'rx', image: PHOTO })).error, /log in again/i);
  assert.equal(t.store.size, 0);
  await t.sql(`insert into photos (kind, owner_id, path) select 'rx', id, 'x' || g from users, generate_series(1, 30) g where phone = $1`, PATIENT);
  assert.match((await up(PHOTO)).error, /30 photos a day/);
});

dbTest('the photo of an order is deleted 30 days after the order closed', async t => {
  const { pat, pha, photo, order } = await rxOrder(t);
  await t.sql("update photos set created_at = now() - interval '60 days'");
  assert.equal(await tidy(t), 1);                                                 // the order is still open
  await t.call('cancel_reservation', { p_token: pat, p_id: order });
  const closed = days => t.sql('update reservations set closed_at = now() - make_interval(days => $2) where id = $1', order, days);
  await closed(29); assert.equal(await tidy(t), 1);
  assert.equal((await see(t, pha, photo)).url, PHOTO);
  await closed(31); assert.equal(await tidy(t), 0);
  assert.equal((await t.one('select photo_id from reservations where id = $1', order)).photo_id, null);
  assert.match((await see(t, pha, photo)).error, /can not see/);
});

dbTest('a photo that was never used is deleted after a day', async t => {
  const id = await t.photo(await t.token(PATIENT)); assert.equal(await tidy(t), 1);
  await t.sql("update photos set created_at = now() - interval '25 hours'");
  await t.photos('tidy', {}); assert.equal(t.store.size, 1);                     // at most once in 10 minutes
  assert.equal(await tidy(t), 0);
  assert.equal((await t.one('select count(*)::int n from photos where id = $1', id)).n, 0);
});

dbTest('a license: only the admin and the owner see it, and it goes 90 days after a rejection', async t => {
  const { act, code } = accountTools(t), admin = await t.token(ADMIN), phone = '01234567801';
  const reg = { p_owner_name: 'Omar', p_phone: phone, p_password: PASSWORD, p_name: 'Nile', p_address: '5 Nile St', p_pharmacy_phone: '034567890', p_area: 'Smouha',
    p_lat: 31.21, p_lng: 29.95, p_opens: '09:00', p_closes: '02:00', p_closed_days: [], p_license: PHOTO, p_email: 'omar2@example.com' };
  assert.match((await act('register_pharmacy', { ...reg, p_password: 'x' })).error, /8 characters/); assert.equal(t.store.size, 0);   // nothing stays behind
  assert.deepEqual(await act('register_pharmacy', reg), { ok: true }); assert.equal(t.store.size, 1);
  await t.call('verify_account', { p_phone: phone, p_code: code() });
  const find = async () => (await t.call('pending_pharmacies', { p_token: admin })).find(p => p.owner_phone === phone), p = await find();
  const owner = await t.token(phone);
  assert.equal((await see(t, admin, p.license_id)).url, PHOTO); assert.equal((await see(t, owner, p.license_id)).url, PHOTO);
  assert.match((await see(t, await t.token(PHARMACIST), p.license_id)).error, /can not see/);

  await t.sql("update photos set created_at = now() - interval '200 days'"); assert.equal(await tidy(t), 1);   // still waiting
  await t.call('verify_pharmacy', { p_token: admin, p_id: p.id, p_approve: false, p_reason: 'not clear' });
  const ago = d => t.sql('update pharmacies set reviewed_at = now() - make_interval(days => $2) where id = $1', p.id, d);
  await ago(89); assert.equal(await tidy(t), 1);
  await ago(91); assert.equal(await tidy(t), 0);
  assert.equal((await t.call('my_pharmacy', { p_token: owner })).has_license, false);
});

dbTest('drawings of the demo pharmacies do not stop the real old photos from moving', async t => {
  await t.sql("update photos set image = null, path = 'x' where image is not null");
  await t.sql("insert into photos (kind, image, created_at) select 'license', 'data:image/svg+xml;utf8,<svg/>', now() + interval '1 minute' from generate_series(1, 15)");
  const { id } = await t.one("insert into photos (kind, image) values ('rx', $1) returning id", PHOTO);
  await tidy(t);
  assert.equal((await t.one('select image from photos where id = $1', id)).image, null); assert.equal(t.store.size, 1);
});

dbTest('old photos inside the database move to the storage', async t => {
  const { pha, photo } = await rxOrder(t); t.store.clear();
  await t.sql('update photos set image = $2, path = null where id = $1', photo, PHOTO);
  assert.equal((await see(t, pha, photo)).url, PHOTO);                            // it can be seen before the move too
  await tidy(t);
  assert.equal(t.store.size, 1);
  assert.equal((await t.one('select image from photos where id = $1', photo)).image, null);
  assert.equal((await see(t, pha, photo)).url, PHOTO);
});
