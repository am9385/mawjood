// Client side of the backend. Every call goes to a Postgres function with supabase.rpc().
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=10';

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
    if (/log in again/i.test(error.message)) { session.clear(); location.hash = '#/login'; }
    throw new Error(error.message);
  }
  if (data && data.error) { const e = new Error(data.error); e.data = data; throw e; }
  return data;
}

export const pub = (name, args) => call(name, args, false);
