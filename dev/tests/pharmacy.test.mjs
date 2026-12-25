// Pharmacies: registration, the check by the admin, and wrong-stock reports.
import { dbTest, assert, fails, accountTools, PATIENT, ADMIN, PHOTO } from './helper.mjs';

export const PHONE = '01234567890';
export const NEW_PHARMACY = { p_owner_name: 'Omar', p_phone: PHONE, p_password: 'long-password', p_name: 'New Test Pharmacy', p_address: '5 Test St',
  p_pharmacy_phone: '034567890', p_opens: '09:00', p_closes: '02:00', p_closed_days: [], p_area: 'Smouha', p_lat: 31.21, p_lng: 29.95, p_license: PHOTO, p_email: 'omar@example.com' };

dbTest('a pharmacist opens the account with a code before the admin sees the pharmacy', async t => {
  const { act, code } = accountTools(t), p_token = await t.token(ADMIN);
  const waiting = async () => (await t.call('pending_pharmacies', { p_token })).filter(p => p.owner_phone === PHONE).length;
  assert.deepEqual(await act('register_pharmacy', NEW_PHARMACY), { ok: true });
  assert.equal(await waiting(), 0);
  assert.equal((await t.call('login', { p_phone: PHONE, p_password: 'long-password' })).verify, true);
  const s = await t.call('verify_account', { p_phone: PHONE, p_code: code() });
  assert.equal(s.role, 'pharmacist'); assert.equal(await waiting(), 1);
  assert.equal((await t.call('my_pharmacy', { p_token: s.token })).status, 'pending');
  await fails(t.call('register_pharmacy', NEW_PHARMACY), /no function/);         // not from the browser
});

dbTest('the pharmacy registration refuses missing or wrong fields', async t => {
  const { act } = accountTools(t);
  for (const [change, message] of [[{ p_phone: '123' }, /11 digits/], [{ p_password: 'short' }, /8 characters/], [{ p_lat: null }, /pin the pharmacy/],
    [{ p_license: '' }, /license/], [{ p_license: 'data:text/html;base64,AAAA' }, /license/], [{ p_name: ' ' }, /name of the pharmacy/], [{ p_email: 'x' }, /email/], [{ p_opens: '' }, /opening times/]])
    assert.match((await act('register_pharmacy', { ...NEW_PHARMACY, ...change })).error, message);
  assert.equal((await t.sql('select 1 from users where phone = $1', PHONE)).length, 0);
});

dbTest('one open wrong-stock report per patient, pharmacy and medicine', async t => {
  await t.sql('delete from wrong_stock_reports');
  const p_token = await t.token(PATIENT), admin = await t.token(ADMIN), { pharmacy, medicine } = await t.shelf('Abimol 500 mg', 10);
  const report = (p_medicine = medicine.id) => t.call('report_wrong_stock', { p_token, p_pharmacy: pharmacy.id, p_medicine, p_note: 'not there' });
  await report();
  await fails(report(), /already reported/);
  const other = await t.shelf('Antinal 200 mg', 10);
  await report(other.medicine.id);                                               // another medicine is a new report
  const open = (await t.call('open_reports', { p_token: admin })).filter(r => r.medicine === 'Abimol 500 mg');
  assert.equal(open.length, 1);
  await t.call('review_report', { p_token: admin, p_id: open[0].id, p_confirm: false });
  await report(medicine.id);                                                     // allowed again after the admin closed the first one
});

dbTest('a patient sends at most 10 wrong-stock reports a day', async t => {
  await t.sql('delete from wrong_stock_reports');
  const p_token = await t.token(PATIENT), { pharmacy } = await t.shelf('Abimol 500 mg', 10);
  const meds = await t.sql('select id from medicines order by id limit 11');
  const report = m => t.call('report_wrong_stock', { p_token, p_pharmacy: pharmacy.id, p_medicine: m.id, p_note: '' });
  for (const m of meds.slice(0, 10)) await report(m);
  await fails(report(meds[10]), /10 reports a day/);
});
