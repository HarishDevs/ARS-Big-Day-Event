// Checks a live site from outside. Changes nothing there.
//   npm run smoke -- https://bigday.arssteels.net
// Before the addresses point to the server, add its address: --at 203.0.113.5:443 (certificates are then not checked).
import http from 'node:http';
import https from 'node:https';
import { parseArgs } from 'node:util';

const { positionals: [web], values: { at } } = parseArgs({ allowPositionals: true, options: { at: { type: 'string' } } });
if (!URL.canParse(web ?? '') || new URL(web).origin !== web || !web.startsWith('https://')) {
  console.error('Give the address: npm run smoke -- https://<address>');
  process.exit(1);
}
// The website and the API are one app at one address.
const api = web;
let failed = 0;
function get(url, { method = 'GET', headers = {} } = {}) {
  const u = new URL(url);
  const [host, port] = at && u.protocol === 'https:' ? at.split(':') : [u.hostname, u.port || (u.protocol === 'https:' ? 443 : 80)];
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request({ host, port, servername: u.hostname, path: u.pathname + u.search, method, headers: { Host: u.host, ...headers }, timeout: 20_000, rejectUnauthorized: !at }, res => {
      let text = '';
      res.setEncoding('utf8').on('data', d => { text += d; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, days: at ? null : Math.floor((new Date(res.socket?.getPeerCertificate?.().valid_to) - Date.now()) / 86_400_000) }));
    });
    req.on('timeout', () => req.destroy(new Error('No answer in 20 seconds'))).on('error', reject).end();
  });
}
async function check(name, work) {
  const from = performance.now();
  try { const note = await work(); console.log(`OK    ${name}${note ? `: ${note}` : ''} (${Math.round(performance.now() - from)} ms)`); }
  catch (error) { failed++; console.log(`FAIL  ${name}: ${error.message}`); }
}
const expect = (ok, message) => { if (!ok) throw new Error(message); };

await check('API is running', async () => { const r = await get(`${api}/api/v1/health`); expect(r.status === 200 && r.text.includes('"ok"'), `status ${r.status}`); });
await check('API reaches the database', async () => { const r = await get(`${api}/api/v1/health/ready`); expect(r.status === 200, `status ${r.status}`); });
await check('API allows only our website', async () => {
  const preflight = origin => get(`${api}/api/v1/auth/otp/send`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
  const [ours, other] = [await preflight(web), await preflight('https://example.com')];
  expect(ours.headers['access-control-allow-origin'] === web && ours.headers['access-control-allow-credentials'] === 'true', 'our website is refused. Check WEB_ORIGIN');
  expect(other.headers['access-control-allow-origin'] !== 'https://example.com', 'another website is allowed');
  const forged = await get(`${api}/api/v1/auth/otp/send`, { method: 'POST', headers: { Origin: 'https://example.com' } });
  expect(forged.status === 403, `a forged request got ${forged.status}`);
});
await check('Admin data needs a sign-in', async () => { const r = await get(`${api}/api/v1/admin/users`); expect(r.status === 401, `status ${r.status}`); });
await check('Website opens', async () => {
  const r = await get(`${web}/admin/login`);
  expect(r.status === 200, `status ${r.status}`);
  const policy = r.headers['content-security-policy'] ?? '';
  expect(/connect-src 'self' https:\/\/identitytoolkit/.test(policy), 'the website was built for an API at another address');
  expect(!policy.includes('127.0.0.1') && !policy.includes('unsafe-eval'), 'this is a development build');
  for (const name of ['strict-transport-security', 'x-frame-options', 'x-content-type-options']) expect(r.headers[name], `${name} is missing`);
  const script = r.text.match(/\/_next\/static\/[^"]+\.js/)?.[0];
  expect(script && (await get(web + script)).status === 200, 'its scripts do not load');
});
await check('Customer page opens', async () => { const r = await get(`${web}/c/TEST/TEST`); expect(r.status === 200, `status ${r.status}`); });
await check('Settings and code cannot be downloaded', async () => {
  for (const site of [web]) for (const file of ['/.env', '/app.cjs', '/unpack.cjs', '/package.json', '/VERSION', '/files.json', '/app/site/apps/web/server.js', '/..%2f..%2fapp.cjs']) { const r = await get(site + file); expect(r.status !== 200, `${site}${file} can be opened`); }
});
if (!at) for (const site of [web]) {
  await check(`Certificate of ${new URL(site).host}`, async () => { const { days } = await get(site); expect(!(days < 14), `ends in ${days} days`); return Number.isFinite(days) ? `valid for ${days} days` : 'valid'; });
  await check(`http leads to https on ${new URL(site).host}`, async () => { const r = await get(site.replace('https:', 'http:')); expect(r.status >= 300 && r.status < 400 && r.headers.location?.startsWith('https://'), `status ${r.status}. Turn on the redirect to https on the hosting page`); });
}
console.log(failed ? `\n${failed} checks failed.` : '\nAll checks passed.');
process.exitCode = failed ? 1 : 0;
