// Sending leads, against a local stand-in for Salesforce that behaves like its REST API.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import type { SalesforceSettings } from '@bigday/shared-types';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { hashToken, newToken } from './common/web.js';
import { SalesforceSync, waitAfter } from './salesforce/sync.service.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, sync: SalesforceSync, server: Server, boss: string, dealerA: string, dealerB: string, campaignId: string;
const SECRET = 'test-secret-value';
type Fake = { status: number; body: unknown } | 'hang-up' | 'save-then-hang-up';
/** The stand-in's state. */
const sf = { leads: new Map<string, Record<string, string>>(), tokens: 0, valid: new Set<string>(), requests: 0, answer: undefined as ((ref: string) => Fake | undefined) | undefined, signIn: true, during: undefined as (() => Promise<void>) | undefined };
const text = (name: string, more: object = {}) => ({ name, type: 'string', length: 80, createable: true, updateable: true, nillable: true, defaultedOnCreate: false, externalId: false, unique: false, restrictedPicklist: false, picklistValues: [], ...more });
const FIELDS = [
  text('Id', { type: 'id', createable: false, updateable: false, nillable: false, defaultedOnCreate: true }), text('LastName', { nillable: false }), text('Company', { length: 255, nillable: false }), text('MobilePhone', { type: 'phone', length: 40 }),
  text('City', { length: 10 }), text('LeadSource', { type: 'picklist', length: 255, restrictedPicklist: true, picklistValues: [{ value: 'Customer Event', active: true }, { value: 'Old', active: false }] }),
  text('Lead_Date__c', { type: 'date', length: 0 }), text('Remarks__c', { type: 'textarea', length: 32768 }), text('Test_Ref__c', { externalId: true, unique: true, length: 20 }), text('Plain__c'), text('Formula__c', { createable: false, updateable: false }),
];

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', d => { raw += d; }).on('end', async () => {
      const reply = (status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body)); };
      sf.requests++;
      if (req.url === '/services/oauth2/token') {
        const form = new URLSearchParams(raw);
        if (!sf.signIn || form.get('grant_type') !== 'client_credentials' || form.get('client_secret') !== SECRET) return reply(400, { error: 'invalid_client', error_description: `bad ${form.get('client_secret')}` });
        // A new sign-in does not end the earlier ones.
        const token = `token-${++sf.tokens}`;
        sf.valid.add(`Bearer ${token}`);
        return reply(200, { access_token: token, instance_url: 'https://elsewhere.example' });
      }
      if (!sf.valid.has(req.headers.authorization ?? '')) return reply(401, [{ errorCode: 'INVALID_SESSION_ID', message: 'Session expired or invalid' }]);
      if (req.url === '/services/data/v68.0/sobjects/Lead/describe') return reply(200, { fields: FIELDS });
      const ref = /^\/services\/data\/v68\.0\/sobjects\/Lead\/Test_Ref__c\/(BD-\w+)$/.exec(req.url ?? '')?.[1];
      if (req.method !== 'PATCH' || !ref) return reply(404, [{ errorCode: 'NOT_FOUND', message: 'Not here' }]);
      const answer = sf.answer?.(ref);
      if (answer === 'hang-up') return void res.destroy();
      if (answer && answer !== 'save-then-hang-up') return reply(answer.status, answer.body);
      const known = sf.leads.has(ref);
      sf.leads.set(ref, JSON.parse(raw));
      if (answer) return void res.destroy();
      await sf.during?.();
      reply(known ? 200 : 201, { id: `00Q${ref.slice(3)}AAAAAAA`, success: true, errors: [], created: !known });
    });
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  t = await startTestApi('bigday_salesforce_test', undefined, { SALESFORCE_LOGIN_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, SALESFORCE_CLIENT_ID: 'test-client', SALESFORCE_CLIENT_SECRET: SECRET });
  ({ db } = t);
  sync = t.app.get(SalesforceSync, { strict: false });
  boss = await t.sessionFor('SUPER_ADMIN');
  [dealerA, dealerB] = await Promise.all(['A', 'B'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string];
  const campaign = await db.campaign.create({ data: {
    code: 'BIG', name: 'Big Day', status: 'ACTIVE', startsAt: new Date(Date.now() - 864e5), endsAt: new Date(Date.now() + 864e5), termsAndConditions: 'Terms', dealers: { create: [{ dealerId: dealerA }, { dealerId: dealerB }] },
    registrationConfig: [{ key: 'city', label: 'City', type: 'text', required: false, options: [] }, { key: 'need', label: 'What do you need?', type: 'text', required: false, options: [] }],
  } });
  campaignId = campaign.id;
  const gift = await db.giftMaster.create({ data: { code: 'CAP', name: 'Cap' } });
  for (const dealerId of [dealerA, dealerB]) {
    await db.campaignGift.create({ data: { campaignId, dealerId, giftId: gift.id, displayOrder: 0 } });
    await t.stockUp(boss, { campaignId, dealerId, giftId: gift.id, quantity: 100 });
  }
});
after(async () => { await t?.stop(); server?.close(); });
beforeEach(async () => {
  Object.assign(sf, { answer: undefined, signIn: true, during: undefined, requests: 0 });
  sf.leads.clear();
  await db.salesforceSyncLog.deleteMany(); await db.salesforceSyncOutbox.deleteMany();
  await ok(save(SETTINGS));
});

const SETTINGS: SalesforceSettings = { enabled: true, externalIdField: 'Test_Ref__c', maxAttempts: 3, fields: [
  { field: 'LastName', source: 'name', value: null }, { field: 'Company', source: 'fixed', value: 'Individual' }, { field: 'MobilePhone', source: 'mobile', value: null }, { field: 'City', source: 'city', value: null },
  { field: 'LeadSource', source: 'fixed', value: 'Customer Event' }, { field: 'Lead_Date__c', source: 'registeredOn', value: null }, { field: 'Remarks__c', source: 'summary', value: null },
] };
const save = (body: object, cookie = boss) => t.call('PUT', '/admin/salesforce/settings', cookie, body);
const run = (leads = 100) => sync.run({ leads, seconds: 30 });
let n = 0;
async function customer(name = 'Visitor', extra: object = {}, dealerId = dealerA) {
  const mobile = `+917${String(++n).padStart(9, '0')}`, token = newToken(), cookie = `bigday_customer=${token}`;
  await db.customerSession.create({ data: { tokenHash: hashToken(token), campaignId, dealerId, mobileLookupHash: t.crypto.lookupHash('mobile', mobile), mobileEncrypted: t.crypto.encrypt(mobile), expiresAt: new Date(Date.now() + 6e5) } });
  await ok(t.call('POST', '/play/register', cookie, { name, consent: true, ...extra }));
  const { id: outboxId, lead: { participation: { reference } } } = await db.salesforceSyncOutbox.findFirstOrThrow({ where: { lead: { participation: { customer: { mobileLookupHash: t.crypto.lookupHash('mobile', mobile) } } } }, include: { lead: { include: { participation: true } } } });
  return { mobile, reference, outboxId, spin: () => ok(t.call('POST', '/play/spin', cookie)) };
}
const box = (id: string) => db.salesforceSyncOutbox.findUniqueOrThrow({ where: { id }, include: { logs: { orderBy: { createdAt: 'asc' } } } });
const due = () => db.salesforceSyncOutbox.updateMany({ where: { status: { in: ['PENDING', 'RETRY_SCHEDULED'] } }, data: { nextAttemptAt: new Date(0) } });

test('a customer who spins is sent with the gift, and the Lead ID is kept', async () => {
  const c = await customer('Asha R', { city: 'Tiruchirappalli', need: '2 tonnes' });
  assert.equal((await run()).sent, 0, 'nothing is sent while the customer may still be spinning');
  await c.spin();
  assert.equal((await run()).sent, 1);
  const lead = sf.leads.get(c.reference)!;
  assert.equal(lead.LastName, 'Asha R');
  assert.equal(lead.Company, 'Individual');
  assert.equal(lead.MobilePhone, c.mobile.slice(3));
  assert.equal(lead.City, 'Tiruchirap', 'cut to the length of the field');
  assert.match(lead.Lead_Date__c!, /^\d{4}-\d\d-\d\d$/);
  for (const line of ['Campaign: Big Day (BIG)', 'Dealer: Dealer A (D-A)', `Reference: ${c.reference}`, 'Gift won: Cap', 'What do you need?: 2 tonnes']) assert.ok(lead.Remarks__c!.includes(line), line);
  const row = await box(c.outboxId);
  assert.deepEqual([row.status, row.lockedBy, row.logs.map(l => l.status)], ['SUCCESS', null, ['SUCCESS']]);
  assert.match(row.salesforceLeadId!, /^00Q/);
  assert.equal((await run()).sent, 0, 'sent once only');
});

test('a customer who never spins is still sent, and a later spin updates the same lead', async () => {
  const c = await customer();
  await due();
  await run();
  assert.ok(sf.leads.get(c.reference)!.Remarks__c!.includes('Has not spun'));
  await c.spin();
  assert.equal((await run()).sent, 1);
  assert.ok(sf.leads.get(c.reference)!.Remarks__c!.includes('Gift won: Cap'));
  assert.equal(sf.leads.size, 1);
});

test('a spin while the lead is on its way is not lost', async () => {
  const c = await customer();
  await due();
  sf.during = async () => { sf.during = undefined; await c.spin(); };
  assert.equal((await run()).sent, 2);
  assert.ok(sf.leads.get(c.reference)!.Remarks__c!.includes('Gift won: Cap'));
  assert.equal((await box(c.outboxId)).status, 'SUCCESS');
});

test('customers are not affected when Salesforce is down', async () => {
  sf.answer = () => ({ status: 503, body: [{ errorCode: 'SERVER_UNAVAILABLE', message: 'Down' }] });
  sf.signIn = false;
  const c = await customer();
  assert.equal((await c.spin()).result.gift, 'Cap');
  assert.equal(sf.requests > 2, false, 'nothing is sent during the customer\'s visit');
  assert.equal((await box(c.outboxId)).status, 'PENDING');
});

test('a refused sign-in stops the run without using up attempts, and never shows the secret', async () => {
  const c = await customer(); await due();
  sf.signIn = false;
  const result = await run();
  assert.match(result.error!, /SIGN_IN_FAILED/);
  assert.deepEqual([(await box(c.outboxId)).status, (await box(c.outboxId)).attempts], ['PENDING', 0]);
  const overview = await ok(t.call('GET', '/admin/salesforce', boss));
  assert.match(overview.lastRun.error, /SIGN_IN_FAILED/);
  assert.ok(!JSON.stringify([overview, result]).includes(SECRET) && !JSON.stringify(overview).includes('test-client'));
});

test('an outage is tried again later with growing waits, then marked failed', async () => {
  const first = await customer(), second = await customer(); await due();
  sf.answer = () => ({ status: 503, body: null });
  const result = await run();
  assert.deepEqual([result.later, result.failed], [1, 0], 'the run stops, so the other leads keep their attempts');
  const rows = await Promise.all([box(first.outboxId), box(second.outboxId)]);
  assert.deepEqual(rows.map(r => r.status).sort(), ['PENDING', 'RETRY_SCHEDULED']);
  const tried = rows.find(r => r.status === 'RETRY_SCHEDULED')!;
  assert.ok(Math.abs(tried.nextAttemptAt.getTime() - Date.now() - 5 * 60_000) < 20_000);
  assert.deepEqual([1, 2, 3, 20].map(a => waitAfter(a) / 60_000), [5, 10, 20, 720]);
  await db.salesforceSyncOutbox.updateMany({ where: { id: { not: tried.id } }, data: { nextAttemptAt: new Date(Date.now() + 1e8) } });
  for (let i = 0; i < 2; i++) { await db.salesforceSyncOutbox.update({ where: { id: tried.id }, data: { nextAttemptAt: new Date(0) } }); await run(); }
  const end = await box(tried.id);
  assert.deepEqual([end.status, end.attempts, end.logs.length], ['FAILED', 3, 3]);
  sf.answer = undefined;
  assert.equal((await run()).sent, 0, 'a failed lead waits for a person');
  await ok(t.call('POST', `/admin/salesforce/leads/${tried.id}/retry`, boss));
  assert.equal((await run()).sent, 1);
  assert.equal(await db.auditLog.count({ where: { action: 'salesforce.retry', entityId: tried.id } }), 1);
});

test('a lost reply does not make a second lead', async () => {
  const c = await customer(); await due();
  sf.answer = () => 'save-then-hang-up';
  assert.equal((await run()).later, 1);
  assert.equal(sf.leads.size, 1);
  sf.answer = undefined; await due();
  assert.equal((await run()).sent, 1);
  assert.equal(sf.leads.size, 1);
  assert.equal((await box(c.outboxId)).status, 'SUCCESS');
});

test('one refused lead does not hold up the others, and personal details stay out of the messages', async () => {
  const bad = await customer('Secret Person', { city: 'Madurai' }), good = await customer(); await due();
  sf.answer = ref => (ref === bad.reference ? { status: 400, body: [{ errorCode: 'DUPLICATES_DETECTED', message: `Use one of these: Secret Person, Madurai, ${bad.mobile.slice(3)}` }] } : undefined);
  const result = await run();
  assert.deepEqual([result.sent, result.failed, result.error], [1, 1, null]);
  assert.equal((await box(good.outboxId)).status, 'SUCCESS');
  const row = await box(bad.outboxId);
  assert.equal(row.status, 'FAILED');
  assert.match(row.lastError!, /^DUPLICATES_DETECTED/);
  assert.ok(!/Secret|Madurai|\d{6}/.test(JSON.stringify([row.lastError, row.logs.map(l => l.errorMessage)])));
  sf.answer = undefined;
  assert.deepEqual(await ok(t.call('POST', '/admin/salesforce/retry-failed', boss)), { queued: 1 });
  assert.equal((await ok(t.call('POST', '/admin/salesforce/run', boss))).sent, 1);
});

test('a set-up mistake stops the run instead of failing every lead', async () => {
  for (let i = 0; i < 4; i++) await customer();
  await due();
  sf.answer = () => ({ status: 400, body: [{ errorCode: 'INVALID_FIELD', message: 'No such column' }] });
  await run();
  assert.equal(await db.salesforceSyncOutbox.count({ where: { status: 'PENDING' } }), 3);
  assert.equal(await db.salesforceSyncOutbox.count({ where: { status: 'FAILED' } }), 0);
});

test('an expired token is replaced once', async () => {
  await customer(); await customer(); await due();
  let first = true;
  sf.during = async () => { if (first) { first = false; sf.valid.clear(); } };
  assert.deepEqual([(await run()).sent], [2]);
});

test('five runs at once send every lead exactly once', async () => {
  for (let i = 0; i < 12; i++) await customer();
  await due();
  const results = await Promise.all(Array.from({ length: 5 }, () => run()));
  assert.equal(results.reduce((sum, r) => sum + r.sent, 0), 12);
  assert.equal(await db.salesforceSyncLog.count(), 12);
});

test('a lead left behind by a run that was cut off is taken over after ten minutes', async () => {
  const c = await customer();
  const cut = (minutes: number) => db.salesforceSyncOutbox.update({ where: { id: c.outboxId }, data: { status: 'PROCESSING', attempts: 1, lockedBy: 'gone', lockedAt: new Date(Date.now() - minutes * 60_000) } });
  await cut(5);
  assert.equal((await run()).sent, 0);
  await cut(11);
  assert.equal((await run()).sent, 1);
});

test('waiting leads survive a restart: a newly started API sends them', async () => {
  const waiting = [await customer(), await customer()];
  await due();
  const restarted = await createApp(t.config, [], { firebaseKeys: async () => { throw new Error('unused'); } });
  await restarted.init();
  try {
    assert.equal((await restarted.get(SalesforceSync, { strict: false }).run({ leads: 100, seconds: 30 })).sent, 2);
  } finally { await restarted.close(); }
  assert.deepEqual([...sf.leads.keys()].sort(), waiting.map(c => c.reference).sort());
});

test('sending can only be switched on with settings that fit the Lead object', async () => {
  const message = async (change: object) => (await save({ ...SETTINGS, ...change })).error?.message ?? '';
  const add = (field: string, source: string, value: string | null = null) => ({ fields: [...SETTINGS.fields, { field, source, value }] });
  assert.match(await message({ externalIdField: 'Missing__c' }), /Missing__c does not exist/);
  assert.match(await message({ externalIdField: 'Plain__c' }), /External ID and Unique/);
  assert.match(await message(add('Formula__c', 'dealer')), /Formula__c cannot be filled in/);
  assert.match(await message({ fields: SETTINGS.fields.map(f => (f.field === 'LeadSource' ? { ...f, value: 'Old' } : f)) }), /does not offer the choice "Old"/);
  assert.match(await message({ fields: SETTINGS.fields.filter(f => f.field !== 'Company') }), /Company is required/);
  assert.equal((await save({ ...SETTINGS, externalIdField: '' })).error.fields?.externalIdField, 'Needed before sending can be switched on.');
  assert.equal((await save({ ...SETTINGS, ...add('City', 'dealer') })).status, 422);
  assert.equal((await save({ ...SETTINGS, ...add('x/../User', 'dealer') })).status, 422);
  assert.equal((await ok(t.call('GET', '/admin/salesforce', boss))).settings.fields.length, 7, 'nothing was saved');
  assert.deepEqual(await ok(t.call('POST', '/admin/salesforce/check', boss, SETTINGS)), { problems: [] });
  await customer(); await due();
  await ok(save({ ...SETTINGS, enabled: false }));
  assert.match((await run()).error!, /switched off/);
  assert.equal(sf.leads.size, 0);
});

test('coordinators see only their own dealers, and only Super Admins change anything', async () => {
  const a = await customer('At A'), b = await customer('At B', {}, dealerB);
  const central = await t.sessionFor('CENTRAL_COORDINATOR', [dealerA]);
  const list = await ok(t.call('GET', '/admin/salesforce/leads', central));
  assert.deepEqual(list.items.map((l: { customer: string }) => l.customer), ['At A']);
  assert.equal(list.items[0].mobile, a.mobile.slice(3));
  assert.ok(!JSON.stringify(list).includes(b.mobile.slice(3)));
  const find = async (mobile: string) => (await ok(t.call('GET', `/admin/salesforce/leads?search=${mobile.slice(3)}`, central))).total;
  assert.deepEqual([await find(a.mobile), await find(b.mobile)], [1, 0], 'searching a number');
  const overview = await ok(t.call('GET', '/admin/salesforce', central));
  assert.deepEqual([overview.counts.PENDING, overview.settings, overview.connection, overview.lastRun], [1, null, null, null]);
  assert.equal((await t.call('GET', `/admin/salesforce/leads?dealerId=${dealerB}`, central)).status, 404);
  for (const [method, path, body] of [['PUT', 'settings', SETTINGS], ['POST', 'check', SETTINGS], ['POST', 'run'], ['POST', 'retry-failed'], ['POST', `leads/${a.outboxId}/retry`]] as [string, string, object?][])
    assert.equal((await t.call(method, `/admin/salesforce/${path}`, central, body)).status, 403, path);
  for (const role of ['DEALER_COORDINATOR', 'BRANDING_ADMIN'] as const) assert.equal((await t.call('GET', '/admin/salesforce', await t.sessionFor(role, role === 'DEALER_COORDINATOR' ? [dealerA] : []))).status, 403);
});

test('settings: the secret can only go to a Salesforce address', () => {
  const load = (url: string, secret = 'x') => () => loadConfig({ ...process.env, NODE_ENV: 'development', SALESFORCE_LOGIN_URL: url, SALESFORCE_CLIENT_ID: 'x', SALESFORCE_CLIENT_SECRET: secret });
  for (const url of ['https://ars.my.salesforce.com', 'https://ars--uat.sandbox.my.salesforce.com']) assert.doesNotThrow(load(url));
  for (const url of ['http://ars.my.salesforce.com', 'https://evil.example', 'https://my.salesforce.com.evil.example', 'http://127.0.0.1:9']) assert.throws(load(url), /SALESFORCE_LOGIN_URL/);
  assert.throws(load('https://ars.my.salesforce.com', ''), /together/);
});
