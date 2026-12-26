// The SMS relay for cPanel, run by real PHP in a container, between Big Day's own sender and a stand-in for SmartPing. No real message is sent.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RelaySender, smsFailure } from '../apps/api/dist/customer-auth/sms.js';

const relay = fileURLToPath(new URL('../infrastructure/cpanel/bigday-sms.php', import.meta.url));
const KEY = 'k'.repeat(40);
const message = { mobile: '+919876543210', code: '012345', expiresInMinutes: 5 };
const php = value => `'${value.replace(/[\\']/g, '\\$&')}'`;
const docker = (...args) => { const r = spawnSync('docker', args, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

const got = [];
let reply;
const smartping = createServer((req, res) => {
  let text = '';
  req.on('data', d => { text += d; }).on('end', () => { got.push({ method: req.method, headers: req.headers, text }); if (reply) res.writeHead(reply.status, { location: '/elsewhere' }).end(reply.body); });
});
before(() => new Promise(done => smartping.listen(0, '0.0.0.0', done)));
after(() => { smartping.closeAllConnections(); smartping.close(); });

for (const version of ['8.3', '7.4']) test(`the relay with PHP ${version}`, async t => {
  // As on cPanel: the settings are in the home folder, the relay is in public_html.
  const home = mkdtempSync(path.join(tmpdir(), 'bigday-relay-'));
  mkdirSync(path.join(home, 'public_html'));
  cpSync(relay, path.join(home, 'public_html/bigday-sms.php'));
  const container = docker('run', '-d', '--rm', '--add-host', 'host.docker.internal:host-gateway', '-p', '127.0.0.1::80', '-v', `${home}:/home/user`, `php:${version}-cli`, 'php', '-S', '0.0.0.0:80', '-t', '/home/user/public_html');
  t.after(() => { docker('rm', '-f', container); rmSync(home, { recursive: true, force: true }); });
  const url = `http://${docker('port', container, '80')}/bigday-sms.php`;
  const page = async () => (await fetch(url)).text();
  for (let i = 0; i < 40; i++) { try { await fetch(`${url}.none`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }

  // Written inside the container: files changed from Windows can show up there late.
  const put = text => assert.equal(spawnSync('docker', ['exec', '-i', container, 'sh', '-c', 'cat > /home/user/bigday-sms-settings.php'], { input: text }).status, 0);
  const save = (changes = {}) => {
    const s = { relay_key: KEY, username: 'user.trans', password: "p@ss:w'\\ü", sender_id: 'ABCDEF', template_id: '1234567890', entity_id: '', text: "{code} is your code, don't share it", address: `http://host.docker.internal:${smartping.address().port}/message`, ...changes };
    put(`<?php\nreturn [${Object.entries(s).map(([k, v]) => `'${k}' => ${php(v)}`).join(', ')}];\n`);
  };
  const post = (body, headers = { 'X-Relay-Key': KEY }) => fetch(url, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const sender = (key = KEY) => new RelaySender({ SMS_RELAY_URL: url, SMS_RELAY_KEY: key });
  const fails = (reason, key) => assert.rejects(sender(key).send(message), e => { assert.equal(smsFailure(e), reason); return true; });

  reply = { status: 401, body: '' };
  // Without settings it says so and sends nothing.
  assert.equal((await post({ mobile: '919876543210', code: '012345' })).status, 503);
  // The example's own text must be valid PHP, and an unfinished file is named without its values.
  put(readFileSync(path.join(relay, '../bigday-sms-settings.example.php')));
  assert.match(await page(), /MISSING relay_key, username, password, sender_id, template_id\n/);
  save({ relay_key: 'short' });
  assert.match(await page(), /MISSING relay_key \(32/);
  await fails('relay http 503: relay not set up');

  save();
  const before = got.length;
  const ready = await page();
  assert.match(ready, /Settings file: complete\nSmartPing: answers this server/);
  assert.ok(!/user\.trans|p@ss|kkkk|home/.test(ready));
  assert.equal(got.length, before + 1);
  assert.deepEqual([got.at(-1).method, got.at(-1).headers.authorization], ['GET', undefined], 'the check sends no message and no password');

  reply = { status: 200, body: '{"transactionId":3341573,"state":"SUBMIT_ACCEPTED","description":"Message accepted successfully","pdu":1}' };
  assert.deepEqual(await sender().send(message), { providerMessageId: '3341573' });
  assert.equal(Buffer.from(got.at(-1).headers.authorization.slice(6), 'base64').toString(), "user.trans:p@ss:w'\\ü");
  assert.deepEqual(JSON.parse(got.at(-1).text), { extra: { dltContentId: '1234567890' }, message: { recipient: '919876543210', text: "012345 is your code, don't share it" }, sender: 'ABCDEF', unicode: false });

  // Nobody without the key, and nothing but a number and a code.
  const sent = got.length;
  await fails('relay http 403: relay key', 'x'.repeat(40));
  assert.equal((await post({ mobile: '919876543210', code: '012345' }, {})).status, 403);
  for (const bad of ['', '[]', '"x"', { mobile: '919876543210' }, { mobile: 919876543210, code: '012345' }, { mobile: '919876543210,919876543211', code: '012345' }, { mobile: '915876543210', code: '012345' },
    { mobile: '919876543210\n', code: '012345' }, { mobile: '919876543210', code: 'Hello!' }, { mobile: '919876543210', code: ['012345'] }]) assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await fetch(url, { method: 'PUT' })).status, 405);
  assert.equal(got.length, sent, 'nothing reached SmartPing');

  // Refusals are named without the number that SmartPing repeats.
  for (const [answer, reason] of [
    [{ status: 200, body: '{"statusCode":2054,"description":"Invalid Msisdn 919876543210"}' }, 'relay http 502: smartping http 200, code 2054'],
    [{ status: 401, body: '{}' }, 'relay http 502: smartping http 401'], [{ status: 200, body: '<html>' }, 'relay http 502: smartping http 200'],
    [{ status: 302, body: '' }, 'relay http 502: smartping http 302'],
  ]) { reply = answer; await fails(reason); }

  save({ entity_id: '123456789012' });
  reply = { status: 200, body: '{"state":"SUBMIT_ACCEPTED"}' };
  assert.deepEqual(await sender().send(message), {});
  assert.equal(JSON.parse(got.at(-1).text).extra.dltPrincipalEntityId, '123456789012');
  // SmartPing silent, as it is for the hosting server: the relay answers before Big Day stops waiting.
  reply = null;
  await fails('relay http 502: smartping no answer, curl 28');
  assert.equal(docker('logs', container).includes('9876543210'), false);
});
