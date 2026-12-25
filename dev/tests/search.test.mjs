import { dbTest, assert, fails, PATIENT, PHARMACIST, ADMIN, HERE } from './helper.mjs';
import { typedMedicine, typedFits } from '../../web/js/stockfile.js';

const medicine = (sql, x) => sql(`insert into medicines (trade_name, active_ingredient, strength, form, on_market) values ($1, 'Testium', $2, $3, true) returning id`,
  x.name, x.strength ?? '10 mg', x.form ?? 'Tablets').then(r => r[0].id);

dbTest('search finds by trade name, Arabic name and active ingredient, nearest first', async ({ call, token }) => {
  const p_token = await token(PATIENT);
  for (const p_query of ['Panadol', 'بنادول', 'Paracetamol']) {
    const r = await call('search_medicine', { p_token, p_query, ...HERE, p_radius_km: 50 });
    assert.ok(r.medicine, p_query); assert.match(r.medicine.active_ingredient, /Paracetamol/i);
    const km = r.results.map(x => x.distance_km);
    assert.deepEqual(km, [...km].sort((a, b) => a - b));
  }
  await fails(call('search_medicine', { p_token, p_query: ' ', ...HERE }), /write the medicine name/);
});

dbTest('an alternative has the same ingredient, strength and route; another strength is listed apart', async ({ call, token, sql }) => {
  const p_token = await token(PATIENT);
  const missing = await medicine(sql, { name: 'Testol' });
  const same = await medicine(sql, { name: 'Sameol', form: 'Capsules', strength: '10mg' });
  const strong = await medicine(sql, { name: 'Strongol', strength: '20 mg' });
  const cream = await medicine(sql, { name: 'Creamol', form: 'Cream' });
  const r = await call('search_medicine', { p_token, p_query: '', p_medicine: missing, ...HERE, p_radius_km: 50 });
  assert.deepEqual(r.results, []);
  assert.deepEqual(r.alternatives.map(a => a.id), [same]);
  assert.deepEqual(r.other_strengths.map(a => a.id), [strong]);
  const plan = await call('prescription_plan', { p_token, p_items: [{ medicine_id: missing, qty: 1, unit: 'pack' }], ...HERE });
  assert.deepEqual(plan.missing[0].alternatives.map(a => a.id), [same]);
  assert.ok(!JSON.stringify([r, plan]).includes('Creamol'), 'a cream is never offered for tablets: ' + cream);
});

dbTest('a medicine that is in another city only comes with shipping', async ({ call, token }) => {
  const r = await call('search_medicine', { p_token: await token(PATIENT), p_query: 'Mixtard 30', ...HERE, p_radius_km: 50 });
  assert.deepEqual(r.results, []);
  assert.ok(r.farther.length); assert.ok(r.farther.every(f => f.outside && f.ship_fee >= 40 && f.ship_days >= 1));
});

dbTest('an alert reaches the patient when the pharmacist has the medicine again', async ({ call, token, sql }) => {
  const pat = await token(PATIENT), p_medicine = await medicine(sql, { name: 'Testol' });
  await call('create_alert', { p_token: pat, p_medicine, ...HERE, p_radius_km: 5 });
  await fails(call('create_alert', { p_token: pat, p_medicine, ...HERE, p_radius_km: 5 }), /already have an alert/);
  const r = await call('set_stock', { p_token: await token(PHARMACIST), p_medicine, p_status: 'available', p_quantity: 5 });
  assert.equal(r.alerts_sent, 1);
  assert.equal((await call('my_notifications', { p_token: pat }))[0].title, 'Testol is available');
});

dbTest('a stock file updates the rows it matches and names the others', async ({ call, token }) => {
  const p_token = await token(PHARMACIST), columns = ['trade_name', 'strength', 'status', 'quantity'];
  await fails(call('upload_stock', { p_token, p_columns: ['trade_name'], p_rows: [] }), /missing the column "strength"/);
  const r = await call('upload_stock', { p_token, p_columns: columns, p_rows: [
    { trade_name: 'abimol', strength: '500 MG', status: 'Available', quantity: 7 }, { trade_name: 'Nothing', strength: '1 mg', status: 'low', quantity: 1 }] });
  assert.equal(r.updated, 1); assert.deepEqual(r.not_matched_rows, ['Nothing 1 mg']);
  assert.equal((await call('stock_list', { p_token, p_query: 'Abimol' }))[0].quantity, 7);
});

dbTest('a medicine from the web that nobody checked: visible, but no order, no suggestion and no alert', async t => {
  const p_token = await t.token(PATIENT), admin = await t.token(ADMIN), pha = await t.token(PHARMACIST);
  const x = await t.shelf('Abimol 500 mg', 10);
  const fresh = async (name, o) => { const id = await medicine(t.sql, { name, ...o }); await t.sql('update medicines set auto_added = true, needs_review = true where id = $1', id); return id; };
  const known = await medicine(t.sql, { name: 'Testol' }), web = await fresh('Webol'), web20 = await fresh('Webstrong', { strength: '20 mg' });
  for (const id of [web, web20]) await t.call('set_stock', { p_token: pha, p_medicine: id, p_status: 'available', p_quantity: 5 });
  const search = p_medicine => t.call('search_medicine', { p_token, p_query: '', p_medicine, ...HERE, p_radius_km: 50 });
  const plan = id => t.call('prescription_plan', { p_token, p_items: [{ medicine_id: id, qty: 1, unit: 'pack' }], ...HERE });
  const order = () => t.call('place_order', { p_token, ...x.order, p_medicine: web });

  const seen = await search(web);
  assert.equal(seen.medicine.needs_review, true); assert.equal(seen.results.length, 1);
  await fails(order(), /still checking this medicine/);
  // never suggested, and nothing is suggested from its unchecked ingredient
  const r = await search(known); assert.deepEqual([r.alternatives, r.other_strengths], [[], []]);
  const p = (await plan(known)).missing[0]; assert.deepEqual([p.alternatives, p.other_strengths], [[], []]);
  const w = await plan(web);
  assert.equal(w.items[0].found, false); assert.equal(w.missing[0].reason, 'not_checked'); assert.deepEqual(w.missing[0].alternatives, []);
  await t.sql("insert into medicine_lookups (patient_id, query, note, ok) select id, 'zzztest', 'ingredient: Testium', false from users where phone = $1", PATIENT);
  assert.deepEqual((await t.call('lookup_hint', { p_token, p_query: 'zzztest' })).same, [known]);

  // an alert waits for the check: the patient is told only when he can really order it
  await t.sql("insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select id, $2, 31.2, 29.9, 50 from users where phone = $1", PATIENT, web);
  const told = async () => (await t.call('my_notifications', { p_token })).filter(n => /Webol is available/.test(n.title)).length;
  await t.call('set_stock', { p_token: pha, p_medicine: web, p_status: 'out', p_quantity: 0 });
  await t.call('set_stock', { p_token: pha, p_medicine: web, p_status: 'available', p_quantity: 5 });
  assert.equal(await told(), 0);
  await t.call('save_medicine', { p_token: admin, p_id: web, p_trade: 'Webol', p_active: 'Testium', p_strength: '10 mg', p_form: 'Tablets', p_rx: false, p_price: 20 });
  assert.equal(await told(), 1);
  await order();
  assert.deepEqual((await search(known)).alternatives.map(a => a.id), [web]);
});

dbTest('a slow-release medicine is never offered for the normal one, or the other way', async ({ call, token, sql }) => {
  const p_token = await token(PATIENT), id = async (name, strength = '1000 mg') => (await sql('select id from medicines where trade_name = $1 and strength = $2', name, strength))[0].id;
  const names = async (name, strength) => {
    const p_medicine = await id(name, strength);
    await sql('delete from stock where medicine_id = $1', p_medicine);
    const r = await call('search_medicine', { p_token, p_query: '', p_medicine, ...HERE, p_radius_km: 50 });
    const plan = await call('prescription_plan', { p_token, p_items: [{ medicine_id: p_medicine, qty: 1, unit: 'pack' }], ...HERE });
    return [...r.alternatives, ...r.other_strengths, ...plan.missing[0].alternatives, ...plan.missing[0].other_strengths].map(a => a.trade_name);
  };
  const normal = await names('Glucophage'), slow = await names('Glucophage XR');
  assert.ok(!normal.includes('Glucophage XR'), 'offered for the normal one: ' + normal); assert.ok(normal.includes('Cidophage'));
  assert.deepEqual(slow, []);
  assert.ok((await names('Diamicron MR', '60 mg')).includes('Diamicron MR'));     // two slow ones, another strength with the warning
  const slowNames = (await sql('select trade_name from medicines where _slow(trade_name, price_pack)')).map(m => m.trade_name);
  assert.deepEqual([...new Set(slowNames)].sort(), ['C-Retard', 'Depakine Chrono', 'Diamicron MR', 'Glucophage XR', 'Natrilix SR', 'Omnic']);
});

dbTest('a name typed with its strength finds that medicine, and never another strength', async t => {
  const list = await t.call('list_medicines', { p_query: '' }), found = q => { const m = typedMedicine(q, list); return m ? m.trade_name + ' ' + m.strength : null; };
  for (const [q, want] of [['Panadol 500', 'Panadol 500 mg'], ['panadol 500 mg', 'Panadol 500 mg'], ['Concor 5', 'Concor 5 mg'], ['concor5', 'Concor 5 mg'], ['كونكور ٥ مجم', 'Concor 5 mg'], ['كونكور 10', 'Concor 10 mg'],
    ['Augmentin 1g', 'Augmentin 1 g'], ['Augmentin 1000', 'Augmentin 1 g'], ['Voltaren 75', 'Voltaren 75 mg/3 ml'], ['Glucophage XR 1000', 'Glucophage XR 1000 mg']]) assert.equal(found(q), want, q);
  for (const q of ['Concor 2.5', 'Concor 2,5 mg', 'Janumet 50/500', 'Nothing 5', 'Concor', '', '500']) assert.equal(found(q), null, q);
  const typing = q => list.filter(m => typedFits(q, m)).map(m => m.trade_name + ' ' + m.strength).sort();
  assert.deepEqual(typing('concor 5'), ['Concor 5 mg', 'Concor Plus 5/12.5 mg']); assert.deepEqual(typing('كونكور ١٠'), ['Concor 10 mg']); assert.deepEqual(typing('concor 2.5'), []); assert.deepEqual(typing(' '), []);
});
