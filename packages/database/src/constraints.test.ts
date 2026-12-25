// Proves the rules MySQL itself enforces, against a real server, in a database of its own.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createDatabase, type PrismaClient } from './index.js';
import { createTestDatabase } from './testing.js';

let db: PrismaClient;
const start = new Date('2027-01-01T00:00:00.123Z');
const end = new Date('2027-01-31T00:00:00Z');
const hash = (n: number) => String(n).padStart(64, '0');
let seq = 0;

before(async () => { db = createDatabase(await createTestDatabase('bigday_constraints_test'), 10); });
after(() => db?.$disconnect());

/** One campaign, the given number of dealers, one gift with the given stock at each. */
async function setup(stock: number, dealers = 1) {
  const n = ++seq;
  const campaign = await db.campaign.create({ data: { code: `C${n}`, name: 'Test', startsAt: start, endsAt: end } });
  const gift = await db.giftMaster.create({ data: { code: `G${n}`, name: 'Cap' } });
  const inventories = [];
  for (let i = 0; i < dealers; i++) {
    const dealer = await db.dealer.create({ data: { code: `D${n}-${i}`, name: 'Dealer' } });
    const key = { campaignId: campaign.id, dealerId: dealer.id };
    await db.campaignDealer.create({ data: key });
    await db.campaignGift.create({ data: { ...key, giftId: gift.id } });
    inventories.push(await db.dealerGiftInventory.create({ data: { ...key, giftId: gift.id, allocated: stock, available: stock } }));
  }
  return { campaign, gift, inventories };
}
async function participate(campaignId: string, dealerId: string, mobile: number) {
  const customer = await db.customer.upsert({
    where: { mobileLookupHash: hash(mobile) }, update: {},
    create: { name: 'Test', mobileLookupHash: hash(mobile), mobileEncrypted: 'x', mobileLast4: '0000' },
  });
  return db.participation.create({
    data: { reference: randomUUID(), campaignId, dealerId, customerId: customer.id, mobileLookupHash: hash(mobile), consentAt: start },
  });
}
const duplicate = { code: 'P2002' };

test('one mobile number takes part once per campaign, across dealers', async () => {
  const a = await setup(1, 2);
  const b = await setup(1);
  await participate(a.campaign.id, a.inventories[0]!.dealerId, 1);
  await assert.rejects(participate(a.campaign.id, a.inventories[1]!.dealerId, 1), duplicate);
  await participate(b.campaign.id, b.inventories[0]!.dealerId, 1);
});

test('the same number at two dealers at the same moment: only one gets in', async () => {
  const { campaign, inventories } = await setup(1, 2);
  await db.customer.create({ data: { name: 'T', mobileLookupHash: hash(2), mobileEncrypted: 'x', mobileLast4: '0000' } });
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => participate(campaign.id, inventories[i % 2]!.dealerId, 2)));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
});

test('a dealer outside the campaign is refused', async () => {
  const a = await setup(1);
  const b = await setup(1);
  await assert.rejects(participate(a.campaign.id, b.inventories[0]!.dealerId, 3), { code: 'P2003' });
});

test('one spin per participation and one issuance per spin', async () => {
  const { campaign, inventories } = await setup(5);
  const inventoryId = inventories[0]!.id;
  const p = await participate(campaign.id, inventories[0]!.dealerId, 4);
  const spin = { participationId: p.id, inventoryId, giftName: 'Cap', strategy: 'UNIFORM_ELIGIBLE' as const };
  const result = await db.spinResult.create({ data: spin });
  await assert.rejects(db.spinResult.create({ data: spin }), duplicate);
  await db.giftIssuance.create({ data: { spinResultId: result.id } });
  await assert.rejects(db.giftIssuance.create({ data: { spinResultId: result.id } }), duplicate);
  await assert.rejects(db.giftIssuance.update({ where: { spinResultId: result.id }, data: { status: 'ISSUED' } }), /chk_issuance_closed/);
});

test('stock cannot go negative or stop adding up', async () => {
  const { inventories } = await setup(0);
  const where = { id: inventories[0]!.id };
  await assert.rejects(db.dealerGiftInventory.update({ where, data: { available: { decrement: 1 }, reserved: { increment: 1 } } }), /chk_inventory/);
  await assert.rejects(db.dealerGiftInventory.update({ where, data: { available: 5 } }), /chk_inventory_balance/);
});

test('reserve, collect and release keep the balance', async () => {
  const { inventories } = await setup(2);
  const where = { id: inventories[0]!.id };
  const reserve = { available: { decrement: 1 }, reserved: { increment: 1 } };
  await db.dealerGiftInventory.update({ where, data: reserve });
  const issued = await db.dealerGiftInventory.update({ where, data: { reserved: { decrement: 1 }, issued: { increment: 1 } } });
  assert.deepEqual([issued.available, issued.reserved, issued.issued], [1, 0, 1]);
  await db.dealerGiftInventory.update({ where, data: reserve });
  const released = await db.dealerGiftInventory.update({ where, data: { reserved: { decrement: 1 }, available: { increment: 1 } } });
  assert.deepEqual([released.available, released.reserved, released.issued], [1, 0, 1]);
});

test('40 simultaneous reservations against 10 in stock: exactly 10 succeed', async () => {
  const { inventories } = await setup(10);
  const id = inventories[0]!.id;
  const counts = await Promise.all(Array.from({ length: 40 }, () => db.$transaction(tx =>
    tx.dealerGiftInventory.updateMany({ where: { id, available: { gt: 0 } }, data: { available: { decrement: 1 }, reserved: { increment: 1 } } }),
  { maxWait: 20_000, timeout: 20_000 })));
  assert.equal(counts.reduce((n, r) => n + r.count, 0), 10);
  const row = await db.dealerGiftInventory.findUniqueOrThrow({ where: { id } });
  assert.deepEqual([row.available, row.reserved], [0, 10]);
});

test('ledger: an event is applied once, and zero movements are refused', async () => {
  const { inventories } = await setup(1);
  const row = { inventoryId: inventories[0]!.id, type: 'RESERVE' as const, quantity: 1, availableAfter: 0, reservedAfter: 1, issuedAfter: 0, idempotencyKey: 'reserve:1' };
  await db.inventoryTransaction.create({ data: row });
  await assert.rejects(db.inventoryTransaction.create({ data: row }), duplicate);
  await assert.rejects(db.inventoryTransaction.create({ data: { ...row, quantity: 0, idempotencyKey: 'reserve:2' } }), /chk_ledger_quantity/);
  await assert.rejects(db.inventoryTransaction.create({ data: { ...row, quantity: -1, idempotencyKey: 'reserve:3' } }), /chk_ledger_quantity/);
});

test('times are kept in UTC, and a campaign must end after it starts', async () => {
  const { campaign } = await setup(1);
  assert.equal((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).startsAt.toISOString(), start.toISOString());
  const [raw] = await db.$queryRawUnsafe<{ t: string }[]>('SELECT CAST(starts_at AS CHAR) AS t FROM campaigns WHERE id = ?', campaign.id);
  assert.equal(raw!.t, '2027-01-01 00:00:00.123');
  await assert.rejects(db.campaign.update({ where: { id: campaign.id }, data: { endsAt: start } }), /chk_campaign_dates/);
});
