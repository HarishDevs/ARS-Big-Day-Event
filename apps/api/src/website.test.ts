// One app: which requests the website gets, and what it is told.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { startTestApi, type TestApi } from './testing.js';
import { startWebsite } from './website.js';

// Stands in for the website and says what it received.
const STAND_IN = `
require('node:http').createServer((req, res) => {
  if (req.url === '/stop') return process.exit(3);
  if (req.url === '/cut') { res.writeHead(200, { 'Content-Length': '100' }); res.write('half'); return setTimeout(() => res.destroy(), 50); }
  res.writeHead(req.url === '/none' ? 404 : 200, { 'Content-Type': 'text/html', 'X-Site': 'yes', 'Content-Security-Policy': 'site' });
  res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers, env: Object.keys(process.env) }));
}).listen(process.env.PORT, process.env.HOSTNAME);`;
const folder = mkdtempSync(path.join(tmpdir(), 'bigday-site-'));
const server = path.join(folder, 'server.cjs');
const ended: string[] = [];
let t: TestApi, site: Awaited<ReturnType<typeof startWebsite>>, root: string;

before(async () => {
  writeFileSync(server, STAND_IN);
  process.env.MOBILE_HASH_KEY_PROBE = 'secret';
  site = await startWebsite(server, reason => ended.push(reason));
  t = await startTestApi('bigday_website_test', undefined, {}, site.port);
  root = new URL(t.base).origin;
});
after(async () => { site?.stop(); await t?.stop(); rmSync(folder, { recursive: true, force: true }); });

test('pages come from the website, with its own headers and status', async () => {
  for (const url of ['/', '/c/BIGDAY/DEALER?x=1&y=%20', '/apiary', '/_next/static/a.js']) {
    const res = await fetch(root + url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-site'), 'yes');
    assert.equal(res.headers.get('content-security-policy'), 'site');
    assert.equal((await res.json() as any).url, url);
  }
  assert.equal((await fetch(`${root}/none`)).status, 404);
  assert.equal((await fetch(root, { method: 'HEAD' })).status, 200);
});

test('the API keeps its own paths', async () => {
  const health = await fetch(`${root}/api/v1/health`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-site'), null);
  for (const url of ['/api', '/api/', '/api?x', '/api/none', '/api/v1/admin/users']) assert.equal((await fetch(root + url)).headers.get('x-site'), null, url);
});

test('the website gets no settings, no sign-in cookie and nothing that changes data', async () => {
  const seen = await (await fetch(root, { headers: { Cookie: 'bigday_admin=token', 'Accept-Language': 'en' } })).json() as any;
  assert.equal(seen.headers.cookie, undefined);
  assert.equal(seen.headers['accept-language'], 'en');
  for (const name of seen.env) assert.doesNotMatch(name, /KEY|DATABASE|DB_|PASSWORD|SECRET|FIREBASE/);
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await fetch(root, { method })).status, 405);
});

test('a path that names another host still goes to our website', async () => {
  const { port } = new URL(root);
  const seen = await new Promise<any>((resolve, reject) => request({ host: '127.0.0.1', port, path: '//example.com/x' }, res => {
    let text = ''; res.on('data', d => { text += d; }).on('end', () => resolve(JSON.parse(text)));
  }).on('error', reject).end());
  assert.equal(seen.url, '//example.com/x');
});

test('a page that is cut off is not shown as complete, and the app goes on', async () => {
  await assert.rejects(async () => (await fetch(`${root}/cut`)).text());
  assert.equal((await fetch(root)).status, 200);
});

test('when the website stops, the app is told and visitors get a clear answer', async () => {
  assert.equal((await fetch(`${root}/stop`)).status, 502);
  for (let i = 0; i < 50 && !ended.length; i++) await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(ended, ['The website stopped (3).']);
  assert.equal((await fetch(root)).status, 502);
  await assert.rejects(startWebsite(path.join(folder, 'missing.cjs'), () => {}), /stopped/);
});
