// Checks of the web files: every backend message has its Arabic, and every file uses the same ?v= number.
import { test } from 'node:test';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { assert, connect } from './helper.mjs';
import { translate } from '../../web/js/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = (dir, ext) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map(f => path.join(ROOT, dir, String(f))).filter(f => ext.test(f));

test('every message of the backend has an Arabic text', async () => {
  const c = await connect();
  const { rows } = await c.query("select proname, prosrc from pg_proc where pronamespace = 'public'::regnamespace and prolang in (select oid from pg_language where lanname in ('sql', 'plpgsql'))");
  await c.end();
  const missing = new Set();
  for (const { proname, prosrc } of rows) {
    const found = [...prosrc.matchAll(/raise exception\s+'((?:[^']|'')+)'/g), ...prosrc.matchAll(/'error',\s*'((?:[^']|'')+)'/g)];
    for (const [, m] of found) {
      const text = m.replaceAll("''", "'").replace(/%/g, '5');
      if (/[a-z]/i.test(text) && !translate(text)) missing.add(`${proname}: ${text}`);
    }
  }
  assert.deepEqual([...missing], []);
});

// Fixed texts of the pages: between two tags, in toasts, errors, placeholders and labels. Texts with a value inside are tried in the browser.
test('every fixed text of the pages has its Arabic', () => {
  const missing = new Set();
  for (const f of files('web/js', /\.js$/).filter(f => !/(i18n|config|icons)\.js$/.test(f))) {
    const src = fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, ''), at = path.basename(f);
    const found = [...src.matchAll(/>([^<>${}`=;]*[A-Za-z]{2}[^<>${}`=;]*)<\//g), ...src.matchAll(/(?:toast|Error)\('((?:[^'\\]|\\.)+)'/g),
      ...src.matchAll(/(?:placeholder|aria-label|title|alt)="([^"${}]*[A-Za-z]{2}[^"${}]*)"/g)];
    for (const [, x] of found) {
      const text = x.replace(/\\'/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      if (/^(500 mg|30 tablets|Mawjood2026|01x+|name@example\.com)$/.test(text)) continue;             // examples and the demo password stay as they are
      if (!translate(text)) missing.add(at + ': ' + text);
    }
  }
  assert.deepEqual([...missing], []);
});

test('every import and link uses the same ?v= number', () => {
  const seen = {};
  for (const f of files('web', /\.(js|html|css|webmanifest)$/)) {
    for (const [, v] of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) if (v !== 'admin') (seen[v] ??= new Set()).add(path.basename(f));
  }
  assert.equal(Object.keys(seen).length, 1, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, [...s]]))));
});

// A slow page used to draw over the page the user went to after it. Each page now has its own place, and a closed one can not draw.
test('every page draws in its own place, and only while it is open', () => {
  const app = fs.readFileSync(files('web', /app\.js$/)[0], 'utf8'), ui = fs.readFileSync(files('web', /ui\.js$/)[0], 'utf8');
  assert.match(app, /const el = pagePlace\(\$\('#app'\)\);/); assert.match(ui, /if \(!el\.isConnected\) throw new Left/);
});

test('scripts from other sites are fixed versions with an integrity hash, and the Excel library is 0.20.2 or newer', () => {
  const all = files('web', /\.(js|html)$/).map(f => fs.readFileSync(f, 'utf8')).join('\n');
  const tags = [...all.matchAll(/<(?:script|link)[^>]*https:\/\/[^>]*>/g)].map(m => m[0]).filter(t => /<script|rel="stylesheet"/.test(t) && !t.includes('fonts.googleapis.com'));
  assert.ok(tags.length >= 3);
  for (const t of tags) { assert.match(t, /integrity="sha(256|384|512)-/, t); assert.match(t, /crossorigin/, t); }
  const [, a, b, c] = /xlsx-(\d+)\.(\d+)\.(\d+)/.exec(all);
  assert.ok(+a > 0 || +b > 20 || (+b === 20 && +c >= 2), 'xlsx version');
  assert.match(all, /xlsx-[\d.]+\/package\/dist\/xlsx\.full\.min\.js',\s*integrity: 'sha384-/);
  assert.ok(!all.includes('xlsx/0.18.5'));
});

// The Arabic layer translates the text of an <option>. Without a value the browser then sends the Arabic text instead of the real one.
test('every option of a list has its own value', () => {
  const bad = [];
  for (const f of fs.readdirSync(new URL('../../web/js/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js'))) {
    const s = fs.readFileSync(new URL('../../web/js/' + f.replaceAll('\\', '/'), import.meta.url), 'utf8');
    for (const m of s.matchAll(/<option(?! value=)[^>]*>/g)) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});
