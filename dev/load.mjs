// 4B.5: a load test on a LOCAL database of its own (mawjood_load), as big as Mawjood could be after a good year. It is dropped at the end.
//   node dev/load.mjs [people at the same time = 20] [seconds for each call = 4]
import pg from 'pg';
import { build, drop } from './build-db.mjs'; import { conn, rpc } from './conn.mjs';
const PEOPLE = +(process.argv[2] || 20), SECONDS = +(process.argv[3] || 4), DB = 'mawjood_load';
const POOL = 10;                                                                  // connections, like the API of the free plan
const db = await build(DB), q = async (s, ...v) => (await db.query(s, v)).rows;
const pick = l => l[Math.floor(Math.random() * l.length)];

console.log('Filling the database...');
await db.query(`
  set session_replication_role = replica;                                         -- no triggers while filling
  insert into medicines (trade_name, active_ingredient, strength, form, rx_only, category, price, strips_per_pack)
    select 'Testmed ' || g, 'Ingredient ' || (g % 600), (array[5,10,20,50,100])[1 + g % 5] || ' mg', (array['Tablets','Capsules','Syrup','Cream'])[1 + g % 4], false, 'Other', 20 + g % 300, case when g % 4 < 2 then 3 end
      from generate_series(1, 2800) g;
  insert into users (full_name, phone, area, role, pass_hash, phone_verified) select 'Load ' || g, '012' || lpad(g::text, 8, '0'), 'Smouha', case when g <= 300 then 'pharmacist' else 'patient' end, 'x', true from generate_series(1, 20000) g;
  insert into pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, status, governorate, opens, closes)
    select u.id, 'Load pharmacy ' || u.phone, 'Street', '0345678901', '24 hours', 'Smouha', case when n % 2 = 0 then 31.2 else 30.05 end + random() * 0.12, case when n % 2 = 0 then 29.9 else 31.2 end + random() * 0.12,
           'approved', case when n % 2 = 0 then 'Alexandria' else 'Cairo' end, '00:00', '00:00'
      from (select id, phone, row_number() over (order by phone) n from users where phone like '012%' and role = 'pharmacist') u;
  insert into stock (pharmacy_id, medicine_id, status, quantity, updated_at)
    select p.id, m.id, case when r < 0.3 then 'out' else 'available' end, case when r < 0.3 then 0 else 1000 end, now() - random() * interval '5 days'
      from pharmacies p cross join lateral (select id, random() r from medicines) m where p.name like 'Load%' and m.r < 0.85;
  create temp table pp as select id, row_number() over () n from users where phone like '012%' and role = 'patient';
  create temp table ph as select id, row_number() over () n from pharmacies where status = 'approved';
  insert into reservations (patient_id, pharmacy_id, medicine_id, packs, status, pickup_code, created_at, accepted_at, closed_at, items_total)
    select pp.id, ph.id, 1 + g % 2900, 1, case when g % 5 = 0 then 'cancelled' else 'picked_up' end, lpad((g % 10000)::text, 4, '0'), d, d, d + interval '1 hour', 50
      from (select g, now() - random() * interval '360 days' - interval '2 days' d from generate_series(1, 120000) g) x
      join pp on pp.n = 1 + g % (select count(*) from pp) join ph on ph.n = 1 + g % (select count(*) from ph) where 1 + g % 2900 in (select id from medicines);
  insert into searches (patient_id, medicine_id, query, area, lat, lng, found, created_at)
    select pp.id, m.id, m.trade_name, 'Smouha', 31.2, 29.9, g % 3 > 0, now() - random() * interval '360 days'
      from generate_series(1, 400000) g join pp on pp.n = 1 + g % (select count(*) from pp) join (select id, trade_name, row_number() over () n from medicines) m on m.n = 1 + g % 3000;
  insert into notifications (user_id, title, body, created_at, pushed_at) select patient_id, 'Order confirmed', 'x', created_at, created_at from reservations;
  insert into alerts (patient_id, medicine_id, lat, lng, radius_km) select pp.id, 1 + g % 2900, 31.2, 29.9, 10 from generate_series(1, 15000) g join pp on pp.n = g where 1 + g % 2900 in (select id from medicines);
  set session_replication_role = default;
  analyze;`);
const n = (await q(`select (select count(*) from medicines) medicines, (select count(*) from pharmacies) pharmacies, (select count(*) from stock) stock, (select count(*) from users) users,
  (select count(*) from reservations) orders, (select count(*) from searches) searches`))[0];
console.log(n);

const patients = (await q("select _new_session(id) t from users where phone like '012%' and role = 'patient' order by phone limit 400")).map(r => r.t);
const pharmacists = (await q("select _new_session(id) t from users where phone like '012%' and role = 'pharmacist' order by phone limit 100")).map(r => r.t);
const admin = (await q("select _new_session(id) t from users where role = 'admin' limit 1"))[0].t;
const meds = await q('select id, trade_name from medicines where on_market and not needs_review and not rx_only'), names = meds.map(m => m.trade_name);
const shelf = await q("select pharmacy_id p, medicine_id m from stock where quantity >= 500 and medicine_id in (select id from medicines where not rx_only and on_market and not needs_review and price is not null) order by random() limit 20000");
const here = () => Math.random() < 0.5 ? { p_lat: 31.2192, p_lng: 29.9425 } : { p_lat: 30.05, p_lng: 31.24 };

const pool = new pg.Pool({ ...conn, database: DB, max: POOL, options: '-c role=anon' });
const month = new Date().toISOString().slice(0, 8) + '01';
const CALLS = {
  'search by name': () => ['search_medicine', { p_token: pick(patients), p_query: pick(names).slice(0, 9), ...here(), p_radius_km: 5, p_medicine: null }],
  'search one medicine': () => ['search_medicine', { p_token: pick(patients), p_query: '', ...here(), p_radius_km: 5, p_medicine: pick(meds).id }],
  'prescription, 4 medicines': () => ['prescription_plan', { p_token: pick(patients), p_items: [1, 2, 3, 4].map(() => ({ medicine_id: pick(meds).id })), ...here() }],
  'place an order': () => { const s = pick(shelf); return ['place_order', { p_token: pick(patients), p_pharmacy: s.p, p_medicine: s.m, p_qty: 1, p_photo: null, ...here() }]; },
  'my orders': () => ['my_reservations', { p_token: pick(patients) }],
  'orders of the pharmacy': () => ['pending_requests', { p_token: pick(pharmacists) }],
  'stock of the pharmacy': () => ['stock_list', { p_token: pick(pharmacists), p_query: '' }],
  'list of medicines': () => ['list_medicines', { p_query: '' }],
  'demand near the pharmacy': () => ['local_demand', { p_token: pick(pharmacists) }],
  'admin: shortage report': () => ['shortage_report', { p_token: admin, p_month: month }],
  'admin: system': () => ['system_info', { p_token: admin }],
};
const FINE = /You already have an open order|You have 20 open orders/;             // rules, not problems

const rows = [];
for (const [name, make] of Object.entries(CALLS)) {
  const times = [], errors = new Map(), end = Date.now() + SECONDS * 1000, began = Date.now(), slow = name.startsWith('admin');
  await Promise.all(Array.from({ length: slow ? 2 : PEOPLE }, async () => {
    while (Date.now() < end) {
      const [f, args] = make(), t = performance.now();
      try { await rpc(pool, f, args); } catch (e) { if (!FINE.test(e.message)) errors.set(e.message, (errors.get(e.message) || 0) + 1); }
      times.push(performance.now() - t);
    }
  }));
  times.sort((a, b) => a - b);
  const at = p => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))]);
  rows.push({ call: name, 'per second': Math.round(times.length / (Date.now() - began) * 1000), 'half under ms': at(0.5), '95% under ms': at(0.95), 'slowest ms': at(1), errors: [...errors].map(e => e.join(' x')).join('; ') });
}
console.table(rows);

// 200 patients want the last 50 packs in the same moment
const last = shelf.at(-1);
await q("update stock set status = 'low', quantity = 50, strips = 0, before_out = null where pharmacy_id = $1 and medicine_id = $2", last.p, last.m);
await q('delete from reservations where pharmacy_id = $1 and medicine_id = $2', last.p, last.m);
const buyers = (await q("select _new_session(id) t from users where phone like '012%' and role = 'patient' order by phone desc limit 200")).map(r => r.t), t0 = Date.now();
const res = await Promise.allSettled(buyers.map(t => rpc(pool, 'place_order', { p_token: t, p_pharmacy: last.p, p_medicine: last.m, p_qty: 1, p_photo: null, ...here() })));
const left = (await q('select status, quantity from stock where pharmacy_id = $1 and medicine_id = $2', last.p, last.m))[0];
console.log(`200 patients, 50 packs: ${res.filter(r => r.status === 'fulfilled').length} orders in ${Date.now() - t0} ms, left ${left.quantity} (${left.status}). Refused with:`,
  [...new Set(res.filter(r => r.status === 'rejected').map(r => r.reason.message))]);

await pool.end(); await db.end();
if (process.argv[4] !== 'keep') await drop(DB);
