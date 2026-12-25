// push: notifications on the phone (web push, free). See core.js. Deploy it with JWT verification off, like the other functions.
// Secrets (the owner adds them, made by "node dev/push-keys.mjs"): VAPID_PUBLIC, VAPID_PRIVATE. Without them the site hides the button.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { handle } from "./core.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const pub = Deno.env.get("VAPID_PUBLIC"), priv = Deno.env.get("VAPID_PRIVATE");
const keys = pub && priv ? { pub, priv, subject: "https://am9385.github.io/mawjood/web/" } : null;
const rpc = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try { return out(await handle(await req.json(), { rpc, keys, fetch })); }
  catch { return out({ error: "This did not work. Try again in a minute." }); }
});
