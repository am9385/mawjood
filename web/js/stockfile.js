// Reads the stock file of any pharmacy program: finds the name and quantity columns and matches the names with our medicines.
// The rule is safety first: a row is "sure" only when the name, the strength, the form and the kind of release all agree.
// A doubt is shown to the pharmacist without a tick, and another strength, form or release is never matched.

// ---- one spelling for Arabic and English ----
const AR = [[/اكس\s*ار/g, 'xr'], [/اس\s*ار/g, 'sr'], [/ام\s*ار/g, 'mr'], [/سي\s*ار/g, 'cr'], [/(ريتارد|ممتد المفعول)/g, 'retard'], [/كرونو/g, 'chrono'],
  [/بلس/g, 'plus'], [/اكسترا/g, 'extra'], [/فورت/g, 'forte'], [/نايت/g, 'night']];
const clean = s => {
  let t = String(s ?? '').toLowerCase().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.')
    .replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/µ|μ/g, 'mc');
  for (const [a, b] of AR) t = t.replace(a, ` ${b} `);
  return t.replace(/([a-z])\.(?=[a-z\s]|$)/g, '$1');                          // f.c. -> fc, tab. -> tab
};
const UNITS = { mg: ['mg', 1000], mgm: ['mg', 1000], 'مجم': ['mg', 1000], 'ملجم': ['mg', 1000], 'مج': ['mg', 1000], 'ملج': ['mg', 1000],
  g: ['mg', 1e6], gm: ['mg', 1e6], gr: ['mg', 1e6], gram: ['mg', 1e6], 'جم': ['mg', 1e6], 'جرام': ['mg', 1e6], mcg: ['mg', 1], ug: ['mg', 1], 'مكجم': ['mg', 1], 'ميكروجرام': ['mg', 1],
  ml: ['ml', 1], 'مل': ['ml', 1], 'مللي': ['ml', 1], iu: ['iu', 1], 'وحده': ['iu', 1], '%': ['%', 1] };
const FORMS = { solid: 'tab tabs tablet tablets caplet caplets cap caps capsule capsules effervescent eff قرص اقراص كبسول كبسوله كبسولات فوار', liquid: 'syrup syr suspension susp solution sol elixir شراب معلق محلول',
  drops: 'drop drops نقط قطره', cream: 'cream crm كريم', ointment: 'ointment oint مرهم', gel: 'gel جل', amp: 'amp amps ampoule ampoules امبول امبولات', vial: 'vial vials فيال', syringe: 'syringe syringes سرنجه',
  inj: 'inj injection حقن حقنه', pen: 'pen pens penfill flexpen flexpens solostar cartridge قلم اقلام', inhaler: 'inhaler evohaler turbuhaler diskus بخاخه', spray: 'spray بخاخ', nebuliser: 'nebuliser nebulizer nebules',
  sachet: 'sachet sachets كيس اكياس', supp: 'supp suppository suppositories لبوس' };
const FORM = Object.fromEntries(Object.entries(FORMS).flatMap(([k, v]) => v.split(' ').map(w => [w, k])));
const INJECTED = ['amp', 'vial', 'syringe', 'inj'];
// words that say nothing about which medicine it is
const NOISE = new Set('fc film coated new old price scored جديد قديم سعر علبه pack box of and في'.split(' '));
const SLOW = new Set('xr sr mr cr er xl pr la retard chrono'.split(' '));
// another product of the same family: never the medicine without this word
const FAMILY = new Set('plus extra forte night day cold flu co comp hct duo junior baby infant infants kids advance ultra max met compositum n m d للاطفال اطفال رضع'.split(' '));

function parse(text) {
  const words = [], amounts = [];
  const all = [...clean(text).matchAll(/(\d+(?:\.\d+)?)|([a-z]+|[\u0621-\u064a]+)|(%)|(\/)/g)];
  for (let i = 0; i < all.length; i++) {
    const [, num, word, , slash] = all[i];
    if (num) {
      const next = all[i + 1]?.[2] || all[i + 1]?.[3], unit = UNITS[next];
      amounts.push({ raw: +num, kind: unit?.[0] || null, value: unit ? +num * unit[1] : null, count: !unit && !!FORM[next], slashed: all[i + 1]?.[4] === '/' && !!all[i + 2]?.[1] });
      if (unit) i++;
    } else if (word && !UNITS[word]) words.push(word);
    else if (slash) continue;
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
    const packOnly = !main.length || (['cream', 'ointment', 'gel'].includes(form) && main.every(a => a.value >= 1e6));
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
  let sure = true;
  for (const w of row.words) {
    if (FORM[w] || NOISE.has(w) || x.known.has(w) || used.includes(w)) continue;
    if (SLOW.has(w) || FAMILY.has(w)) return null;
    sure = false;
  }
  if ([...x.trade].some(w => (SLOW.has(w) || FAMILY.has(w)) && !row.words.includes(w))) sure = false;
  const seen = new Map(), left = [], numbers = [...brand.numbers];
  for (const a of row.amounts) {
    const own = a.kind ? -1 : numbers.indexOf(a.raw);
    if (own >= 0) { numbers.splice(own, 1); continue; }                        // the 30 of "Mixtard 30"
    const s = x.need.find(n => (a.kind ? a.kind === n.kind && same(a.value, n.value) : same(a.raw, n.raw) || (n.kind === 'mg' && same(a.raw * 1000, n.value))));
    if (s) { if (!seen.get(s)) seen.set(s, !(a.count && a.raw <= 100)); continue; }   // "10 tab" can be 10 mg or 10 tablets
    if (a.count) continue;
    if (x.packs.some(p => (a.kind ? p.kind === a.kind && same(p.value, a.value) : same(p.raw, a.raw)))) continue;
    left.push(a);
  }
  const firm = [...seen.values()].some(Boolean) || !x.need.length;
  for (const a of left) {
    const otherPack = (a.kind === 'ml' && x.form !== 'solid') || (a.kind === 'mg' && a.value >= 1e6 && ['cream', 'ointment', 'gel'].includes(x.form));
    if (!otherPack && (a.kind || !firm)) return null;                          // another strength
    sure = false;
  }
  if (numbers.length || x.need.some(n => !seen.get(n))) sure = false;
  if (!row.form && x.form !== 'solid' && !(x.form === 'liquid' && row.amounts.some(a => a.kind === 'ml'))) sure = false;   // "Voltaren 75 mg": tablet or ampoule?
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
const AMOUNT = [/on ?hand|balance|الرصيد|رصيد|المتاح/, /^(qty|quantity|stock|الكميه|كميه|العدد)$/, /qty|quantity|كميه|stock/];
const NOT_AMOUNT = /min|max|حد|price|سعر|قيمه|value|cost|status|date|تاريخ|كود|code|order|طلب/, NOT_NAME = /كود|code|barcode|باركود|no\b|company|شركه|group|supplier|مورد|english|user|store/;
export function findColumns(rows) {
  const pick = (cells, tests, not) => { for (const t of tests) { const i = cells.findIndex(c => c && t.test(c) && !not.test(c)); if (i >= 0) return i; } return -1; };
  let half = null;
  for (let head = 0; head < Math.min(rows.length, 25); head++) {
    const cells = Array.from(rows[head] || [], c => clean(c).replace(/_/g, ' ').trim());
    const name = pick(cells, NAME, NOT_NAME), amount = pick(cells, AMOUNT, NOT_AMOUNT), strength = cells.findIndex(c => /^(strength|conc|concentration|التركيز|تركيز)$/.test(c));
    if (name >= 0 && amount >= 0 && name !== amount) return { head, name, amount, strength };
    if (!half && cells.filter(Boolean).length > 1) half = { head, name, amount, strength };
  }
  return half || { head: 0, name: -1, amount: -1, strength: -1 };              // the pharmacist chooses the columns
}

// a number of packs -> { packs, strips }; null when it is not a clear amount (a minus, "3:1", a text)
export function readAmount(v, stripsPerPack) {
  const t = clean(v).trim().replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^\d+(\.\d+)?$/.test(t) || +t > 99999) return null;
  let packs = Math.floor(+t), strips = stripsPerPack ? Math.round((+t - packs) * stripsPerPack) : 0;
  if (stripsPerPack && strips >= stripsPerPack) { packs++; strips = 0; }
  return { packs, strips };
}

// the whole file -> items to show, the names whose amount is not clear, and how many rows are not medicines of Mawjood
export function readStockFile(rows, cols, list) {
  const items = new Map(), unread = []; let unknown = 0;
  for (const r of rows.slice(cols.head + 1)) {
    const name = String(r?.[cols.name] ?? '').trim();
    if (!name) continue;
    const hit = matchRow(cols.strength >= 0 ? `${name} ${r[cols.strength] ?? ''}` : name, list);
    if (!hit) { unknown++; continue; }
    const amount = readAmount(r[cols.amount], hit.medicine.strips_per_pack);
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
