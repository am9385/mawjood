// Reads the stock file of any pharmacy program: finds the name and quantity columns and matches the names with our medicines.
// The rule is safety first: a row is "sure" only when the name, the strength, the form and the kind of release all agree.
// A doubt is shown to the pharmacist without a tick, and another strength, form or release is never matched.

// ---- one spelling for Arabic and English ----
const alone = t => new RegExp('(?<![\u0621-\u064a])' + t + '(?![\u0621-\u064a])', 'g');
const AR = [[alone('اكس\\s*ار'), 'xr'], [alone('اس\\s*ار'), 'sr'], [alone('ام\\s*ار'), 'mr'], [alone('سي\\s*ار'), 'cr'], [/(ريتارد|ممتد المفعول)/g, 'retard'], [/كرونو/g, 'chrono'],
  [/بلس/g, 'plus'], [/اكسترا/g, 'extra'], [/فورت/g, 'forte'], [/نايت/g, 'night']];
const clean = s => {
  let t = String(s ?? '').toLowerCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[٬،]/g, ',')
    .replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/µ|μ/g, 'mc');
  t = t.replace(/(?<![\d.,])([1-9]\d{0,2}(?:,\d{3})+)(?![\d,])/g, n => n.replace(/,/g, '')).replace(/(\d),(?=\d)/g, '$1.')   // 200,000 is a thousand mark; 2,5 is 2.5
    .replace(/(\d)\s*\.\s+(?=\d)/g, '$1.')                                       // 2. 5
    .replace(/\b(tabs?|caps?|amps?|susp|syr|mg|gm|ml)\.(?=\d)/g, '$1 ').replace(/(?<!\d)\.(?=\d)/g, ' 0.')   // .5 is 0.5
    .replace(/(\d\s*(?:mg|gm|g|mcg|ml|iu))[x*](?=\s*\d)/g, '$1 x ');             // 5MGX30
  for (const [a, b] of AR) t = t.replace(a, ` ${b} `);
  t = t.replace(/([a-z])\.(?=[a-z\s]|$)/g, '$1');                               // f.c. -> fc, tab. -> tab
  return t.replace(/(?<![a-z])([xsmc])[\s.-]+r(?![a-z])/g, '$1r');              // X R -> xr
};
const UNITS = { mg: ['mg', 1000], mgm: ['mg', 1000], 'مجم': ['mg', 1000], 'ملجم': ['mg', 1000], 'مج': ['mg', 1000], 'ملج': ['mg', 1000],
  g: ['mg', 1e6], gm: ['mg', 1e6], gr: ['mg', 1e6], gram: ['mg', 1e6], 'جم': ['mg', 1e6], 'جرام': ['mg', 1e6], mcg: ['mg', 1], ug: ['mg', 1], 'مكجم': ['mg', 1], 'ميكروجرام': ['mg', 1],
  ml: ['ml', 1], 'مل': ['ml', 1], 'مللي': ['ml', 1], iu: ['iu', 1], u: ['iu', 1], unit: ['iu', 1], units: ['iu', 1], 'وحده': ['iu', 1], '%': ['%', 1] };
const FORMS = { solid: 'tab tabs tablet tablets caplet caplets cap caps capsule capsules effervescent eff قرص اقراص كبسول كبسوله كبسولات فوار', liquid: 'syrup syr suspension susp solution sol elixir شراب معلق محلول',
  drops: 'drop drops نقط قطره', cream: 'cream crm كريم', ointment: 'ointment oint مرهم', gel: 'gel جل', amp: 'amp amps ampoule ampoules امبول امبولات', vial: 'vial vials فيال', syringe: 'syringe syringes سرنجه',
  inj: 'inj injection iv im infusion inf حقن حقنه', pen: 'pen pens penfill flexpen flexpens solostar cartridge قلم اقلام', inhaler: 'inhaler evohaler turbuhaler diskus بخاخه', spray: 'spray بخاخ', nebuliser: 'nebuliser nebulizer nebules',
  sachet: 'sachet sachets كيس اكياس', supp: 'supp suppository suppositories لبوس' };
const FORM = Object.fromEntries(Object.entries(FORMS).flatMap(([k, v]) => v.split(' ').map(w => [w, k])));
const TOPICAL = ['cream', 'ointment', 'gel'];
const INJECTED = ['amp', 'vial', 'syringe', 'inj'];
// words that say nothing about which medicine it is
const NOISE = new Set('fc film coated oral prefilled release dose x new old price scored جديد قديم سعر علبه pack box of and في'.split(' '));
const EFF = new Set(['effervescent', 'eff', 'فوار']);
const SLOW = new Set('xr sr mr cr er xl pr la retard chrono ocas extended prolonged sustained modified controlled'.split(' '));
// another product of the same family: never the medicine without this word
const FAMILY = new Set('plus extra forte night day cold flu co comp hct duo junior baby infant infants kids advance ultra max met compositum sinus migraine cough allergy child children pediatric n m d كولد فلو كو ادفانس للاطفال اطفال رضع'.split(' '));

function parse(text) {
  const words = [], amounts = [];
  const all = [...clean(text).matchAll(/(\d+(?:\.\d+)?)|([a-z]+|[\u0621-\u064a]+)|(%)|([/\\+-])/g)];
  for (let i = 0; i < all.length; i++) {
    const [, num, word] = all[i];
    if (num) {
      const next = all[i + 1]?.[2] || all[i + 1]?.[3], unit = UNITS[next], end = i + (unit ? 2 : 1);
      // a part of "50/1000", "160-12.5" or "5mg/5mg"
      const joins = (sep, far) => !!far && !!sep?.[4] && (!unit || sep[4] !== '-'), before = all[i - 1];
      const after = !!before?.[4] && (!!all[i - 2]?.[1] || (before[4] !== '-' && !!UNITS[all[i - 2]?.[2] || all[i - 2]?.[3]]));
      amounts.push({ raw: +num, kind: unit?.[0] || null, value: unit ? +num * unit[1] : null, count: !unit && !!FORM[next] && !after && Number.isInteger(+num), gram: unit?.[1] === 1e6, slashed: joins(all[end], all[end + 1]?.[1]), after });
      if (unit) i++;
      // "100 mg/5 ml", "100 mg/ml": how much liquid the strength is for
      const a = amounts.at(-1), per = all[i + 1]?.[4] === '/' ? (all[i + 2]?.[1] ? (UNITS[all[i + 3]?.[2]]?.[0] === 'ml' ? +all[i + 2][1] : 0) : UNITS[all[i + 2]?.[2]]?.[0] === 'ml' ? 1 : 0) : 0;
      if (per && a.kind !== 'ml') { a.per = per; a.slashed = false; if (all[i + 2][1]) i += 3; else i += 2; }
    } else if (word && !UNITS[word]) words.push(word);
  }
  // "5/12.5 mg": the first number has the unit of the next one
  for (let i = amounts.length - 2; i >= 0; i--) if (amounts[i].slashed && !amounts[i].kind && amounts[i + 1].kind === 'mg') {
    amounts[i].kind = 'mg'; amounts[i].value = amounts[i].raw * (amounts[i + 1].value / amounts[i + 1].raw);
  }
  return { words, amounts, form: words.map(w => FORM[w]).find(Boolean) || null };
}
const same = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1);

// ---- our side, prepared once for a list ----
const prepared = new WeakMap();
function prepare(list) {
  if (prepared.has(list)) return prepared.get(list);
  const out = list.map(m => {
    const strength = parse(m.strength), pack = parse(m.price_pack), form = parse(m.form).form;
    const main = strength.amounts.filter(a => a.kind && a.kind !== 'ml');
    // "120 ml", "15 g" of a cream, "30 capsules" or "Combination": this is the pack and not a strength
    const packOnly = !main.length || (TOPICAL.includes(form) && main.every(a => a.value >= 1e6));
    const brand = name => {
      const p = parse(name);
      return { words: p.words.filter(w => !FORM[w]), numbers: p.amounts.filter(a => !strength.amounts.some(s => same(s.raw, a.raw))).map(a => a.raw) };
    };
    return { m, form, need: packOnly ? [] : main, packs: [...pack.amounts, ...strength.amounts], brands: [brand(m.trade_name), m.name_ar && brand(m.name_ar)].filter(b => b?.words.length),
      trade: new Set(parse(m.trade_name).words), known: new Set([m.trade_name, m.name_ar, m.strength, m.form, m.price_pack].flatMap(x => parse(x).words)) };
  });
  prepared.set(list, out);
  return out;
}

// how well one row fits one medicine: null, or { sure }
function fit(row, x, brand, used) {
  if (row.form && x.form && row.form !== x.form && !(INJECTED.includes(row.form) && INJECTED.includes(x.form) && [row.form, x.form].includes('inj'))) return null;
  if (row.words.some(w => EFF.has(w)) && x.m.form !== 'Effervescent') return null;
  let sure = true;
  for (const w of row.words) {
    if (x.known.has(w) || used.includes(w)) continue;
    if (SLOW.has(w) || FAMILY.has(w)) return null;
    if (!FORM[w] && !NOISE.has(w)) sure = false;
  }
  if ([...x.trade].some(w => (SLOW.has(w) || FAMILY.has(w)) && !row.words.includes(w))) sure = false;
  const seen = new Map(), left = [], numbers = [...brand.numbers];
  let bareAt = -1, unit = false, seenAt = Infinity, packAt = Infinity, joined = false;   // where the strength and the pack stand, and if the unit was written
  for (const [i, a] of row.amounts.entries()) {
    const own = a.kind ? -1 : numbers.indexOf(a.raw);
    if (own >= 0) { numbers.splice(own, 1); continue; }                        // the 30 of "Mixtard 30"
    const fits = n => (a.kind ? a.kind === n.kind && same(a.value, n.value) : same(a.raw, n.raw) || (n.kind === 'mg' && same(a.raw * 1000, n.value)));
    const s = x.need.find(n => !seen.has(n) && fits(n)) || x.need.find(fits), part = a.slashed || a.after;
    if (s) {
      if (part && seen.has(s)) return null;                                    // 250/250 is not 25/250
      if (a.per && !same(a.per, s.per || 0)) return null;                      // 100 mg/5 ml is not 100 mg/ml
      if (!seen.get(s)) seen.set(s, !(a.count && a.raw <= 100));               // "10 tab" can be 10 mg or 10 tablets
      seenAt = Math.min(seenAt, i);
      if (a.kind) unit = true; else if (!a.count && bareAt < 0) bareAt = i;
      continue;
    }
    if (a.count) { packAt = Math.min(packAt, i); continue; }
    if (!a.per && x.packs.some(p => (a.kind ? p.kind === a.kind && same(p.value, a.value) : same(p.raw, a.raw)))) { if (!a.kind) packAt = Math.min(packAt, i); if (part) joined = true; continue; }
    left.push({ ...a, i });
  }
  const firm = [...seen.values()].some(Boolean) || !x.need.length, missing = x.need.some(n => !seen.has(n));
  for (const a of left) {
    const otherPack = (a.kind === 'ml' && x.form !== 'solid') || (a.gram && TOPICAL.includes(x.form));
    // another strength: it has a unit, or it stands where a strength stands
    if (!otherPack && (a.kind || !firm || missing || a.slashed || a.after || a.per || brand.numbers.length || (!unit && a.i < bareAt))) return null;
    sure = false;
  }
  if (joined && missing) return null;                                          // the 28 of "Co-Tareg 160/28" is not the pack
  // "Ator 10": 10 mg, or 10 tablets of our 20 mg? "Concor 10 tab": no guess. "Cipralex 10 tab 28" is a question
  if (!firm && (seen.size ? !(seenAt < packAt && packAt < Infinity) : packAt < Infinity)) return null;
  if (numbers.length || x.need.some(n => !seen.get(n))) sure = false;
  if (!row.form && x.form !== 'solid' && !(x.form === 'liquid' && row.amounts.some(a => a.kind === 'ml' || a.per))) sure = false;   // "Voltaren 75 mg": tablet or ampoule?
  return { sure };
}

// one name of the file -> { medicine, sure } or null
export function matchRow(name, list) {
  const row = parse(name), words = row.words.filter(w => !FORM[w] && !NOISE.has(w));
  if (!words.length) return null;
  const starts = [1, 2, 3].map(k => words.slice(0, k).join(''));
  let best = 0, hits = [];
  for (const x of prepare(list)) {
    let top = null;
    for (const b of x.brands) {
      const joined = starts.indexOf(b.words.join('')) + 1;                      // "Novo Rapid" is NovoRapid
      if (!(words[0] === b.words[0] && b.words.every(w => words.includes(w))) && !joined) continue;
      const f = fit(row, x, b, joined ? words.slice(0, joined) : b.words), size = b.words.length;
      if (!top || size > top.size || (size === top.size && f && (!top.f || f.sure > top.f.sure))) top = { size, f };
    }
    if (!top) continue;
    if (top.size > best) { best = top.size; hits = []; }                       // the longest name wins: "Concor Plus" before "Concor"
    if (top.size === best && top.f) hits.push({ medicine: x.m, sure: top.f.sure });
  }
  const sure = hits.filter(h => h.sure);
  return sure.length === 1 ? sure[0] : !sure.length && hits.length === 1 ? hits[0] : null;
}

// ---- the columns ----
const NAME = [/اسم.*(صنف|دواء|منتج)|(item|product|drug|trade|medicine)[ _]*(name|desc)/, /^(name|item|items|product|drug|medicine|description|الصنف|الاسم|الاصناف|البيان|الدواء|اسم)$/, /name|اسم|description/];
const AMOUNT = [/فعلي|counted|physical|actual/, /on ?hand|balance|الرصيد|رصيد|المتاح/, /^(qty|quantity|stock|الكميه|كميه|العدد)$/, /qty|quantity|كميه|stock/, /^(علبه|علب|عبوه|packs?|box|boxes)$/];
const NOT_AMOUNT = /min|max|حد|price|سعر|قيمه|value|cost|status|date|تاريخ|كود|code|order|طلب|اول|سابق|open|دفتري|book|مباع|مبيع|sold|sales?|مشتر|purch|وارد|صادر|منصرف|مرتجع|return|بونص|bonus|حجز|reserv|شريط|شرايط|شرائط|strip/;
const NOT_NAME = /كود|code|barcode|باركود|no\b|company|شركه|group|supplier|مورد|english|user|store|عميل|customer|فرع|branch/;
const EXTRA = { strength: /^(strength|conc|concentration|التركيز|تركيز)$/, form: /^(form|dosage ?form|الشكل.*|شكل الدواء)$/, strips: /^(عدد )?(ال)?(شريط|شرايط|شرائط)$|^strips?$/, batch: /batch|lot|تشغيل|expir|^exp|صلاحيه/ };
export function findColumns(rows) {
  let half = null;
  for (let head = 0; head < Math.min(rows.length, 25); head++) {
    const cells = Array.from(rows[head] || [], c => clean(c).replace(/_/g, ' ').trim());
    if (cells.filter(Boolean).length < 2) continue;
    // a column fits when its cells fit: "Item" over numbers is a code and not a name
    const below = i => rows.slice(head + 1, head + 40).map(r => clean(r?.[i]).trim()).filter(Boolean);
    const pick = (tests, not, fits) => { for (const t of tests) { const i = cells.findIndex((c, k) => c && t.test(c) && !not.test(c) && (!below(k).length || below(k).some(fits))); if (i >= 0) return i; } return -1; };
    const found = { head, name: pick(NAME, NOT_NAME, v => /[a-z\u0621-\u064a]{2}/.test(v)), amount: pick(AMOUNT, NOT_AMOUNT, v => /^-?\d/.test(v)) };
    for (const [k, t] of Object.entries(EXTRA)) { const i = cells.findIndex(c => c && t.test(c)); if (i >= 0 || k === 'strength') found[k] = i; }
    if (found.name >= 0 && found.amount >= 0 && found.name !== found.amount) return found;
    if (!half && (found.name >= 0 || found.amount >= 0)) half = found;
  }
  return half || { head: -1, name: -1, amount: -1, strength: -1 };                                        // no header: every row counts, and the pharmacist chooses the columns
}

// the sheets of a workbook (each one as rows) -> the first with a table we understand, or else the first that is not empty
export function pickSheet(sheets) {
  const known = sheets.findIndex(rows => { const c = findColumns(rows); return c.name >= 0 && c.amount >= 0; });
  return known >= 0 ? known : Math.max(0, sheets.findIndex(rows => rows.some(r => r.filter(c => String(c ?? '').trim()).length > 1)));
}

// a number of packs -> { packs, strips }; null when it is not a clear amount (a minus, "3:1", a text)
export function readAmount(v, stripsPerPack) {
  const t = clean(v).trim().replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^\d+(\.\d+)?$/.test(t) || +t > 99999) return null;
  let packs = Math.floor(+t), strips = stripsPerPack ? Math.round((+t - packs) * stripsPerPack) : 0;
  if (stripsPerPack && strips >= stripsPerPack) { packs++; strips = 0; }
  return { packs, strips };
}

// packs in one column and single strips in another
function amountOf(r, cols, per) {
  const cell = i => String(r[i] ?? '').trim();
  if (!(cols.strips >= 0) || cols.strips === cols.amount || !cell(cols.strips)) return readAmount(r[cols.amount], per);
  const packs = cell(cols.amount) ? readAmount(r[cols.amount], per) : { packs: 0, strips: 0 }, more = readAmount(r[cols.strips], null);
  if (!packs || !more || (!per && more.packs)) return null;
  const strips = packs.strips + more.packs;
  return per ? { packs: packs.packs + Math.floor(strips / per), strips: strips % per } : packs;
}

// the whole file -> items to show, the names whose amount is not clear, and how many rows are not medicines of Mawjood
export function readStockFile(rows, cols, list) {
  const items = new Map(), unread = []; let unknown = 0, last = '';
  const cell = (r, i) => (i >= 0 ? String(r?.[i] ?? '').trim() : '');
  for (const r of rows.slice(cols.head + 1)) {
    const batch = cell(r, cols.batch);
    let name = cell(r, cols.name);
    if (name) last = name; else if (batch) name = last;                        // the next batch of the medicine above
    if (!name) continue;
    const hit = matchRow([name, cell(r, cols.strength), cell(r, cols.form)].join(' '), list);
    if (!hit) { unknown++; continue; }
    if (cols.batch >= 0 && !batch && !cell(r, cols.amount)) continue;           // only the title of its batches
    const amount = amountOf(r, cols, hit.medicine.strips_per_pack);
    if (!amount) { unread.push(name); continue; }
    const key = hit.medicine.medicine_id + (hit.sure ? '' : ' ' + name), it = items.get(key) || { medicine: hit.medicine, sure: hit.sure, names: [], packs: 0, strips: 0 };
    if (!it.names.includes(name)) it.names.push(name);
    items.set(key, add(it, amount));
  }
  return { items: [...items.values()].map(i => ({ ...i, status: statusOf(i) })), unread, unknown };
}
const add = (a, b) => {
  const per = a.medicine.strips_per_pack, strips = a.strips + b.strips;
  return { ...a, packs: a.packs + b.packs + (per ? Math.floor(strips / per) : 0), strips: per ? strips % per : 0 };
};
const statusOf = i => (!i.packs && !i.strips ? 'out' : i.packs < 3 ? 'low' : 'available');

// the ticked items -> rows for the backend, one for each medicine
export function rowsToSave(items) {
  const by = new Map();
  for (const i of items) by.set(i.medicine.medicine_id, by.has(i.medicine.medicine_id) ? add(by.get(i.medicine.medicine_id), i) : i);
  return [...by.values()].map(i => ({ medicine_id: i.medicine.medicine_id, trade_name: i.medicine.trade_name, strength: i.medicine.strength, status: statusOf(i), quantity: i.packs, strips: i.strips }));
}

// ---- a name that a patient types with its strength: "Concor 5", "كونكور ٥ مجم" ----
export const typedMedicine = (q, list) => (/\d/.test(clean(q)) ? matchRow(q, list)?.medicine ?? null : null);
// while typing: every word starts a word of the medicine
const parts = t => clean(t).replace(/(\d)(?=[a-z\u0621-\u064a])|([a-z\u0621-\u064a])(?=\d)/g, '$1$2 ').split(/[\s/]+/).filter(Boolean);
export function typedFits(q, m) {
  const words = parts(q), ours = parts([m.trade_name, m.name_ar, m.strength, m.form].join(' '));
  return words.length > 0 && words.every(w => ours.some(o => (/^\d/.test(w) ? o === w : o.startsWith(w))));
}
