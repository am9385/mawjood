// read-prescription: the patient sends a photo of a prescription, Gemini reads it and matches each line to our catalog.
// The photo is not saved anywhere. GEMINI_API_KEY is an Edge Function secret; the browser never sees it.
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

// The alias first; if it is missing or busy, the newest other Flash models that can generate content.
let models: string[] = ["gemini-flash-latest"];
let listed = false;
async function moreModels() {
  listed = true;
  try {
    const r = await fetch(`${API}/models?pageSize=200&key=${KEY}`);
    const j = await r.json();
    const names: string[] = (j.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: any) => String(m.name).replace("models/", ""))
      .filter((n: string) => /^gemini-[\d.]+-flash(-lite)?(-\d{3})?$/.test(n));
    // when the newest models are busy, the older stable Flash and the Lite models are usually free:
    // order = stable 2.5 Flash, newest Lite, then newest Flash
    const rank = (n: string) => (n === "gemini-2.5-flash" ? 0 : n.includes("lite") ? 1 : 2);
    const ver = (n: string) => parseFloat(n.split("-")[1]);
    names.sort((x, y) => rank(x) - rank(y) || ver(y) - ver(x));
    models = [...new Set([...models, ...names])];
    console.log("models", models.join(","));
  } catch { /* keep the alias */ }
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    is_prescription: { type: "BOOLEAN" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          written: { type: "STRING", description: "the line as written on the prescription" },
          catalog_id: { type: "INTEGER", description: "id from the catalog, or 0 if no catalog entry matches" },
          name: { type: "STRING", description: "medicine name you read" },
          strength: { type: "STRING" },
          packs: { type: "INTEGER", description: "number of packs written, else 1" },
          sure: { type: "BOOLEAN", description: "false if the handwriting is unclear" },
        },
        required: ["written", "catalog_id", "name", "packs", "sure"],
      },
    },
  },
  required: ["is_prescription", "items"],
};

async function ask(catalog: string, mime: string, data: string) {
  const prompt = `You read Egyptian medical prescriptions (often handwritten, English and Arabic).
List every medicine on the prescription in order. For each one, find the matching entry in the catalog below
(same trade name and same strength if a strength is written; if no strength is written, choose the most common one).
Use catalog_id 0 if it is not in the catalog. Ignore the doctor's name, the patient's name, dates and dose instructions.
If the image is not a prescription, return is_prescription false and no items.
Catalog (id | name strength form | active ingredient | Arabic name):
${catalog}`;
  // Reading a list needs little thinking; a low thinking level makes the answer much faster.
  // If a model does not know the setting (400), the same request goes again without it.
  const make = (model: string, fast: boolean) => JSON.stringify({
    contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data } }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0,
      ...(fast ? { thinkingConfig: /gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "low" } } : {}) },
  });
  let fast = true;
  let r: Response | null = null;
  const t0 = Date.now();
  for (let i = 0; i < 5 && Date.now() - t0 < 110_000; i++) {
    const model = models[Math.min(i, models.length - 1)];
    const t = Date.now();
    try {
      // a busy model can hang; stop waiting after 40 seconds and try the next one
      r = await fetch(`${API}/models/${model}:generateContent?key=${KEY}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: make(model, fast), signal: AbortSignal.timeout(40_000),
      });
    } catch {
      console.error("gemini", model, "timeout");
      r = null; if (!listed) await moreModels(); continue;
    }
    console.log("gemini", model, r.status, Date.now() - t, "ms");
    if (r.ok) break;
    console.error("gemini", model, r.status, (await r.text()).slice(0, 300));
    if (r.status === 400 && fast) { fast = false; i--; continue; }
    if (![404, 429, 500, 503].includes(r.status)) break;
    if (!listed) await moreModels();
  }
  if (!r || !r.ok) throw new Error("The prescription reader is busy right now. Try again in a minute, or add the medicines by hand.");
  const j = await r.json();
  const text = j.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
  return JSON.parse(text);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!KEY) return out({ error: "The prescription reader is not set up yet. Add the medicines by hand." });
    const { token, image } = await req.json();
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(image ?? ""));
    if (!m) return out({ error: "This file is not an image." });
    if (m[2].length > 6_000_000) return out({ error: "The photo is too big." });

    const { data: catalog, error } = await db.rpc("rx_read_start", { p_token: String(token ?? "") });
    if (error) return out({ error: error.message });
    const byId = new Map<number, any>((catalog as any[]).map((c) => [c.id, c]));
    const list = (catalog as any[]).map((c) => `${c.id} | ${c.n} | ${c.i} | ${c.ar ?? ""}`).join("\n");

    const res = await ask(list, m[1], m[2]);
    const items = (res.items ?? []).slice(0, 15).map((it: any) => ({
      written: String(it.written ?? "").slice(0, 120),
      name: String(it.name ?? "").slice(0, 80),
      strength: String(it.strength ?? "").slice(0, 40),
      packs: Math.min(3, Math.max(1, Number(it.packs) || 1)),
      sure: !!it.sure,
      medicine_id: byId.has(it.catalog_id) ? it.catalog_id : null,
    }));
    return out({ is_prescription: !!res.is_prescription, items });
  } catch (e) {
    return out({ error: e instanceof Error ? e.message : "The prescription could not be read." });
  }
});
