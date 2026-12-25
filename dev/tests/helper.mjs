// Tests run on the LOCAL database "mawjood". Every test is one transaction that is rolled back at the end,
// so the data you play with in the browser stays as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { conn, rpc } from '../conn.mjs';
import { handle } from '../../supabase/functions/account/core.js';
import { handle as photosHandle } from '../../supabase/functions/photos/core.js';

export { assert };
export const PATIENT = '01000000001', PHARMACIST = '01000000002', ADMIN = '01000000003', PASSWORD = 'Mawjood2026';
export const HERE = { p_lat: 31.2192, p_lng: 29.9425 };           // Sidi Gaber, Alexandria
export const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

export async function connect() {
  const c = new pg.Client({ ...conn, database: 'mawjood' });
  try { await c.connect(); } catch (e) { throw new Error(`The local database does not answer on port ${conn.port} (${e.message}). Run dev\\start.cmd first.`); }
  return c;
}

export function tools(c) {
  const sql = async (q, ...v) => (await c.query(q, v)).rows;
  // one call = one savepoint: when the function fails, everything it wrote goes away, as in the real backend
  const as = role => async (name, args) => {
    await c.query(`savepoint one_call; set local role ${role}`);
    try { const r = await rpc(c, name, args, role); await c.query('reset role; release savepoint one_call'); return r; }
    catch (e) { await c.query('rollback to savepoint one_call; reset role'); throw e; }
  };
  const call = as('anon'), service = as('service_role');
  // the private photos: a Map in place of the bucket
  const files = new Map(), store = { put: async (p, bytes, type) => { files.set(p, `data:${type};base64,${Buffer.from(bytes).toString('base64')}`); },
    url: async p => { if (!files.has(p)) throw new Error('no file ' + p); return files.get(p); }, remove: async list => { list.forEach(p => files.delete(p)); } };
  const photos = (action, o) => photosHandle({ action, ...o }, { rpc: service, store });
  return {
    sql, call, service, photos, store: files, bucket: store,
    photo: async (token, kind = 'rx', image = PHOTO) => { const r = await photos('upload', { token, kind, image }); if (r.error) throw new Error(r.error); return r.id; },
    one: async (q, ...v) => (await sql(q, ...v))[0],
    token: async (phone, password = PASSWORD) => (await call('login', { p_phone: phone, p_password: password })).token,
    // a new account that can log in, made straight in the table
    user: async (phone, role = 'patient') => (await sql(`insert into users (full_name, phone, area, role, pass_hash, phone_verified)
      values ('Test ' || $1, $1, 'Sidi Gaber', $2, crypt($3, gen_salt('bf', 4)), true) returning id`, phone, role, PASSWORD))[0].id,
    // the pharmacy of the demo pharmacist with an exact stock of one medicine
    shelf: async (medicine, quantity, status = 'available') => {
      const [p] = await sql('select p.* from pharmacies p join users u on u.id = p.owner_id where u.phone = $1', PHARMACIST);
      // open all day, so a test gives the same result at any hour
      await sql("update pharmacies set opens = '00:00', closes = '00:00', closed_days = '{}' where id = $1", p.id);
      const [m] = await sql("select * from medicines where trade_name || ' ' || strength = $1 order by id limit 1", medicine);
      if (!m) throw new Error('no medicine ' + medicine);
      await sql(`insert into stock (pharmacy_id, medicine_id, status, quantity) values ($1, $2, $3, $4)
        on conflict (pharmacy_id, medicine_id) do update set status = excluded.status, quantity = excluded.quantity, strips = 0, before_out = null, updated_at = now()`, p.id, m.id, status, quantity);
      return { pharmacy: p, medicine: m, order: { p_pharmacy: p.id, p_medicine: m.id, p_qty: 1, p_photo: null, ...HERE } };
    },
  };
}

export function dbTest(name, fn) {
  test(name, async () => {
    const c = await connect();
    try {
      await c.query('begin');
      await c.query('delete from reservations; delete from sms_codes; delete from alerts; update users set failed_logins = 0, locked_until = null');
      await fn(tools(c));
    } finally { await c.query('rollback').catch(() => {}); await c.end(); }
  });
}

// the edge function "account" with a mailbox that is only a list; code() is the code of the last mail
export function accountTools(t, ready = true) {
  const mails = [];
  const mailer = { ready, send: async m => { mails.push(m); } };
  return { mails, act: (action, args) => handle({ action, args }, { rpc: t.service, mailer, store: t.bucket }),
    code: () => mails.at(-1)?.text.match(/\d{6}/)[0] };
}

// the call must fail with this message
export const fails = (promise, message) => assert.rejects(promise, e => { assert.match(e.message, message); return true; });
