// Where the LOCAL database is, and how the browser's calls reach it. Used by the server, the setup and the tests.
import pg from 'pg';
pg.types.setTypeParser(1700, parseFloat); pg.types.setTypeParser(20, Number);
export const conn = { host: process.env.PGHOST || '127.0.0.1', port: +(process.env.PGPORT || 5434), user: process.env.PGUSER || 'postgres', password: process.env.PGPASSWORD || '' };
if (!['127.0.0.1', 'localhost', '::1'].includes(conn.host)) { console.error('Local databases only.'); process.exit(1); }

// Calls one function by its argument names, like Supabase does. `db` is a pg client or pool that runs as `role`.
export async function rpc(db, name, args = {}, role = 'anon') {
  if (role === 'anon' && !/^[a-z][a-z0-9_]*$/.test(name)) throw new Error('no function ' + name);    // names that start with _ are private
  const rows = (await db.query(`select coalesce(proargnames[1:pronargs], '{}') n, proretset s,
    (select coalesce(array_agg(format_type(t, null) order by o), '{}') from unnest(proargtypes) with ordinality x(t, o)) t
    from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace and has_function_privilege($2, oid, 'execute')`, [name, role])).rows;
  const keys = Object.keys(args), f = rows.find(r => keys.every(k => r.n.includes(k)));
  if (!f) throw new Error(`no function ${name}(${keys.join(', ')}) for ${role}`);
  const type = k => f.t[f.n.indexOf(k)];
  const vals = keys.map(k => /^json/.test(type(k)) && args[k] !== null ? JSON.stringify(args[k]) : args[k]);
  const q = await db.query(`select ${f.s ? '*' : 'r'} from public.${name}(${keys.map((k, i) => `"${k}" => $${i + 1}::${type(k)}`).join()}) r`, vals);
  return f.s ? q.rows : q.rows[0]?.r ?? null;
}
