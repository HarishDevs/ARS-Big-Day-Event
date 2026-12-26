// Draws the 3D pictures: npm install, then node draw.mjs <folder for the PNG files> <samples> [names...]
// Uses the graphics card through the installed Chrome.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '../../../node_modules/playwright-core/index.mjs';

const here = import.meta.dirname, root = path.join(here, '../../..');
const [out, samples, ...names] = process.argv.slice(2);
const all = ['gift', 'boxes', 'chocolate', 'bag', 'bottle', 'cap', 'mug', 'polo', 'tape', 'toolbox', 'umbrella', 'podium', 'plant', 'steel-wide', 'steel-tall'];
mkdirSync(out, { recursive: true });
const code = (await build({ entryPoints: [path.join(here, 'scene.js')], bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const font = readFileSync(path.join(root, 'apps/web/app/fonts/script-400.woff'));
const server = createServer((q, r) => {
  if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end('<meta charset=utf8><style>@font-face{font-family:Script;src:url(/font)}</style><p style="font-family:Script">a</p><script src=/code></script>'); }
  else if (q.url === '/code') r.end(code); else if (q.url === '/font') r.end(font);
  else if (q.url === '/apps/web/public/brand/ars-green-steel-white.svg') { r.setHeader('content-type', 'image/svg+xml'); r.end(readFileSync(path.join(root, q.url))); }
  else { r.statusCode = 404; r.end(); }
}).listen(0, '127.0.0.1');
await new Promise(ok => server.once('listening', ok));
const open = () => chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
let browser = await open();
const queue = names.length ? names : all, again = new Set();
for (const name of queue) {
  const page = await browser.newPage(); page.setDefaultTimeout(0);
  page.on('pageerror', e => console.log(name, String(e).slice(0, 300))); page.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && console.log(name, m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.evaluate(() => document.fonts.load('20px Script'));
  const t = Date.now();
  try { const url = await page.evaluate(([n, s]) => window.draw(n, s), [name, +samples]); writeFileSync(path.join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); console.log(name, `${((Date.now() - t) / 1000).toFixed(0)} s`); }
  catch (e) { console.log(name, 'failed', String(e).slice(0, 400)); await browser.close(); browser = await open(); if (!again.has(name)) { again.add(name); queue.push(name); } continue; }
  await page.close();
}
await browser.close(); server.close();
