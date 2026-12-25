// Problems found by the second review of phases 0 to 4 (4B.1). Each test failed before migration 049.
import { test } from 'node:test';
import { dbTest, assert, fails, connect, accountTools, PATIENT, PHARMACIST, ADMIN, PASSWORD, HERE } from './helper.mjs';
import { swapAmount } from '../../web/js/amount.js';

const P2 = '01234567801';
const shelfRow = (t, x) => t.one('select status, quantity, strips from stock where pharmacy_id = $1 and medicine_id = $2', x.pharmacy.id, x.medicine.id);

dbTest('the log in needs the password, for every role', async t => {
  for (const p_phone of [PATIENT, PHARMACIST, ADMIN]) {
    const r = await t.call('login', { p_phone, p_password: null }).catch(e => ({ error: e.message }));
    assert.equal(r.token, undefined, 'a token without a password for ' + p_phone); assert.match(r.error, /Wrong phone number or password/);
  }
  assert.ok((await t.call('login', { p_phone: PATIENT, p_password: PASSWORD })).token);
});

dbTest('a stolen session can not move a confirmed email to another address', async t => {
  await t.user(P2); await t.sql("update users set email = 'owner@example.com', email_verified = true where phone = $1", P2);
  const { act, mails } = accountTools(t);
  const r = await act('start_email', { p_token: await t.token(P2), p_email: 'thief@example.com' });
  assert.match(r.error ?? '', /already has a confirmed email/); assert.equal(mails.length, 0);
});

dbTest('waiting patients are told when only a few packs came in', async t => {
  const x = await t.shelf('Abimol 500 mg', 0, 'out'), pat = await t.token(PATIENT), pha = await t.token(PHARMACIST);
  const wait = () => t.sql('insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select id, $1, $3, $4, 50 from users where phone = $2', x.medicine.id, PATIENT, HERE.p_lat, HERE.p_lng);
  await wait();
  assert.equal((await t.call('set_stock', { p_token: pha, p_medicine: x.medicine.id, p_status: 'low', p_quantity: 2 })).alerts_sent, 1);
  assert.match((await t.call('my_notifications', { p_token: pat }))[0].title, /Abimol is available/);
  await wait();                                                                 // it was there already: no new message
  assert.equal((await t.call('set_stock', { p_token: pha, p_medicine: x.medicine.id, p_status: 'available', p_quantity: 9 })).alerts_sent, 0);
});

dbTest('the file of a program counts the shelf, so what is held for open orders is taken out', async t => {
  const pha = await t.token(PHARMACIST), a = await t.token(PATIENT);
  const p_columns = ['medicine_id', 'trade_name', 'strength', 'status', 'quantity', 'strips'];
  const up = (x, quantity, strips = 0) => t.call('upload_stock', { p_token: pha, p_columns, p_rows: [{ medicine_id: +x.medicine.id, trade_name: x.medicine.trade_name, strength: x.medicine.strength,
    status: quantity < 3 ? 'low' : 'available', quantity, strips }] });
  const x = await t.shelf('Antinal 200 mg', 5), r = await t.call('place_order', { p_token: a, ...x.order, p_qty: 2 });
  assert.equal((await up(x, 5)).held, 1);                                       // the program still has the 5 packs
  assert.deepEqual(await shelfRow(t, x), { status: 'available', quantity: 3, strips: 0 });
  await up(x, 2); assert.deepEqual(await shelfRow(t, x), { status: 'out', quantity: 0, strips: 0 });   // the 2 packs are for this order
  await t.call('cancel_reservation', { p_token: a, p_id: r.id });
  assert.deepEqual(await shelfRow(t, x), { status: 'low', quantity: 2, strips: 0 });
  // strips: 4 packs on the shelf and 2 strips held = 3 packs and 1 strip
  const y = await t.shelf('Concor 5 mg', 4);
  await t.call('place_order', { p_token: a, ...y.order, p_qty: 2, p_unit: 'strip', p_photo: await t.photo(a) });
  await up(y, 4); assert.deepEqual(await shelfRow(t, y), { status: 'available', quantity: 3, strips: 1 });
  assert.equal((await up(await t.shelf('Abimol 500 mg', 1), 7)).held, 0);
});

dbTest('the route: a suspension is not an injection, and an ampoule is not a tablet', async ({ one, sql, call, token }) => {
  const route = async f => (await one('select _route($1) r', f)).r;
  for (const f of ['Tablets', 'Capsules', 'Syrup', 'Suspension', 'Drops', 'Sachet', 'Sachets', 'Effervescent']) assert.equal(await route(f), 'by mouth', f);
  for (const f of ['Vial', 'Pen', 'Injection', 'Syringe']) assert.equal(await route(f), 'injection', f);
  for (const f of ['Ampoule', 'Nebuliser', 'Solution', 'Patch']) assert.notEqual(await route(f), 'by mouth', f);
  assert.notEqual(await route('Vaginal cream'), await route('Cream')); assert.notEqual(await route('Nebuliser'), await route('Inhaler'));
  const add = async (n, f) => (await sql("insert into medicines (trade_name, active_ingredient, strength, form, on_market) values ($1, 'Testium', '500 mcg', $2, true) returning id", n, f))[0].id;
  const p_medicine = await add('Tabol', 'Tablets'); await add('Ampol', 'Ampoule'); const caps = await add('Capol', 'Capsules');
  const r = await call('search_medicine', { p_token: await token(PATIENT), p_query: '', p_medicine, ...HERE, p_radius_km: 50 });
  assert.deepEqual([r.alternatives.map(a => a.id), r.other_strengths], [[caps], []]);
});

dbTest('two medicines are the same only when both have a written dose and the same release', async ({ sql, call, token }) => {
  const p_token = await token(PATIENT);
  const add = async (n, strength, form = 'Tablets', pack = null) => (await sql('insert into medicines (trade_name, active_ingredient, strength, form, price_pack, on_market) values ($1, $2, $3, $4, $5, true) returning id', n, 'Testium ' + strength, strength, form, pack))[0].id;
  const alts = async p_medicine => {
    const r = await call('search_medicine', { p_token, p_query: '', p_medicine, ...HERE, p_radius_km: 50 });
    const p = await call('prescription_plan', { p_token, p_items: [{ medicine_id: p_medicine, qty: 1, unit: 'pack' }], ...HERE });
    return [...r.alternatives, ...p.missing[0].alternatives].map(a => a.trade_name);
  };
  // "21 tablets", "Combination" and the grams of a tube are the size of the pack: the dose can be different
  for (const [s, f] of [['21 tablets', 'Tablets'], ['Combination', 'Tablets'], ['15 g', 'Cream'], ['5 ml', 'Eye drops']]) { const id = await add('One', s, f); await add('Two', s, f); assert.deepEqual(await alts(id), [], s); }
  for (const [s, f] of [['10 mg', 'Tablets'], ['1 g', 'Tablets'], ['0.1%', 'Cream'], ['100 IU/ml', 'Vial']]) { const id = await add('One', s, f); await add('Two', s, f); assert.deepEqual(await alts(id), ['Two', 'Two'], s); }
  for (const [n, f, pack] of [['Two Uniretard', 'Tablets'], ['Two Contin', 'Tablets'], ['Two Zok', 'Tablets'], ['Two Oros', 'Tablets'], ['Two', 'Extended-release tablets']]) {
    const id = await add('One', '7 mg', 'Tablets'); await add(n, '7 mg', f, pack); assert.deepEqual(await alts(id), [], `${n} ${f}`); await sql("delete from medicines where strength = '7 mg'");
  }
});

dbTest('deleted accounts are not demo accounts, so they stay in the numbers', async ({ one }) => {
  assert.deepEqual(await one("select _is_demo(null) a, _is_demo('01000000001') b, _is_demo('01234567801') c"), { a: false, b: true, c: false });
});

// two connections; nothing is committed
async function two(fn) {
  const [a, b] = [await connect(), await connect()];
  try { await b.query("select set_config('lock_timeout', '400ms', false)"); await a.query('begin'); await b.query('begin'); await fn(a, b); }
  finally { for (const c of [a, b]) { await c.query('rollback').catch(() => {}); await c.end(); } }
}
test('two orders of one patient at the same moment come one after the other, so the limit of 20 holds', () => two(async (a, b) => {
  const { rows } = await a.query(`select distinct on (s.pharmacy_id) s.pharmacy_id, s.medicine_id from stock s join pharmacies p on p.id = s.pharmacy_id join medicines m on m.id = s.medicine_id
    where s.quantity >= 5 and p.status = 'approved' and not m.rx_only and not exists (select 1 from reservations r where r.pharmacy_id = p.id and r.medicine_id = m.id) limit 2`);
  const order = async (c, s) => {
    const { rows: [{ t }] } = await c.query('select _new_session(id) t from users where phone = $1', [PATIENT]);
    return c.query('select place_order($1, $2, $3, 1, null)', [t, s.pharmacy_id, s.medicine_id]);
  };
  await order(a, rows[0]);                                                      // done, but not committed yet
  await assert.rejects(order(b, rows[1]), /lock timeout/);                       // two pharmacies, so only the patient is shared
}));
dbTest('a deleted patient can not order with an old session', async t => {
  const id = await t.user(P2), x = await t.shelf('Abimol 500 mg', 5), p_token = await t.token(P2);
  await t.sql('update users set deleted_at = now() where id = $1', id);
  await fails(t.call('place_order', { p_token, ...x.order }), /log in again/);
});
test('the clean-up of old orders never makes another patient wait', () => two(async (a, b) => {
  await a.query('select expire_old()');
  assert.equal((await b.query('select expire_old() n')).rows[0].n, 0);
}));

test('changing a medicine for its alternative keeps the amount: strips do not become packs', () => {
  assert.deepEqual(swapAmount({ unit: 'strip', qty: 4 }, { strips_per_pack: 3 }, { strips_per_pack: 2 }), { unit: 'strip', qty: 4 });
  assert.deepEqual(swapAmount({ unit: 'strip', qty: 4 }, { strips_per_pack: 3 }, { strips_per_pack: null }), { unit: 'pack', qty: 2 });
  assert.deepEqual(swapAmount({ unit: 'pack', qty: 2 }, { strips_per_pack: 3 }, { strips_per_pack: 3 }), { unit: 'pack', qty: 2 });
  assert.deepEqual(swapAmount({ unit: 'strip', qty: 30 }, null, { strips_per_pack: null }), { unit: 'pack', qty: 10 });
});
test('another pack size: the patient gets the same number of tablets, and is told to check', () => {
  const p = (price_pack, strips_per_pack = null) => ({ price_pack, strips_per_pack }), packs = (qty, a, b) => swapAmount({ unit: 'pack', qty }, a, b);
  assert.deepEqual(packs(1, p('100 tabs', 10), p('50 tabs', 5)), { unit: 'pack', qty: 2, check: true });         // Eltroxin -> Euthyrox
  assert.deepEqual(packs(2, p('14 f.c. tabs'), p('28 film-coated tablets', 2)), { unit: 'pack', qty: 1, check: true });
  assert.deepEqual(packs(1, p('30 tablets', 3), p('28 capsules', 2)), { unit: 'pack', qty: 1, check: true });     // nearly the same: still one pack
  assert.deepEqual(packs(6, p('100 tabs', 10), p('50 tabs', 5)), { unit: 'pack', qty: 10, check: true });         // 10 packs is the limit of an order
  assert.deepEqual(packs(3, p('20 tabs'), p('20 f.c. tablets')), { unit: 'pack', qty: 3 });
  assert.deepEqual(packs(3, p('120 ml syrup'), p('60 ml suspension')), { unit: 'pack', qty: 3, check: true });    // no tablets to count: keep the packs, but ask
});

