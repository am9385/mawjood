// The stock file of a pharmacy program: find the columns, match the names, and never mix two strengths, forms or kinds of release.
import { test } from 'node:test';
import { assert, dbTest, PHARMACIST } from './helper.mjs';
import { findColumns, readAmount, matchRow, readStockFile } from '../../web/js/stockfile.js';

const M = (medicine_id, trade_name, strength, form, name_ar, price_pack, strips_per_pack = null) => ({ medicine_id, trade_name, strength, form, name_ar, price_pack, strips_per_pack });
const LIST = [
  M(1, 'Augmentin', '1 g', 'Tablets', 'أوجمنتين', '14 f.c. tabs'), M(2, 'Augmentin', '625 mg', 'Tablets', 'أوجمنتين ٦٢٥', '10 f.c. tabs'),
  M(3, 'Augmentin', '457 mg/5 ml', 'Suspension', 'أوجمنتين شراب', '70 ml suspension'),
  M(4, 'Glucophage', '1000 mg', 'Tablets', 'جلوكوفاج ١٠٠٠', '30 film-coated tablets', 3), M(5, 'Glucophage XR', '1000 mg', 'Tablets', 'جلوكوفاج اكس ار', '30 extended-release tablets', 3),
  M(6, 'Concor', '5 mg', 'Tablets', 'كونكور', '30 f.c. tabs', 3), M(7, 'Concor Plus', '5/12.5 mg', 'Tablets', 'كونكور', '30 film-coated tablets', 3), M(8, 'Concor', '10 mg', 'Tablets', 'كونكور ١٠', '30 film-coated tablets', 3),
  M(9, 'Eltroxin', '50 mcg', 'Tablets', 'التروكسين', '100 tabs', 10), M(10, 'Eltroxin', '100 mcg', 'Tablets', 'التروكسين ١٠٠', '100 tablets', 10),
  M(11, 'Fucidin', '2%', 'Cream', 'فيوسيدين', '15 g tube'), M(12, 'Mixtard 30', '100 IU/ml', 'Vial', 'ميكستارد ٣٠', '1 vial 10 ml'),
  M(13, 'Panadol', '500 mg', 'Tablets', 'بنادول', '24 f.c. tabs', 2), M(14, 'Voltaren', '75 mg/3 ml', 'Ampoule', 'فولتارين حقن', '3 ampoules'),
  M(15, 'Congestal', 'Combination', 'Tablets', 'كونجستال', '20 tablets', 2), M(16, 'Congestal Syrup', '120 ml', 'Syrup', 'كونجستال شراب للأطفال', '120 ml syrup'),
];
const is = (name, id, sure = true) => { const r = matchRow(name, LIST); assert.deepEqual([r?.medicine.medicine_id ?? null, r?.sure ?? null], id ? [id, sure] : [null, null], name); };

test('names of pharmacy programs find the right medicine', () => {
  is('AUGMENTIN 1GM 14 TAB', 1); is('Augmentin 1000 mg 14 F.C. tabs', 1); is('AUGMENTIN 625MG 10TAB', 2); is('Augmentin 457mg/5ml susp. 70ml', 3);
  is('GLUCOPHAGE 1000MG 30 TAB', 4); is('GLUCOPHAGE XR 1000 MG 30TABS', 5); is('CONCOR 5 MG 30 TAB', 6); is('CONCOR 5 PLUS 30 TAB', 7, false); is('Concor Plus 5/12.5 mg 30 tab', 7);
  is('Eltroxin 50mcg 100 tab', 9); is('Eltroxin 0.05 mg tab', 9); is('FUCIDIN 2% CREAM 15 GM', 11); is('VOLTAREN 75MG/3ML 3 AMP', 14); is('MIXTARD 30 100IU/ML VIAL 10ML', 12); is('VOLTA REN 75MG/3ML AMP', 14);
});
test('Arabic names and Arabic digits', () => {
  is('اوجمنتين ١ جم ١٤ قرص', 1); is('أوجمنتين 625 مجم أقراص', 2); is('كونكور 10 مجم 30 قرص', 8); is('التروكسين ١٠٠ مكجم', 10); is('بنادول 500 مجم', 13);
});
test('another strength, form or kind of release is never taken', () => {
  is('CONCOR CO 5 MG', null); is('CONCOR 2.5 MG 30 TAB', null); is('AUGMENTIN 156 MG/5ML SUSP', null); is('AUGMENTIN 1.2 GM VIAL', null); is('GLUCOPHAGE 750 XR', null); is('VOLTAREN 75 SR TAB', null);
  is('FUCIDIN OINTMENT 15 GM', null); is('PANADOL SYRUP 100 ML', null); is('ELTROXIN 100 MG', null); is('CONCORDIA 5 MG', null); is('ELTROXIN 25 MCG 100 TAB', null);
});
test('a doubt is shown to the pharmacist and not taken alone', () => {
  is('FUCIDIN CREAM', 11, false);                              // the strength is not written
  is('PANADOL 500 MG GSK', 13, false);                         // a word that is not in our name
  is('PANADOL EXTRA 500 MG', null); is('PANADOL NIGHT 500 MG', null);   // another product of the family
  is('VOLTAREN 75 MG', 14, false);                             // a tablet or an ampoule?
  is('CONCOR 10 TAB', null);                                   // 10 mg or 10 tablets? no guess
  is('CONGESTAL 20 TAB', 15); is('CONGESTAL SYRUP 120 ML', 16);
  is('AUGMENTIN TAB', null); is('CONCOR', null);               // more than one strength: no guess
});
test('amounts: decimals are strips, and what can not be read is not guessed', () => {
  assert.deepEqual(readAmount('5.00', 3), { packs: 5, strips: 0 }); assert.deepEqual(readAmount(2.67, 3), { packs: 2, strips: 2 }); assert.deepEqual(readAmount('٧', null), { packs: 7, strips: 0 });
  assert.deepEqual(readAmount(2.999, 3), { packs: 3, strips: 0 }); assert.deepEqual(readAmount('1,250', null), { packs: 1250, strips: 0 }); assert.deepEqual(readAmount(2.5, null), { packs: 2, strips: 0 });
  assert.deepEqual(readAmount(0, 3), { packs: 0, strips: 0 });
  for (const bad of ['', null, '-3', -1, 'many', '3:1', '1/2', 1e9]) assert.equal(readAmount(bad, 3), null, String(bad));
});
test('the columns are found under the title lines of a report', () => {
  const a = [['صيدلية الشفاء'], ['تقرير الجرد', '', '25/12/2026'], [], ['كود الصنف', 'اسم الصنف', 'سعر البيع', 'الحد الأدنى للكمية', 'الرصيد'], [1, 'CONCOR 5 MG', 72, 2, 4]];
  assert.deepEqual(findColumns(a), { head: 3, name: 1, amount: 4, strength: -1 });
  assert.deepEqual(findColumns([['Item Code', 'Item Name', 'Unit Price', 'Qty On Hand']]), { head: 0, name: 1, amount: 3, strength: -1 });
  assert.deepEqual(findColumns([['Drug', 'Strength', 'Balance']]), { head: 0, name: 0, amount: 2, strength: 1 });
  assert.equal(findColumns([['a', 'b'], [1, 2]]).amount, -1);
});
test('a whole file: batches of one medicine are added together, and the rest is counted', () => {
  const rows = [['اسم الصنف', 'الكمية'], ['CONCOR 5 MG 30 TAB', 2], ['CONCOR 5 MG 30 TAB', '1.33'], ['AUGMENTIN 1GM', 0], ['PANADOL 500MG GSK', 9], ['ELTROXIN 50 MCG', -2], ['SHAMPOO X', 4], ['', ''], ['الاجمالي', 20]];
  const r = readStockFile(rows, findColumns(rows), LIST);
  assert.deepEqual(r.items.map(i => [i.medicine.medicine_id, i.packs, i.strips, i.status, i.sure]), [[6, 3, 1, 'available', true], [1, 0, 0, 'out', true], [13, 9, 0, 'available', false]]);
  assert.equal(r.items[0].names.length, 1); assert.deepEqual(r.unread, ['ELTROXIN 50 MCG']); assert.equal(r.unknown, 2);
});

dbTest('the matched rows are saved by the number of the medicine', async t => {
  const p_token = await t.token(PHARMACIST), x = await t.shelf('Concor 5 mg', 9);
  const list = await t.call('stock_list', { p_token, p_query: '' }), concor = list.find(m => m.medicine_id === +x.medicine.id);
  assert.equal(concor.name_ar, 'كونكور'); assert.match(concor.price_pack, /30/);
  const p_columns = ['medicine_id', 'trade_name', 'strength', 'status', 'quantity', 'strips'], row = o => ({ medicine_id: x.medicine.id, trade_name: 'Concor', strength: '5 mg', status: 'low', quantity: 1, strips: 2, ...o });
  assert.equal((await t.call('upload_stock', { p_token, p_columns, p_rows: [row()] })).updated, 1);
  assert.deepEqual(await t.one('select status, quantity, strips from stock where medicine_id = $1 and pharmacy_id = $2', x.medicine.id, x.pharmacy.id), { status: 'low', quantity: 1, strips: 2 });
  // the number and the name must agree, so an old list can not write on another medicine
  assert.equal((await t.call('upload_stock', { p_token, p_columns, p_rows: [row({ medicine_id: +x.medicine.id + 1 }), row({ medicine_id: 'x' })] })).not_matched, 2);
});

dbTest('every medicine of the site is found again by its own name, and never as another one', async t => {
  const list = await t.call('stock_list', { p_token: await t.token(PHARMACIST), p_query: '' }), wrong = [];
  let sure = 0;
  for (const m of list) {
    const r = matchRow(`${m.trade_name} ${m.strength} ${m.form}`, list);
    if (r && r.medicine.medicine_id !== m.medicine_id) wrong.push(`${m.trade_name} ${m.strength} -> ${r.medicine.trade_name} ${r.medicine.strength}`);
    if (r?.sure) sure++;
  }
  assert.deepEqual(wrong, []); assert.ok(sure >= list.length * 0.95, `${sure} of ${list.length}`);
});
