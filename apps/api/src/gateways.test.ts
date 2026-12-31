// The SMS and WhatsApp gateways, against a stand-in. No real message is ever sent.
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { loadConfig } from './common/config.js';
import { CeoitboxGiftSender, CeoitboxSender, certainlyNotSent, createSmsSender, RelaySender, SmartPingSender, smsFailure, type SmsRefused } from './customer-auth/sms.js';

const got: { url: string; headers: IncomingHttpHeaders; body: any }[] = [];
let reply: { status: number; body: string } = { status: 200, body: '' };
const server = createServer((req, res) => {
  let text = '';
  req.on('data', d => { text += d; }).on('end', () => { got.push({ url: req.url!, headers: req.headers, body: JSON.parse(text) }); res.writeHead(reply.status, { location: '/elsewhere' }).end(reply.body); });
});
let address: string;
before(() => new Promise<void>(done => server.listen(0, '127.0.0.1', () => { address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/send`; done(); })));
after(() => server.close());

const env = {
  ...process.env, NODE_ENV: 'test', SMS_PROVIDER: 'smartping', SMARTPING_USERNAME: 'user.trans', SMARTPING_PASSWORD: 'p@ss:w', SMARTPING_SENDER_ID: 'ABCDEF', SMARTPING_TEMPLATE_ID: '1234567890',
  SMARTPING_ENTITY_ID: '123456789012', SMARTPING_TEXT: '', CEOITBOX_API_KEY: 'k-1', CEOITBOX_PHONE_ID: '',
};
const message = { mobile: '+919876543210', code: '012345', expiresInMinutes: 5 };
const accepted = { status: 200, body: '{"transactionId":205538399,"state":"SUBMIT_ACCEPTED","statusCode":200}' };

test('SmartPing: sends the approved text, with the password only in the header', async () => {
  reply = accepted;
  assert.deepEqual(await new SmartPingSender(loadConfig(env), address).send(message), { providerMessageId: '205538399' });
  const { url, headers, body } = got.at(-1)!;
  assert.equal(url, '/send');
  assert.equal(Buffer.from(headers.authorization!.slice(6), 'base64').toString(), 'user.trans:p@ss:w');
  assert.deepEqual(body, {
    extra: { dltContentId: '1234567890', dltPrincipalEntityId: '123456789012' }, sender: 'ABCDEF', unicode: false,
    message: { recipient: '919876543210', text: "012345 is your sign-in OTP. For your security, don't share it. ARS will never contact you to ask for this OTP.-ARS STEELS" },
  });
});

test('SmartPing: anything but a clear yes is a failure, named without number or code', async () => {
  const sender = new SmartPingSender(loadConfig(env), address);
  for (const [answer, reason] of [
    [{ status: 200, body: '{"statusCode":7001,"description":"Insufficient Balance! 919876543210"}' }, 'http 200, code 7001'],
    [{ status: 401, body: '{"status":401,"error":"Unauthorized"}' }, 'http 401'],
    [{ status: 200, body: '<html>busy</html>' }, 'http 200'], [{ status: 302, body: '' }, 'TypeError'],
  ] as const) {
    reply = answer;
    await assert.rejects(sender.send(message), e => { assert.equal(smsFailure(e), reason); return true; });
  }
});

test('CEOITBox: sends the approved template with the code as its only value', async () => {
  reply = { status: 200, body: '{"id":"1","waMessageId":"wamid.9"}' };
  const sender = new CeoitboxSender(loadConfig(env), address);
  assert.deepEqual(await sender.send(message), { providerMessageId: 'wamid.9' });
  const { headers, body } = got.at(-1)!;
  assert.equal(headers['x-api-key'], 'k-1');
  assert.equal(headers['x-phone-id'], undefined);
  assert.deepEqual(body, { templateName: 'wa_login_otp_v1', language: 'en', to: '919876543210', templateVariables: ['012345'] });
  reply = { status: 400, body: '{"error":{"message":"template for 919876543210"}}' };
  await assert.rejects(sender.send(message), e => { assert.equal(smsFailure(e), 'http 400'); return true; });
});

test('gift message: sends name, campaign, gift and campaign to the approved template, and only a busy gateway is worth another try', async () => {
  reply = { status: 200, body: '{"waMessageId":"wamid.10"}' };
  const sender = new CeoitboxGiftSender(loadConfig({ ...env, GIFT_MESSAGE_TEMPLATE: 'gift_received_v1' }), address);
  const thanks = { mobile: '+919876543210', name: ' Anbu\n\tKumar ', gift: 'Steel     Bottle', campaign: 'Big\nDay' };
  assert.deepEqual(await sender.send(thanks), { providerMessageId: 'wamid.10' });
  assert.deepEqual(got.at(-1)!.body, { templateName: 'gift_received_v1', language: 'en', to: '919876543210', templateVariables: ['Anbu Kumar', 'Big Day', 'Steel Bottle', 'Big Day'] });
  await sender.send({ ...thanks, campaign: ' ' });
  assert.deepEqual(got.at(-1)!.body.templateVariables, ['Anbu Kumar', '-', 'Steel Bottle', '-']);
  for (const [status, retry] of [[400, false], [401, false], [429, true], [500, false], [503, true], [200, false]] as const) {
    reply = { status, body: '{"error":"Anbu 919876543210"}' };
    await assert.rejects(sender.send(thanks), e => { assert.deepEqual([smsFailure(e), (e as SmsRefused).retry], [`http ${status}`, retry]); return true; });
  }
});

test('gift message: cannot be switched on half set up, and the group link can only be WhatsApp', () => {
  const full = { ...env, GIFT_MESSAGE: 'true', GIFT_MESSAGE_TEMPLATE: 'gift_received_v1', COMMUNITY_LINK: 'https://chat.whatsapp.com/AbC123xyz?mode=ac_t', WEBSITE_LINK: 'https://www.example.com/' };
  assert.equal(loadConfig(full).GIFT_MESSAGE, true);
  assert.equal(loadConfig({ ...full, COMMUNITY_LINK: 'https://whatsapp.com/channel/0029Va' }).GIFT_MESSAGE, true);
  for (const missing of ['GIFT_MESSAGE_TEMPLATE', 'WEBSITE_LINK']) assert.throws(() => loadConfig({ ...full, [missing]: '' }), new RegExp(`${missing}: is needed`));
  assert.throws(() => loadConfig({ ...full, CEOITBOX_API_KEY: '' }), /GIFT_MESSAGE_TEMPLATE: needs the CEOITBox/);
  assert.equal(loadConfig({ ...full, COMMUNITY_LINK: '' }).GIFT_MESSAGE, true, 'the template may have no group button');
  for (const COMMUNITY_LINK of ['http://chat.whatsapp.com/abc', 'https://chat.whatsapp.com.evil.example/abc', 'https://evil.example/chat.whatsapp.com/abc', 'https://chat.whatsapp.com/', 'javascript:alert(1)']) assert.throws(() => loadConfig({ ...full, COMMUNITY_LINK }), /COMMUNITY_LINK/, COMMUNITY_LINK);
  for (const WEBSITE_LINK of ['http://www.example.com', 'www.example.com', 'javascript:alert(1)', 'https://user:pass@example.com']) assert.throws(() => loadConfig({ ...full, WEBSITE_LINK }), /WEBSITE_LINK/, WEBSITE_LINK);
});

test('settings: SmartPing needs all its settings, and the message says which is missing, never its value', () => {
  assert.throws(() => loadConfig({ ...env, SMARTPING_PASSWORD: '' }), /SMARTPING_PASSWORD: is needed/);
  assert.throws(() => loadConfig({ ...env, SMARTPING_SENDER_ID: 'SECRET-LIKE' }), e => !(e as Error).message.includes('SECRET-LIKE'));
  assert.throws(() => loadConfig({ ...env, SMARTPING_TEXT: 'No place for it' }), /SMARTPING_TEXT/);
});

test('settings: the relay needs a safe address and a long key, but no SmartPing password', () => {
  const relay = { ...env, NODE_ENV: 'production', WEB_ORIGIN: 'https://bigday.example', FIREBASE_AUTH_EMULATOR: 'false', FIREBASE_PROJECT_ID: 'bigday-test', SALESFORCE_LOGIN_URL: '', SALESFORCE_CLIENT_ID: '', SALESFORCE_CLIENT_SECRET: '',
    SMS_PROVIDER: 'relay', SMARTPING_USERNAME: '', SMARTPING_PASSWORD: '', SMS_RELAY_URL: 'https://relay.example/bigday-sms.php', SMS_RELAY_KEY: 'k'.repeat(40) };
  assert.equal(createSmsSender(loadConfig(relay)).name, 'relay');
  for (const SMS_RELAY_URL of ['', 'http://relay.example/bigday-sms.php', 'http://127.0.0.1:1/x.php', 'https://relay.example/', 'https://user:pass@relay.example/x.php'])
    assert.throws(() => loadConfig({ ...relay, SMS_RELAY_URL }), /SMS_RELAY_URL: must be/, SMS_RELAY_URL);
  assert.throws(() => loadConfig({ ...relay, SMS_RELAY_KEY: '' }), /SMS_RELAY_KEY: is needed/);
  assert.throws(() => loadConfig({ ...relay, SMS_RELAY_KEY: 'too-short' }), e => /SMS_RELAY_KEY: must have/.test((e as Error).message) && !(e as Error).message.includes('too-short'));
});

test('only a clear refusal counts as "certainly not sent"', async () => {
  const direct = new SmartPingSender(loadConfig(env), address);
  const relay = new RelaySender({ SMS_RELAY_URL: address, SMS_RELAY_KEY: 'k' });
  const told = (status: number, reason: string) => ({ status, body: JSON.stringify({ accepted: false, reason }) });
  for (const [sender, answer, certain] of [
    [direct, { status: 200, body: '{"statusCode":7001}' }, true], [direct, { status: 401, body: '{}' }, true], [direct, { status: 200, body: '<html>busy</html>' }, false],
    [direct, { status: 502, body: '{"statusCode":7001}' }, false], [direct, { status: 504, body: '' }, false], [direct, { status: 408, body: '' }, false], [direct, { status: 200, body: '{"statusCode":200}' }, false],
    [relay, told(502, 'smartping http 200, code 7001'), true], [relay, told(502, 'smartping http 401'), true], [relay, told(502, 'smartping no answer, curl 7'), true], [relay, told(503, 'relay not set up'), true], [relay, told(403, 'relay key'), true],
    [relay, told(502, 'smartping no answer, curl 28'), false], [relay, told(502, 'smartping no answer, curl 56'), false], [relay, told(502, 'smartping http 200'), false], [relay, told(502, 'smartping http 504'), false], [relay, { status: 504, body: '' }, false], [relay, { status: 200, body: '' }, false],
  ] as const) {
    reply = answer;
    await assert.rejects(sender.send(message), e => { assert.equal(certainlyNotSent(e), certain, `${sender.name} ${JSON.stringify(answer)}`); return true; });
  }
  assert.equal(certainlyNotSent(new DOMException('late', 'TimeoutError')), false);
  const closed = createServer().listen(0, '127.0.0.1');
  await new Promise(done => closed.once('listening', done));
  const { port } = closed.address() as AddressInfo;
  await new Promise(done => closed.close(done));
  await assert.rejects(new SmartPingSender(loadConfig(env), `http://127.0.0.1:${port}/`).send(message), certainlyNotSent);
});
