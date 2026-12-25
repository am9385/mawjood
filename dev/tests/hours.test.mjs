// Opening times: the 2 hours of a pickup count only while the pharmacy is open. And a rejected pharmacy that is sent again.
import { dbTest, accountTools, assert, fails, PATIENT, PHARMACIST, ADMIN, PASSWORD, PHOTO, HERE } from './helper.mjs';

const NIGHT = { opens: '09:00', closes: '02:00', closed: [] };                  // 9 AM - 2 AM
const ask = async (t, fn, { opens, closes, closed = [] }, at) => (await t.one(
  `select ${fn}(jsonb_populate_record(null::pharmacies, jsonb_build_object('opens', $1::text, 'closes', $2::text, 'closed_days', $3::int[])), $4::timestamptz) x`,
  opens, closes, closed, at)).x;
const iso = d => new Date(d).toISOString();

dbTest('the pickup time counts only opening hours', async t => {
  const by = async (h, at, want) => assert.equal(iso(await ask(t, '_pickup_by', h, at)), iso(want), `${JSON.stringify(h)} at ${at}`);
  await by(NIGHT, '2026-12-24 12:00+02', '2026-12-24 14:00+02');
  await by(NIGHT, '2026-12-24 05:00+02', '2026-12-24 11:00+02');                 // closed: starts at 9
  await by(NIGHT, '2026-12-25 01:00+02', '2026-12-25 10:00+02');                 // 1 hour tonight, 1 hour in the morning
  await by({ ...NIGHT, closed: [5] }, '2026-12-25 01:00+02', '2026-12-26 10:00+02');   // the night belongs to Thursday, Friday is closed
  await by(NIGHT, '2026-07-01 05:00+03', '2026-07-01 11:00+03');                 // summer time in Egypt
  await by({ opens: '00:00', closes: '00:00' }, '2026-12-24 23:30+02', '2026-12-25 01:30+02');
  await by({ opens: null, closes: null }, '2026-12-24 05:00+02', '2026-12-24 07:00+02');   // unknown times: as before
});

dbTest('open now, or when it opens', async t => {
  const state = (h, at) => ask(t, '_open_state', h, at);
  let s = await state(NIGHT, '2026-12-24 12:00+02'); assert.equal(s.open, true); assert.equal(iso(s.until), iso('2026-12-25 02:00+02'));
  s = await state(NIGHT, '2026-12-24 05:00+02'); assert.equal(s.open, false); assert.equal(iso(s.until), iso('2026-12-24 09:00+02'));
  s = await state({ ...NIGHT, closed: [5, 6] }, '2026-12-25 12:00+02'); assert.equal(s.open, false); assert.equal(iso(s.until), iso('2026-12-27 09:00+02'));
  assert.deepEqual(await state({ opens: '08:00', closes: '08:00' }, '2026-12-24 05:00+02'), { open: true, until: null });
  assert.equal(await state({ opens: null, closes: null }, '2026-12-24 05:00+02'), null);
});

dbTest('every sample pharmacy got real times from its old text', async t => {
  const rows = await t.sql('select working_hours, opens::text, closes::text from pharmacies');
  assert.ok(rows.length > 40);
  for (const r of rows) assert.ok(r.opens && r.closes, r.working_hours);
  assert.deepEqual((({ opens, closes }) => [opens, closes])(rows.find(r => r.working_hours === '9 AM - 12 AM')), ['09:00:00', '00:00:00']);
});

// the times around now in Cairo, so the pharmacy is closed for 3 more hours
const later = async (t, h) => (await t.one("select to_char(now() at time zone 'Africa/Cairo' + make_interval(hours => $1), 'HH24:MI') x", h)).x;

dbTest('an order in a closed pharmacy waits for it to open', async t => {
  const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT), pha = await t.token(PHARMACIST);
  const r = await t.call('set_opening_times', { p_token: pha, p_opens: await later(t, 3), p_closes: await later(t, 8), p_closed_days: [] });
  assert.match(r.hours, /^\d+(:\d\d)? [AP]M - \d+(:\d\d)? [AP]M$/);
  const s = await t.call('search_medicine', { p_token, p_query: 'Abimol', ...HERE, p_radius_km: 5 });
  assert.equal(s.results.find(p => p.pharmacy_id === x.pharmacy.id).open.open, false);
  const o = await t.call('place_order', { p_token, ...x.order });
  const mine = async () => (await t.call('my_reservations', { p_token }))[0];
  const hours = (new Date((await mine()).pickup_by) - Date.now()) / 36e5;
  assert.ok(hours > 4.9 && hours <= 5.01, String(hours));
  assert.match((await t.call('my_notifications', { p_token }))[0].body, /Please pick it up before \d\d\/\d\d \d\d:\d\d [AP]M\.$/);
  await t.sql("update reservations set pickup_by = now() - interval '1 minute' where id = $1", o.id);
  assert.equal((await mine()).status, 'expired');
});

dbTest('a change of the times does not move the orders that are already made', async t => {
  const x = await t.shelf('Abimol 500 mg', 10), p_token = await t.token(PATIENT), pha = await t.token(PHARMACIST);
  await t.call('place_order', { p_token, ...x.order });
  const by = async () => (await t.call('my_reservations', { p_token }))[0].pickup_by, before = await by();
  await t.call('set_opening_times', { p_token: pha, p_opens: await later(t, 3), p_closes: await later(t, 8), p_closed_days: [] });
  assert.equal(await by(), before);
});

dbTest('the opening times are checked', async t => {
  const p_token = await t.token(PHARMACIST), set = (p_opens, p_closes, p_closed_days = []) => t.call('set_opening_times', { p_token, p_opens, p_closes, p_closed_days });
  assert.equal((await set('09:30', '23:00', [5])).hours, '9:30 AM - 11 PM, closed Friday');
  assert.equal((await set('00:00', '00:00', [5, 6])).hours, '24 hours, closed Friday, Saturday');
  for (const bad of [['', '10:00'], ['25:00', '10:00'], [null, null]]) await fails(set(...bad), /opening times/);
  await fails(set('09:00', '10:00', [7]), /opening times/);
  await fails(set('09:00', '10:00', [0, 1, 2, 3, 4, 5, 6]), /at least one day/);
  await fails(t.call('set_opening_times', { p_token: await t.token(PATIENT), p_opens: '09:00', p_closes: '10:00', p_closed_days: [] }), /pharmacist/);
});

dbTest('a rejected pharmacist corrects the registration and sends it again', async t => {
  const { act, code } = accountTools(t), admin = await t.token(ADMIN), phone = '01234567801';
  const form = { p_name: 'Nile Pharmacy', p_address: '5 Nile St', p_pharmacy_phone: '034567890', p_area: 'Smouha', p_lat: 31.21, p_lng: 29.95,
    p_opens: '09:00', p_closes: '02:00', p_closed_days: [] };
  await act('register_pharmacy', { p_owner_name: 'Omar', p_phone: phone, p_password: PASSWORD, ...form, p_license: PHOTO, p_email: 'omar1@example.com' });
  await t.call('verify_account', { p_phone: phone, p_code: code() });
  const p_token = await t.token(phone), mine = () => t.call('my_pharmacy', { p_token });
  const again = o => t.call('resubmit_pharmacy', { p_token, ...form, p_license: null, ...o });
  const find = async () => (await t.call('pending_pharmacies', { p_token: admin })).find(p => p.owner_phone === phone);
  assert.equal((await find()).hours, '9 AM - 2 AM');
  await fails(again({}), /not rejected/);                                         // it still waits for the admin
  await t.call('verify_pharmacy', { p_token: admin, p_id: (await find()).id, p_approve: false, p_reason: 'The photo is not clear' });
  assert.equal(await find(), undefined);
  assert.equal((await mine()).has_license, true); assert.equal((await mine()).reject_reason, 'The photo is not clear');
  await fails(again({ p_name: ' ' }), /name of the pharmacy/);
  await fails(again({ p_license: 'data:text/html;base64,AAAA' }), /license/);
  await fails(again({ p_lat: null }), /pin the pharmacy/);
  const NEW = await t.photo(p_token, 'license');
  await again({ p_name: 'Nile Pharmacy 2', p_license: NEW });
  assert.equal((await mine()).status, 'pending');
  const p = await find();
  assert.equal(p.name, 'Nile Pharmacy 2'); assert.equal(p.license_id, NEW); assert.equal(p.last_reason, 'The photo is not clear');
  await t.call('verify_pharmacy', { p_token: admin, p_id: p.id, p_approve: true, p_reason: null });
  assert.equal((await mine()).status, 'approved');
  await fails(again({}), /not rejected/);
});
