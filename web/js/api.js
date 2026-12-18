// Client side of the backend. Every call goes to a Postgres function with supabase.rpc().
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=39';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const KEY = 'mawjood.session';

export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
};

// call(name, args) -> data, or throws an Error with the message written by the backend
export async function call(name, args = {}, withToken = true) {
  const params = { ...args };
  if (withToken) params.p_token = session.get()?.token || '';
  const { data, error } = await db.rpc(name, params);
  if (error) {
    if (/log in again/i.test(error.message)) { const a = session.get()?.role === 'admin'; session.clear(); location.hash = a ? '#/admin' : '#/login'; }
    throw new Error(error.message);
  }
  if (data && data.error) { const e = new Error(data.error); e.data = data; throw e; }
  return data;
}

export const pub = (name, args) => call(name, args, false);

// The prescription photo goes to the edge function read-prescription, which reads it with AI.
export async function readPrescription(image) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/read-prescription`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ token: session.get()?.token || '', image }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  const data = await r.json().catch(() => ({ error: 'The prescription reader is busy right now. Try again in a minute, or add the medicines by hand.' }));
  if (data.error) {
    if (/log in again/i.test(data.error)) { session.clear(); location.hash = '#/login'; }
    throw Object.assign(new Error(data.error), { info: data });
  }
  return data;
}

// A medicine that is not in our catalog: the edge function learn-medicine looks it up on the web and adds it.
export async function learnMedicine(query) {
  const stop = new AbortController(); setTimeout(() => stop.abort(), 140000);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/learn-medicine`, {
    method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ token: session.get()?.token || '', query }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  const data = await r.json().catch(() => ({ error: 'The web search is busy right now. Try again in a minute.' }));
  if (data.error) {
    if (/log in again/i.test(data.error)) { session.clear(); location.hash = '#/login'; }
    throw Object.assign(new Error(data.error), { info: data });
  }
  return data;
}
