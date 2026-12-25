// Builds one LOCAL database from the migrations and the seed. It deletes the old local copy of that name first.
// It never touches Supabase: conn.mjs refuses any host that is not this computer.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import pg from 'pg'; import { conn } from './conn.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase');
const NAME = /^mawjood(_[a-z]+)?$/;                                               // no other database of this computer

async function server(work) {
  const main = new pg.Client({ ...conn, database: 'postgres' });
  await main.connect();
  try { await work(main); } finally { await main.end(); }
}

export async function drop(name) {
  if (!NAME.test(name)) throw new Error('not a database of Mawjood: ' + name);
  await server(m => m.query(`drop database if exists ${name} with (force)`));
}

const migrations = () => fs.readdirSync(path.join(ROOT, 'migrations')).filter(f => f.endsWith('.sql')).sort();

// runs the migrations with a number from..to on a database that is already there
export async function migrate(db, from, to = 999, seed = false) {
  const files = migrations().filter(f => parseInt(f) >= from && parseInt(f) <= to).map(f => 'migrations/' + f);
  if (seed) files.splice(3, 0, 'seed/demo_data.sql');                             // the seed comes after 003 and before 004
  for (const f of files) {
    const sql = fs.readFileSync(path.join(ROOT, f), 'utf8')
      .replace(/^create extension if not exists pg_cron.*$/gim, '').replace(/^create extension.*(http|pg_net).*$/gim, '');
    try { await db.query('begin'); await db.query(sql); await db.query('commit'); }
    catch (e) { await db.query('rollback').catch(() => {}); throw new Error(`FAILED in ${f}: ${e.message}`); }
  }
  return files.length;
}

// a new database with the migrations 001..to and the seed; gives an open connection
export async function build(name, to = 999) {
  await drop(name);
  await server(async m => {
    await m.query(`create database ${name} encoding 'UTF8' template template0`);
    for (const r of ['anon', 'authenticated', 'service_role'])
      if (!(await m.query('select 1 from pg_roles where rolname = $1', [r])).rowCount) await m.query(`create role ${r} nologin`);
    await m.query(`alter database ${name} set search_path = public, extensions`);
  });
  const db = new pg.Client({ ...conn, database: name });
  await db.connect();
  // Supabase has these ready; pg_cron is replaced by functions that do nothing (run select public.expire_old() by hand)
  await db.query(`create schema extensions; create schema cron; grant usage on schema extensions to public;
    create function cron.schedule(a text, b text, c text) returns bigint language sql as 'select 1::bigint';
    create function cron.unschedule(a text) returns boolean language sql as 'select true';`);
  db.files = await migrate(db, 1, to, true);
  return db;
}
