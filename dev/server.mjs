// Local copy of the site: serves web/ and answers /rest/v1/rpc/* from the LOCAL Postgres, like Supabase does.
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import pg from 'pg';
import { conn, rpc } from './conn.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.env.PORT || 8787);
const pool = new pg.Pool({ ...conn, database: 'mawjood', options: '-c role=anon' });     // the browser's own role, as on Supabase
pool.on('error', e => console.log('database:', e.message));      // a rebuilt database closes the old connections: open new ones
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  let body = ''; for await (const c of req) body += c;
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    try { return send(200, JSON.stringify(await rpc(pool, url.pathname.split('/').pop(), JSON.parse(body || '{}')))); }
    catch (e) { return send(400, JSON.stringify({ message: e.message, code: e.code || 'P0001' })); }
  }
  if (url.pathname.startsWith('/functions/v1/')) return send(200, JSON.stringify({ error: 'The AI functions do not run in the local copy.' }));
  if (url.pathname === '/') { res.writeHead(302, { location: '/web/' }); return res.end(); }
  let file = path.join(ROOT, decodeURIComponent(url.pathname)); if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(ROOT + path.sep) || /[\\/]\.|node_modules/.test(file.slice(ROOT.length))) return send(404, 'not found', 'text/plain');
  try {
    let data = fs.readFileSync(file);
    if (file.endsWith(path.join('js', 'config.js'))) data = data.toString().replace(/https:\/\/\w+\.supabase\.co/, `http://localhost:${PORT}`);
    send(200, data, TYPES[path.extname(file)] || 'text/plain');
  } catch { send(404, 'not found', 'text/plain'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Mawjood (local): http://localhost:${PORT}/web/`));
