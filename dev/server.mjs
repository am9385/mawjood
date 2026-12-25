// Local copy of the site: serves web/ and answers /rest/v1/rpc/* from the LOCAL Postgres, like Supabase does.
// The edge functions run here too, with their own core.js and fake outside services (see FUNCTIONS).
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import pg from 'pg';
import { conn, rpc } from './conn.mjs';
import { handle as account } from '../supabase/functions/account/core.js';
import { handle as photos } from '../supabase/functions/photos/core.js';
import { handle as push } from '../supabase/functions/push/core.js';
import { newKeys } from '../supabase/functions/push/webpush.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.env.PORT || 8787);
const poolFor = role => {
  const p = new pg.Pool({ ...conn, database: 'mawjood', options: `-c role=${role}` });
  p.on('error', e => console.log('database:', e.message));                 // a rebuilt database closes the old connections: open new ones
  return p;
};
const browser = poolFor('anon'), service = poolFor('service_role');        // the browser's role, and what the edge functions use
const serviceRpc = (name, args) => rpc(service, name, args, 'service_role');

// The fake mailbox: emails go to dev/outbox.json, and http://localhost:8787/dev/inbox shows them. Nothing leaves this computer.
// Start with NO_MAIL=1 to see the site as it is on a server without a mail key.
const OUTBOX = path.join(ROOT, 'dev', 'outbox.json');
const outbox = () => { try { return JSON.parse(fs.readFileSync(OUTBOX, 'utf8')); } catch { return []; } };
const mailer = { ready: process.env.NO_MAIL !== '1',
  send: async m => fs.writeFileSync(OUTBOX, JSON.stringify([{ at: new Date().toISOString(), ...m }, ...outbox()].slice(0, 30), null, 1)) };

// The private photos go to the folder dev/storage (never committed). A photo comes back as a data URL, because there is no signed link here.
const STORAGE = path.join(ROOT, 'dev', 'storage'), place = p => { const f = path.join(STORAGE, p); if (!f.startsWith(STORAGE + path.sep)) throw new Error('bad path'); return f; };
const store = {
  put: async (p, bytes) => { fs.mkdirSync(path.dirname(place(p)), { recursive: true }); fs.writeFileSync(place(p), bytes); },
  url: async p => `data:${TYPES[path.extname(p)]};base64,${fs.readFileSync(place(p)).toString('base64')}`,
  remove: async list => { for (const p of list) fs.rmSync(place(p), { force: true }); },
};

// The keys of the phone notifications are made once and kept in dev/storage. The real server uses its own (dev/push-keys.mjs).
const KEYS = path.join(STORAGE, 'push-keys.json');
if (!fs.existsSync(KEYS)) { fs.mkdirSync(STORAGE, { recursive: true }); fs.writeFileSync(KEYS, JSON.stringify(await newKeys())); }
const keys = { ...JSON.parse(fs.readFileSync(KEYS, 'utf8')), subject: 'https://am9385.github.io/mawjood/web/' };
// here nothing calls the function after a new message (Supabase does it with pg_net), so look every 3 seconds
setInterval(() => push({ action: 'send' }, { rpc: serviceRpc, keys, fetch }).catch(() => {}), 3000);

const FUNCTIONS = {
  push: body => push(body, { rpc: serviceRpc, keys, fetch }),
  account: body => account(body, { rpc: serviceRpc, mailer, store }),
  photos: body => photos(body, { rpc: serviceRpc, store }),
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' };
const html = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  let body = ''; for await (const c of req) body += c;
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    try { return send(200, JSON.stringify(await rpc(browser, url.pathname.split('/').pop(), JSON.parse(body || '{}')))); }
    catch (e) { return send(400, JSON.stringify({ message: e.message, code: e.code || 'P0001' })); }
  }
  if (url.pathname.startsWith('/functions/v1/')) {
    const f = FUNCTIONS[url.pathname.split('/').pop()];
    if (!f) return send(200, JSON.stringify({ error: 'The AI functions do not run in the local copy.' }));
    try { return send(200, JSON.stringify(await f(JSON.parse(body || '{}')))); }
    catch (e) { console.error(e); return send(200, JSON.stringify({ error: 'This did not work. Try again in a minute.' })); }
  }
  if (url.pathname === '/dev/inbox') return send(200, `<meta charset="utf-8"><title>Local inbox</title><body style="font:15px sans-serif;max-width:640px;margin:20px auto">`
    + (outbox().map(m => `<h3>${html(m.subject)}</h3><div>${html(m.to)} · ${m.at}</div><pre style="white-space:pre-wrap;font:inherit">${html(m.text)}</pre>`).join('<hr>') || 'No emails yet.'), 'text/html; charset=utf-8');
  if (url.pathname === '/') { res.writeHead(302, { location: '/web/' }); return res.end(); }
  let file = path.join(ROOT, decodeURIComponent(url.pathname)); if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(ROOT + path.sep) || /[\\/]\.|node_modules|^[\\/]dev[\\/]/.test(file.slice(ROOT.length))) return send(404, 'not found', 'text/plain');
  try {
    let data = fs.readFileSync(file);
    if (file.endsWith(path.join('js', 'config.js'))) data = data.toString().replace(/https:\/\/\w+\.supabase\.co/, `http://localhost:${PORT}`);
    send(200, data, TYPES[path.extname(file)] || 'text/plain');
  } catch { send(404, 'not found', 'text/plain'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Mawjood (local): http://localhost:${PORT}/web/`));
