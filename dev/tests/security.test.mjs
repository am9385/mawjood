// The rules that every database function must follow, also the ones that are written later.
import { dbTest, assert, fails } from './helper.mjs';

const FUNCTIONS = `select p.oid::regprocedure::text as f, p.proname as name, p.prosecdef as definer, coalesce(array_to_string(p.proconfig, ','), '') as config,
  has_function_privilege('anon', p.oid, 'execute') as anon from pg_proc p
  where p.pronamespace = 'public'::regnamespace and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`;

dbTest('a private helper can not be called from the browser', async ({ sql }) => {
  assert.deepEqual((await sql(FUNCTIONS)).filter(f => f.name.startsWith('_') && f.anon).map(f => f.f), []);
});

dbTest('every open function runs with a fixed search_path, and has one version only', async ({ sql }) => {
  const open = (await sql(FUNCTIONS)).filter(f => f.anon);
  assert.deepEqual(open.filter(f => !f.definer || !f.config.includes('search_path')).map(f => f.f), []);
  const names = open.map(f => f.name);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

dbTest('the browser can not read or write any table', async ({ sql }) => {
  const tables = await sql("select c.relname as name, c.relrowsecurity as rls, (select count(*)::int from pg_policies where tablename = c.relname and schemaname = 'public') as policies from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'");
  assert.ok(tables.length > 10);
  assert.deepEqual(tables.filter(t => !t.rls || t.policies).map(t => t.name), []);
});
