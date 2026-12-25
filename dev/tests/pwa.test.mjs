// The installed app: manifest, icons, and what opens when there is no internet.
import { test } from 'node:test';
import vm from 'node:vm'; import fs from 'node:fs';
import { assert } from './helper.mjs';
const web = f => new URL('../../web/' + f, import.meta.url), read = f => fs.readFileSync(web(f), 'utf8');

test('the manifest is complete and its icons have the size it says', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name, 'موجود'); assert.equal(m.display, 'standalone'); assert.equal(m.start_url, './'); assert.equal(m.scope, './'); assert.equal(m.dir, 'rtl');
  for (const i of m.icons) {
    const png = fs.readFileSync(web(i.src)), size = png.readUInt32BE(16);
    assert.equal(png.toString('latin1', 1, 4), 'PNG'); assert.equal(i.sizes, `${size}x${size}`); assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(m.icons.some(i => i.sizes === '192x192')); assert.ok(m.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  const html = read('index.html');
  assert.match(html, /rel="manifest" href="manifest\.webmanifest\?v=\d+"/); assert.match(html, /rel="apple-touch-icon"/);
});

test('without internet a page opens the offline page; everything else is left to the browser', async () => {
  const on = {}, stored = new Map(), deleted = [];
  let net = async r => 'net ' + (r.url ?? r);
  const cache = { add: async r => { stored.set(String(r.url ?? r), 'offline page'); }, match: async k => stored.get(k) };
  const caches = { open: async () => cache, match: async k => stored.get(k), keys: async () => ['mawjood-old', 'someone-else'], delete: async k => { deleted.push(k); } };
  const self = { registration: { scope: 'https://x.test/web/' }, addEventListener: (n, f) => { on[n] = f; }, clients: { claim: async () => {} }, skipWaiting: async () => {} };
  class Request { constructor(url, o) { Object.assign(this, { url, ...o }); } }
  vm.runInNewContext(read('sw.js'), { self, caches, URL, Request, Response, Promise, console, fetch: r => net(r) });
  let p; const ev = o => ({ waitUntil: x => { p = x; }, respondWith: x => { p = x; }, ...o });
  on.install(ev()); await p; on.activate(ev()); await p;
  assert.deepEqual([...stored.keys()], ['offline.html']); assert.deepEqual(deleted, ['mawjood-old']);
  const ask = async request => { p = null; on.fetch(ev({ request })); return p && await p; };
  const page = { url: 'https://x.test/web/', mode: 'navigate' };
  assert.equal(await ask(page), 'net https://x.test/web/');
  net = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal(await ask(page), 'offline page');
  assert.equal(await ask({ url: 'https://x.test/web/js/app.js', mode: 'cors' }), null);
  assert.equal(await ask({ url: 'https://db.test/rest/v1/rpc/login', mode: 'cors', method: 'POST' }), null);
});

test('the offline page needs nothing from the internet and speaks both languages', () => {
  const html = read('offline.html');
  assert.ok(!/(src|href)=|@import|url\(/.test(html.replace(/href="\.\/"/g, '')), 'it loads another file');
  assert.match(html, /مفيش إنترنت/); assert.match(html, /No internet/);
});
