// Client side of the backend. Every call goes to a Postgres function with supabase.rpc().
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=66';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const KEY = 'mawjood.session';

export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
};

// Something broke that is not the user's mistake: count it for the admin (page "System"). No names, no phones; the server cleans the text again.
const VERSION = new URL(import.meta.url).searchParams.get('v') || '', told = new Set();
export const BROKEN = 'Something went wrong on our side. Try again in a minute.';
export function report(place, message) {
  const key = place + message;
  if (told.has(key) || told.size >= 10 || !navigator.onLine) return;
  told.add(key);
  db.rpc('report_error', { p_place: place, p_message: String(message), p_version: VERSION }).then(() => {}, () => {});
}

// call(name, args) -> data, or throws an Error with the message written by the backend
export async function call(name, args = {}, withToken = true) {
  const params = { ...args };
  if (withToken) params.p_token = session.get()?.token || '';
  const { data, error } = await db.rpc(name, params);
  if (error) {
    if (/fetch|network|load failed/i.test(error.message) && !error.code) throw new Error('No connection. Check the internet and try again.');
    if (/log in again/i.test(error.message)) { const a = session.get()?.role === 'admin'; session.clear(); location.hash = a ? '#/admin' : '#/login'; }
    if (error.code !== 'P0001') { report('rpc ' + name, `${error.code || ''} ${error.message}`); throw new Error(BROKEN); }   // P0001 = a sentence written for the user
    throw new Error(error.message);
  }
  if (data && data.error) { const e = new Error(data.error); e.data = data; throw e; }
  return data;
}

export const pub = (name, args) => call(name, args, false);

// The edge function "account" sends the codes by email: status, register_patient, resend_code, request_reset, start_email.
export async function account(action, args = {}) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/account`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ action, args }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  const data = await r.json().catch(() => null);
  if (r.status >= 500) report('function account', 'status ' + r.status);
  if (!data || (!r.ok && !data.error)) throw Object.assign(new Error(NO_MAIL), { data: { not_ready: true } });   // the function is not on this server
  if (data.error) throw Object.assign(new Error(data.error), { data });
  return data;
}
export const NO_MAIL = 'New accounts and password reset are not available yet, because Mawjood can not send emails at the moment.';
export const mailReady = () => account('status').then(r => !!r.ready, e => !e.data?.not_ready);   // no connection is not "no mail"

// The public key for the phone notifications, or null when this server has none (then the site shows no button).
export const pushKey = () => fetch(`${SUPABASE_URL}/functions/v1/push`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, body: '{"action":"key"}',
}).then(r => r.json()).then(r => r.key ?? null);

// The prescription photo goes to the edge function read-prescription, which reads it with AI.
export async function readPrescription(image) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/read-prescription`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ token: session.get()?.token || '', image }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  if (r.status >= 500) report('function read-prescription', 'status ' + r.status);
  const data = await r.json().catch(() => ({ error: 'The prescription reader is busy right now. Try again in a minute, or add the medicines by hand.' }));
  if (data.error) {
    if (/log in again/i.test(data.error)) { session.clear(); location.hash = '#/login'; }
    throw Object.assign(new Error(data.error), { info: data });
  }
  return data;
}

// Private photos are files, not rows: the edge function "photos" saves one and gives its number, and shows it only to who may see it.
async function photos(action, args) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/photos`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ action, token: session.get()?.token || '', ...args }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  const data = await r.json().catch(() => null);
  if (!data || r.status >= 500) report('function photos ' + action, 'status ' + r.status);
  if (!data || (!r.ok && !data.error)) throw new Error('Photos do not work at the moment. Try again in a minute.');
  if (data.error) {
    if (/log in again/i.test(data.error)) { session.clear(); location.hash = '#/login'; }
    throw new Error(data.error);
  }
  return data;
}
export async function sendPhoto(image, kind = 'rx') {
  const { id } = await photos('upload', { image, kind });
  photos('tidy').catch(() => {});                                                // deletes old photos; the server does it at most once in 10 minutes
  return id;
}
export const photoUrl = id => photos('view', { id }).then(r => r.url);

// A medicine that is not in our catalog: the edge function learn-medicine looks it up on the web and adds it.
export async function learnMedicine(query) {
  const stop = new AbortController(); setTimeout(() => stop.abort(), 140000);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/learn-medicine`, {
    method: 'POST', signal: stop.signal, headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    body: JSON.stringify({ token: session.get()?.token || '', query }),
  }).catch(() => null);
  if (!r) throw new Error('No connection. Check the internet and try again.');
  if (r.status >= 500) report('function learn-medicine', 'status ' + r.status);
  const data = await r.json().catch(() => ({ error: 'The web search is busy right now. Try again in a minute.' }));
  if (data.error) {
    if (/log in again/i.test(data.error)) { session.clear(); location.hash = '#/login'; }
    throw Object.assign(new Error(data.error), { info: data });
  }
  return data;
}
