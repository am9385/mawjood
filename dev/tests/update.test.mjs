// 4B.2: a rehearsal of the update of the live site. A second local database (mawjood_rehearsal) gets the migrations 001 to 033 like the live one,
// then accounts, open orders and photos made with the OLD functions, then the migrations 034 to the last. Nothing may be lost.
import { test, before, after } from 'node:test';
import { build, migrate, drop } from '../build-db.mjs';
import { rpc } from '../conn.mjs';
import { assert, tools, fails, accountTools, PASSWORD, PHOTO, HERE, PATIENT, PHARMACIST, ADMIN } from './helper.mjs';

const DB = 'mawjood_rehearsal', LICENSE = 'data:image/png;base64,iVBORw0KGgo=';
const OLD = '01234567801', OTHER = '01234567802', NEWCOMER = '01234567803', OWNER = '01234567804', REFUSED = '01234567805', NIGHT = '01234567806';
let db, was, now;                                                                // was / now: a picture of the tables before and after
const o = {}, tok = {};                                                          // the old orders and the old sessions
const q = async (s, ...v) => (await db.query(s, v)).rows, one = async (s, ...v) => (await q(s, ...v))[0];
const old = (name, args) => rpc(db, name, args, 'anon');
const smsCode = async phone => (await one('select body from sms_outbox where phone = $1 order by id desc limit 1', phone)).body.match(/\d{6}/)[0];

const TABLES = ['users', 'pharmacies', 'medicines', 'stock', 'reservations', 'alerts', 'notifications', 'searches', 'sessions', 'wrong_stock_reports', 'governorates', 'medicine_lookups', 'prescription_reads'];
const picture = async () => { const p = {}; for (const t of TABLES) p[t] = (await q(`select to_jsonb(x) r from ${t} x`)).map(x => x.r); return p; };
const key = (t, r) => t === 'stock' ? `${r.pharmacy_id}/${r.medicine_id}` : t === 'governorates' ? r.name : t === 'sessions' ? r.token : r.id;

before(async () => {
  db = await build(DB, 33);
  // accounts: open ones, one that never wrote its code, a waiting pharmacy, a refused one, one with free text as the opening times
  for (const p of [OLD, OTHER]) {
    await old('register_patient', { p_name: 'Old patient', p_phone: p, p_area: 'Sidi Gaber', p_password: PASSWORD });
    await old('verify_phone', { p_phone: p, p_code: await smsCode(p) });
  }
  await old('register_patient', { p_name: 'Half way', p_phone: NEWCOMER, p_area: 'Sidi Gaber', p_password: PASSWORD });
  for (const [phone, hours] of [[OWNER, '9 AM - 11 PM'], [REFUSED, '24 hours'], [NIGHT, 'every day but Friday']])
    await old('register_pharmacy', { p_owner_name: 'Owner', p_phone: phone, p_password: PASSWORD, p_name: 'Pharmacy ' + phone, p_address: 'Street 1', p_pharmacy_phone: '0345678901',
      p_hours: hours, p_area: 'Sidi Gaber', p_lat: HERE.p_lat, p_lng: HERE.p_lng, p_license: LICENSE });
  await q("update pharmacies set status = 'rejected', reject_reason = 'The photo is not clear' where owner_id = (select id from users where phone = $1)", REFUSED);
  await q("update pharmacies set status = 'approved' where owner_id = (select id from users where phone = $1)", NIGHT);
  for (const p of [OLD, OTHER, PATIENT, PHARMACIST, ADMIN, NIGHT]) tok[p] = (await old('login', { p_phone: p, p_password: PASSWORD })).token;

  // stock: exact numbers, and two rows that the old site allowed and the new one does not
  const { id: ph } = await one('select p.id from pharmacies p join users u on u.id = p.owner_id where u.phone = $1', PHARMACIST);
  const meds = await q('select id, price, strips_per_pack from medicines where on_market and not needs_review and not rx_only and strips_per_pack is not null and price is not null order by id limit 9');
  const { id: rx } = await one('select id from medicines where on_market and not needs_review and rx_only and price is not null order by id limit 1');
  for (const m of [...meds.map(m => m.id), rx]) await q(`insert into stock (pharmacy_id, medicine_id, status, quantity) values ($1, $2, 'available', 6)
    on conflict (pharmacy_id, medicine_id) do update set status = 'available', quantity = 6`, ph, m);
  Object.assign(o, { ph, meds, rx });

  // open orders of every kind
  const put = async (phone, i, more = {}) => (await old('place_order', { p_token: tok[phone], p_pharmacy: ph, p_medicine: meds[i]?.id ?? rx, p_qty: 2, p_photo: null, ...HERE, ...more })).id;
  o.pickup = await put(OLD, 0);
  o.strips = await put(OLD, 1, { p_unit: 'strip', p_qty: 1 });
  o.photo = await put(OLD, -1, { p_photo: PHOTO, p_qty: 1 });
  o.delivery = await put(OLD, 2, { p_fulfil: 'delivery', p_address: 'Street 5' });
  o.road = await put(OLD, 3, { p_fulfil: 'delivery', p_address: 'Street 5' });
  await old('send_out', { p_token: tok[PHARMACIST], p_id: o.road });
  o.forgotten = await put(OTHER, 4, { p_fulfil: 'delivery', p_address: 'Street 7' });
  await q("update reservations set accepted_at = now() - interval '3 days', created_at = now() - interval '3 days' where id = $1", o.forgotten);
  o.twin = await put(OTHER, 5);                                                   // the same code as another open order
  await q('update reservations set pickup_code = (select pickup_code from reservations where id = $1) where id = $2', o.pickup, o.twin);
  o.toCancel = await put(OTHER, 6);
  o.short = await put(OTHER, 7, { p_qty: 5 });                                    // the pharmacist sold the rest: less on the shelf than the order needs
  await q('update stock set quantity = 3 where pharmacy_id = $1 and medicine_id = $2', ph, meds[7].id);
  o.last = await put(OTHER, 8, { p_qty: 6 });                                     // the order takes everything
  const patient = (await one('select id from users where phone = $1', PATIENT)).id;
  o.donePhoto = (await one('insert into prescription_photos (image) values ($1) returning id', PHOTO)).id;
  o.done = (await one(`insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, photo_id, created_at, accepted_at, closed_at)
    values ($1, $2, $3, 1, 'picked_up', $4, now() - interval '6 days', now() - interval '6 days', now() - interval '5 days') returning id`, patient, ph, rx, o.donePhoto)).id;
  o.waiting = (await one("insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status) values ($1, $2, $3, 1, 'waiting') returning id", patient, ph, meds[5].id)).id;
  const outs = await q("select pharmacy_id p, medicine_id m from stock where pharmacy_id <> $1 and status = 'out' limit 2", ph);
  await q("update stock set status = 'available', quantity = 0 where pharmacy_id = $1 and medicine_id = $2", outs[0].p, outs[0].m);
  await q('update stock set quantity = 4 where pharmacy_id = $1 and medicine_id = $2', outs[1].p, outs[1].m);

  // an alert, the same report twice
  await q('insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select id, $1, $2, $3, 5 from users where phone = $4', meds[5].id, HERE.p_lat, HERE.p_lng, OLD);
  for (let i = 0; i < 2; i++) await q("insert into wrong_stock_reports (patient_id, pharmacy_id, medicine_id, note) select id, $1, $2, 'not there' from users where phone = $3", ph, meds[0].id, OLD);

  was = await picture();
  was.photos = await q('select id, image from prescription_photos');
  was.licenses = await q("select id, license_image from pharmacies where coalesce(license_image, '') <> ''");
  await migrate(db, 34);
  now = await picture();
});
after(async () => { await db?.end(); await drop(DB); });

// one test = one transaction on the updated copy that is rolled back
const step = (name, fn) => test(name, async () => {
  await db.query('begin');
  try { await fn(tools(db)); } finally { await db.query('rollback'); }
});
const order = id => one('select * from reservations where id = $1', id);
const stock = m => one('select status, quantity, strips from stock where pharmacy_id = $1 and medicine_id = $2', o.ph, m);

test('update: no row is lost in any table', () => {
  for (const t of TABLES) {
    const have = new Set(now[t].map(r => key(t, r)));
    assert.deepEqual(was[t].filter(r => !have.has(key(t, r))).map(r => key(t, r)), [], t);
    assert.ok(was[t].length > 0 || ['medicine_lookups', 'prescription_reads'].includes(t), t + ' was empty, so it proves nothing');
  }
});

test('update: the old columns keep their values, except the changes we know', () => {
  // what the update changes on purpose; each one is checked below
  const known = { pharmacies: ['license_image'], wrong_stock_reports: ['status', 'reviewed_at'], stock: ['status', 'quantity'], reservations: ['pickup_code'] };
  for (const t of TABLES) {
    const by = new Map(now[t].map(r => [key(t, r), r]));
    for (const r of was[t]) for (const [k, v] of Object.entries(r))
      if (!known[t]?.includes(k)) assert.deepEqual(by.get(key(t, r))[k], v, `${t}.${k} of ${key(t, r)}`);
  }
  const codes = was.reservations.filter(r => now.reservations.find(n => n.id === r.id).pickup_code !== r.pickup_code).map(r => r.id);
  assert.equal(codes.length, 1);                                                 // only one of the two orders with the same code
  assert.ok([o.pickup, o.twin].includes(codes[0]));
  const after = new Map(now.stock.map(r => [key('stock', r), r]));
  const ours = was.stock.filter(r => { const n = after.get(key('stock', r)); return n.quantity !== r.quantity || n.status !== r.status; });
  assert.ok(ours.every(r => r.pharmacy_id === o.ph || (r.status === 'out') !== (r.quantity === 0)), 'a stock row changed without a reason');
});

test('update: every photo is still there and belongs to its patient or pharmacy', async () => {
  const photos = await q('select * from photos');
  for (const p of was.photos) assert.equal(photos.find(x => x.id === p.id)?.image, p.image);
  const rx = photos.find(x => x.id === now.reservations.find(r => r.id === o.photo).photo_id);
  assert.equal(rx.owner_id, now.users.find(u => u.phone === OLD).id);
  for (const l of was.licenses) {
    const p = now.pharmacies.find(x => x.id === l.id);
    assert.equal(photos.find(x => x.id === p.license_id)?.image, l.license_image);
  }
  assert.ok(was.licenses.length >= 3);
});

step('update: the old accounts log in with the old password, and who was inside stays inside', async t => {
  for (const p of [OLD, PATIENT, PHARMACIST, ADMIN, NIGHT]) {
    const r = await t.call('login', { p_phone: p, p_password: PASSWORD });
    assert.ok(r.token, p + ' ' + r.error);
    if (p === OLD) assert.equal(r.needs_email, true);
  }
  assert.ok(await t.call('me', { p_token: tok[OLD] }));
});

step('update: an account that never wrote its old code can register again with an email', async t => {
  const a = accountTools(t);
  assert.ok((await t.call('login', { p_phone: NEWCOMER, p_password: PASSWORD })).error);
  await a.act('register_patient', { p_name: 'Half way', p_phone: NEWCOMER, p_area: 'Sidi Gaber', p_password: PASSWORD, p_email: 'half@example.com' });
  assert.equal(a.mails.length, 1);
  assert.ok((await t.call('verify_account', { p_phone: NEWCOMER, p_code: a.code() })).token);
});

step('update: the patient sees all the old orders with a price, and the pharmacist sees them too', async t => {
  const list = JSON.stringify(await t.call('my_reservations', { p_token: tok[OLD] }));
  for (const k of ['pickup', 'strips', 'photo', 'delivery', 'road']) assert.ok(list.includes(o[k]), k);
  const m = o.meds[1], strips = await order(o.strips);
  assert.equal(strips.items_total, Math.round(m.price / m.strips_per_pack * 100) / 100);
  const seen = JSON.stringify(await t.call('pending_requests', { p_token: tok[PHARMACIST] }));
  for (const k of ['pickup', 'strips', 'photo', 'delivery', 'road', 'twin', 'waiting']) assert.ok(seen.includes(o[k]), k);
});

step('update: an old pickup, a delivery on the way and a new delivery can be finished with their codes', async t => {
  for (const [id, end] of [[o.pickup, 'picked_up'], [o.twin, 'picked_up'], [o.road, 'delivered']]) {
    await t.call('confirm_pickup', { p_token: tok[PHARMACIST], p_code: (await order(id)).pickup_code });
    assert.equal((await order(id)).status, end);
  }
  await t.call('send_out', { p_token: tok[PHARMACIST], p_id: o.delivery });
  await t.call('confirm_pickup', { p_token: tok[PHARMACIST], p_code: (await order(o.delivery)).pickup_code });
  assert.equal((await order(o.delivery)).status, 'delivered');
});

step('update: a waiting order of the old way can be accepted', async t => {
  await t.call('decide', { p_token: tok[PHARMACIST], p_id: o.waiting, p_accept: true, p_reason: null });
  assert.equal((await order(o.waiting)).status, 'accepted');
});

step('update: the amount of an old open order is taken out of the stock, so it is not sold twice', async () => {
  assert.deepEqual(await stock(o.meds[0].id), { status: 'available', quantity: 4, strips: 0 });
  const m = o.meds[1];
  assert.deepEqual(await stock(m.id), { status: 'available', quantity: 5, strips: m.strips_per_pack - 1 });
  assert.deepEqual(await stock(o.meds[8].id), { status: 'out', quantity: 0, strips: 0 });
  assert.equal((await order(o.pickup)).held, true);
});

step('update: an old order that is cancelled gives its amount back, exactly once', async t => {
  await t.call('cancel_reservation', { p_token: tok[OTHER], p_id: o.toCancel });
  assert.deepEqual(await stock(o.meds[6].id), { status: 'available', quantity: 6, strips: 0 });
  await t.call('cancel_reservation', { p_token: tok[OLD], p_id: o.strips });
  assert.deepEqual(await stock(o.meds[1].id), { status: 'available', quantity: 6, strips: 0 });
  await t.call('cancel_reservation', { p_token: tok[OTHER], p_id: o.last });
  assert.deepEqual(await stock(o.meds[8].id), { status: 'available', quantity: 6, strips: 0 });
});

step('update: when the shelf has less than the old order needs, nothing is held and nothing is invented later', async t => {
  assert.deepEqual(await stock(o.meds[7].id), { status: 'available', quantity: 3, strips: 0 });
  await t.call('cancel_reservation', { p_token: tok[OTHER], p_id: o.short });
  assert.deepEqual(await stock(o.meds[7].id), { status: 'available', quantity: 3, strips: 0 });
});

step('update: the clean-up after the update closes only the forgotten delivery and tells both sides', async t => {
  await t.sql('select expire_old()');
  const ended = (await t.sql("select id from reservations where status = 'expired'")).map(r => r.id);
  assert.deepEqual(ended, [o.forgotten]);
  assert.deepEqual(await stock(o.meds[4].id), { status: 'available', quantity: 6, strips: 0 });
  assert.equal((await t.one("select count(*) n from notifications where title = 'Order ended'")).n, 2);
});

step('update: the old photos move to the private place, and the right people still see them', async t => {
  assert.deepEqual(await t.photos('tidy'), { ok: true });
  const rx = (await order(o.photo)).photo_id, row = await t.one('select * from photos where id = $1', rx);
  assert.equal(row.image, null);
  assert.equal(t.store.get(row.path), PHOTO);
  assert.equal((await t.photos('view', { token: tok[OLD], id: rx })).url, PHOTO);
  assert.equal((await t.photos('view', { token: tok[PHARMACIST], id: rx })).url, PHOTO);
  assert.match((await t.photos('view', { token: tok[OTHER], id: rx })).error, /can not see/);
  const lic = (await t.one('select license_id id from pharmacies p join users u on u.id = p.owner_id where u.phone = $1', OWNER)).id;
  assert.equal((await t.photos('view', { token: tok[ADMIN], id: lic })).url, LICENSE);
  assert.ok(await t.one('select 1 from photos where id = $1', o.donePhoto), 'the order closed 5 days ago, so its photo stays 25 days more');
});

step('update: the opening times are read, and the admin still sees the pharmacy that waits', async t => {
  const p = await t.one('select p.id, opens::text, closes::text from pharmacies p join users u on u.id = p.owner_id where u.phone = $1', OWNER);
  assert.deepEqual([p.opens, p.closes], ['09:00:00', '23:00:00']);
  assert.ok(JSON.stringify(await t.call('pending_pharmacies', { p_token: tok[ADMIN] })).includes(p.id), 'the admin saw it before the update, so it must not disappear');
});

step('update: a pharmacy whose opening times are only a text still takes orders', async t => {
  const { id } = await t.one('select p.id from pharmacies p join users u on u.id = p.owner_id where u.phone = $1', NIGHT);
  await t.call('set_stock', { p_token: tok[NIGHT], p_medicine: o.meds[0].id, p_status: 'available', p_quantity: 5 });
  const r = await t.call('place_order', { p_token: tok[PATIENT], p_pharmacy: id, p_medicine: o.meds[0].id, p_qty: 1, p_photo: null, ...HERE });
  assert.match(r.code, /^\d{4}$/);
});

step('update: the old alert still works', async t => {
  await t.call('set_stock', { p_token: tok[PHARMACIST], p_medicine: o.meds[5].id, p_status: 'out', p_quantity: 0 });
  const r = await t.call('set_stock', { p_token: tok[PHARMACIST], p_medicine: o.meds[5].id, p_status: 'available', p_quantity: 5 });
  assert.ok(r.alerts_sent >= 1);
});

step('update: a prescription medicine still needs its photo', async t => {
  await fails(t.call('place_order', { p_token: tok[PATIENT], p_pharmacy: o.ph, p_medicine: o.rx, p_qty: 1, p_photo: null, ...HERE }), /prescription photo/);
});
