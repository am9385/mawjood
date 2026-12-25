import { dbTest, assert, fails, PATIENT, PHARMACIST, ADMIN, PASSWORD } from './helper.mjs';

dbTest('login gives a session with the role, logout ends it', async ({ call }) => {
  const r = await call('login', { p_phone: PATIENT, p_password: PASSWORD });
  assert.equal(r.role, 'patient');
  assert.equal((await call('me', { p_token: r.token })).phone, PATIENT);
  await call('logout', { p_token: r.token });
  await fails(call('me', { p_token: r.token }), /log in again/);
});

dbTest('five wrong passwords lock the account, also for the right password', async ({ call, sql }) => {
  for (let i = 1; i <= 5; i++) {
    const r = await call('login', { p_phone: PATIENT, p_password: 'wrong-password' });
    assert.match(r.error, i < 5 ? /Wrong phone number or password/ : /locked for 15 minutes/);
  }
  await fails(call('login', { p_phone: PATIENT, p_password: PASSWORD }), /locked for 15 more minutes/);
  await sql("update users set locked_until = now() - interval '1 second' where phone = $1", PATIENT);
  assert.ok((await call('login', { p_phone: PATIENT, p_password: PASSWORD })).token);
});

dbTest('an old session does not work', async ({ call, sql, token }) => {
  const t = await token(PATIENT);
  await sql("update sessions set expires_at = now() - interval '1 second' where token = $1", t);
  await fails(call('me', { p_token: t }), /log in again/);
});

dbTest('each role reaches only its own functions', async ({ call, token }) => {
  const pat = await token(PATIENT), pha = await token(PHARMACIST), adm = await token(ADMIN);
  const only = { patient: ['my_reservations', 'recent_searches', 'my_alerts'], pharmacist: ['pending_requests', 'my_pharmacy', 'local_demand', 'stock_list'],
    admin: ['pending_pharmacies', 'open_reports'] };
  const tokens = { patient: pat, pharmacist: pha, admin: adm };
  for (const [role, names] of Object.entries(only)) for (const name of names) for (const [who, t] of Object.entries(tokens)) {
    if (who === role) await call(name, { p_token: t });
    else await fails(call(name, { p_token: t }), new RegExp('only for the ' + role));
  }
  for (const name of ['my_reservations', 'pending_requests', 'open_reports']) await fails(call(name, { p_token: '' }), /log in again/);
});

dbTest('the browser can not read a table or call a private function', async ({ sql, call }) => {
  const open = await sql("select tablename from pg_tables where schemaname = 'public' and (not rowsecurity or has_table_privilege('anon', 'public.' || tablename, 'select, insert, update, delete'))");
  assert.deepEqual(open.map(r => r.tablename), []);
  for (const f of ['_new_session', '_new_code', 'expire_old', 'learn_save', 'rx_read_start']) await fails(call(f, {}), /no function/);
});
