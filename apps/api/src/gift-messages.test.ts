// The WhatsApp message after a gift is given, over real HTTP and MySQL. The gateway is a stand-in; no real message is sent.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { GiftMessages } from './collections/gift-messages.service.js';
import { SmsRefused, type GiftThanks } from './customer-auth/sms.js';
import { StockService } from './inventory/stock.service.js';
import { SettingsService } from './settings/settings.service.js';
import { ok, startTestApi, type TestApi } from './testing.js';

const DAY = 86_400_000;
const LINKS = { COMMUNITY_LINK: 'https://chat.whatsapp.com/AbC123', WEBSITE_LINK: 'https://www.example.com/' };
let t: TestApi, db: PrismaClient, messages: GiftMessages, boss: string, own: string, other: string, central: string;
let dealerId: string, campaignId: string, inventoryId: string;
let sent: GiftThanks[] = [], answer: () => Promise<{ providerMessageId?: string }>;
let n = 0;
const settle = () => messages.onApplicationShutdown();
const save = (body: object) => t.call('PUT', '/admin/settings/gift-message', boss, { GIFT_MESSAGE: true, GIFT_MESSAGE_TEMPLATE: 'gift_received_v1', GIFT_MESSAGE_LANGUAGE: 'en', ...LINKS, ...body });

before(async () => {
  t = await startTestApi('bigday_gift_message_test', undefined, { CEOITBOX_API_KEY: 'k-1' }, undefined, { send: m => { sent.push(m); return answer(); } });
  ({ db } = t);
  messages = t.app.get(GiftMessages, { strict: false });
  const dealer = await db.dealer.create({ data: { code: 'A', name: 'Dealer A' } }), far = await db.dealer.create({ data: { code: 'B', name: 'Dealer B' } });
  const gift = await db.giftMaster.create({ data: { code: 'CAP', name: 'Cap' } });
  const campaign = await db.campaign.create({ data: { code: 'C', name: 'Big Day 2027', status: 'ACTIVE', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: { dealerId: dealer.id } } } });
  const key = { campaignId: campaign.id, dealerId: dealer.id, giftId: gift.id };
  await db.campaignGift.create({ data: key });
  inventoryId = (await db.dealerGiftInventory.create({ data: { ...key, allocated: 100, available: 100 } })).id;
  dealerId = dealer.id; campaignId = campaign.id;
  [boss, central, own, other] = await Promise.all([t.sessionFor('SUPER_ADMIN'), t.sessionFor('CENTRAL_COORDINATOR', [dealerId]), t.sessionFor('DEALER_COORDINATOR', [dealerId]), t.sessionFor('DEALER_COORDINATOR', [far.id])]);
});
beforeEach(async () => { sent = []; answer = async () => ({ providerMessageId: 'wamid.1' }); await ok(save({})); });
after(() => t?.stop());

async function win() {
  const mobile = `+919${String(++n).padStart(9, '0')}`, mobileLookupHash = t.crypto.lookupHash('mobile', mobile);
  const customer = await db.customer.create({ data: { name: `Visitor ${n}`, mobileLookupHash, mobileEncrypted: t.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) } });
  const p = await db.participation.create({ data: { reference: `REF-${n}`, consentAt: new Date(), mobileLookupHash, campaignId, dealerId, customerId: customer.id } });
  const stock = t.app.get(StockService, { strict: false });
  const won = await stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'Steel Cap', strategy: 'UNIFORM_ELIGIBLE', reservationDays: null }));
  return { id: won!.issuanceId, mobile, customer };
}
const issue = (id: string, cookie = own) => t.call('POST', `/admin/collections/${id}/issue`, cookie, {});
const again = (id: string, cookie = own) => t.call('POST', `/admin/collections/${id}/message`, cookie);
const row = (issuanceId: string) => db.giftMessage.findUnique({ where: { issuanceId } });
const shown = async (id: string) => { const all = (await ok(t.call('GET', '/admin/collections?pageSize=100', own))).items; const c = all.find((i: { id: string }) => i.id === id); return [c.message, c.maySend]; };
const due = (issuanceId: string) => db.giftMessage.update({ where: { issuanceId }, data: { nextAttemptAt: new Date(0) } });

test('giving a gift sends one message, however often the button is pressed', async () => {
  const w = await win();
  assert.deepEqual(await shown(w.id), [null, false]);
  await Promise.all(Array.from({ length: 6 }, () => ok(issue(w.id))));
  await Promise.all([settle(), messages.run(), messages.run()]); await settle();
  assert.deepEqual(sent, [{ mobile: w.mobile, name: w.customer.name, gift: 'Steel Cap', campaign: 'Big Day 2027' }]);
  const m = await row(w.id);
  assert.deepEqual([m!.status, m!.providerMessageId, m!.attempts], ['SUCCESS', 'wamid.1', 1]);
  assert.deepEqual(await shown(w.id), ['SENT', false]);
  await ok(again(w.id)); await settle();
  assert.equal(sent.length, 1, 'a message that was sent is not sent again');
});

test('the message uses the name given in that campaign, not a later one', async () => {
  const w = await win();
  const { spinResult } = await db.giftIssuance.findUniqueOrThrow({ where: { id: w.id }, include: { spinResult: true } });
  await db.customerLead.create({ data: { participationId: spinResult.participationId, customerName: 'Ravi' } });
  await db.customer.update({ where: { id: w.customer.id }, data: { name: 'Divya' } });
  await ok(issue(w.id)); await settle();
  assert.deepEqual(sent.map(m => m.name), ['Ravi']);
});

test('a cancelled gift gets no message', async () => {
  const w = await win();
  await ok(t.call('POST', `/admin/collections/${w.id}/cancel`, central, { remarks: 'Changed their mind' }));
  await settle();
  assert.equal(await row(w.id), null);
  assert.equal((await again(w.id)).status, 409);
});

test('switched off: the gift is given without a message; it can be sent once it is on', async () => {
  await ok(save({ GIFT_MESSAGE: false }));
  const w = await win();
  await ok(issue(w.id)); await settle();
  assert.deepEqual([await row(w.id), sent.length], [null, 0]);
  assert.deepEqual(await shown(w.id), [null, false]);
  assert.equal((await again(w.id)).status, 409);
  await ok(save({}));
  assert.deepEqual(await shown(w.id), [null, true]);
  assert.equal((await again(w.id, other)).status, 404, 'another dealer');
  await Promise.all([again(w.id), again(w.id), again(w.id)]); await settle();
  assert.equal(sent.length, 1);
  assert.equal(await db.auditLog.count({ where: { action: 'gift.message', entityId: w.id } }), 1);
});

test('WhatsApp is slow or down: the dealer does not wait, and the gift counts as given', async () => {
  let release = () => {};
  answer = () => new Promise(done => { release = () => done({}); });
  const w = await win();
  assert.equal((await ok(issue(w.id))).status, 'ISSUED');
  while (!sent.length) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(await shown(w.id), ['WAITING', false]);
  release(); await settle();
  assert.deepEqual(await shown(w.id), ['SENT', false]);
});

test('a busy gateway is tried again later, up to 6 times; a refusal is not', async () => {
  answer = async () => { throw new SmsRefused('http 429', true); };
  const w = await win();
  await ok(issue(w.id)); await settle();
  assert.equal((await row(w.id))!.status, 'RETRY_SCHEDULED');
  await messages.run();
  assert.equal(sent.length, 1, 'not before its time');
  for (let i = 0; i < 5; i++) { await due(w.id); await messages.run(); }
  assert.deepEqual([(await row(w.id))!.status, sent.length], ['FAILED', 6]);
  answer = async () => { throw new SmsRefused('http 400'); };
  const x = await win();
  await ok(issue(x.id)); await settle();
  assert.deepEqual([(await row(x.id))!.status, (await row(x.id))!.lastError], ['FAILED', 'http 400']);
  assert.deepEqual(await shown(x.id), ['FAILED', true]);
  answer = async () => ({});
  await ok(again(x.id)); await settle();
  assert.deepEqual(await shown(x.id), ['SENT', false]);
});

test('no answer, or a run that was cut off: never repeated by itself, because it may have arrived', async () => {
  answer = async () => { throw Object.assign(new Error('for 919876543210'), { name: 'TimeoutError' }); };
  const w = await win();
  await ok(issue(w.id)); await settle();
  assert.deepEqual(await shown(w.id), ['UNCLEAR', true]);
  assert.equal((await row(w.id))!.lastError, 'no answer');
  const x = await win();
  answer = async () => ({});
  await db.giftIssuance.update({ where: { id: x.id }, data: { status: 'ISSUED', closedAt: new Date(), message: { create: { status: 'PROCESSING', attempts: 1, lockedAt: new Date(Date.now() - 11 * 60_000), lockedBy: 'gone' } } } });
  sent = []; await messages.run();
  assert.deepEqual([await shown(x.id), sent.length], [['UNCLEAR', true], 0]);
  answer = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  const y = await win();
  await ok(issue(y.id)); await settle();
  assert.equal((await row(y.id))!.status, 'RETRY_SCHEDULED', 'a connection that was never made is safe to repeat');
  await db.giftMessage.update({ where: { issuanceId: y.id }, data: { queuedAt: new Date(Date.now() - 3 * DAY) } });
  await messages.run();
  assert.equal((await row(y.id))!.lastError, 'too late');
});

test('deleting a customer also deletes the message', async () => {
  const w = await win();
  await ok(issue(w.id)); await settle();
  await ok(t.call('POST', `/admin/delete/customers/${w.customer.id}`, boss, { confirm: w.customer.name }));
  assert.equal(await row(w.id), null);
});

test('settings: links are public, wrong ones are refused by field, and a test goes to the person themselves', async () => {
  assert.deepEqual(await ok(t.call('GET', '/play/links')), { community: LINKS.COMMUNITY_LINK, website: LINKS.WEBSITE_LINK });
  const bad = await save({ COMMUNITY_LINK: 'https://evil.example/', WEBSITE_LINK: '' });
  assert.equal(bad.status, 422); assert.ok(bad.error.fields!.COMMUNITY_LINK);
  assert.ok((await save({ WEBSITE_LINK: '' })).error.fields!.WEBSITE_LINK);
  await ok(t.call('POST', '/admin/settings/test/gift-message', boss));
  assert.deepEqual([sent.length, sent[0]!.gift, sent[0]!.name], [1, 'Test gift', 'SUPER_ADMIN']);
  assert.ok((await t.app.get(SettingsService, { strict: false }).current()).GIFT_MESSAGE);
});
