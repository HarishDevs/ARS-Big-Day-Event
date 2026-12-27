// Settings that Super Admins change in the admin site, over real HTTP and MySQL.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { DEFAULT_CONSENT, SETTING_SECTIONS, STANDARD_TEXTS } from '@bigday/shared-types';
import { loadConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import type { DatabaseService } from './database/database.module.js';
import { SettingsService } from './settings/settings.service.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, boss: string, relay: Server, address: string, accept = true;
const got: { key: unknown; body: { mobile: string; code: string } }[] = [];
const KEY = 'k'.repeat(40);
before(async () => {
  relay = createServer((req, res) => {
    let text = '';
    req.on('data', d => { text += d; }).on('end', () => {
      got.push({ key: req.headers['x-relay-key'], body: JSON.parse(text) });
      res.writeHead(accept ? 200 : 502, { 'Content-Type': 'application/json' }).end(JSON.stringify(accept ? { accepted: true, id: '1' } : { accepted: false, reason: 'smartping http 401' }));
    });
  }).listen(0, '127.0.0.1');
  await new Promise(r => relay.once('listening', r));
  address = `http://127.0.0.1:${(relay.address() as AddressInfo).port}/bigday-sms.php`;
  t = await startTestApi('bigday_settings_test');
  boss = await t.sessionFor('SUPER_ADMIN');
});
after(async () => { await t?.stop(); relay?.close(); });

const view = () => ok(t.call('GET', '/admin/settings', boss));
const save = async (section: keyof typeof SETTING_SECTIONS, change: object) => {
  const { values } = await view();
  return t.call('PUT', `/admin/settings/${section}`, boss, { ...Object.fromEntries(SETTING_SECTIONS[section].map(n => [n, values[n]])), ...change });
};

test('it starts with the values of the hosting page and never sends a secret', async () => {
  const v = await view();
  assert.deepEqual([v.values.OTP_EXPIRY_SECONDS, v.values.SMS_PROVIDER, v.values.CONSENT_TEXT, v.ignored], [t.config.OTP_EXPIRY_SECONDS, 'none', DEFAULT_CONSENT, false]);
  assert.deepEqual(Object.keys(v.secrets).filter(k => k in v.values), []);
});

test('SMS: switched on in the admin site it works at once, and the key stays secret', async () => {
  assert.equal((await t.call('POST', '/admin/settings/test/sms', boss)).status, 409);
  const missing = await save('sms', { SMS_PROVIDER: 'relay', SMS_RELAY_URL: address });
  assert.equal(missing.status, 422); assert.equal(missing.error.fields!.SMS_RELAY_KEY, 'This is needed for this way of sending.');
  const saved = await ok(save('sms', { SMS_PROVIDER: 'relay', SMS_RELAY_URL: address, SMS_RELAY_KEY: KEY }));
  assert.deepEqual([saved.values.SMS_PROVIDER, saved.secrets.SMS_RELAY_KEY], ['relay', true]);
  assert.equal((await ok(t.call('GET', '/admin/auth/ways'))).sms, true);
  await ok(t.call('POST', '/admin/settings/test/sms', boss));
  assert.equal(got.at(-1)!.key, KEY); assert.match(got.at(-1)!.body.code, /^\d{6}$/);
  accept = false;
  assert.match((await t.call('POST', '/admin/settings/test/sms', boss)).error.message, /relay http 502: smartping http 401/);
  accept = true;
  // Not in the reply, the audit log or, readably, in the database.
  const everywhere = JSON.stringify([saved, await t.db.auditLog.findMany(), await t.db.systemSetting.findMany()]);
  assert.ok(!everywhere.includes(KEY)); assert.match(everywhere, /"SMS_RELAY_KEY":"changed"/);
  // Saving the rest again keeps it.
  assert.equal((await ok(save('sms', { SMS_RELAY_KEY: '' }))).secrets.SMS_RELAY_KEY, true);
});

test('a changed address needs its secret again', async () => {
  const other = address.replace('bigday-sms', 'other');
  const refused = await save('sms', { SMS_RELAY_URL: other });
  assert.equal(refused.status, 422); assert.match(refused.error.fields!.SMS_RELAY_KEY!, /Enter this again/);
  await ok(save('sms', { SMS_RELAY_URL: other, SMS_RELAY_KEY: KEY })); await ok(save('sms', { SMS_RELAY_URL: address, SMS_RELAY_KEY: KEY }));
});

test('wrong values are refused with a reason for each box, and nothing is saved', async () => {
  const bad = await save('sign-in', { OTP_EXPIRY_SECONDS: 5, OTP_MAX_ATTEMPTS: 'many', ADMIN_SMS: 'yes' });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.error.fields, { OTP_EXPIRY_SECONDS: 'This must be a whole number from 60 to 1800.', OTP_MAX_ATTEMPTS: 'This must be a whole number from 1 to 10.', ADMIN_SMS: 'Choose on or off.' });
  assert.equal((await save('sms', { SMS_PROVIDER: 'pigeon' })).status, 422);
  assert.equal((await save('sms', { SMS_PROVIDER: 'smartping', SMARTPING_TEXT: 'no code here' })).status, 422);
  assert.equal((await save('salesforce', { SALESFORCE_LOGIN_URL: 'https://evil.example', SALESFORCE_CLIENT_ID: 'x', SALESFORCE_CLIENT_SECRET: 'y' })).status, 422);
  assert.equal((await save('google', { FIREBASE_AUTH_DOMAIN: 'evil.example' })).status, 422);
  assert.equal((await t.call('PUT', '/admin/settings/everything', boss, {})).status, 404);
  assert.equal((await view()).values.OTP_EXPIRY_SECONDS, t.config.OTP_EXPIRY_SECONDS);
  // Other names are ignored, so the fixed settings cannot be changed from here.
  await ok(save('texts', { MOBILE_HASH_KEY: 'x', WEB_ORIGIN: 'https://evil.example' }));
  assert.deepEqual(Object.keys((await t.db.systemSetting.findUniqueOrThrow({ where: { key: 'app' } })).value as object).filter(k => /MOBILE_HASH|WEB_ORIGIN/.test(k)), []);
});

test('limits and texts apply to the next request', async () => {
  await ok(save('sign-in', { OTP_EXPIRY_SECONDS: 600, OTP_RESEND_SECONDS: 45, ADMIN_IDLE_MINUTES: 5 }));
  const sent = await ok(t.call('POST', '/admin/auth/otp/send', undefined, { mobile: '9000000001', by: 'sms' }));
  assert.deepEqual([sent.expiresInSeconds, sent.resendInSeconds], [600, 45]);
  const idle = await t.sessionFor('BRANDING_ADMIN');
  await t.db.adminSession.updateMany({ where: { user: { name: 'BRANDING_ADMIN' } }, data: { lastSeenAt: new Date(Date.now() - 6 * 60_000) } });
  assert.equal((await t.call('GET', '/admin/auth/me', idle)).status, 401);
  await t.db.campaign.create({ data: { code: 'TEXT', name: 'Text', status: 'ACTIVE', startsAt: new Date(0), endsAt: new Date(Date.now() + 86_400_000), dealers: { create: { dealer: { create: { code: 'TD', name: 'TD' } } } } } });
  await ok(save('texts', { CONSENT_TEXT: 'நான் ஒப்புக்கொள்கிறேன்', PRIVACY_TEXT: '' }));
  const { texts } = await ok(t.call('GET', '/play/campaigns/TEXT/TD'));
  assert.equal(texts.consent, 'நான் ஒப்புக்கொள்கிறேன்'); assert.match(texts.privacy, /dealer's staff can see/);
  // The English text says something else now, so the standard translations no longer belong to it.
  assert.equal(texts.translations.ta.consent, 'நான் ஒப்புக்கொள்கிறேன்'); assert.equal(texts.translations.te.privacy, STANDARD_TEXTS.te.privacy);
  await ok(save('texts', { CONSENT_TEXT: 'I agree', CONSENT_TEXT_KN: 'ಒಪ್ಪುತ್ತೇನೆ' }));
  const other = (await ok(t.call('GET', '/play/campaigns/TEXT/TD'))).texts.translations;
  assert.deepEqual([other.kn.consent, other.ml.consent], ['ಒಪ್ಪುತ್ತೇನೆ', 'I agree']);
  await ok(save('texts', { CONSENT_TEXT: '', CONSENT_TEXT_KN: '' }));
  assert.equal((await ok(t.call('GET', '/play/campaigns/TEXT/TD'))).texts.translations.kn.consent, STANDARD_TEXTS.kn.consent);
  // Emptied: the standard text is back.
  assert.equal((await ok(save('texts', { CONSENT_TEXT: '' }))).values.CONSENT_TEXT, DEFAULT_CONSENT);
});

test('nobody can lock all Super Admins out', async () => {
  const off = { ADMIN_SMS: false, ADMIN_WHATSAPP: false, ADMIN_FIREBASE_PHONE: false };
  const refused = await save('sign-in', { ...off, ADMIN_GOOGLE: true });
  assert.equal(refused.status, 409, 'no Super Admin has an email address for Google');
  await t.db.user.updateMany({ where: { name: 'SUPER_ADMIN' }, data: { email: 'boss@example.com' } });
  await ok(save('sign-in', { ...off, ADMIN_GOOGLE: true }));
  assert.deepEqual(await ok(t.call('GET', '/admin/auth/ways')), { sms: false, whatsapp: false, google: true, phone: false, firebase: null });
  assert.equal((await t.call('POST', '/admin/auth/otp/send', undefined, { mobile: '9000000002', by: 'sms' })).status, 503);
  assert.equal((await save('google', { FIREBASE_PROJECT_ID: '' })).status, 409);
  await ok(save('sign-in', { ADMIN_SMS: true }));
  assert.equal((await save('sms', { SMS_PROVIDER: 'none' })).status, 200, 'Google is still there');
});

test('Google and Salesforce: saved settings reach the sign-in page and the Salesforce page, and can be emptied', async () => {
  const web = { FIREBASE_PROJECT_ID: 'other-project', FIREBASE_WEB_API_KEY: 'web-key-1234567890', FIREBASE_AUTH_DOMAIN: 'other-project.firebaseapp.com' };
  await ok(save('google', web));
  assert.deepEqual((await ok(t.call('GET', '/admin/auth/ways'))).firebase, { projectId: 'other-project', apiKey: web.FIREBASE_WEB_API_KEY, authDomain: web.FIREBASE_AUTH_DOMAIN });
  assert.equal((await save('salesforce', { SALESFORCE_LOGIN_URL: 'https://ars.my.salesforce.com' })).status, 422, 'all three belong together');
  await ok(save('salesforce', { SALESFORCE_LOGIN_URL: 'https://ars.my.salesforce.com', SALESFORCE_CLIENT_ID: 'id', SALESFORCE_CLIENT_SECRET: 'top-secret' }));
  assert.equal((await ok(t.call('GET', '/admin/salesforce', boss))).connection.ready, true);
  const empty = await ok(save('salesforce', { SALESFORCE_LOGIN_URL: '', SALESFORCE_CLIENT_ID: '' }));
  assert.deepEqual([empty.values.SALESFORCE_LOGIN_URL, empty.secrets.SALESFORCE_CLIENT_SECRET], [null, false]);
});

test('two sections saved at the same moment both stay', async () => {
  await Promise.all([ok(save('texts', { CONSENT_TEXT: 'Both' })), ok(save('salesforce', { LEAD_WAIT_MINUTES: 33 })), ok(save('whatsapp', { CEOITBOX_TEMPLATE: 'mine' }))]);
  const { values } = await view();
  assert.deepEqual([values.CONSENT_TEXT, values.LEAD_WAIT_MINUTES, values.CEOITBOX_TEMPLATE], ['Both', 33, 'mine']);
});

test('the way back in: IGNORE_SAVED_SETTINGS, and secrets that can no longer be read', async () => {
  const database = { client: t.db } as DatabaseService;
  const env = { ...process.env, NODE_ENV: 'test', SMS_PROVIDER: 'none' };
  const ignoring = loadConfig({ ...env, IGNORE_SAVED_SETTINGS: 'true' });
  assert.equal((await new SettingsService(database, new CryptoService(ignoring), ignoring).current()).CONSENT_TEXT, DEFAULT_CONSENT);
  const other = loadConfig({ ...env, MOBILE_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') });
  const config = await new SettingsService(database, new CryptoService(other), other).current();
  assert.deepEqual([config.CONSENT_TEXT, config.SMS_RELAY_KEY], ['Both', undefined]);
});
