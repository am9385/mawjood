// Makes the A4 papers for the pharmacies from the Markdown files:  node dev/print-docs.mjs
// It needs Chrome or Edge. The PDF files go to docs/print.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawnSync } from 'child_process'; import { fileURLToPath, pathToFileURL } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'docs', 'print');
const EXE = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => fs.existsSync(f));
if (!EXE) throw new Error('Chrome or Edge was not found.');

// an English name inside Arabic text is kept together (LRI ... PDI), or "457 mg/5 ml" is printed in the wrong order
const latin = s => s.replace(/(?:[A-Za-z0-9][A-Za-z0-9 .,/%+-]*)?[A-Za-z](?:[A-Za-z0-9 .,/%+-]*[A-Za-z0-9%])?/g, '\u2066$&\u2069');
const inline = s => latin(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')
  .replace(/_{4,}/g, m => `<i class="line" style="min-width:${Math.min(m.length * 2.1, 150)}mm"></i>`);
function toHtml(md) {
  const out = []; let table = null, list = false;
  for (const l of [...md.replace(/\r/g, '').split('\n'), '']) {
    if (/^\|[-| ]+\|$/.test(l)) continue;
    if (l.startsWith('|')) {
      const cells = l.slice(1, -1).split('|').map(c => inline(c.trim()));
      if (!table) { table = cells.length; out.push(`<table class="c${table}"><tr>${cells.map(c => `<th>${c}</th>`).join('')}</tr>`); } else out.push(`<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`);
      continue;
    }
    if (table) { out.push('</table>'); table = null; }
    const item = /^\d+\. (.*)/.exec(l);
    if (item) { if (!list) { out.push('<ol>'); list = true; } out.push(`<li>${inline(item[1])}</li>`); continue; }
    if (list && l) { out.push('</ol>'); list = false; }
    const h = /^(#+) (.*)/.exec(l);
    if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); else if (l) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('\n').replace(/<ol>([\s\S]*?)$/, (m, x) => (x.includes('</ol>') ? m : m + '</ol>'));
}
const CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;font:11pt/1.6 "IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif;color:#14213d}
h1{font-size:17pt;margin:0 0 3mm;color:#1b3a8a}h2{font-size:12.5pt;margin:5mm 0 2mm;break-after:avoid}p{margin:0 0 2.2mm}ol{margin:0;padding-inline-start:6mm}li{margin-bottom:3.5mm;break-inside:avoid}
table{width:100%;border-collapse:collapse;margin:1mm 0 3mm}tr{break-inside:avoid}th,td{border:.3mm solid #9aa7c0;padding:1.4mm 2mm;text-align:start;vertical-align:top;font-size:10pt}th{background:#eef2fa}
.line{display:inline-block;border-bottom:.3mm solid #14213d;height:1em;max-width:100%}.c3 td:first-child{width:8mm}.visit .c3 td{height:14mm}.visit .c3 td:nth-child(2){width:72mm}.visit .c4 td{height:7.5mm}.check .c4 td:nth-child(4){width:48mm}.check .c4 td:nth-child(1){width:8mm}.check .c4 td:nth-child(3){width:44mm}
.check h2~h2{break-before:page}.check li{padding-bottom:15mm;border-bottom:.2mm dashed #9aa7c0}
.visit{font-size:10.5pt;line-height:1.5}`;

fs.mkdirSync(OUT, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawjood-print-'));
for (const [file, kind] of [['visit-sheet', 'visit'], ['pharmacist-check', 'check']]) {
  const md = fs.readFileSync(path.join(ROOT, 'docs', file + '.md'), 'utf8'), html = path.join(tmp, file + '.html'), pdf = path.join(OUT, file + '.pdf');
  fs.writeFileSync(html, `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${file}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=block"><style>${CSS}</style><body class="${kind}">${toHtml(md)}</body></html>`);
  const r = spawnSync(EXE, ['--headless=new', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-pdf-header-footer', '--virtual-time-budget=8000', `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { timeout: 60000 });
  if (r.status !== 0 || !fs.existsSync(pdf)) throw new Error(file + ' was not printed: ' + r.stderr);
  console.log('docs/print/' + file + '.pdf');
}
