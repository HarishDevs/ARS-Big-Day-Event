// Gifts given without a spin, returns, closing and undoing, over real HTTP and MySQL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { StockService } from './inventory/stock.service.js';
import { ok, startTestApi, type Reply, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, stock: StockService;
let boss: string, brand: string, central: string, own: string, foreign: string, dealer: string, elsewhere: string;
const DAY = 86_400_000;
let n = 0;
before(async () => {
  t = await startTestApi('bigday_returns_test');
  ({ db } = t);
  stock = t.app.get(StockService, { strict: false });
  [dealer, elsewhere] = await Promise.all(['A', 'B'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string];
  [boss, brand] = await Promise.all([t.sessionFor('SUPER_ADMIN'), t.sessionFor('BRANDING_ADMIN')]);
  central = await t.sessionFor('CENTRAL_COORDINATOR', [dealer]); own = await t.sessionFor('DEALER_COORDINATOR', [dealer]); foreign = await t.sessionFor('DEALER_COORDINATOR', [elsewhere]);
});
after(() => t?.stop());

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
/** A running campaign that got these numbers of new gifts. */
async function campaign(...amounts: number[]) {
  const k = ++n;
  const c = await db.campaign.create({ data: { code: `C-${k}`, name: `Campaign ${k}`, status: 'ACTIVE', termsAndConditions: 'T', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: { dealerId: dealer } } } });
  const gifts: string[] = [];
  for (const [displayOrder, quantity] of amounts.entries()) {
    const { id } = await db.giftMaster.create({ data: { code: `G-${k}-${displayOrder}`, name: `Gift ${k}-${displayOrder}` } });
    await db.campaignGift.create({ data: { campaignId: c.id, dealerId: dealer, giftId: id, displayOrder } });
    if (quantity) await t.stockUp(brand, { campaignId: c.id, dealerId: dealer, giftId: id, quantity });
    gifts.push(id);
  }
  return { id: c.id, gifts };
}
const entry = (giftId: string, quantity: number, extra: object = {}) => ({ requestId: randomUUID(), giftId, quantity, givenOn: today(), recipientName: 'Visitor Name', recipientType: 'CUSTOMER', ...extra });
const give = (campaignId: string, items: object[], cookie = own) => t.call('POST', '/admin/distributions', cookie, { campaignId, dealerId: dealer, items });
const back = (campaignId: string, items: object[], extra: object = {}, cookie = brand) => t.call('POST', '/admin/central/returns', cookie, { requestId: randomUUID(), campaignId, dealerId: dealer, returnedOn: today(), items, ...extra });
const undo = (path: string, cookie = brand) => t.call('POST', `/admin/${path}/reverse`, cookie, { reason: 'Entered by mistake' });
const close = (id: string, closed = true, cookie = brand) => t.call('PUT', `/admin/campaigns/${id}/stock/closed`, cookie, { closed, reason: closed ? null : 'Found one more gift' });
const at = (campaignId: string, giftId: string) => db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId, giftId } });
const inHouse = async (giftId: string) => { const s = await db.centralStock.findUniqueOrThrow({ where: { giftId } }); return [s.available, s.damaged]; };
const finish = (id: string) => db.campaign.update({ where: { id }, data: { status: 'COMPLETED', endsAt: new Date(Date.now() - 1000) } });
const count = (replies: Reply[], status: number) => replies.filter(r => r.status === status).length;

test('scenario 3: a gift given without a spin leaves the campaign, not in-house stock', async () => {
  const c = await campaign(300), g = c.gifts[0]!;
  await ok(give(c.id, [entry(g, 200, { mobile: '98765 43210', recipientReference: 'EMP-7', remarks: 'At the gate' })]));
  assert.deepEqual([(await at(c.id, g)).available, (await at(c.id, g)).distributed, await inHouse(g)], [100, 200, [0, 0]]);
  const { items } = await ok(t.call('GET', `/admin/distributions?campaignId=${c.id}`, own));
  assert.deepEqual([items[0].recipientName, items[0].mobile, items[0].recipientType, items[0].quantity], ['Visitor Name', '9876543210', 'CUSTOMER', 200]);
  // The number is found as typed, and is nowhere in plain text.
  assert.equal((await ok(t.call('GET', '/admin/distributions?search=%2B919876543210', brand))).total, 1);
  const stored = JSON.stringify([await db.giftDistribution.findMany(), await db.auditLog.findMany({ where: { action: { startsWith: 'distribution' } } })]);
  assert.ok(!stored.includes('9876543210'));
  const [line] = (await ok(t.call('GET', `/admin/inventory/ledger?campaignId=${c.id}&type=GIVE`, own))).items;
  assert.deepEqual([line.quantity, line.availableAfter, line.reference], [200, 100, items[0].reference]);
});

test('giving: beyond the stock, twice, for another dealer, and on a day to come', async () => {
  const c = await campaign(5, 1), [g, h] = c.gifts as [string, string];
  const refused = await give(c.id, [entry(g, 3), entry(h, 1), entry(g, 3)]);
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.error.fields, { 'items.2.quantity': 'Only 2 left.' });
  assert.equal((await at(c.id, g)).available, 5);
  const one = entry(g, 2);
  assert.deepEqual(count(await Promise.all([give(c.id, [one]), give(c.id, [one]), give(c.id, [one])]), 200), 3);
  assert.equal((await at(c.id, g)).available, 3);
  assert.equal((await give(c.id, [{ ...one, quantity: 1 }])).status, 409);
  // Part of a file was saved before: only the rest counts.
  assert.deepEqual(await ok(give(c.id, [one, entry(g, 1)])).then(r => [r.saved, r.already]), [1, 1]);
  assert.equal((await give(c.id, [entry(g, 1)], foreign)).status, 404);
  assert.equal((await give(c.id, [entry(g, 1, { givenOn: '2099-01-01' })])).error.fields?.['items.0.givenOn'], 'This day is still to come.');
  for (const bad of [{ quantity: 0 }, { quantity: -1 }, { quantity: 1.5 }, { recipientName: ' ' }, { recipientType: 'KING' }, { mobile: '12345' }, { givenOn: '2026-13-01' }]) assert.equal((await give(c.id, [entry(g, 1, bad)])).status, 422, JSON.stringify(bad));
  assert.equal((await at(c.id, g)).available, 2);
  assert.equal((await ok(t.call('GET', '/admin/distributions', foreign))).total, 0);
});

test('ten people give the last three gifts, and a winner\'s gift is not among them', async () => {
  const c = await campaign(4), g = c.gifts[0]!;
  await stock.transaction(async tx => stock.move(tx, (await at(c.id, g)).id, { type: 'RESERVE', quantity: 1 }, { key: randomUUID() }));
  const replies = await Promise.all(Array.from({ length: 10 }, () => give(c.id, [entry(g, 1)])));
  assert.deepEqual([count(replies, 200), count(replies, 409)], [3, 7]);
  const row = await at(c.id, g);
  assert.deepEqual([row.available, row.reserved, row.distributed], [0, 1, 3]);
});

test('scenario 7: undoing puts the gift back, once, and both stay in the history', async () => {
  const c = await campaign(10), g = c.gifts[0]!;
  const { ids: [id] } = await ok(give(c.id, [entry(g, 4)]));
  assert.equal((await undo(`distributions/${id}`, own)).status, 403);
  assert.deepEqual((await Promise.all([undo(`distributions/${id}`), undo(`distributions/${id}`, central)])).map(r => r.status), [200, 200]);
  assert.deepEqual([(await at(c.id, g)).available, (await at(c.id, g)).distributed], [10, 0]);
  const lines = await db.inventoryTransaction.findMany({ where: { distributionId: id! }, orderBy: { createdAt: 'asc' } });
  assert.deepEqual(lines.map(l => l.quantity), [4, -4]);
  const [shown] = (await ok(t.call('GET', `/admin/distributions?campaignId=${c.id}&state=UNDONE`, own))).items;
  assert.equal(shown.reversed.reason, 'Entered by mistake');
  assert.deepEqual((await ok(t.call('GET', '/admin/inventory/check', boss))).wrong, []);
});

test('scenario 5: return with damaged and missing gifts, then closing', async () => {
  const c = await campaign(400), g = c.gifts[0]!;
  await db.$transaction(async tx => { await tx.centralStock.update({ where: { giftId: g }, data: { available: { increment: 600 } } }); await tx.centralStockTransaction.create({ data: { giftId: g, type: 'ADJUST', availableChange: 600, damagedChange: 0, availableAfter: 600, damagedAfter: 0, reference: 'T', idempotencyKey: randomUUID() } }); });
  await ok(give(c.id, [entry(g, 350)]));
  assert.equal((await close(c.id)).status, 409);
  await finish(c.id);
  assert.match((await close(c.id)).error.message, /50 gifts are not accounted for/);

  assert.equal((await back(c.id, [{ giftId: g, expected: 50, returned: 45, damaged: 3, missing: 2 }])).error.fields?.remarks, 'Say what happened to the damaged or missing gifts.');
  assert.equal((await back(c.id, [{ giftId: g, expected: 50, returned: 51, damaged: 0, missing: 0 }])).status, 422);
  assert.equal((await back(c.id, [{ giftId: g, expected: 60, returned: 45, damaged: 0, missing: 0 }])).status, 409);
  assert.equal((await back(c.id, [{ giftId: g, expected: 50, returned: 45, damaged: 0, missing: 0 }], {}, own)).status, 403);
  // First a part, then the rest, each sent twice.
  const first = randomUUID(), rest = randomUUID();
  for (const _ of [1, 2]) await ok(back(c.id, [{ giftId: g, expected: 50, returned: 20, damaged: 0, missing: 0 }], { requestId: first }));
  for (const _ of [1, 2]) await ok(back(c.id, [{ giftId: g, expected: 30, returned: 25, damaged: 3, missing: 2 }], { requestId: rest, remarks: 'Three broke, two were not there', returnedBy: 'Driver' }));
  assert.equal((await back(c.id, [{ giftId: g, expected: 50, returned: 21, damaged: 0, missing: 0 }], { requestId: first })).status, 409);
  const row = await at(c.id, g);
  assert.deepEqual([await inHouse(g), row.available, row.returned, row.damaged, row.missing], [[645, 3], 0, 45, 3, 2]);
  await ok(close(c.id));
  const view = await ok(t.call('GET', `/admin/campaigns/${c.id}/stock`, brand));
  assert.ok(view.closed);
  const [line] = view.dealers[0].gifts;
  assert.deepEqual([line.total, line.distributed, line.returned, line.damaged, line.missing, line.available], [400, 350, 45, 3, 2, 0]);
  // The same reference in both histories.
  const { items: [saved] } = await ok(t.call('GET', `/admin/central/returns?campaignId=${c.id}`, brand));
  assert.equal((await ok(t.call('GET', `/admin/central/ledger?search=${saved.reference}&type=RETURN`, brand))).total, 1);
  assert.equal(await db.inventoryTransaction.count({ where: { returnId: saved.id } }), 3);

  // Closed means closed, until someone with the right opens it again.
  assert.equal((await give(c.id, [entry(g, 1)])).status, 409);
  assert.equal((await undo(`central/returns/${rest}`)).status, 409);
  assert.equal((await t.call('POST', '/admin/inventory/count', own, { requestId: randomUUID(), campaignId: c.id, dealerId: dealer, giftId: g, expected: 0, counted: 1, reason: 'Found one' })).status, 409);
  assert.equal((await t.call('PUT', `/admin/campaigns/${c.id}/stock/closed`, brand, { closed: false })).status, 422);
  assert.equal((await close(c.id, false, own)).status, 403);
  await ok(close(c.id, false));
  await ok(undo(`central/returns/${rest}`)); await ok(undo(`central/returns/${rest}`));
  assert.deepEqual([await inHouse(g), (await at(c.id, g)).available], [[620, 0], 30]);
  assert.deepEqual([(await ok(t.call('GET', '/admin/inventory/check', boss))).wrong, (await ok(t.call('GET', '/admin/central/check', brand))).wrong], [[], []]);
});

test('a return cannot be undone once its gifts have moved on, and waiting winners block closing', async () => {
  const c = await campaign(5), g = c.gifts[0]!, other = await campaign(0);
  await db.campaignGift.create({ data: { campaignId: other.id, dealerId: dealer, giftId: g, displayOrder: 5 } });
  await stock.transaction(async tx => stock.move(tx, (await at(c.id, g)).id, { type: 'RESERVE', quantity: 1 }, { key: randomUUID() }));
  await finish(c.id);
  const id = randomUUID();
  await ok(back(c.id, [{ giftId: g, expected: 4, returned: 4, damaged: 0, missing: 0 }], { requestId: id }));
  assert.match((await close(c.id)).error.message, /1 won gifts are still waiting/);
  await ok(t.call('POST', '/admin/central/allocations', brand, { requestId: randomUUID(), campaignId: other.id, dealerId: dealer, items: [{ giftId: g, quantity: 2 }] }));
  assert.equal((await undo(`central/returns/${id}`)).status, 409);
  assert.deepEqual([await inHouse(g), (await db.stockReturn.findUniqueOrThrow({ where: { id } })).reversedAt], [[2, 0], null]);
});

test('scenario 8: a number changed behind the ledger\'s back is found', async () => {
  const c = await campaign(5), g = c.gifts[0]!;
  const { id } = await at(c.id, g);
  await db.dealerGiftInventory.update({ where: { id }, data: { available: 4, missing: 1 } });
  assert.deepEqual((await ok(t.call('GET', '/admin/inventory/check', boss))).wrong.length, 1);
  await db.dealerGiftInventory.update({ where: { id }, data: { available: 5, missing: 0 } });
  // The database itself refuses totals that do not add up.
  await assert.rejects(db.dealerGiftInventory.update({ where: { id }, data: { available: 9 } }));
});

test('a photo goes with an entry, and only its own people can open it', async () => {
  const c = await campaign(5), g = c.gifts[0]!;
  const { ids: [id] } = await ok(give(c.id, [entry(g, 1)]));
  const pdf = Buffer.from('%PDF-1.4 test');
  assert.equal((await t.call('PUT', `/admin/distributions/${id}/file`, own, Buffer.from('<html>'), 'application/pdf')).status, 422);
  assert.equal((await t.call('PUT', `/admin/distributions/${id}/file`, foreign, pdf, 'application/pdf')).status, 404);
  await ok(t.call('PUT', `/admin/distributions/${id}/file`, own, pdf, 'application/pdf'));
  const file = (cookie: string) => fetch(`${t.base}/admin/distributions/${id}/file`, { headers: { Cookie: cookie } });
  assert.equal((await file(foreign)).status, 404);
  const res = await file(own);
  assert.match(res.headers.get('content-disposition')!, /^attachment; filename="GD-/);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), pdf);
});

test('deleting: a customer leaves no name, and gifts, campaigns and users take their entries along', async () => {
  const c = await campaign(9, 9), [g, h] = c.gifts as [string, string], k = await campaign(3);
  const mobile = '+919123456780', hash = t.crypto.lookupHash('mobile', mobile);
  const customer = await db.customer.create({ data: { name: 'Gone Person', mobileLookupHash: hash, mobileEncrypted: t.crypto.encrypt(mobile), mobileLast4: '6780' } });
  const { ids } = await ok(give(c.id, [entry(g, 1, { recipientName: 'Gone Person', mobile }), entry(h, 2)]));
  await ok(back(c.id, [{ giftId: g, expected: 8, returned: 1, damaged: 0, missing: 0 }, { giftId: h, expected: 7, returned: 1, damaged: 0, missing: 0 }]));
  await ok(back(k.id, [{ giftId: k.gifts[0]!, expected: 3, returned: 3, damaged: 0, missing: 0 }]));
  const remove = async (kind: string, id: string) => ok(t.call('POST', `/admin/delete/${kind}/${id}`, boss, { confirm: (await ok(t.call('GET', `/admin/delete/${kind}/${id}`, boss))).name }));
  await remove('customers', customer.id);
  const left = await db.giftDistribution.findUniqueOrThrow({ where: { id: ids[0]! } });
  assert.deepEqual([left.recipientName, left.mobileLookupHash, left.quantity], ['Customer deleted', null, 1]);
  await remove('gifts', g);
  assert.deepEqual([await db.giftDistribution.count({ where: { campaignId: c.id } }), await db.stockReturnItem.count({ where: { stockReturn: { campaignId: c.id } } })], [1, 1]);
  await remove('gifts', k.gifts[0]!);
  assert.equal(await db.stockReturn.count({ where: { campaignId: k.id } }), 0);
  const user = await db.user.findFirstOrThrow({ where: { distributions: { some: { campaignId: c.id } } } });
  await db.user.update({ where: { id: user.id }, data: { name: 'Leaving' } });
  await remove('users', user.id);
  await remove('campaigns', c.id);
  assert.equal(await db.giftDistribution.count({ where: { campaignId: c.id } }), 0);
  // What came back stays in the in-house history.
  assert.equal(await db.centralStockTransaction.count({ where: { giftId: h, type: 'RETURN' } }), 1);
  assert.deepEqual([(await ok(t.call('GET', '/admin/inventory/check', boss))).wrong, (await ok(t.call('GET', '/admin/central/check', brand))).wrong], [[], []]);
});
