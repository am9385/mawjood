// learn-medicine: a patient searched for a medicine that is not in our catalog.
// 1. Our own name index (names seen on dwaprices.com pages we read before) finds the page; if not,
//    Gemini (with Google Search when the key allows it) names the Egyptian product and its page.
// 2. We open that page ourselves and take the official price, pack, active ingredient, strength and pack photo from it
//    (we do not trust a price the model writes when the page is there).
// 3. The medicine is added to the catalog (marked "added automatically, needs review" for the admin), together with
//    up to 3 Egyptian medicines with the same active ingredient and strength listed on the same page.
// GEMINI_API_KEY is an Edge Function secret; the browser never sees it.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const API = "https://generativelanguage.googleapis.com/v1beta";
// the alias models first, then every other Flash / Flash-Lite model this key can use (newest first)
let MODELS: string[] = ["gemini-flash-latest", "gemini-flash-lite-latest"];
let listed = false;
async function moreModels() {
  listed = true;
  try {
    const j = await (await fetch(`${API}/models?pageSize=200&key=${KEY}`, { signal: timeout(8_000) })).json();
    const names: string[] = (j.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: any) => String(m.name).replace("models/", "")).filter((n: string) => /^gemini-[\d.]+-flash(-lite)?$/.test(n))
      .sort((x: string, y: string) => parseFloat(y.split("-")[1]) - parseFloat(x.split("-")[1]));
    // stronger Flash models before the Lite ones (Lite guesses names more often)
    MODELS = [...new Set(["gemini-flash-latest", ...names.filter(n => !n.includes("lite")), "gemini-flash-lite-latest", ...names])];
  } catch { /* keep the aliases */ }
}
const FORMS = ["Tablets", "Capsules", "Syrup", "Suspension", "Drops", "Eye drops", "Ear drops", "Injection", "Vial", "Ampoule", "Pen",
  "Cream", "Ointment", "Gel", "Lotion", "Spray", "Nasal spray", "Inhaler", "Sachets", "Suppositories", "Effervescent", "Mouthwash", "Solution"];

const timeout = (ms: number) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

async function askGemini(q: string, cats: string[]) {
  const prompt = `A patient in Egypt searched a pharmacy app for: "${q}" (it may be a trade name in English or Arabic, maybe misspelled).
Use Google Search to find the medicine product sold in Egypt that they mean, and its page on dwaprices.com (URL like https://www.dwaprices.com/med.php?id=NUMBER).
Only answer found true if you are sure a product with this name (or a very close spelling of it) is sold in Egypt; never answer with a different medicine whose name only looks similar.
If there are several strengths or forms, choose the most common tablet or capsule one, unless the search names a strength or form.
Answer with ONE JSON object only, no other text:
{"found": true or false (false if it is not a human medicine sold in Egypt),
 "trade_name": "English trade name only, no strength, e.g. Antinal",
 "name_ar": "Arabic trade name, e.g. انتينال",
 "active_ingredient": "e.g. Nifuroxazide (use + between several)",
 "strength": "e.g. 200 mg or 250 mg/5 ml",
 "form": one of ${JSON.stringify(FORMS)},
 "pack": "e.g. 24 capsules",
 "strips_per_pack": number of strips in a pack or null,
 "rx_only": true if it needs a prescription in Egypt,
 "category": one of ${JSON.stringify(cats)} or a short new one,
 "price_egp": the current price of one pack in Egyptian pounds or null,
 "dwaprices_url": "the med.php page URL you found, or empty"}`;
  if (!listed) await moreModels();
  const t0 = Date.now();           // the whole request must end before the 150 s limit of an edge function
  // first with Google Search; if no model may use it (quota), then from what the model knows (the price is then marked "not checked")
  for (const grounded of [true, false]) {
    // without search: the two alias models first (fast), then the others; a busy model (503) is skipped at once
    const order = grounded ? MODELS.slice(0, 6) : [...new Set(["gemini-flash-latest", "gemini-flash-lite-latest", ...MODELS])].slice(0, 5);
    for (const model of order) {
      if (Date.now() - t0 > 85_000) break;
      try {
        // little thinking makes the answer fast; a model that does not know the setting (400) gets the request again without it
        const send = (fast: boolean) => fetch(`${API}/models/${model}:generateContent?key=${KEY}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: timeout(Math.max(5_000, Math.min(22_000, 95_000 - (Date.now() - t0)))),
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], ...(grounded ? { tools: [{ google_search: {} }] } : {}),
            generationConfig: { temperature: 0, maxOutputTokens: 4096,
              ...(fast ? { thinkingConfig: /gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "low" } } : {}) } }),
        });
        let r = await send(true);
        if (r.status === 400) r = await send(false);
        if (!r.ok) { console.log(model, grounded, r.status, (await r.text()).slice(0, 160)); continue; }
        const j = await r.json();
        const text = (j.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
        const m = text.match(/\{[\s\S]*\}/);
        if (!m) { console.log(model, "no json", j.candidates?.[0]?.finishReason, JSON.stringify(j).slice(0, 300)); continue; }
        const data = JSON.parse(m[0]);
        // pages Google Search returned, in case the model did not copy the URL
        const seen = (j.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).map((c: any) => c.web?.uri ?? "");
        return { data, seen, model: model + (grounded ? " + search" : ""), grounded };
      } catch (e) { console.log(model, String(e).slice(0, 120)); }
    }
  }
  return null;
}

const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, "\n").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ");

// the official data from a dwaprices.com medicine page
async function readPage(url: string) {
  const id = url.match(/med\.php\?id=(\d+)/)?.[1];
  if (!id) return null;
  const page = `https://www.dwaprices.com/med.php?id=${id}`;
  const r = await fetch(page, { signal: timeout(15_000), headers: { "User-Agent": "Mozilla/5.0 (Mawjood student project)" } });
  if (!r.ok) return null;
  const html = await r.text();
  const t = strip(html);
  const row = (label: string) => t.match(new RegExp(label + "\\s*\\n*\\s*([^\\n]+)"))?.[1]?.trim() ?? "";
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
  const nameEn = row("الاسم التجاري");
  const price = parseFloat(row("السعر الحالي الجديد").replace(/,/g, ""));
  if (!nameEn || !Number.isFinite(price)) return null;
  const img = html.match(/og:image"\s+content="([^"]+upload\/[^"]+)"/)?.[1] ?? "";
  // alternatives: links to other medicine pages in the "same active ingredient" section
  const altPart = html.split(/بدائل ومثائل/)[1]?.split(/أدوية أخرى من إنتاج/)[0] ?? "";
  const alts = [...altPart.matchAll(/med\.php\?id=(\d+)[^>]*>([\s\S]*?)<\/a>/g)].map(m => ({ id: m[1], text: strip(m[2]).replace(/\s+/g, " ").trim() }));
  // every medicine linked from this page goes into our name index (web_pages), so later searches find it without AI
  const links = [...html.matchAll(/med\.php\?id=(\d+)[^>]*>([\s\S]*?)<\/a>/g)].map(m => {
    const t = strip(m[2]).replace(/\s+/g, " ").replace(/[\d,.]+\s*ج\.م.*$/, "").trim();
    const en = t.match(/[A-Za-z][\s\S]*$/)?.[0]?.trim() ?? "";
    return { id: m[1], en, ar: t.slice(0, t.length - en.length).trim() };
  }).filter(x => x.en);
  links.push({ id, en: ''+(t.match(/الاسم التجاري\s*\n*\s*([^\n]+)/)?.[1]?.trim() ?? ""), ar: (title.match(/سعر\s+(.+?)\s*\|/)?.[1] ?? "").trim() });
  try { await db.rpc("learn_index", { p_rows: links }); } catch { /* the index is only a help */ }
  return {
    page, nameEn, price,
    nameAr: title.match(/سعر\s+(.+?)\s*\|/)?.[1]?.trim() ?? "",
    active: row("الاسم العلمي"), category: row("التصنيف"), strength: row("التركيز"),
    strips: parseInt(row("عدد الوحدات الكبرى")) || null, units: parseInt(row("عدد الوحدات الصغرى")) || null,
    image: img.replace(/^https?:\/\/(www\.)?/, "https://www."), alts,
  };
}

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;
const formOf = (s: string, fallback: string) => {
  const t = s.toLowerCase();
  const m: [RegExp, string][] = [[/eff/, "Effervescent"], [/susp/, "Suspension"], [/syrup|syr\b/, "Syrup"], [/eye/, "Eye drops"],
    [/ear/, "Ear drops"], [/drop/, "Drops"], [/vial/, "Vial"], [/amp/, "Ampoule"], [/pen\b/, "Pen"], [/inj/, "Injection"],
    [/cream/, "Cream"], [/oint/, "Ointment"], [/gel\b/, "Gel"], [/lotion/, "Lotion"], [/nasal/, "Nasal spray"], [/spray/, "Spray"],
    [/inhal|evohaler/, "Inhaler"], [/sach/, "Sachets"], [/supp/, "Suppositories"], [/cap/, "Capsules"], [/tab/, "Tablets"]];
  return m.find(([re]) => re.test(t))?.[1] ?? fallback;
};
const packOf = (s: string) => s.match(/(\d+\s*(?:f\.?c\.?\s*)?(?:tabs?|tablets?|caps?|capsules?|sachets?|amp\w*|vials?|ml|gm?|pens?|supp\w*))\b/i)?.[1] ?? "";
// edit distance, to accept small spelling mistakes only
function dist(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
}
function similar(q: string, en: string, ar: string) {
  const latin = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const arab = (s: string) => s.replace(/[^\u0621-\u064A]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  const [a, b] = latin(q) ? [latin(q.replace(/\d.*$/, "")), latin(en)] : [arab(q), arab(ar)];
  if (!a || !b) return false;
  if (b.startsWith(a) && a.length >= Math.min(4, b.length)) return true;
  if (a.startsWith(b) && b.length >= 4) return true;          // "Panadol extra" for "Panadol"
  const n = Math.max(a.length, b.length);
  return 1 - dist(a, b.slice(0, Math.max(a.length, Math.min(b.length, a.length + 2)))) / n >= 0.75;
}
// without a model answer, the safe choice: it needs a prescription, unless the page category is a usual
// over-the-counter group (pain and fever, vitamins, stomach, cough and cold, skin care). The admin checks every new medicine.
const rxGuess = (cat: string) => !/analges|antipyret|vitamin|supplement|antacid|cough|cold|expector|mucolyt|laxative|antidiarr|antiflatul|carminat|dermat|moistur|emollient|mouth|lozenge|antiseptic|zinc|calcium|iron/i.test(cat);
// strips in a pack only when the page says so clearly: 2 to 20 strips with at least 2 tablets in each
const stripsOf = (p: any) => p.strips && p.units && p.strips >= 2 && p.strips <= 20 && p.units / p.strips >= 2 && /tab|cap/i.test(p.nameEn) ? p.strips : null;
const normStrength = (s: string) => s.replace(/\s+/g, "").toLowerCase();

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return out({ error: "POST only" }, 405);
  if (!KEY) return out({ error: "The web lookup is not set up yet." }, 503);
  let body: any;
  try { body = await req.json(); } catch { return out({ error: "Bad request" }, 400); }
  const token = String(body?.token ?? ""), q = String(body?.query ?? "").trim();
  if (body?.seed) {                         // admin: read the pages of the catalog medicines to fill the name index
    const s = await db.rpc("learn_seed_pages", { p_token: token });
    if (s.error) return out({ error: s.error.message }, 400);
    const pages: string[] = (s.data ?? []).slice(Number(body.from ?? 0), Number(body.from ?? 0) + 25);
    let read = 0;
    for (const u of pages) { try { if (await readPage(u)) read++; } catch { /* next */ } await new Promise(r => setTimeout(r, 400)); }
    return out({ read, total: (s.data ?? []).length });
  }
  const start = await db.rpc("learn_start", { p_token: token, p_query: q });
  if (start.error) return out({ error: start.error.message }, 400);
  if (start.data.medicine_id) return out({ medicine_id: start.data.medicine_id, known: true });
  const lookup = start.data.lookup_id as number;
  const finish = async (id: number | null, note: string) => { await db.rpc("learn_finish", { p_lookup: lookup, p_medicine: id, p_note: note }); };

  // 1. our own name index first (no AI needed): names seen on medicine pages we read before
  const digitsQ = q.match(/\d+(\.\d+)?/)?.[0] ?? "";
  const found = (await db.rpc("learn_find", { p_query: q.replace(/\s*\d.*$/, "") || q })).data ?? [];
  const pick = found.find((f: any) => digitsQ && f.en.includes(digitsQ)) ?? found[0];
  let g: any = null, d: any = null, indexed: any = null;
  if (pick && similar(q, pick.en.replace(/\s+\d[\s\S]*$/, ""), (pick.ar ?? "").replace(/\s*\d.*$/, ""))) {
    indexed = await readPage(`https://www.dwaprices.com/med.php?id=${pick.id}`).catch(() => null);
  }
  if (indexed) {
    const tn = indexed.nameEn.replace(/\s+\d[\s\S]*$/, "").trim();
    d = { found: true, trade_name: tn, name_ar: indexed.nameAr.replace(/\s*\d.*$/, ""), active_ingredient: indexed.active,
          strength: indexed.strength || (indexed.nameEn.match(/\d+(\.\d+)?\s*(mg|mcg|g|iu|%)[^\s]*/i)?.[0] ?? ""), form: formOf(indexed.nameEn, "Tablets"), rx_only: rxGuess(indexed.category), category: "" };
    g = { data: d, seen: [indexed.page], model: "name index", grounded: false };
  } else {
    // 2. ask Gemini (with Google Search when the key allows it)
    g = await askGemini(q, start.data.categories ?? []);
    if (!g) { await finish(null, "web search failed"); return out({ error: "The web search did not answer. Try again in a minute." }, 502); }
    d = g.data;
  }
  if (!d?.found || !d.trade_name || !d.active_ingredient || !d.strength) {
    await finish(null, "not found: " + JSON.stringify(d).slice(0, 200));
    return out({ error: `We could not find a medicine sold in Egypt called "${q}". Check the spelling.` }, 404);
  }
  // the answer must be the medicine the patient wrote, not another one with a similar start (e.g. "Diax" is not "Diamicron")
  if (!similar(q, String(d.trade_name), String(d.name_ar ?? ""))) {
    await finish(null, "other medicine: " + d.trade_name);
    return out({ error: `We could not find a medicine sold in Egypt called "${q}". Check the spelling.` }, 404);
  }
  const url = [d.dwaprices_url, ...g.seen].find((u: string) => /dwaprices\.com\/med\.php\?id=\d+/.test(u ?? "")) ?? "";
  let page: any = indexed;
  try { if (!page) page = url ? await readPage(url) : null; } catch (e) { console.log("page", String(e).slice(0, 120)); }
  // the page must be about the same medicine (a model can give a wrong page number)
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const sameName = (p: any) => p && letters(p.nameEn).includes(letters(String(d.trade_name)).slice(0, 6));
  if (page && !sameName(page)) { console.log("other page", page.nameEn); page = null; }
  // No page yet: a medicine in our catalog with the same active ingredient has a dwaprices.com page,
  // and that page lists every medicine with this ingredient. Find the one the patient asked for there.
  if (!page) {
    const first = String(d.active_ingredient).split(/[+,]/)[0].trim();
    const { data: near } = await db.from("medicines").select("price_source")
      .ilike("active_ingredient", `%${first}%`).like("price_source", "%dwaprices.com/med.php?id=%").limit(3);
    const digits = normStrength(String(d.strength)).replace(/[^\d.]/g, "");
    for (const n of near ?? []) {
      try {
        const known = await readPage(n.price_source);
        const hits = (known?.alts ?? []).filter(a => letters(a.text).includes(letters(String(d.trade_name)).slice(0, 6)));
        const best = hits.find(a => a.text.replace(/\s+/g, "").includes(digits) && formOf(a.text, "") === formOf(String(d.form), "x")) ??
          hits.find(a => a.text.replace(/\s+/g, "").includes(digits)) ?? hits[0];
        if (best) { const p = await readPage(`https://www.dwaprices.com/med.php?id=${best.id}`); if (sameName(p)) { page = p; break; } }
      } catch (e) { console.log("near page", String(e).slice(0, 120)); }
    }
  }

  // Only medicines confirmed on a real page are added. Without a page a model can invent a name that looks right.
  if (!page && !g.grounded) {
    await finish(null, "no page found for " + d.trade_name + "; ingredient: " + String(d.active_ingredient));
    // still tell the app what the medicine is made of, so it can offer catalog medicines with the same active ingredient
    return out({ error: `We could not confirm a medicine sold in Egypt called "${q}" on the web. Check the spelling, or ask the pharmacist.`,
                 active_ingredient: String(d.active_ingredient), strength: String(d.strength ?? "") }, 404);
  }
  const form = page ? formOf(page.nameEn, FORMS.includes(d.form) ? d.form : "Tablets") : FORMS.includes(d.form) ? d.form : "Tablets";
  const med = page ? {
    trade_name: cap(String(d.trade_name).trim()), name_ar: d.name_ar || page.nameAr.replace(/\s*\d.*$/, ""),
    active_ingredient: cap(page.active || d.active_ingredient), strength: page.strength || d.strength, form,
    pack: packOf(page.nameEn) || d.pack || "", strips_per_pack: d.strips_per_pack ?? stripsOf(page),
    rx_only: !!d.rx_only, category: d.category || "", price: page.price, images: page.image ? [page.image] : [], source: page.page,
  } : {
    trade_name: cap(String(d.trade_name).trim()), name_ar: d.name_ar ?? "", active_ingredient: cap(d.active_ingredient), strength: d.strength,
    form, pack: d.pack ?? "", strips_per_pack: d.strips_per_pack ?? null, rx_only: !!d.rx_only, category: d.category ?? "",
    price: typeof d.price_egp === "number" && d.price_egp > 0 ? d.price_egp : null, images: [],
    source: g.grounded ? "Web search (Google, via Gemini). Not checked yet." : "Gemini (no web page). Not checked yet.",
  };
  const saved = await db.rpc("learn_save", { p_lookup: lookup, p_med: med });
  if (saved.error) { await finish(null, saved.error.message); return out({ error: "Could not add the medicine. Try again." }, 500); }
  const id = saved.data as number;

  // up to 3 alternatives from the same page: same strength, same kind of form
  let added = 0;
  if (page) {
    const want = normStrength(med.strength).replace(/[^\d./]/g, "");
    for (const a of page.alts) {
      if (added >= 3) break;
      if (!want || !a.text.replace(/\s+/g, "").toLowerCase().includes(want) || formOf(a.text, "") !== form) continue;
      try {
        const p = await readPage(`https://www.dwaprices.com/med.php?id=${a.id}`);
        if (!p || normStrength(p.strength) !== normStrength(med.strength)) continue;
        const name = p.nameEn.replace(/\s+\d[\s\S]*$/, "").trim();
        const r = await db.rpc("learn_save", { p_lookup: lookup, p_med: {
          trade_name: cap(name), name_ar: p.nameAr.replace(/\s*\d.*$/, ""), active_ingredient: cap(p.active || med.active_ingredient),
          strength: p.strength, form, pack: packOf(p.nameEn), strips_per_pack: stripsOf(p),
          rx_only: med.rx_only, category: med.category, price: p.price, images: p.image ? [p.image] : [], source: p.page } });
        if (!r.error) added++;
      } catch { /* skip this one */ }
    }
  }
  await finish(id, `${g.model}; ${page ? "dwaprices " + page.page : "no page"}; ${added} alternatives`);
  return out({ medicine_id: id, checked_page: !!page, alternatives_added: added });
});
