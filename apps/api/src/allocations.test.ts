// Gifts from in-house stock to campaigns, and requests for more, over real HTTP and MySQL, with several people at once.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { StockService } from './inventory/stock.service.js';
import { ok, startTestApi, type Reply, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, stock: StockService;
let boss: string, brand: string, brand2: string, central: string, own: string, foreign: string, dealer: string, elsewhere: string;
const DAY = 86_400_000;
let n = 0;
const many = <T>(count: number, work: (i: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, i) => work(i)));
const count = (replies: Reply[], status: number) => replies.filter(r => r.status === status).length;

before(async () => {
  t = await startTestApi('bigday_allocation_test');
  ({ db } = t);
  stock = t.app.get(StockService, { strict: false });
  [dealer, elsewhere] = await Promise.all(['A', 'B'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string];
  [boss, brand, brand2] = await Promise.all([t.sessionFor('SUPER_ADMIN'), t.sessionFor('BRANDING_ADMIN'), t.sessionFor('BRANDING_ADMIN')]);
  central = await t.sessionFor('CENTRAL_COORDINATOR', [dealer]); own = await t.sessionFor('DEALER_COORDINATOR', [dealer]); foreign = await t.sessionFor('DEALER_COORDINATOR', [elsewhere]);
});
after(() => t?.stop());

/** Gifts with this much in house. */
const gifts = (...amounts: number[]) => Promise.all(amounts.map(async quantity => {
  const { id } = await db.giftMaster.create({ data: { code: `G-${++n}`, name: `Gift ${n}` } });
  if (quantity) await ok(t.call('POST', '/admin/central/change', brand, { kind: 'OPENING', requestId: randomUUID(), giftId: id, quantity }));
  return id;
}));
async function campaign(giftIds: string[], dealerId = dealer) {
  const k = ++n;
  const c = await db.campaign.create({ data: { code: `C-${k}`, name: `Campaign ${k}`, status: 'ACTIVE', termsAndConditions: 'T', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: { dealerId } } } });
  await db.campaignGift.createMany({ data: giftIds.map((giftId, displayOrder) => ({ campaignId: c.id, dealerId, giftId, displayOrder })) });
  return c;
}
const give = (campaignId: string, items: [string, number][], extra: object = {}, cookie = brand) =>
  t.call('POST', '/admin/central/allocations', cookie, { requestId: randomUUID(), campaignId, dealerId: dealer, items: items.map(([giftId, quantity]) => ({ giftId, quantity })), ...extra });
const ask = (campaignId: string, giftId: string, quantity: number, extra: object = {}, cookie = own) => t.call('POST', '/admin/stock-requests', cookie, { requestId: randomUUID(), campaignId, dealerId: dealer, giftId, quantity, ...extra });
const inHouse = async (giftId: string) => (await db.centralStock.findUnique({ where: { giftId } }))?.available ?? 0;
const at = async (campaignId: string, giftId: string) => (await db.dealerGiftInventory.findFirst({ where: { campaignId, giftId } }))?.available ?? 0;
const requests = async (query: string, cookie = brand) => (await ok(t.call('GET', `/admin/stock-requests?${query}`, cookie))).items;
async function win(campaignId: string, giftId: string) {
  const { id: inventoryId } = await db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId, giftId } });
  const mobileLookupHash = `hash-${++n}`;
  const p = await db.participation.create({ data: { reference: `REF-${n}`, consentAt: new Date(), mobileLookupHash, campaignDealer: { connect: { campaignId_dealerId: { campaignId, dealerId: dealer } } }, customer: { create: { name: 'Visitor', mobileLookupHash, mobileEncrypted: t.crypto.encrypt('+919000000000'), mobileLast4: '0000' } } } });
  return stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'G', strategy: 'UNIFORM_ELIGIBLE', reservationDays: null }));
}

test('scenarios 2 to 4: 300 of 1,000 to a campaign, 200 given away, then 100 more', async () => {
  const [g] = await gifts(1000) as [string];
  const c = await campaign([g]);
  const first = await ok(give(c.id, [[g, 300]]));
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [700, 300]);
  // Giving gifts away has tests of its own; here only the totals matter.
  const { id } = await db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId: c.id } });
  await stock.transaction(async tx => { await stock.move(tx, id, { type: 'RESERVE', quantity: 200 }, { key: randomUUID() }); await stock.move(tx, id, { type: 'ISSUE', quantity: 200 }, { key: randomUUID() }); });
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [700, 100]);
  await ok(give(c.id, [[g, 100]], { reason: 'More visitors than expected' }));
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [600, 200]);

  const [line] = (await ok(t.call('GET', `/admin/campaigns/${c.id}/stock`, brand))).dealers[0].gifts;
  assert.deepEqual([line.inHouse, line.total, line.available, line.issued], [600, 400, 200, 200]);
  const { items } = await ok(t.call('GET', `/admin/central/allocations?campaignId=${c.id}`, brand));
  assert.deepEqual(items.map((a: any) => [a.kind, a.items[0].quantity, a.reason]), [['ADDITIONAL', 100, 'More visitors than expected'], ['FIRST', 300, null]]);
  // The same reference stands in both histories.
  const [out] = (await ok(t.call('GET', `/admin/central/ledger?giftId=${g}&type=ALLOCATE&search=${first.reference}`, brand))).items;
  assert.deepEqual([out.availableChange, out.campaign], [-300, c.name]);
  const came = (await ok(t.call('GET', `/admin/inventory/ledger?campaignId=${c.id}`, own))).items.filter((r: any) => r.reference === first.reference);
  assert.deepEqual(came.map((r: any) => [r.type, r.quantity]), [['ALLOCATE', 300]]);
  assert.equal((await ok(t.call('GET', '/admin/central/stock?pageSize=100', brand))).items.find((r: any) => r.gift.id === g).allocated, 400);
});

test('giving: all gifts or none, and it says how many are left', async () => {
  const [a, b, none] = await gifts(10, 5, 0) as [string, string, string];
  const c = await campaign([a, b, none]);
  const refused = await give(c.id, [[a, 4], [b, 6], [none, 1]]);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.error.fields, { 'items.1.quantity': 'Only 5 in house.', 'items.2.quantity': 'None in house.' });
  assert.deepEqual([await inHouse(a), await at(c.id, a)], [10, 0]);
  await ok(give(c.id, [[a, 10], [b, 5]]));
  assert.deepEqual([await inHouse(a), await inHouse(b), await at(c.id, a), await at(c.id, b)], [0, 0, 10, 5]);
});

test('giving: what is refused', async () => {
  const [g, away] = await gifts(10, 10) as [string, string];
  const c = await campaign([g]);
  for (const bad of [0, -1, 1.5, '5', 200_000]) assert.equal((await give(c.id, [[g, bad as number]])).status, 422);
  assert.equal((await give(c.id, [])).status, 422);
  assert.equal((await give(c.id, [[g, 1], [g, 1]])).status, 422);
  assert.equal((await give(c.id, [[away, 1]])).status, 409, 'not on the wheel');
  assert.ok((await give(c.id, [[g, 1]], { dealerId: elsewhere })).error.fields?.dealerId);
  await db.giftMaster.update({ where: { id: g }, data: { status: 'INACTIVE' } });
  assert.equal((await give(c.id, [[g, 1]])).status, 409);
  await db.giftMaster.update({ where: { id: g }, data: { status: 'ACTIVE' } });
  await db.campaign.update({ where: { id: c.id }, data: { status: 'COMPLETED' } });
  assert.equal((await give(c.id, [[g, 1]])).status, 409);
  assert.deepEqual([await inHouse(g), await inHouse(away)], [10, 10]);
});

test('giving: the same request 6 times at once counts once, and not with other numbers', async () => {
  const [g] = await gifts(100) as [string];
  const c = await campaign([g]);
  const requestId = randomUUID();
  const same = await many(6, () => give(c.id, [[g, 10]], { requestId }));
  assert.equal(count(same, 200), 6, JSON.stringify(same.find(r => r.status !== 200)?.error));
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [90, 10]);
  assert.equal((await give(c.id, [[g, 20]], { requestId })).status, 409);
  assert.equal((await give(c.id, [[g, 10]], { requestId }, brand2)).status, 409);
});

test('scenario 6: 20 people give the last 50 to different campaigns at once; nothing goes below zero', async () => {
  const [a, b] = await gifts(50, 50) as [string, string];
  const campaigns = await many(20, () => campaign([a, b]));
  // Half of them list the gifts the other way round.
  const replies = await many(20, i => give(campaigns[i]!.id, i % 2 ? [[a, 4], [b, 4]] : [[b, 4], [a, 4]], {}, i % 3 ? brand : brand2));
  assert.deepEqual([count(replies, 200), count(replies, 409)], [12, 8], JSON.stringify(replies.find(r => ![200, 409].includes(r.status))));
  assert.match(replies.find(r => r.status === 409)!.error.message, /not enough in-house stock/);
  assert.deepEqual([await inHouse(a), await inHouse(b)], [2, 2]);
  assert.equal((await db.dealerGiftInventory.aggregate({ where: { giftId: a }, _sum: { available: true } }))._sum.available, 48);
});

test('giving while customers win: nobody gets an error and nothing is lost', async () => {
  const [g] = await gifts(200) as [string];
  const c = await campaign([g]);
  await ok(give(c.id, [[g, 40]]));
  const [wins, more] = await Promise.all([many(30, () => win(c.id, g)), many(8, () => give(c.id, [[g, 5]]))]);
  assert.equal(wins.filter(Boolean).length, 30);
  assert.equal(count(more, 200), 8, JSON.stringify(more.find(r => r.status !== 200)?.error));
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [120, 50]);
});

test('requests: a coordinator asks, Branding gives another number, and each is answered once', async () => {
  const [g, h] = await gifts(100, 100) as [string, string];
  const c = await campaign([g, h]);
  const requestId = randomUUID();
  const asked = await many(4, () => ask(c.id, g, 30, { requestId, note: 'For Sunday' }));
  assert.equal(count(asked, 200), 4);
  assert.match((await ask(c.id, g, 5)).error.message, /^30 were already asked for/);
  const [seen] = await requests(`status=OPEN&campaignId=${c.id}`);
  assert.deepEqual([seen.quantity, seen.note, seen.inHouse, seen.by], [30, 'For Sunday', 100, 'DEALER_COORDINATOR']);
  assert.equal((await requests(`campaignId=${c.id}`, own))[0].inHouse, null, 'in-house stock is for Branding only');
  assert.equal((await give(c.id, [[h, 1]], { requestIds: [seen.id] })).status, 422, 'another gift does not answer it');
  // Two people answer at the same moment.
  const answers = await Promise.all([give(c.id, [[g, 20]], { requestIds: [seen.id] }), give(c.id, [[g, 20]], { requestIds: [seen.id] }, brand2)]);
  assert.deepEqual(answers.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual([await inHouse(g), await at(c.id, g)], [80, 20]);
  const [done] = await requests(`campaignId=${c.id}`, own);
  assert.deepEqual([done.status, done.quantity, done.given], ['GIVEN', 30, 20]);
  await ok(ask(c.id, g, 5));
});

test('requests: declined with a reason, or withdrawn, and then closed', async () => {
  const [g, h] = await gifts(10, 10) as [string, string];
  const c = await campaign([g, h]);
  await ok(ask(c.id, g, 5)); await ok(ask(c.id, h, 5));
  const id = async (giftId: string) => (await requests(`campaignId=${c.id}`)).find((r: any) => r.gift.id === giftId).id;
  const [one, two] = [await id(g), await id(h)];
  const decline = (r: string, reason: string, cookie = brand) => t.call('POST', `/admin/stock-requests/${r}/decline`, cookie, { reason });
  const withdraw = (r: string, cookie = own) => t.call('POST', `/admin/stock-requests/${r}/withdraw`, cookie, {});
  assert.equal((await decline(one, '')).status, 422);
  await ok(decline(one, 'None left until January')); await ok(decline(one, 'None left until January'));
  assert.equal((await withdraw(one)).status, 409);
  assert.equal((await withdraw(two, foreign)).status, 404);
  await ok(withdraw(two));
  assert.equal((await give(c.id, [[h, 5]], { requestIds: [two] })).status, 409);
  assert.deepEqual((await requests(`campaignId=${c.id}`, own)).map((r: any) => [r.status, r.answer]).sort(), [['DECLINED', 'None left until January'], ['WITHDRAWN', null]]);
});

test('access: requests stay with their dealer, and coordinators cannot give or look into in-house stock', async () => {
  const [g] = await gifts(10) as [string];
  const c = await campaign([g]);
  await ok(ask(c.id, g, 5, {}, central));
  assert.equal((await ask(c.id, g, 5, {}, foreign)).status, 404);
  assert.equal((await requests(`campaignId=${c.id}`, foreign)).length, 0);
  assert.equal((await requests(`campaignId=${c.id}`, own)).length, 1);
  for (const cookie of [own, central]) {
    assert.equal((await give(c.id, [[g, 1]], {}, cookie)).status, 403);
    assert.equal((await t.call('GET', `/admin/campaigns/${c.id}/stock`, cookie)).status, 403);
  }
});

test('deleting: a campaign goes with its stock, in-house stock still adds up and says where the gifts went; then a gift and a user', async () => {
  const [g, h] = await gifts(50, 50) as [string, string];
  const [c, d] = [await campaign([g, h]), await campaign([g, h])];
  const helper = await t.sessionFor('BRANDING_ADMIN');
  for (const x of [c, d]) { await ok(give(x.id, [[g, 10], [h, 5]], {}, helper)); await ok(ask(x.id, g, 3)); }
  const remove = (kind: string, id: string, confirm: string) => t.call('POST', `/admin/delete/${kind}/${id}`, boss, { confirm });
  assert.match((await ok(t.call('GET', `/admin/delete/campaigns/${c.id}`, boss))).notes.join(), /not put back/);
  await ok(remove('campaigns', c.id, c.name));
  assert.equal(await inHouse(g), 30);
  assert.deepEqual((await ok(t.call('GET', `/admin/central/ledger?giftId=${g}&type=ALLOCATE`, brand))).items.map((r: any) => r.campaign).sort(), [c.name, d.name].sort());
  assert.deepEqual((await ok(t.call('GET', '/admin/central/check', brand))).wrong, []);

  await ok(remove('gifts', g, (await db.giftMaster.findUniqueOrThrow({ where: { id: g } })).name));
  const [left] = (await ok(t.call('GET', `/admin/central/allocations?campaignId=${d.id}`, brand))).items;
  assert.deepEqual(left.items.map((i: any) => [i.gift.id, i.quantity]), [[h, 5]]);
  const user = await db.stockAllocation.findFirstOrThrow({ where: { campaignId: d.id }, include: { actor: true } });
  await ok(remove('users', user.actorUserId!, user.actor!.name));
  assert.equal((await db.stockAllocation.findUniqueOrThrow({ where: { id: user.id } })).actorUserId, null);
});

test('after everything: both histories add up, and what left in-house stock is what campaigns got', async () => {
  for (const path of ['central', 'inventory']) assert.deepEqual((await ok(t.call('GET', `/admin/${path}/check`, boss))).wrong, []);
  const lines = await db.stockAllocationItem.findMany({ include: { allocation: true } });
  assert.ok(lines.length > 20);
  for (const { allocationId, giftId, quantity } of lines) {
    const key = `allocate:${allocationId}:${giftId}`;
    const [out, into] = [await db.centralStockTransaction.findUniqueOrThrow({ where: { idempotencyKey: key } }), await db.inventoryTransaction.findUniqueOrThrow({ where: { idempotencyKey: key } })];
    assert.deepEqual([out.availableChange, into.quantity, into.allocationId], [-quantity, quantity, allocationId]);
  }
});

test('many together: what each campaign has and lacks, without finished ones, and only for those who manage in-house stock', async () => {
  const [a, b, off] = await gifts(100, 20, 5) as [string, string, string];
  const made = [await campaign([a, b, off]), await campaign([a], elsewhere), await campaign([a])];
  const [c, other, finished] = made.map(m => m.id) as [string, string, string];
  await db.giftMaster.update({ where: { id: off }, data: { status: 'INACTIVE' } });
  await db.campaign.update({ where: { id: finished }, data: { status: 'COMPLETED' } });
  await db.campaign.update({ where: { id: other }, data: { status: 'DRAFT', termsAndConditions: null } });
  await ok(give(c, [[a, 10]]));
  await win(c, a);
  const reply = await ok(t.call('GET', '/admin/campaigns/together', brand));
  const find = (id: string) => reply.campaigns.find((x: any) => x.id === id);
  // One was won: the campaign still counts as having ten, and nine can be won now.
  assert.deepEqual(find(c).gifts, [{ giftId: a, has: 10, available: 9 }, { giftId: b, has: 0, available: 0 }]);
  assert.deepEqual([find(c).hasTerms, find(c).dealer.id, find(other).hasTerms, find(other).status, find(other).dealer.id], [true, dealer, false, 'DRAFT', elsewhere]);
  assert.equal(find(finished), undefined);
  assert.deepEqual([a, b].map(id => reply.gifts.find((g: any) => g.id === id).inHouse), [90, 20]);
  // What came back is not there any more.
  await ok(t.call('POST', '/admin/central/returns', brand, { requestId: randomUUID(), campaignId: c, dealerId: dealer, returnedOn: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10), items: [{ giftId: a, expected: 9, returned: 4, damaged: 0, missing: 0 }] }));
  const after = (await ok(t.call('GET', '/admin/campaigns/together', boss))).campaigns.find((x: any) => x.id === c);
  assert.deepEqual(after.gifts[0], { giftId: a, has: 6, available: 5 });
  // From before D39: several dealers, so none is named.
  await db.campaignDealer.create({ data: { campaignId: c, dealerId: elsewhere } });
  assert.deepEqual((({ dealer, gifts }) => [dealer, gifts])((await ok(t.call('GET', '/admin/campaigns/together', brand))).campaigns.find((x: any) => x.id === c)), [null, []]);
  for (const cookie of [central, own]) assert.equal((await t.call('GET', '/admin/campaigns/together', cookie)).status, 403);
});
