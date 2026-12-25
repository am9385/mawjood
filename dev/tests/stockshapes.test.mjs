// 4B.7: ten shapes of stock reports against the real medicine list, and every strength changed on purpose.
// The shapes are made up (no real file of a pharmacy yet). A strength must never be taken as another one, not even as a question.
import { dbTest, assert, PHARMACIST } from './helper.mjs';
import { findColumns, readStockFile, matchRow, pickSheet } from '../../web/js/stockfile.js';

const listOf = async t => t.call('stock_list', { p_token: await t.token(PHARMACIST), p_query: '' });
const say = i => `${i.medicine.trade_name} ${i.medicine.strength} = ${i.packs}${i.strips ? '+' + i.strips : ''}`;
function check(list, rows, want, cols = findColumns(rows)) {
  const r = readStockFile(rows, cols, list);
  assert.deepEqual({ sure: r.items.filter(i => i.sure).map(say).sort(), ask: r.items.filter(i => !i.sure).map(say).sort(), unread: r.unread },
    { sure: [...(want.sure || [])].sort(), ask: [...(want.ask || [])].sort(), unread: want.unread || [] });
}
const shape = (title, fn) => dbTest('shape ' + title, async t => fn(await listOf(t)));

shape('1: an English report with opening, sold and on hand, title lines and page totals', list => check(list, [
  ['Stock Balance Report'], ['Printed 25/12/2026', '', 'Page 1 of 3'], [],
  ['Item Code', 'Item Name', 'Public Price', 'Opening Balance', 'Sold Qty', 'Balance'],
  [1001, 'CONCOR 5MG 30 TAB', 72, 9, 5, 4], [1002, 'JANUMET 50/500 56 TAB', 400, 9, 2, 7], [1003, 'JANUMET 50/1000 56 TAB', 400, 3, 1, 2],
  [1004, 'GALVUS MET 50/850 30 TAB', 300, 6, 0, 6], [1005, 'EXFORGE 10/160 14 TAB', 200, 8, 0, 8], ['', 'Page Total', '', 35, 8, 27],
], { sure: ['Concor 5 mg = 4', 'Janumet 50/1000 mg = 2'] }));

shape('2: an Arabic report, right to left, Arabic digits, the opening balance before the current one', list => check(list, [
  ['تقرير الجرد'], ['رصيد أول المدة', 'الرصيد الحالي', 'سعر البيع', 'اسم الصنف', 'م'],
  ['٩', '٤', '٧٢', 'كونكور ٥ مجم ٣٠ قرص', '١'], ['٨', '٣', '٦٠', 'كونكور ٢,٥ مجم ٣٠ قرص', '٢'], ['٧', '٢', '٩٠', 'كونكور بلس ٥/١٢.٥ مجم', '٣'],
  ['٦', '١', '٥٠', 'نيكسيوم ٤٠ مجم فيال', '٤'], ['٥', '٠', '٥٠', 'بنادول ٥٠٠ مجم ٢٤ قرص', '٥'], ['', '10', '', 'الإجمالي', ''],
], { sure: ['Concor 5 mg = 4', 'Concor Plus 5/12.5 mg = 2', 'Panadol 500 mg = 0'] }));

shape('3: "Item" is the number and "Description" is the name', list => check(list, [
  ['Item', 'Description', 'Qty'], ['000123', 'ATOR 20 MG 10 TAB', 3], ['000124', 'ATOR 10 10 TAB', 5], ['000125', 'ATOR 40MG 10 TAB', 6], ['000126', 'TAREG 160/12.5 28 TAB', 1], ['000127', 'TAREG 160 MG 28 TAB', 2],
], { sure: ['Ator 20 mg = 3', 'Tareg 160 mg = 2'] }));

shape('4: the strength and the form in their own columns', list => check(list, [
  ['Drug', 'Strength', 'Dosage Form', 'Balance'], ['Voltaren', '75 mg', 'SR Tablets', 6], ['Voltaren', '75 mg/3 ml', 'Ampoule', 5], ['Concor', '2.5 mg', 'Tablet', 3], ['Concor', '10 mg', 'Film coated tablet', 8],
  ['Nexium', '40 mg', 'Vial', 3], ['Glucophage', '1000 mg', 'Extended release tablet', 2], ['Doliprane', '1 g', 'Effervescent', 4],
], { sure: ['Voltaren 75 mg/3 ml = 5', 'Concor 10 mg = 8'] }));

shape('5: batches and expiry dates, the name only on the first line of each medicine', list => check(list, [
  ['اسم الصنف', 'رقم التشغيلة', 'تاريخ الصلاحية', 'الكمية'], ['CONCOR 5 MG 30 TAB', 'A1', '2027-01', 2], ['', 'A2', '2027-05', 3], ['', '', '', 5],
  ['GLUCOPHAGE 1000 MG 30 TAB', '', '', ''], ['', 'B1', '2027-02', 1], ['', 'B2', '2027-03', 1], ['SHAMPOO', 'C1', '', 4], ['', 'C2', '', 9],
], { sure: ['Concor 5 mg = 5', 'Glucophage 1000 mg = 2'] }));

shape('6: packs and strips in two columns', list => check(list, [
  ['الصنف', 'علبة', 'شريط'], ['CONCOR 5 MG 30 TAB', 2, 1], ['GLUCOPHAGE 500 MG 50 TAB', 0, 7], ['AUGMENTIN 1 GM 14 TAB', 3, ''], ['PANADOL 500 MG 24 TAB', '', 1], ['BRUFEN 400 MG 30 TAB', 1, 'x'],
], { sure: ['Concor 5 mg = 2+1', 'Glucophage 500 mg = 1+2', 'Augmentin 1 g = 3', 'Panadol 500 mg = 0+1'], unread: ['BRUFEN 400 MG 30 TAB'] }));

shape('7: the counted amount next to the amount of the books, the header again on each page', list => {
  const head = ['Item Name', 'الكمية الدفترية', 'الكمية الفعلية', 'الفرق'];
  check(list, [head, ['LIPITOR 20 MG 28 TAB', 9, 7, -2], ['Total LIPITOR 20 MG', 9, 7, -2], [], head, ['LIPITOR 40MG 14TAB', 5, 5, 0], ['LIPITOR 10 MG 28 TAB', 5, 5, 0], ['LIPITOR 80 28 TAB', 1, 1, 0]],
    { sure: ['Lipitor 20 mg = 7', 'Lipitor 40 mg = 5'] });
});

shape('8: no header at all, the pharmacist chooses the columns', list => {
  const rows = [['CRESTOR 10 MG 28 TAB', 4], ['CRESTOR 20MG 14 TAB', 2], ['CRESTOR 5 MG 28 TAB', 9], ['CRESTOR 40', 9], ['CIPRALEX 20 10', 3]], cols = findColumns(rows);
  assert.equal(cols.head, -1);                                                    // the first medicine is not a header
  check(list, rows, { sure: ['Crestor 10 mg = 4', 'Crestor 20 mg = 2'] }, { ...cols, name: 0, amount: 1 });
});

shape('9: short names without units, glued words and dashes', list => check(list, [
  ['name', 'stock'], ['CONCOR 5MGX30TAB', 1], ['BRUFEN 600 30TAB', 2], ['BRUFEN 800 30TAB', 9], ['CO-TAREG 160/25', 9], ['CO TAREG 160-12.5 28TAB', 3], ['TAREG 160-12.5', 9], ['SINEMET 25/100', 9], ['MIXTARD 50 100IU/ML VIAL', 9],
  ['MIXTARD 30 100 U/ML VIAL 10ML', 4], ['SERETIDE 50/500 DISKUS', 9], ['ELIQUIS 2.5 20TAB', 9], ['SEROQUEL 100 10TAB', 9], ['LIPITOR 28', 9], ['KLACID 250 TAB', 9], ['ELIQUIS 2.5 TAB', 9], ['CIPRALEX 10 TAB 28', 5],
], { sure: ['Concor 5 mg = 1', 'Brufen 600 mg = 2', 'Co-Tareg 160/12.5 mg = 3', 'Mixtard 30 100 IU/ml = 4'], ask: ['Cipralex 10 mg = 5'] }));

shape('10: decimals written in every way, spaced release letters, injections and other products of the family', list => check(list, [
  ['Trade Name', 'Quantity'], ['ELIQUIS 2,5 MG 20 TAB', 9], ['CONCOR 2. 5 MG', 9], ['PROSCAR .5 MG', 9], ['LANOXIN .25 MG 100 TAB', 1], ['DEVAROL S 200,000 IU AMP', 2], ['GLUCOPHAGE 1,000 MG 30 TAB', 3],
  ['GLUCOPHAGE 500 MG X R', 9], ['OMNIC OCAS 0.4 MG', 9], ['KLACID 500 MG I.V', 9], ['CETAL SINUS 20 TAB', 9], ['CETAL 100 MG/5ML', 9], ['CETAL DROPS 100 MG/ML 15 ML', 4], ['بنادول كولد اند فلو ٢٤ قرص', 9], ['OTRIVIN CHILD SPRAY', 9],
], { sure: ['Lanoxin 0.25 mg = 1', 'Devarol-S 200000 IU = 2', 'Glucophage 1000 mg = 3', 'Cetal Drops 100 mg/ml = 4'] }));

dbTest('a workbook with a cover page: the sheet with the table is read', () => {
  const cover = [['Stock report'], ['2026']], table = [['Item Name', 'Qty'], ['CONCOR 5 MG', 1]];
  assert.equal(pickSheet([cover, [], table]), 2); assert.equal(pickSheet([table, cover]), 0); assert.equal(pickSheet([[], [['a', 1]]]), 1); assert.equal(pickSheet([[]]), 0);
});

dbTest('every medicine with its strength changed is never taken as the strength we have', async t => {
  const list = await listOf(t), wrong = []; let tried = 0;
  const numbers = s => String(s).replace(/\s*\bml\b/g, '').match(/\d+(\.\d+)?/g).map(Number);
  for (const m of list) {
    if (!/\d/.test(m.strength) || /^\d+ (ml|tablets|capsules)$/.test(m.strength) || (m.form === 'Cream' && /^\d+ g$/.test(m.strength))) continue;   // a pack, not a strength
    const parts = [...m.strength.matchAll(/\d+(\.\d+)?/g)];
    for (const p of parts) for (const f of [0.1, 0.5, 1.5, 2, 10]) {
      const n = +(+p[0] * f).toPrecision(6), changed = m.strength.slice(0, p.index) + n + m.strength.slice(p.index + p[0].length), plain = changed.replace(/\s*(mg|mcg|g|iu|%|calcium)(?![a-z])/gi, '');
      for (const name of [`${m.trade_name} ${changed}`, `${m.trade_name} ${changed.replace('.', ',')} ${m.price_pack}`, `${m.trade_name} ${plain}`, `${m.trade_name} ${plain} ${m.price_pack}`, `${m.name_ar} ${changed}`]) {
        const r = matchRow(name, list); tried++;
        if (!r) continue;
        const have = numbers(r.medicine.strength), asked = numbers(changed);
        // the same numbers in our list (Brufen 400 -> Brufen 600), or 1000 mg for 1 g
        if (have.length === asked.length && have.every((v, i) => v === asked[i] || v * 1000 === asked[i] || v === asked[i] * 1000)) continue;
        // "Cetal 250 mg" can be the syrup of 250 mg/5 ml: the number is right and the pharmacist is asked
        if (!r.sure && asked.length === 1 && have[0] === asked[0] && / ml$/.test(r.medicine.strength)) continue;
        wrong.push(`${name} -> ${r.medicine.trade_name} ${r.medicine.strength}${r.sure ? ' (sure)' : ''}`);
      }
    }
  }
  assert.ok(tried > 3000); assert.deepEqual(wrong.slice(0, 40), [], wrong.length + ' wrong');
});
