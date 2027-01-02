// Stock, ledger, transfers, reservations and collection over real HTTP and MySQL, with many requests at once.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { StockService } from './inventory/stock.service.js';
import { endReservationsRegularly } from './start.js';
import { ok, startTestApi, type Reply, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, stock: StockService;
let boss: string, central: string, dealerUser: string, dealerA: string, dealerB: string, dealerC: string;
const DAY = 86_400_000;
let n = 0;
const many = <T>(count: number, work: (i: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, i) => work(i)));
const statuses = (replies: Reply[], status: number) => replies.filter(r => r.status === status).length;

before(async () => {
  t = await startTestApi('bigday_inventory_test');
  ({ db } = t);
  stock = t.app.get(StockService, { strict: false });
  [dealerA, dealerB, dealerC] = await Promise.all(['A', 'B', 'C'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string, string];
  boss = await t.sessionFor('SUPER_ADMIN'); central = await t.sessionFor('CENTRAL_COORDINATOR', [dealerA, dealerB]); dealerUser = await t.sessionFor('DEALER_COORDINATOR', [dealerA]);
});
after(() => t?.stop());

/** A running campaign with one gift at dealers A, B and C. */
async function setup(amount = 0, reservationDays: number | null = null) {
  const k = ++n;
  const gift = await db.giftMaster.create({ data: { code: `G-${k}`, name: `Gift ${k}` } });
  const campaign = await db.campaign.create({ data: {
    code: `C-${k}`, name: `Campaign ${k}`, status: 'ACTIVE', reservationDays, startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY),
    dealers: { create: [dealerA, dealerB, dealerC].map(dealerId => ({ dealerId })) },
  } });
  await db.campaignGift.createMany({ data: [dealerA, dealerB, dealerC].map(dealerId => ({ campaignId: campaign.id, dealerId, giftId: gift.id })) });
  const s = { campaignId: campaign.id, giftId: gift.id, reservationDays };
  if (amount) await add(s, amount);
  return s;
}
type Setup = Awaited<ReturnType<typeof setup>>;
const target = ({ campaignId, giftId }: Setup, dealerId = dealerA) => ({ requestId: randomUUID(), campaignId, giftId, dealerId });
const add = ({ campaignId, giftId }: { campaignId: string; giftId: string }, quantity: number, dealerId = dealerA) => t.stockUp(boss, { campaignId, giftId, dealerId, quantity });
const allocate = (s: Setup, quantity: number, cookie = boss) => t.call('POST', '/admin/central/allocations', cookie, { requestId: randomUUID(), campaignId: s.campaignId, dealerId: dealerA, items: [{ giftId: s.giftId, quantity }] });
const count = (s: Setup, counted: number, expected: number, extra: object = {}, cookie = boss) => t.call('POST', '/admin/inventory/count', cookie, { ...target(s), counted, expected, reason: 'Counted', ...extra });
const transfer = (s: Setup, quantity: number, from = dealerA, to = dealerB, extra: object = {}, cookie = boss) =>
  t.call('POST', '/admin/inventory/transfers', cookie, { requestId: randomUUID(), campaignId: s.campaignId, fromDealerId: from, toDealerId: to, items: [{ giftId: s.giftId, quantity }], ...extra });
const row = (s: Setup, dealerId = dealerA) => db.dealerGiftInventory.findUniqueOrThrow({ where: { dealerId_campaignId_giftId: { dealerId, campaignId: s.campaignId, giftId: s.giftId } } });
const state = async (s: Setup, dealerId = dealerA) => { const r = await row(s, dealerId); return [r.available, r.reserved, r.issued]; };
const ledger = async (s: Setup, dealerId = dealerA) => (await db.inventoryTransaction.findMany({ where: { inventoryId: (await row(s, dealerId)).id }, orderBy: { id: 'asc' } })).map(r => [r.type, r.quantity]);

async function participate(s: Setup, dealerId = dealerA) {
  const mobile = `+919${String(++n).padStart(9, '0')}`;
  const mobileLookupHash = t.crypto.lookupHash('mobile', mobile);
  const p = await db.participation.create({ data: {
    reference: `REF-${n}`, consentAt: new Date(), mobileLookupHash, campaignDealer: { connect: { campaignId_dealerId: { campaignId: s.campaignId, dealerId } } },
    customer: { create: { name: `Visitor ${n}`, mobileLookupHash, mobileEncrypted: t.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) } },
  } });
  return { ...p, mobile };
}
async function win(s: Setup, dealerId = dealerA) {
  const [p, { id: inventoryId }] = await Promise.all([participate(s, dealerId), row(s, dealerId)]);
  const won = await stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'Gift', strategy: 'UNIFORM_ELIGIBLE', reservationDays: s.reservationDays }));
  return won && { ...won, reference: p.reference, mobile: p.mobile };
}
const issue = (id: string, cookie = dealerUser, body: object = {}) => t.call('POST', `/admin/collections/${id}/issue`, cookie, body);
const cancel = (id: string, cookie = central, body: object = { remarks: 'Changed their mind' }) => t.call('POST', `/admin/collections/${id}/cancel`, cookie, body);

// ---------- Adding and counting ----------

test('stock: first stock is the allocation, later stock is a receipt', async () => {
  const s = await setup();
  await add(s, 10); await add(s, 5);
  assert.deepEqual(await state(s), [15, 0, 0]);
  assert.deepEqual(await ledger(s), [['ALLOCATE', 10], ['RECEIVE', 5]]);
});

test('stock: nobody can add stock that does not come from in-house stock', async () => {
  const s = await setup();
  for (const cookie of [boss, central, dealerUser]) assert.equal((await t.call('POST', '/admin/inventory/add', cookie, { ...target(s), quantity: 5 })).status, 404);
  assert.equal((await count(s, 5, 0)).status, 409, 'and a count is not a way around it');
  assert.equal(await db.dealerGiftInventory.count({ where: { campaignId: s.campaignId, available: { gt: 0 } } }), 0);
});

test('count: corrects up and down, never below what is reserved', async () => {
  const s = await setup(10);
  await win(s); await win(s);
  await ok(count(s, 7, 10));
  assert.deepEqual(await state(s), [5, 2, 0]);
  await ok(count(s, 9, 7));
  assert.ok((await count(s, 1, 9)).error.fields?.counted);
  assert.equal((await count(s, 9, 7)).status, 409, 'stock changed since the form was opened');
  assert.ok((await count(s, 8, 9, { reason: '' })).error.fields?.reason);
  await ok(count(s, 9, 9));
  assert.deepEqual((await ledger(s)).slice(3), [['ADJUST', -3], ['ADJUST', 2]]);
  await ok(count(s, 2, 9));
  assert.deepEqual(await state(s), [0, 2, 0]);
});

test('stock: a finished campaign takes no new stock, but can be counted', async () => {
  const s = await setup(5);
  await db.campaign.update({ where: { id: s.campaignId }, data: { status: 'COMPLETED' } });
  assert.equal((await allocate(s, 1)).status, 409);
  assert.equal((await transfer(s, 1)).status, 409);
  await ok(count(s, 4, 5));
});

// ---------- Transfers ----------

test('transfer: moves both sides or neither, once per request', async () => {
  const s = await setup(5);
  const requestId = randomUUID();
  const same = await many(5, () => transfer(s, 3, dealerA, dealerB, { requestId }));
  assert.equal(statuses(same, 200), 5);
  assert.equal(new Set(same.map(r => r.data.reference)).size, 1);
  assert.deepEqual([await state(s), await state(s, dealerB)], [[2, 0, 0], [3, 0, 0]]);
  assert.ok((await transfer(s, 3)).error.fields?.quantity);
  assert.equal((await transfer(s, 1, dealerA, dealerA)).status, 422);
  const other = await db.giftMaster.create({ data: { code: `X-${++n}`, name: 'Only at A' } });
  await db.campaignGift.create({ data: { campaignId: s.campaignId, dealerId: dealerA, giftId: other.id } });
  assert.equal((await transfer(s, 1, dealerA, dealerB, { items: [{ giftId: s.giftId, quantity: 1 }, { giftId: other.id, quantity: 1 }] })).status, 409);
  assert.deepEqual([await state(s), await state(s, dealerB)], [[2, 0, 0], [3, 0, 0]]);
});

test('transfer: crossing transfers and wins at the same time lose nothing', async () => {
  const s = await setup(20);
  await add(s, 20, dealerB);
  const [moves, wins] = await Promise.all([many(12, i => (i % 2 ? transfer(s, 2) : transfer(s, 2, dealerB, dealerA))), many(12, i => win(s, i % 2 ? dealerA : dealerB))]);
  assert.equal(statuses(moves, 200), 12, JSON.stringify(moves.find(m => m.status !== 200)?.error));
  assert.equal(wins.filter(Boolean).length, 12);
  const [a, b] = [await row(s), await row(s, dealerB)];
  assert.deepEqual([a.available + b.available, a.reserved + b.reserved], [28, 12]);
});

// ---------- Reservation ----------

test('reserve: 30 winners at once against 7 in stock, exactly 7 get one', async () => {
  const s = await setup(7);
  const wins = await many(30, () => win(s));
  assert.equal(wins.filter(Boolean).length, 7);
  assert.deepEqual(await state(s), [0, 7, 0]);
  assert.equal(await db.spinResult.count({ where: { inventoryId: (await row(s)).id } }), 7);
  assert.equal((await ledger(s)).filter(([type]) => type === 'RESERVE').length, 7);
});

test('reserve: one participation cannot win twice', async () => {
  const s = await setup(5);
  const [p, { id: inventoryId }] = await Promise.all([participate(s), row(s)]);
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'G', strategy: 'UNIFORM_ELIGIBLE', reservationDays: null }))));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.deepEqual(await state(s), [4, 1, 0]);
});

// ---------- Collection ----------

test('collect: 8 clicks at once give one gift, and available stock does not change', async () => {
  const s = await setup(3);
  const won = await win(s);
  assert.deepEqual(await state(s), [2, 1, 0]);
  const replies = await many(8, () => issue(won!.issuanceId));
  assert.equal(statuses(replies, 200), 8);
  assert.deepEqual(await state(s), [2, 0, 1]);
  assert.equal((await ledger(s)).filter(([type]) => type === 'ISSUE').length, 1);
  assert.equal(await db.auditLog.count({ where: { entityId: won!.issuanceId, action: 'gift.issue' } }), 1);
  assert.equal(replies[0]!.data.closedBy, 'DEALER_COORDINATOR');
  assert.equal((await cancel(won!.issuanceId)).status, 409);
});

test('cancel: returns the gift to stock once, with a reason', async () => {
  const s = await setup(3);
  const won = await win(s);
  assert.ok((await cancel(won!.issuanceId, central, { remarks: '' })).error.fields?.remarks);
  assert.equal(statuses(await many(6, () => cancel(won!.issuanceId)), 200), 6);
  assert.deepEqual(await state(s), [3, 0, 0]);
  assert.equal((await issue(won!.issuanceId)).status, 409);
});

test('collect and cancel at the same moment: only one happens', async () => {
  const s = await setup(6);
  const wins = await many(6, () => win(s));
  const pairs = await Promise.all(wins.map(w => Promise.all([issue(w!.issuanceId), cancel(w!.issuanceId)])));
  for (const pair of pairs) assert.deepEqual(pair.map(r => r.status).sort(), [200, 409]);
  const [available, reserved, issued] = await state(s) as [number, number, number];
  assert.deepEqual([available + issued, reserved], [6, 0]);
});

test('expiry: an uncollected gift goes back once and can no longer be given', async () => {
  const s = await setup(2, 3);
  const won = await win(s);
  const { expiresAt } = await db.giftIssuance.findUniqueOrThrow({ where: { id: won!.issuanceId } });
  assert.ok(Math.abs(expiresAt!.getTime() - Date.now() - 3 * DAY) < 60_000);
  await db.giftIssuance.update({ where: { id: won!.issuanceId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await issue(won!.issuanceId)).status, 409);
  const lists = await many(6, () => t.call('GET', `/admin/collections?search=${won!.reference}`, central));
  assert.ok(lists.every(l => l.data.items[0].status === 'EXPIRED'));
  assert.deepEqual(await state(s), [2, 0, 0]);
  assert.equal(await db.auditLog.count({ where: { entityId: won!.issuanceId, action: 'gift.expire' } }), 1);
});

test('expiry: a whole night of uncollected gifts goes back by itself, without anyone opening a page', async () => {
  const s = await setup(120, 1);
  // A few at a time: on a busy computer, 120 at once wait too long for one of the 5 connections.
  for (let i = 0; i < 24; i++) await many(5, () => win(s));
  assert.deepEqual(await state(s), [0, 120, 0]);
  await db.giftIssuance.updateMany({ where: { status: 'RESERVED' }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const stop = endReservationsRegularly(t.app, 20);
  const until = Date.now() + 20_000;
  while (Date.now() < until && (await row(s)).reserved) await new Promise(r => setTimeout(r, 50));
  stop();
  assert.deepEqual(await state(s), [120, 0, 0]);
});

test('collection list: masked numbers, search by full number, filters', async () => {
  const s = await setup(2);
  const won = await win(s);
  const list = async (query: string, cookie = central) => (await ok(t.call('GET', `/admin/collections?${query}`, cookie))).items;
  const [found] = await list(`search=${encodeURIComponent(won!.mobile)}`);
  assert.equal(found.reference, won!.reference);
  assert.equal(found.mobile, won!.mobile.slice(-10));
  assert.equal((await list(`campaignId=${s.campaignId}&status=ISSUED`)).length, 0);
  assert.equal((await list(`campaignId=${s.campaignId}&status=RESERVED`)).length, 1);
});

// ---------- Who may do what ----------

test('access: Dealer Coordinators run their own stock but cannot transfer or cancel', async () => {
  const s = await setup();
  await add(s, 5);
  await ok(count(s, 4, 5, {}, dealerUser));
  assert.equal((await allocate(s, 5, dealerUser)).status, 403);
  assert.equal((await transfer(s, 1, dealerA, dealerB, {}, dealerUser)).status, 403);
  const won = await win(s);
  assert.equal((await cancel(won!.issuanceId, dealerUser)).status, 403);
  await ok(issue(won!.issuanceId, dealerUser));
});

test('access: nobody reaches another dealer by changing an ID', async () => {
  const s = await setup(5);
  await add(s, 5, dealerB); await add(s, 5, dealerC);
  const won = await win(s, dealerC);
  for (const cookie of [central, dealerUser]) {
    assert.equal((await issue(won!.issuanceId, cookie)).status, 404);
    for (const path of ['inventory', 'inventory/ledger', 'collections']) assert.equal((await t.call('GET', `/admin/${path}?dealerId=${dealerC}`, cookie)).status, 404);
  }
  assert.equal((await cancel(won!.issuanceId)).status, 404);
  assert.equal((await transfer(s, 1, dealerA, dealerC, {}, central)).status, 404);
  assert.equal((await transfer(s, 1, dealerC, dealerA, {}, central)).status, 404);
  const names = async (path: string, cookie: string) => [...new Set((await ok(t.call('GET', `/admin/${path}?campaignId=${s.campaignId}`, cookie))).items.map((i: any) => i.dealer.name ?? i.dealer))].sort();
  for (const path of ['inventory', 'inventory/ledger']) {
    assert.deepEqual(await names(path, dealerUser), ['Dealer A']);
    assert.deepEqual(await names(path, central), ['Dealer A', 'Dealer B']);
  }
  assert.deepEqual(await names('collections', central), []);
});

test('access: being a Branding Admin as well does not open other dealers\' stock', async () => {
  const s = await setup(5);
  const both = await t.sessionFor(['BRANDING_ADMIN', 'DEALER_COORDINATOR'], [dealerA]);
  await ok(t.call('GET', `/admin/dealers/${dealerB}`, both));
  assert.equal((await t.call('POST', '/admin/inventory/count', both, { ...target(s, dealerB), counted: 1, expected: 0, reason: 'Counted' })).status, 404);
  assert.deepEqual((await ok(t.call('GET', `/admin/inventory?campaignId=${s.campaignId}`, both))).items.map((i: any) => i.dealer.name), ['Dealer A']);
});

test('stock list: shows gifts without stock, and filters', async () => {
  const s = await setup(5);
  const list = async (extra: string) => (await ok(t.call('GET', `/admin/inventory?campaignId=${s.campaignId}${extra}`, boss))).items;
  assert.deepEqual((await list('')).map((i: any) => i.available), [5, 0, 0]);
  assert.equal((await list('&stock=OUT')).length, 2);
  assert.equal((await list('&stock=IN')).length, 1);
});

// ---------- After everything above ----------

test('every total matches its ledger, and a tampered total is found', async () => {
  const check = () => ok(t.call('GET', '/admin/inventory/check', boss));
  const clean = await check();
  assert.ok(clean.checked > 15);
  assert.deepEqual(clean.wrong, []);
  const s = await setup(5);
  await db.dealerGiftInventory.update({ where: { id: (await row(s)).id }, data: { received: { increment: 1 }, available: { increment: 1 } } });
  assert.equal((await check()).wrong.length, 1);
});
