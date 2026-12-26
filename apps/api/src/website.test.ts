// One app: which requests the website gets, and what it is told. The real website is in tests/e2e.test.mjs.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startTestApi, type TestApi } from './testing.js';

let t: TestApi, root: string;
before(async () => {
  // Stands in for the website and says what it received.
  t = await startTestApi('bigday_website_test', undefined, {}, async (req, res) => {
    if (req.url === '/fail') throw new Error('broken page');
    if (req.url === '/cut') { res.writeHead(200, { 'Content-Length': '100' }); res.write('half'); throw new Error('broken half-way'); }
    res.writeHead(req.url === '/none' ? 404 : 200, { 'Content-Type': 'text/html', 'X-Site': 'yes', 'Content-Security-Policy': 'site' });
    res.end(JSON.stringify({ url: req.url, headers: req.headers }));
  });
  root = new URL(t.base).origin;
});
after(() => t?.stop());

test('pages come from the website, with its own headers and status', async () => {
  for (const url of ['/', '/c/BIGDAY/DEALER?x=1&y=%20', '/apiary', '/_next/static/a.js']) {
    const res = await fetch(root + url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-site'), 'yes');
    assert.equal(res.headers.get('content-security-policy'), 'site');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal((await res.json() as any).url, url);
  }
  assert.equal((await fetch(`${root}/none`)).status, 404);
  assert.equal((await fetch(root, { method: 'HEAD' })).status, 200);
});

test('the API keeps its own paths', async () => {
  assert.equal((await fetch(`${root}/api/v1/health`)).status, 200);
  for (const url of ['/api', '/api/', '/api?x', '/api/none', '/api/v1/health', '/api/v1/admin/users']) assert.equal((await fetch(root + url)).headers.get('x-site'), null, url);
});

test('the website gets no sign-in cookie and nothing that changes data', async () => {
  const seen = await (await fetch(root, { headers: { Cookie: 'bigday_admin=token', 'Accept-Language': 'en' } })).json() as any;
  assert.equal(seen.headers.cookie, undefined);
  assert.equal(seen.headers['accept-language'], 'en');
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await fetch(root, { method })).status, 405);
});

test('a page that fails gives a plain answer, and the app goes on', async () => {
  const res = await fetch(`${root}/fail`);
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /broken/);
  await assert.rejects(async () => (await fetch(`${root}/cut`)).text());
  assert.equal((await fetch(root)).status, 200);
});
