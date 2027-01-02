// Sign-in, permissions and dealer isolation over real HTTP and MySQL. Only the SMS gateway and Google's keys are replaced.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { Controller, Get, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createDatabase, seedRoles, type PrismaClient } from '@bigday/database';
import { createTestDatabase } from '@bigday/database/testing';
import type { RoleCode } from '@bigday/shared-types';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT, type JWTVerifyGetKey } from 'jose';
import { createApp } from './app.js';
import { loadConfig, type AppConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import { CustomerAuthService } from './customer-auth/customer-auth.service.js';
import { SmsRefused, type OtpMessage } from './customer-auth/sms.js';

@Controller('undeclared')
class UndeclaredController { @Get() get() { return 'open'; } }
@Module({ controllers: [UndeclaredController] })
class UndeclaredModule {}

type Key = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
const PROJECT = 'bigday-test';
const sent: OtpMessage[] = [], chats: OtpMessage[] = [];
let smsFails = false, failure: Error | null = null;
const sms = { name: 'test', send: async (m: OtpMessage) => { if (smsFails) throw failure ?? new Error(`gateway said no to ${m.mobile}`); sent.push(m); return { providerMessageId: 'id-1' }; } };

const whatsapp = { name: 'test-chat', send: async (m: OtpMessage) => { chats.push(m); return {}; } };

let config: AppConfig, db: PrismaClient, crypto: CryptoService, base: string, keys: JWTVerifyGetKey;
let signer: Key, stranger: Key;
const apps: NestExpressApplication[] = [];
const dealer: Record<string, string> = {};
let campaignId: string;

async function start(change: Partial<AppConfig> = {}): Promise<string> {
  const app = await createApp({ ...config, ...change }, [UndeclaredModule], { sms, whatsapp, firebaseKeys: keys });
  apps.push(app);
  await app.listen(0, '127.0.0.1');
  return `${await app.getUrl()}/api/v1`;
}
interface Result { status: number; data: any; error: { code: string; message: string; fields?: Record<string, string> }; cookie: string; headers: Headers }
async function call(method: string, path: string, options: { body?: unknown; cookie?: string | undefined; origin?: string | null; url?: string } = {}): Promise<Result> {
  const { body, cookie, origin = config.WEB_ORIGIN, url = base } = options;
  const res = await fetch(url + path, {
    method, ...(body !== undefined && { body: JSON.stringify(body) }),
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }), ...(origin && { Origin: origin }) },
  });
  const json = await res.json() as any;
  return { status: res.status, data: json.data, error: json.error, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '', headers: res.headers };
}

const now = () => Math.floor(Date.now() / 1000);
function idToken(mobile: string, { key = signer, uid = `uid-${mobile}`, claims = {}, issuer = `https://securetoken.google.com/${PROJECT}`, audience = PROJECT, expires = now() + 3600 } = {}) {
  return new SignJWT({ phone_number: mobile, auth_time: now(), firebase: { sign_in_provider: 'phone' }, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject(uid).setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime(expires).sign(key);
}
let nextMobile = 9000000000;
const freshMobile = () => `+91${++nextMobile}`;
async function addUser(roles: RoleCode[], dealers: string[] = [], status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE') {
  const mobile = freshMobile();
  const found = await db.role.findMany({ where: { code: { in: roles } } });
  const user = await db.user.create({ data: {
    name: `User ${mobile.slice(-4)}`, status, mobileLookupHash: crypto.lookupHash('mobile', mobile), mobileEncrypted: crypto.encrypt(mobile), mobileLast4: mobile.slice(-4),
    roles: { create: found.map(r => ({ roleId: r.id })) }, dealers: { create: dealers.map(code => ({ dealerId: dealer[code]! })) },
  } });
  return { ...user, mobile };
}
async function signIn(mobile: string): Promise<string> {
  const res = await call('POST', '/admin/auth/firebase/verify', { body: { idToken: await idToken(mobile) } });
  assert.equal(res.status, 200, res.error?.message);
  return res.cookie;
}
const adminAs = async (roles: RoleCode[], dealers?: string[]) => signIn((await addUser(roles, dealers)).mobile);

before(async () => {
  const [good, bad] = await Promise.all([generateKeyPair('RS256'), generateKeyPair('RS256')]);
  signer = good.privateKey; stranger = bad.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(good.publicKey)), kid: 'k1', alg: 'RS256' }] });
  config = {
    ...loadConfig({ ...process.env, NODE_ENV: 'test', FIREBASE_PROJECT_ID: PROJECT, FIREBASE_AUTH_EMULATOR: 'false' }),
    DATABASE_URL: await createTestDatabase('bigday_api_test'), OTP_HOURLY_PER_MOBILE: 5,
  };
  crypto = new CryptoService(config);
  db = createDatabase(config.DATABASE_URL, 5);
  await seedRoles(db);
  for (const code of ['D-A', 'D-B', 'D-OUT']) dealer[code] = (await db.dealer.create({ data: { code, name: `Dealer ${code}` } })).id;
  const day = 86_400_000;
  const campaign = (code: string, status: 'ACTIVE' | 'PAUSED', from: number, to: number) => db.campaign.create({ data: {
    code, name: code, status, startsAt: new Date(Date.now() + from * day), endsAt: new Date(Date.now() + to * day),
    dealers: { create: ['D-A', 'D-B'].map(d => ({ dealerId: dealer[d]! })) },
  } });
  campaignId = (await campaign('LIVE', 'ACTIVE', -1, 1)).id;
  await campaign('PAUSED', 'PAUSED', -1, 1);
  await campaign('OVER', 'ACTIVE', -2, -1);
  await campaign('SOON', 'ACTIVE', 1, 2);
  base = await start();
});
// Every test signs in from the same address.
beforeEach(() => db.rateLimitBucket.deleteMany({ where: { bucketKey: { startsWith: 'admin-' } } }));
after(async () => { await Promise.all(apps.map(a => a.close())); await db?.$disconnect(); });

// ---------- Customer OTP ----------

const sendOtp = (mobile: string, extra: object = {}) => call('POST', '/auth/otp/send', { body: { campaignCode: 'LIVE', dealerCode: 'D-A', mobile, ...extra } });
const verify = (verificationId: string, code: string) => call('POST', '/auth/otp/verify', { body: { verificationId, code } });
async function getCode(mobile: string) {
  const res = await sendOtp(mobile);
  assert.equal(res.status, 200, res.error?.message);
  return { id: res.data.verificationId as string, code: sent.findLast(m => m.mobile === mobile)!.code };
}
const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
const allowResend = (mobile: string) => db.otpVerification.updateMany({ where: { mobileLookupHash: crypto.lookupHash('mobile', mobile) }, data: { resendAfter: new Date(0) } });

test('customer: correct code opens a session, and signing out ends it', async () => {
  const mobile = freshMobile();
  const { id, code } = await getCode(mobile);
  assert.match(code, /^\d{6}$/);
  const ok = await verify(id, code);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie')!, /HttpOnly.*SameSite=Lax/i);
  const session = await call('GET', '/auth/session', { cookie: ok.cookie });
  assert.equal(session.data.mobile, `••••••${mobile.slice(-4)}`);
  assert.equal((await call('POST', '/auth/logout', { cookie: ok.cookie })).status, 200);
  assert.equal((await call('GET', '/auth/session', { cookie: ok.cookie })).status, 401);
});

test('customer: neither the code nor the number is stored readably', async () => {
  const mobile = freshMobile();
  const { id, code } = await getCode(mobile);
  const row = JSON.stringify(await db.otpVerification.findUnique({ where: { id }, include: { deliveries: true } }));
  assert.ok(!row.includes(mobile.slice(3)) && !row.includes(`"${code}"`));
  assert.match(row, /"status":"SENT"/);
});

test('customer: a code works once, even when submitted 6 times at once', async () => {
  const { id, code } = await getCode(freshMobile());
  await db.otpVerification.update({ where: { id }, data: { maxAttempts: 10 } });
  const results = await Promise.all(Array.from({ length: 6 }, () => verify(id, code)));
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal((await verify(id, code)).status, 400);
});

test('customer: wrong codes lock it, then even the right code fails', async () => {
  const { id, code } = await getCode(freshMobile());
  for (let i = 0; i < config.OTP_MAX_ATTEMPTS; i++) assert.equal((await verify(id, wrong(code))).status, 422);
  assert.equal((await verify(id, code)).status, 400);
  assert.equal((await db.otpVerification.findUniqueOrThrow({ where: { id } })).status, 'LOCKED');
});

test('customer: 30 guesses at once still get only the allowed number of attempts', async () => {
  const { id, code } = await getCode(freshMobile());
  const results = await Promise.all(Array.from({ length: 30 }, () => verify(id, wrong(code))));
  assert.equal(results.filter(r => r.status === 422).length, config.OTP_MAX_ATTEMPTS);
});

test('customer: an expired code is refused', async () => {
  const { id, code } = await getCode(freshMobile());
  await db.otpVerification.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await verify(id, code)).status, 400);
});

test('customer: resend waits, then replaces the old code', async () => {
  const mobile = freshMobile();
  const first = await getCode(mobile);
  const early = await sendOtp(mobile);
  assert.equal(early.status, 429);
  assert.ok(Number(early.headers.get('retry-after')) > 0);
  await allowResend(mobile);
  const second = await getCode(mobile);
  assert.equal((await verify(first.id, first.code)).status, 400);
  assert.equal((await verify(second.id, second.code)).status, 200);
});

test('customer: 8 requests at once send one message', async () => {
  const mobile = freshMobile();
  const results = await Promise.all(Array.from({ length: 8 }, () => sendOtp(mobile)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, ...Array(7).fill(429)]);
  assert.equal(sent.filter(m => m.mobile === mobile).length, 1);
});

test('customer: an hourly limit applies to each number', async () => {
  const mobile = freshMobile();
  for (let i = 0; i < config.OTP_HOURLY_PER_MOBILE; i++) { await getCode(mobile); await allowResend(mobile); }
  assert.equal((await sendOtp(mobile)).status, 429);
});

test('customer: a limit applies to each address', async () => {
  const url = await start({ OTP_HOURLY_PER_IP: 1, MOBILE_HASH_KEY: Buffer.alloc(32, 7) });
  const go = () => call('POST', '/auth/otp/send', { url, body: { campaignCode: 'LIVE', dealerCode: 'D-A', mobile: freshMobile() } });
  assert.deepEqual([(await go()).status, (await go()).status], [200, 429]);
});

test('customer: someone who has taken part gets no code at any dealer', async () => {
  const mobile = freshMobile();
  const mobileLookupHash = crypto.lookupHash('mobile', mobile);
  const customer = await db.customer.create({ data: { name: 'T', mobileLookupHash, mobileEncrypted: 'x', mobileLast4: '0000' } });
  await db.participation.create({ data: { reference: 'R1', campaignId, dealerId: dealer['D-A']!, customerId: customer.id, mobileLookupHash, status: 'SPUN', consentAt: new Date() } });
  assert.equal((await sendOtp(mobile, { dealerCode: 'D-B' })).status, 409);
  assert.ok(!sent.some(m => m.mobile === mobile));
});

test('customer: closed campaigns, outside dealers and bad numbers are refused', async () => {
  for (const campaignCode of ['PAUSED', 'OVER', 'SOON', 'NONE']) assert.equal((await sendOtp(freshMobile(), { campaignCode })).status, 404, campaignCode);
  assert.equal((await sendOtp(freshMobile(), { dealerCode: 'D-OUT' })).status, 404);
  assert.ok((await sendOtp('12345')).error.fields?.mobile);
});

test('customer: if the gateway fails, they can try again at once', async () => {
  const mobile = freshMobile();
  smsFails = true;
  const failed = await sendOtp(mobile);
  smsFails = false;
  assert.equal(failed.status, 503);
  assert.ok(!JSON.stringify(failed.error).includes(mobile.slice(3)));
  assert.equal((await sendOtp(mobile)).status, 200);
});

test('customer: a code that was certainly not sent does not cost one of the five; one that may have been sent does', async () => {
  const limit = config.OTP_HOURLY_PER_MOBILE;
  const failing = async (mobile: string, error: Error) => { smsFails = true; failure = error; try { return (await sendOtp(mobile)).status; } finally { smsFails = false; failure = null; } };
  const hits = async (mobile: string) => (await db.rateLimitBucket.findFirst({ where: { bucketKey: `otp-send:${crypto.lookupHash('mobile', mobile)}` } }))?.hits;
  const lucky = freshMobile();
  await getCode(lucky); await allowResend(lucky);
  for (let i = 0; i < limit + 3; i++) assert.equal(await failing(lucky, new SmsRefused('http 200, code 7001', false, true)), 503);
  assert.equal(await failing(lucky, Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })), 503);
  assert.equal(await hits(lucky), 1);
  // Codes that do go out are still limited, however many failed in between.
  for (let i = 1; i < limit; i++) { await getCode(lucky); await allowResend(lucky); await failing(lucky, new SmsRefused('x', false, true)); }
  assert.equal((await sendOtp(lucky)).status, 429);
  const doubtful = freshMobile();
  for (let i = 0; i < limit; i++) assert.equal(await failing(doubtful, i % 2 ? new SmsRefused('http 504') : new DOMException('late', 'TimeoutError')), 503);
  assert.equal(await hits(doubtful), limit);
  assert.equal((await sendOtp(doubtful)).status, 429);
});

test('customer: old codes and ended sessions are deleted after the chosen number of days, newer ones stay', async () => {
  const old = freshMobile(), recent = freshMobile();
  for (const mobile of [old, recent]) { const { id, code } = await getCode(mobile); assert.equal((await verify(id, code)).status, 200); }
  const of = (mobile: string) => ({ mobileLookupHash: crypto.lookupHash('mobile', mobile) });
  const ago = (days: number) => ({ expiresAt: new Date(Date.now() - days * 86_400_000) });
  for (const [mobile, days] of [[old, 7.1], [recent, 6.9]] as const) { await db.otpVerification.updateMany({ where: of(mobile), data: ago(days) }); await db.customerSession.updateMany({ where: of(mobile), data: ago(days) }); }
  const count = async (mobile: string) => [await db.otpVerification.count({ where: of(mobile) }), await db.smsDeliveryLog.count({ where: { otpVerification: of(mobile) } }), await db.customerSession.count({ where: of(mobile) })];
  const logs = await db.smsDeliveryLog.count();
  const service = apps[0]!.get(CustomerAuthService, { strict: false });
  // Two at once, as with two copies of the app.
  await Promise.all([service.forgetOld(), service.forgetOld()]);
  assert.deepEqual([await count(old), await count(recent)], [[0, 0, 0], [1, 1, 1]]);
  assert.equal(await db.smsDeliveryLog.count(), logs - 1);
  assert.equal(await service.forgetOld(), 0);
});

test('customer: codes that were given back still count for the connection', async () => {
  const url = await start({ OTP_HOURLY_PER_IP: 3, MOBILE_HASH_KEY: Buffer.alloc(32, 9) });
  const mobile = freshMobile();
  const go = () => call('POST', '/auth/otp/send', { url, body: { campaignCode: 'LIVE', dealerCode: 'D-A', mobile } });
  smsFails = true; failure = new SmsRefused('x', false, true);
  try { assert.deepEqual([(await go()).status, (await go()).status, (await go()).status, (await go()).status], [503, 503, 503, 429]); } finally { smsFails = false; failure = null; }
});

// ---------- Admin sign-in ----------

const refusedSignIn = async (token: string, status = 401) => {
  const res = await call('POST', '/admin/auth/firebase/verify', { body: { idToken: token } });
  assert.equal(res.status, status);
  assert.equal(res.cookie, '');
};

test('admin: sign in, read profile, sign out', async () => {
  const user = await addUser(['SUPER_ADMIN']);
  const cookie = await signIn(user.mobile);
  const me = await call('GET', '/admin/auth/me', { cookie });
  assert.deepEqual([me.data.id, me.data.dealers], [user.id, 'ALL']);
  assert.ok(me.data.permissions.includes('users.manage'));
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.equal((await call('POST', '/admin/auth/logout', { cookie })).status, 200);
  assert.equal((await call('GET', '/admin/auth/me', { cookie })).status, 401);
  assert.deepEqual((await db.auditLog.findMany({ where: { entityId: user.id }, orderBy: { createdAt: 'asc' } })).map(a => a.action), ['auth.sign_in', 'auth.sign_out']);
});

test('admin: forged, altered or unsuitable tokens are refused', async () => {
  const { mobile } = await addUser(['SUPER_ADMIN']);
  await refusedSignIn(await idToken(mobile, { key: stranger }));
  await refusedSignIn(await idToken(mobile, { audience: 'other-project' }));
  await refusedSignIn(await idToken(mobile, { issuer: 'https://evil.example' }));
  await refusedSignIn(await idToken(mobile, { expires: now() - 120 }));
  await refusedSignIn(await idToken(mobile, { claims: { auth_time: now() - 3600 } }));
  await refusedSignIn(await idToken(mobile, { claims: { firebase: { sign_in_provider: 'password' } } }));
  await refusedSignIn(await idToken(mobile, { claims: { phone_number: undefined } }));
  await refusedSignIn('not-a-token-but-long-enough');
  const unsigned = new UnsecuredJWT({ phone_number: mobile, auth_time: now(), firebase: { sign_in_provider: 'phone' } })
    .setSubject('u').setIssuer(`https://securetoken.google.com/${PROJECT}`).setAudience(PROJECT).setIssuedAt().setExpirationTime('1h').encode();
  await refusedSignIn(unsigned);
});

test('admin: unknown, inactive and role-less numbers are refused', async () => {
  await refusedSignIn(await idToken(freshMobile()), 403);
  await refusedSignIn(await idToken((await addUser(['SUPER_ADMIN'], [], 'INACTIVE')).mobile), 403);
  await refusedSignIn(await idToken((await addUser([])).mobile), 403);
});

// Codes by SMS and WhatsApp
const askCode = (mobile: string, by = 'sms') => call('POST', '/admin/auth/otp/send', { body: { mobile, by } });
const useCode = (verificationId: string, code: string) => call('POST', '/admin/auth/otp/verify', { body: { verificationId, code } });

test('admin: a code by SMS or WhatsApp signs in once, and is not stored readably', async () => {
  const user = await addUser(['SUPER_ADMIN']);
  for (const [by, box, provider] of [['sms', sent, 'test'], ['whatsapp', chats, 'test-chat']] as const) {
    const id = (await askCode(user.mobile, by)).data.verificationId;
    const message = box.at(-1)!;
    assert.equal(message.mobile, user.mobile);
    assert.ok(!JSON.stringify(await db.adminCode.findUnique({ where: { id } })).includes(`"${message.code}"`));
    const results = await Promise.all(Array.from({ length: 4 }, () => useCode(id, message.code)));
    assert.equal(results.filter(r => r.status === 200).length, 1);
    const { cookie } = results.find(r => r.status === 200)!;
    assert.equal((await call('GET', '/admin/auth/me', { cookie })).data.id, user.id);
    const entry = await db.auditLog.findFirstOrThrow({ where: { entityId: user.id, action: 'auth.sign_in' }, orderBy: { createdAt: 'desc' } });
    assert.deepEqual(entry.after, { by: provider });
  }
});

test('admin: numbers without access get no message and the same replies', async () => {
  // The wait between two codes is counted in fixed blocks of time. Start in a block with enough time left for the whole test.
  const block = config.OTP_RESEND_SECONDS * 1000, left = block - Date.now() % block;
  if (left < 15_000) await new Promise(resolve => setTimeout(resolve, left + 100));
  const real = await askCode((await addUser(['SUPER_ADMIN'])).mobile);
  const before = sent.length;
  for (const mobile of [freshMobile(), (await addUser(['SUPER_ADMIN'], [], 'INACTIVE')).mobile, (await addUser([])).mobile]) {
    const reply = await askCode(mobile);
    assert.deepEqual([reply.status, Object.keys(reply.data)], [real.status, Object.keys(real.data)]);
    assert.equal((await askCode(mobile)).status, 429, 'waiting is the same for everyone');
    const [a, b] = [await useCode(reply.data.verificationId, '123456'), await useCode(real.data.verificationId, wrong(sent[before - 1]!.code))];
    assert.deepEqual([a.status, a.error], [b.status, b.error]);
  }
  assert.equal(sent.length, before);
});

test('admin: wrong guesses lock a code, a new code ends the old one, and an old one expires', async () => {
  const { mobile } = await addUser(['SUPER_ADMIN']);
  const get = async (by: string) => ({ id: (await askCode(mobile, by)).data.verificationId as string, code: (by === 'sms' ? sent : chats).at(-1)!.code });
  const first = await get('sms'), second = await get('whatsapp');
  assert.equal((await useCode(first.id, first.code)).status, 422);
  await Promise.all(Array.from({ length: 12 }, () => useCode(second.id, wrong(second.code))));
  assert.equal((await db.adminCode.findUniqueOrThrow({ where: { id: second.id } })).attempts, config.OTP_MAX_ATTEMPTS);
  assert.equal((await useCode(second.id, second.code)).status, 422);
  await db.rateLimitBucket.deleteMany({ where: { bucketKey: { startsWith: 'admin-' } } });
  const third = await get('sms');
  await db.adminCode.update({ where: { id: third.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await useCode(third.id, third.code)).status, 422);
});

test('admin: customer codes and admin codes do not work for each other', async () => {
  const { mobile } = await addUser(['SUPER_ADMIN']);
  const customer = await getCode(mobile);
  assert.equal((await useCode(customer.id, customer.code)).status, 422);
  const id = (await askCode(mobile)).data.verificationId;
  assert.equal((await verify(id, sent.at(-1)!.code)).status, 400);
});

test('admin: someone switched off between code and sign-in stays out', async () => {
  const user = await addUser(['SUPER_ADMIN']);
  const id = (await askCode(user.mobile)).data.verificationId;
  await db.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
  assert.equal((await useCode(id, sent.at(-1)!.code)).status, 403);
});

test('admin: a gateway failure is reported without details, and ways that are not set up are refused', async t => {
  const { mobile } = await addUser(['SUPER_ADMIN']);
  smsFails = true;
  t.after(() => { smsFails = false; });
  const failed = await askCode(mobile);
  assert.equal(failed.status, 503);
  assert.ok(!JSON.stringify(failed.error).includes(mobile.slice(3)));
  assert.equal((await db.adminCode.findFirstOrThrow({ where: { user: { mobileLast4: mobile.slice(-4) } } })).delivery, 'FAILED');
  assert.deepEqual((await call('GET', '/admin/auth/ways')).data, { sms: true, whatsapp: true, google: true, phone: true, firebase: null });
});

test('admin: Google signs in the user with that address, and only a proven address counts', async () => {
  const user = await addUser(['SUPER_ADMIN']);
  await db.user.update({ where: { id: user.id }, data: { email: 'Jose@Example.com' } });
  const google = (email: string, claims = {}) => idToken('', { uid: 'g', claims: { phone_number: undefined, email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...claims } });
  const res = await call('POST', '/admin/auth/firebase/verify', { body: { idToken: await google('jose@example.com') } });
  assert.equal((await call('GET', '/admin/auth/me', { cookie: res.cookie })).data.id, user.id);
  await refusedSignIn(await google('stranger@example.com'), 403);
  await refusedSignIn(await google('josé@example.com'), 403);
  await refusedSignIn(await google('jose@example.com', { email_verified: false }));
  await refusedSignIn(await google('jose@example.com', { firebase: { sign_in_provider: 'password' } }));
  await refusedSignIn(await google('jose@example.com', { phone_number: user.mobile, firebase: { sign_in_provider: 'password' } }));
});

test('admin: too many sign-in attempts from one address are refused', async () => {
  const statuses = await Promise.all(Array.from({ length: 33 }, () => call('POST', '/admin/auth/firebase/verify', { body: { idToken: 'not-a-token-but-long-enough' } }).then(r => r.status)));
  assert.equal(statuses.filter(s => s === 429).length, 3);
});

test('admin: idle, expired and made-up sessions are refused', async () => {
  const user = await addUser(['SUPER_ADMIN']);
  const ended = async (data: object) => {
    const cookie = await signIn(user.mobile);
    await db.adminSession.updateMany({ where: { userId: user.id }, data });
    assert.equal((await call('GET', '/admin/auth/me', { cookie })).status, 401);
  };
  await ended({ lastSeenAt: new Date(Date.now() - 3 * 3_600_000) });
  await ended({ expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await call('GET', '/admin/auth/me', { cookie: 'bigday_admin=made-up' })).status, 401);
});

test('admin: a customer session is not an admin session', async () => {
  const { id, code } = await getCode(freshMobile());
  const token = (await verify(id, code)).cookie.split('=')[1];
  assert.equal((await call('GET', '/admin/auth/me', { cookie: `bigday_admin=${token}` })).status, 401);
});

// ---------- Access ----------

test('a route that does not say who may use it is closed to everyone', async () => {
  assert.equal((await call('GET', '/undeclared')).status, 403);
  assert.equal((await call('GET', '/undeclared', { cookie: await adminAs(['SUPER_ADMIN']) })).status, 403);
});

test('changes from another website are blocked', async () => {
  const cookie = await adminAs(['SUPER_ADMIN']);
  for (const origin of ['https://evil.example', null]) assert.equal((await call('POST', '/admin/auth/logout', { cookie, origin })).status, 403);
  assert.equal((await call('GET', '/admin/auth/me', { cookie })).status, 200);
});

test('dealer isolation: coordinators see only their own dealers', async () => {
  const seen = async (cookie: string) => (await call('GET', '/admin/dealers', { cookie })).data.items.map((d: { code: string }) => d.code);
  const one = await adminAs(['DEALER_COORDINATOR'], ['D-A']);
  const central = await adminAs(['CENTRAL_COORDINATOR'], ['D-A', 'D-B']);
  const none = await adminAs(['DEALER_COORDINATOR']);
  assert.deepEqual(await seen(one), ['D-A']);
  assert.deepEqual(await seen(central), ['D-A', 'D-B']);
  assert.deepEqual(await seen(none), []);
  assert.deepEqual(await seen(await adminAs(['SUPER_ADMIN'])), ['D-A', 'D-B', 'D-OUT']);
  assert.equal((await call('GET', `/admin/dealers/${dealer['D-A']}`, { cookie: one })).status, 200);
  assert.equal((await call('GET', `/admin/dealers/${dealer['D-B']}`, { cookie: one })).status, 404);
  assert.deepEqual((await call('GET', '/admin/dealers?search=D-B', { cookie: one })).data.total, 0);
});

test('only Super Admins can reach user management', async () => {
  for (const [role, dealers] of [['DEALER_COORDINATOR', ['D-A']], ['CENTRAL_COORDINATOR', ['D-A']], ['BRANDING_ADMIN', []]] as [RoleCode, string[]][]) {
    const cookie = await adminAs([role], dealers);
    assert.equal((await call('GET', '/admin/users', { cookie })).status, 403, role);
    assert.equal((await call('POST', '/admin/users', { cookie, body: {} })).status, 403, role);
  }
  assert.equal((await call('GET', '/admin/users')).status, 401);
  // Branding Admins manage dealers (D13), but not stock.
  const brand = await adminAs(['BRANDING_ADMIN']);
  assert.equal((await call('GET', '/admin/dealers', { cookie: brand })).status, 200);
  assert.equal((await call('GET', '/admin/inventory', { cookie: brand })).status, 403);
});

// ---------- Users ----------

test('users: create, find, change dealer; changes apply at once and are audited', async () => {
  const cookie = await adminAs(['SUPER_ADMIN']);
  const mobile = freshMobile();
  const input = { name: 'Asha Kumar', email: '', mobile, roles: ['DEALER_COORDINATOR'], dealerIds: [dealer['D-A']] };
  const created = await call('POST', '/admin/users', { cookie, body: input });
  assert.equal(created.status, 201);
  assert.equal(created.data.mobile, mobile.slice(-10));
  assert.equal((await call('GET', `/admin/users?search=${mobile.slice(3)}`, { cookie })).data.items[0].id, created.data.id);
  const theirs = await signIn(mobile);
  const { mobile: _, ...rest } = input;
  assert.equal((await call('PUT', `/admin/users/${created.data.id}`, { cookie, body: { ...rest, dealerIds: [dealer['D-B']] } })).status, 200);
  assert.equal((await call('GET', `/admin/dealers/${dealer['D-A']}`, { cookie: theirs })).status, 404);
  assert.equal((await call('GET', `/admin/dealers/${dealer['D-B']}`, { cookie: theirs })).status, 200);
  const log = await db.auditLog.findFirstOrThrow({ where: { entityId: created.data.id, action: 'user.update' } });
  assert.deepEqual([(log.before as any).dealers, (log.after as any).dealers], [['D-A'], ['D-B']]);
  assert.ok(!JSON.stringify(log).includes(mobile.slice(3)));
});

test('users from a file: dealers by code, never Super Admins, and existing people only on request', async () => {
  const boss = await addUser(['SUPER_ADMIN']), number = boss.mobile.slice(3), cookie = await signIn(boss.mobile);
  const send = async (items: object[], extra: object = {}) => { const r = await call('POST', '/admin/users/import', { cookie, body: { items, ...extra } }); assert.equal(r.status, 200, JSON.stringify(r.error)); return r.data as { result: string; message: string | null }[]; };
  const [a, b] = [freshMobile().slice(3), freshMobile().slice(3)], email = `${a}@example.com`;
  const items = [
    { name: 'Ravi', mobile: a, email, roles: ['DEALER_COORDINATOR'], dealerCodes: ['d-a'] },
    { name: 'Uma', mobile: b, roles: ['CENTRAL_COORDINATOR'], dealerCodes: ['D-A', 'D-B'] },
    { name: 'No dealer', mobile: freshMobile(), roles: ['DEALER_COORDINATOR'] }, { name: 'Wrong', mobile: freshMobile(), roles: ['BRANDING_ADMIN'], dealerCodes: ['NOPE'] },
    { name: 'Boss', mobile: freshMobile(), roles: ['SUPER_ADMIN'] },
  ];
  for (const check of [true, false]) {
    const r = await send(items, { check });
    assert.deepEqual(r.map(x => x.result), ['NEW', 'NEW', 'ERROR', 'ERROR', 'ERROR']);
    assert.match(r[2]!.message!, /^Dealers: /); assert.match(r[3]!.message!, /NOPE/); assert.match(r[4]!.message!, /Super Admins/);
  }
  assert.deepEqual((await send(items.slice(0, 2))).map(x => x.result), ['KEPT', 'KEPT']);
  assert.deepEqual((await send(items.slice(0, 2), { update: true })).map(x => x.result), ['SAME', 'SAME']);
  const changes = [{ mobile: a, roles: ['BRANDING_ADMIN'] }, { mobile: b, dealerCodes: ['D-B'] }, { mobile: number, name: 'Taken over', roles: ['BRANDING_ADMIN'] }, { name: 'Same mail', mobile: freshMobile(), email: email.toUpperCase(), roles: ['BRANDING_ADMIN'] }];
  const r = await send(changes, { update: true });
  assert.deepEqual(r.map(x => x.result), ['CHANGED', 'CHANGED', 'ERROR', 'ERROR']);
  assert.match(r[3]!.message!, /^Email: another user/);
  const find = async (m: string) => (await call('GET', `/admin/users?search=${m}`, { cookie })).data.items[0];
  const [ravi, uma] = [await find(a), await find(b)];
  assert.deepEqual([ravi.name, ravi.email, ravi.roles, ravi.dealers], ['Ravi', email, ['BRANDING_ADMIN'], []]);
  assert.deepEqual([uma.roles, uma.dealers.map((d: any) => d.code)], [['CENTRAL_COORDINATOR'], ['D-B']]);
});

test('users: deactivating, changing the number or revoking ends their sessions', async () => {
  const cookie = await adminAs(['SUPER_ADMIN']);
  const user = await addUser(['BRANDING_ADMIN']);
  const body = { name: 'Brand', roles: ['BRANDING_ADMIN'] };
  const alive = async (c: string) => (await call('GET', '/admin/auth/me', { cookie: c })).status === 200;
  let theirs = await signIn(user.mobile);
  assert.equal((await call('POST', `/admin/users/${user.id}/revoke-sessions`, { cookie })).data.revoked, 1);
  assert.equal(await alive(theirs), false);
  theirs = await signIn(user.mobile);
  const mobile = freshMobile();
  await call('PUT', `/admin/users/${user.id}`, { cookie, body: { ...body, mobile } });
  assert.equal(await alive(theirs), false);
  await refusedSignIn(await idToken(user.mobile), 403);
  theirs = await signIn(mobile);
  await call('PUT', `/admin/users/${user.id}`, { cookie, body: { ...body, status: 'INACTIVE' } });
  assert.equal(await alive(theirs), false);
  await refusedSignIn(await idToken(mobile), 403);
});

test('users: bad input and duplicates give field messages', async () => {
  const cookie = await adminAs(['SUPER_ADMIN']);
  const mobile = freshMobile();
  const make = (change: object) => call('POST', '/admin/users', { cookie, body: { name: 'Test User', mobile: freshMobile(), roles: ['BRANDING_ADMIN'], ...change } });
  assert.ok((await make({ roles: [] })).error.fields?.roles);
  assert.ok((await make({ roles: ['DEALER_COORDINATOR'], dealerIds: [dealer['D-A'], dealer['D-B']] })).error.fields?.dealerIds);
  assert.ok((await make({ roles: ['CENTRAL_COORDINATOR'] })).error.fields?.dealerIds);
  assert.ok((await make({ dealerIds: [dealer['D-A']] })).error.fields?.dealerIds);
  assert.ok((await make({ roles: ['CENTRAL_COORDINATOR'], dealerIds: ['00000000-0000-4000-8000-000000000000'] })).error.fields?.dealerIds);
  assert.equal((await make({ mobile, email: 'a@example.com' })).status, 201);
  assert.ok((await make({ mobile })).error.fields?.mobile);
  assert.ok((await make({ email: 'a@example.com' })).error.fields?.email);
});

test('users: a Super Admin cannot lock themselves out, and two cannot remove each other', async () => {
  await db.user.updateMany({ data: { status: 'INACTIVE' } });
  const [a, b] = [await addUser(['SUPER_ADMIN']), await addUser(['SUPER_ADMIN'])];
  const [ca, cb] = [await signIn(a.mobile), await signIn(b.mobile)];
  const off = { name: 'Gone', roles: ['SUPER_ADMIN'], status: 'INACTIVE' };
  assert.equal((await call('PUT', `/admin/users/${a.id}`, { cookie: ca, body: off })).status, 409);
  await Promise.all([call('PUT', `/admin/users/${b.id}`, { cookie: ca, body: off }), call('PUT', `/admin/users/${a.id}`, { cookie: cb, body: off })]);
  assert.equal(await db.user.count({ where: { status: 'ACTIVE' } }), 1);
});

test('settings: the emulator and test SMS cannot be used in production', () => {
  const env = { ...process.env, NODE_ENV: 'production', WEB_ORIGIN: 'https://x.example', FIREBASE_PROJECT_ID: 'demo-bigday', FIREBASE_AUTH_EMULATOR: 'false', SMS_PROVIDER: 'none' };
  assert.doesNotThrow(() => loadConfig(env));
  assert.throws(() => loadConfig({ ...env, FIREBASE_AUTH_EMULATOR: 'true' }), /FIREBASE_AUTH_EMULATOR/);
  assert.throws(() => loadConfig({ ...env, SMS_PROVIDER: 'file' }), /SMS_PROVIDER/);
  assert.throws(() => loadConfig({ ...env, NODE_ENV: 'development', FIREBASE_AUTH_EMULATOR: 'true', FIREBASE_PROJECT_ID: 'real-project' }), /FIREBASE_AUTH_EMULATOR/);
});
