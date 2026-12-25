// 4B.6: the switch that hides the medicine photos of other sites. Nothing is deleted, and turning it back gives the same photos in the same order.
import { dbTest, assert, fails, PATIENT, PHARMACIST, ADMIN, HERE } from './helper.mjs';

const OWN = 'data:image/jpeg;base64,/9j/AAAA', LINK = /https?:\/\/[^"]*(chefaa|dwaprices)/i;
const pictures = t => t.sql('select id, images from medicines order by id');

dbTest('hidden: no answer of the site has a photo link of another site, for any user', async t => {
  const admin = await t.token(ADMIN), patient = await t.token(PATIENT), pharmacist = await t.token(PHARMACIST);
  const m = await t.one("select * from medicines where images::text like '%http%' and on_market and not needs_review and not rx_only and price is not null order by id limit 1");
  const s = await t.shelf(m.trade_name + ' ' + m.strength, 5);
  await t.call('place_order', { ...s.order, p_token: patient });
  const answers = async () => JSON.stringify([
    await t.call('list_medicines', { p_query: '' }),
    await t.call('search_medicine', { p_token: patient, p_query: '', p_medicine: m.id, ...HERE, p_radius_km: 5 }),
    await t.call('prescription_plan', { p_token: patient, p_items: [{ medicine_id: m.id }], ...HERE }),
    await t.call('my_reservations', { p_token: patient }), await t.call('pending_requests', { p_token: pharmacist }),
    await t.call('stock_list', { p_token: pharmacist, p_query: '' }), await t.call('pharmacy_stock', { p_token: patient, p_pharmacy: s.pharmacy.id }),
  ]).replace(/"price_source":\s*"[^"]*"/g, '');                                    // the link that says where a price comes from is not a photo
  assert.match(await answers(), LINK);                                            // it is on by default
  const info = await t.call('site_photos', { p_token: admin });
  assert.equal(info.on, true); assert.ok(info.others > 200);
  assert.equal((await t.call('set_site_photos', { p_token: admin, p_on: false })).on, false);
  assert.doesNotMatch(await answers(), LINK);
  assert.deepEqual(await t.call('site_photos', { p_token: admin }), { on: false, others: info.others });
});

dbTest('hidden and shown again: every photo is back, in the same order', async t => {
  const admin = await t.token(ADMIN), [a, b] = await t.sql("select id, images from medicines where jsonb_array_length(images) > 1 order by id limit 2");
  await t.sql('update medicines set images = $1 where id = $2', JSON.stringify([a.images[0], OWN, a.images[1]]), a.id);   // the admin's own photo in the middle
  const before = await pictures(t);
  await t.call('set_site_photos', { p_token: admin, p_on: false });
  await t.call('set_site_photos', { p_token: admin, p_on: false });               // twice changes nothing
  assert.deepEqual((await t.one('select images from medicines where id = $1', a.id)).images, [OWN]);
  assert.deepEqual((await t.one('select images from medicines where id = $1', b.id)).images, []);
  await t.call('set_site_photos', { p_token: admin, p_on: true });
  assert.deepEqual(await pictures(t), before);
  assert.equal((await t.one('select count(*) n from hidden_photos')).n, 0);
});

dbTest('while hidden: a photo the admin adds shows, a link stays hidden, and both are there later', async t => {
  const admin = await t.token(ADMIN), m = await t.one("select * from medicines where images::text like '%http%' order by id limit 1");
  await t.call('set_site_photos', { p_token: admin, p_on: false });
  const save = images => t.call('save_medicine', { p_token: admin, p_id: m.id, p_trade: m.trade_name, p_active: m.active_ingredient, p_strength: m.strength, p_form: m.form, p_rx: m.rx_only,
    p_category: m.category, p_name_ar: m.name_ar, p_images: images, p_price: m.price, p_price_pack: m.price_pack, p_strips: m.strips_per_pack });
  const now = async () => (await t.one('select images from medicines where id = $1', m.id)).images;
  await save([OWN, 'https://example.com/new.jpg']);
  assert.deepEqual(await now(), [OWN]);
  // a new medicine from the web search comes with links too
  const n = await t.one(`insert into medicines (trade_name, active_ingredient, strength, form, rx_only, images) values ('Fromweb', 'x', '5 mg', 'Tablets', false, '["https://example.com/web.jpg"]') returning id, images`);
  assert.deepEqual(n.images, []);
  await t.call('set_site_photos', { p_token: admin, p_on: true });
  assert.deepEqual(await now(), [...m.images, OWN, 'https://example.com/new.jpg']);
  assert.deepEqual((await t.one('select images from medicines where id = $1', n.id)).images, ['https://example.com/web.jpg']);
});

dbTest('only the admin can use the switch', async t => {
  for (const p of [PATIENT, PHARMACIST]) {
    const token = await t.token(p);
    await fails(t.call('set_site_photos', { p_token: token, p_on: false }), /./);
    await fails(t.call('site_photos', { p_token: token }), /./);
  }
  await fails(t.call('set_site_photos', { p_token: null, p_on: false }), /log in/);
});
