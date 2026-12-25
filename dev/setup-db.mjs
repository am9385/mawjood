// Rebuilds the LOCAL database "mawjood" from the migrations and the seed. It deletes the old local copy first.
// It never touches Supabase: it refuses any host that is not this computer.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import pg from 'pg';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase');
const conn = { host: process.env.PGHOST || '127.0.0.1', port: +(process.env.PGPORT || 5432), user: process.env.PGUSER || 'postgres', password: process.env.PGPASSWORD || '' };
if (!['127.0.0.1', 'localhost', '::1'].includes(conn.host)) { console.error('Local databases only.'); process.exit(1); }

const main = new pg.Client({ ...conn, database: 'postgres' });
await main.connect();
await main.query('drop database if exists mawjood with (force)');
await main.query("create database mawjood encoding 'UTF8' template template0");
for (const r of ['anon', 'authenticated', 'service_role'])
  if (!(await main.query('select 1 from pg_roles where rolname = $1', [r])).rowCount) await main.query(`create role ${r} nologin`);
await main.query('alter database mawjood set search_path = public, extensions');
await main.end();

const db = new pg.Client({ ...conn, database: 'mawjood' });
await db.connect();
// Supabase has these ready; pg_cron is replaced by functions that do nothing (run select public.expire_old() by hand)
await db.query(`create schema extensions; create schema cron; grant usage on schema extensions to public;
  create function cron.schedule(a text, b text, c text) returns bigint language sql as 'select 1::bigint';
  create function cron.unschedule(a text) returns boolean language sql as 'select true';`);
const all = fs.readdirSync(path.join(ROOT, 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => 'migrations/' + f);
const files = [...all.slice(0, 3), 'seed/demo_data.sql', ...all.slice(3)];       // the seed comes after 003 and before 004
for (const f of files) {
  const sql = fs.readFileSync(path.join(ROOT, f), 'utf8')
    .replace(/^create extension if not exists pg_cron.*$/gim, '').replace(/^create extension.*(http|pg_net).*$/gim, '');
  try { await db.query('begin'); await db.query(sql); await db.query('commit'); }
  catch (e) { console.error(`FAILED in ${f}: ${e.message}`); process.exit(1); }
}
const n = (await db.query('select (select count(*) from public.medicines) m, (select count(*) from public.pharmacies) p')).rows[0];
console.log(`Local database ready: ${files.length} files, ${n.m} medicines, ${n.p} pharmacies.`);
await db.end();
