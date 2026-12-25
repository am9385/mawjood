// account: sign-up, new code, forgot password and adding an email. See core.js for what each action does.
// Secrets (the owner adds them): MAIL_KEY = the Brevo API key, MAIL_FROM = the confirmed sender address.
// Without them every action answers "not available yet". Deploy it with JWT verification off, like the other functions.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { handle } from "./core.js";
import { brevo } from "./mailer.js";
import { bucket } from "../_shared/store.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...CORS, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const mailer = brevo(Deno.env.get("MAIL_KEY"), Deno.env.get("MAIL_FROM"));
const rpc = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try { return out(await handle(await req.json(), { rpc, mailer, store: bucket(db) })); }
  catch { return out({ error: "This did not work. Try again in a minute." }); }
});
