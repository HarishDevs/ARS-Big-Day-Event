// In-house gift stock, suppliers and purchases over real HTTP and MySQL, with several people at once.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import type { PurchaseDetail } from '@bigday/shared-types';
import { ok, startTestApi, type Reply, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, brand: string, other: string, boss: string, supplier: string;
let n = 0;
const many = <T>(count: number, work: (i: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, i) => work(i)));
const count = (replies: Reply[], status: number) => replies.filter(r => r.status === status).length;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000200000002008060000007a7a', 'hex');

before(async () => {
  t = await startTestApi('bigday_central_test');
  ({ db } = t);
  [brand, other, boss] = await Promise.all([t.sessionFor('BRANDING_ADMIN'), t.sessionFor('BRANDING_ADMIN'), t.sessionFor('SUPER_ADMIN')]);
  supplier = (await ok(t.call('POST', '/admin/suppliers', brand, { name: 'Gift House', phone: '+91 44 2345 6789', contactPerson: 'Ravi' }), 201)).id;
});
after(() => t?.stop());

const gift = async (status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE') => (await db.giftMaster.create({ data: { code: `G-${++n}`, name: `Gift ${n}`, status } })).id;
const change = (kind: string, giftId: string, quantity: unknown, extra: object = {}, cookie = brand) => t.call('POST', '/admin/central/change', cookie, { kind, giftId, quantity, requestId: randomUUID(), reason: 'Because', ...extra });
const totals = async (giftId: string) => { const s = await db.centralStock.findUnique({ where: { giftId } }); return [s?.available ?? 0, s?.damaged ?? 0]; };
const ledger = async (giftId: string) => (await db.centralStockTransaction.findMany({ where: { giftId }, orderBy: { id: 'asc' } })).map(r => [r.type, r.availableChange, r.damagedChange]);
const row = async (giftId: string) => (await ok(t.call('GET', '/admin/central/stock?pageSize=100', brand))).items.find((r: any) => r.gift.id === giftId);
const order = (items: [giftId: string, quantity: number, unitPrice?: string, tax?: string][], extra: object = {}) =>
  ({ requestId: randomUUID(), supplierId: supplier, purchaseDate: '2026-12-20', items: items.map(([giftId, quantity, unitPrice = '10', tax = '']) => ({ giftId, quantity, unitPrice, tax })), ...extra });
const buy = (items: Parameters<typeof order>[0], extra: object = {}): Promise<PurchaseDetail> => ok(t.call('POST', '/admin/purchases', brand, order(items, extra)), 201);
const deliver = (p: PurchaseDetail, amounts: [received: number, damaged?: number][], extra: object = {}, cookie = brand) =>
  t.call('POST', `/admin/purchases/${p.id}/receipts`, cookie, { requestId: randomUUID(), receivedOn: '2026-12-21', items: amounts.map(([received, damaged = 0], i) => ({ itemId: p.items[i]!.id, received, damaged })), ...extra });
const reverse = (p: PurchaseDetail, receiptId: string) => t.call('POST', `/admin/purchases/${p.id}/receipts/${receiptId}/reverse`, brand, { reason: 'Entered twice' });
const allMatch = async () => assert.deepEqual((await ok(t.call('GET', '/admin/central/check', brand))).wrong, []);

test('scenario 1: buying 1,000 gifts puts 1,000 in stock, but only when they have arrived', async () => {
  const g = await gift();
  const p = await buy([[g, 1000, '125.50', '6275']]);
  assert.equal(p.total, '131775.00');
  assert.equal(p.status, 'ORDERED');
  assert.deepEqual(await totals(g), [0, 0]);
  const done: PurchaseDetail = await ok(deliver(p, [[1000]]));
  assert.equal(done.status, 'RECEIVED');
  assert.deepEqual(await totals(g), [1000, 0]);
  const { items } = await ok(t.call('GET', `/admin/central/ledger?giftId=${g}`, brand));
  assert.deepEqual(items.map((r: any) => [r.type, r.availableChange, r.availableAfter, r.purchaseId, r.reference]), [['RECEIVE', 1000, 1000, p.id, done.receipts[0]!.reference]]);
  assert.equal((await row(g)).received, 1000);
  await allMatch();
});

test('deliveries: in parts, with damaged ones apart, replacements allowed, never more than was ordered', async () => {
  const [a, b] = [await gift(), await gift()];
  const p = await buy([[a, 100], [b, 10]]);
  let now: PurchaseDetail = await ok(deliver(p, [[60, 5], [0]]));
  assert.equal(now.status, 'PARTLY_RECEIVED');
  assert.deepEqual([await totals(a), await totals(b)], [[55, 5], [0, 0]]);
  const tooMany = await deliver(p, [[46], [11]]);
  assert.equal(tooMany.status, 422);
  assert.deepEqual(tooMany.error.fields, { 'items.0.received': 'Only 45 still to come.', 'items.1.received': 'Only 10 still to come.' });
  now = await ok(deliver(p, [[40], [10]]));
  assert.equal(now.status, 'RECEIVED');
  now = await ok(deliver(p, [[5], [0]]));
  assert.deepEqual([await totals(a), await totals(b)], [[100, 5], [10, 0]]);
  assert.equal((await deliver(p, [[1], [0]])).status, 422);
  for (const bad of [[[0], [0]], [[1, 2], [0]], [[-1], [1]], [[1.5], [0]]]) assert.equal((await deliver(p, bad as any)).status, 422);
  assert.ok((await deliver(p, [[0], [1]], { receivedOn: '2099-01-01' })).error.fields?.receivedOn);
  await allMatch();
});

test('deliveries: the same one sent 6 times counts once; two people cannot both receive the last gifts', async () => {
  const g = await gift(), p = await buy([[g, 10]]);
  const requestId = randomUUID();
  assert.equal(count(await many(6, () => deliver(p, [[4]], { requestId })), 200), 6);
  assert.deepEqual(await totals(g), [4, 0]);
  assert.equal((await deliver(p, [[5]], { requestId })).status, 409);
  const race = await many(5, i => deliver(p, [[4]], {}, i % 2 ? brand : other));
  assert.deepEqual([count(race, 200), count(race, 422)], [1, 4]);
  assert.deepEqual(await totals(g), [8, 0]);
  await allMatch();
});

test('reversing a delivery: both lines stay, once only, and not if the gifts are gone', async () => {
  const g = await gift(), p = await buy([[g, 20]]);
  const first: PurchaseDetail = await ok(deliver(p, [[20, 2]]));
  const id = first.receipts[0]!.id;
  assert.equal((await t.call('POST', `/admin/purchases/${p.id}/cancel`, brand, { reason: 'Mistake' })).status, 409);
  await many(4, () => ok(reverse(p, id)));
  assert.deepEqual(await totals(g), [0, 0]);
  assert.deepEqual(await ledger(g), [['RECEIVE', 18, 2], ['RECEIVE_REVERSAL', -18, -2]]);
  const again: PurchaseDetail = await ok(deliver(p, [[20]]));
  await ok(change('WRITE_OFF', g, 1));
  assert.equal((await reverse(p, again.receipts[1]!.id)).status, 409);
  assert.deepEqual(await totals(g), [19, 0]);
  await allMatch();
});

test('purchases: goods cannot change after a delivery, the invoice number can; nothing changes after cancelling', async () => {
  const [g, h] = [await gift(), await gift()];
  const p = await buy([[g, 5, '10.10', '0.05']]);
  const put = (body: object) => t.call('PUT', `/admin/purchases/${p.id}`, brand, body);
  const { requestId: _, ...base } = order([[g, 5, '10.10', '0.05']]);
  const line = (giftId: string, quantity: number, unitPrice: string) => ({ ...base, items: [{ giftId, quantity, unitPrice }] });
  assert.equal((await ok(put(line(h, 3, '0.10')))).total, '0.30');
  const back: PurchaseDetail = await ok(put(base));
  assert.equal(back.total, '50.55');
  await ok(deliver(back, [[1]]));
  assert.equal((await put(line(g, 6, '10.10'))).status, 409);
  assert.equal((await ok(put({ ...base, invoiceNumber: 'INV-1' }))).invoiceNumber, 'INV-1');
  const q = await buy([[g, 1]]);
  assert.ok((await t.call('PUT', `/admin/purchases/${q.id}`, brand, { ...base, invoiceNumber: 'inv-1' })).error.fields?.invoiceNumber);
  assert.equal((await ok(t.call('POST', `/admin/purchases/${q.id}/cancel`, brand, { reason: 'Not needed' }))).status, 'CANCELLED');
  assert.equal((await t.call('PUT', `/admin/purchases/${q.id}`, brand, base)).status, 409);
  assert.equal((await deliver(q, [[1]])).status, 409);
});

test('purchases: changing the gifts while a delivery is saved never leaves them apart', async () => {
  for (let i = 0; i < 6; i++) {
    const [g, h] = [await gift(), await gift()], p = await buy([[g, 5]]);
    const { requestId: _, ...swap } = order([[h, 7]]);
    const [put, got] = await Promise.all([t.call('PUT', `/admin/purchases/${p.id}`, other, swap), deliver(p, [[5]])]);
    assert.deepEqual([put.status, got.status].sort(), [200, 409], JSON.stringify([put.error, got.error]));
    assert.deepEqual(await totals(g), got.status === 200 ? [5, 0] : [0, 0]);
  }
});

test('purchases: the same invoice entered twice at once is refused; so are wrong amounts and gifts', async () => {
  const g = await gift(), off = await gift('INACTIVE');
  const same = await many(5, () => t.call('POST', '/admin/purchases', brand, order([[g, 1]], { invoiceNumber: 'TWICE' })));
  assert.deepEqual([count(same, 201), count(same, 409)], [1, 4]);
  const body = order([[g, 1]]);
  const repeat = await many(3, () => t.call('POST', '/admin/purchases', brand, body));
  assert.equal(new Set(repeat.map(r => r.data.id)).size, 1);
  for (const bad of [order([]), order([[g, 0]]), order([[g, 1, '1.234']]), order([[g, 1, '-1']]), order([[g, 1, '']]), order([[g, 1], [g, 2]]), order([[off, 1]]), order([[g, 1]], { supplierId: randomUUID() }), order([[g, 1]], { purchaseDate: '' })])
    assert.equal((await t.call('POST', '/admin/purchases', brand, bad)).status, 422, JSON.stringify(bad));
});

test('changes by hand: opening once, count, damage, loss, disposal, never below zero', async () => {
  const g = await gift();
  const opened = await many(4, () => change('OPENING', g, 100));
  assert.deepEqual([count(opened, 200), count(opened, 409)], [1, 3]);
  assert.deepEqual(await ok(change('DAMAGE', g, 10)), { available: 90, damaged: 10 });
  await ok(change('WRITE_OFF', g, 5));
  await ok(change('DISPOSE', g, 4));
  assert.equal((await change('DISPOSE', g, 7)).status, 409);
  assert.equal((await change('DAMAGE', g, 86)).error.fields?.quantity, 'Only 85 available.');
  assert.equal((await change('ADJUST', g, 80, { expected: 90 })).status, 409);
  await ok(change('ADJUST', g, 88, { expected: 85 }));
  await ok(change('ADJUST', g, 88, { expected: 88 }));
  assert.deepEqual(await totals(g), [88, 6]);
  assert.deepEqual(await ledger(g), [['OPENING', 100, 0], ['DAMAGE', -10, 10], ['WRITE_OFF', -5, 0], ['DISPOSE', 0, -4], ['ADJUST', 3, 0]]);
  for (const bad of [change('WRITE_OFF', g, 1, { reason: '' }), change('WRITE_OFF', g, 0), change('WRITE_OFF', g, '3'), change('ALLOCATE', g, 1)]) assert.equal((await bad).status, 422);
  assert.equal((await change('OPENING', await gift('INACTIVE'), 5)).status, 409);
  assert.equal((await change('OPENING', randomUUID(), 5)).status, 404);
  await allMatch();
});

test('changes by hand: 24 people at once cannot take more than there is; a repeated request counts once', async () => {
  const g = await gift();
  await ok(change('OPENING', g, 10));
  // Each must get a proper answer: with the wrong order of locks some got an error 500, although the stock stayed right.
  const taken = await many(24, () => change('WRITE_OFF', g, 3));
  assert.deepEqual([count(taken, 200), count(taken, 409)], [3, 21], taken.map(r => r.status).join());
  assert.deepEqual(await totals(g), [1, 0]);
  const requestId = randomUUID();
  assert.equal(count(await many(4, () => change('DAMAGE', g, 1, { requestId })), 200), 4);
  assert.deepEqual(await totals(g), [0, 1]);
  assert.equal((await change('DAMAGE', g, 2, { requestId })).status, 409);
  assert.equal((await change('DAMAGE', g, 1, { requestId }, other)).status, 409);
  await allMatch();
});

test('the list: low, out and healthy stock, and the details of a gift', async () => {
  const g = await gift();
  const levels = async () => { const found: string[] = []; for (const level of ['OK', 'LOW', 'OUT']) if ((await ok(t.call('GET', `/admin/central/stock?pageSize=100&level=${level}`, brand))).items.some((r: any) => r.gift.id === g)) found.push(level); return [...found, (await row(g)).level].join(); };
  assert.equal(await levels(), 'OUT,OUT');
  const details = (body: object) => t.call('PUT', `/admin/central/gifts/${g}`, brand, { unit: 'Box', unitCost: '99.5', supplierId: supplier, minimum: 5, ...body });
  await ok(details({}));
  assert.equal(await levels(), 'OUT,OUT');
  await ok(change('OPENING', g, 5));
  assert.equal(await levels(), 'LOW,LOW');
  await ok(details({ minimum: 4 }));
  assert.equal(await levels(), 'OK,OK');
  const r = await row(g);
  assert.deepEqual([r.unit, r.unitCost, r.supplier.name, r.minimum, r.isNew], ['Box', '99.50', 'Gift House', 4, false]);
  assert.equal((await details({ supplierId: randomUUID() })).status, 422);
  await ok(details({ minimum: 0, unitCost: '', supplierId: '' }));
  assert.equal(await levels(), 'OK,OK');
});

test('suppliers: names are used once, the phone number is encrypted and never in the audit log', async () => {
  assert.ok((await t.call('POST', '/admin/suppliers', brand, { name: 'GIFT house' })).error.fields?.name);
  const s = await db.giftSupplier.findUniqueOrThrow({ where: { id: supplier } });
  assert.ok(!s.phoneEncrypted!.includes('2345'));
  assert.equal((await ok(t.call('GET', '/admin/suppliers?search=ravi', brand))).items[0].phone, '+91 44 2345 6789');
  assert.ok(!JSON.stringify(await db.auditLog.findMany({ where: { entityType: 'supplier' } })).includes('2345 6789'));
});

test('invoices: PDF or picture, only for those who see prices, always as a download', async () => {
  const p = await buy([[await gift(), 1]]), url = `/admin/purchases/${p.id}/invoice`;
  assert.equal((await t.call('GET', url, brand)).status, 404);
  for (const [body, type] of [[Buffer.from('<html>'), 'application/pdf'], [Buffer.from('%PDF-1.7 x'), 'text/html']] as const) assert.equal((await t.call('PUT', url, brand, body, type)).status, 422);
  await ok(t.call('PUT', url, brand, PNG, 'image/png'));
  await ok(t.call('PUT', url, brand, Buffer.from('%PDF-1.7 hello'), 'application/pdf'));
  const get = (cookie?: string) => fetch(t.base + url, { headers: cookie ? { Cookie: cookie } : {} });
  const file = await get(brand);
  assert.equal(await file.text(), '%PDF-1.7 hello');
  assert.match(file.headers.get('content-disposition')!, /^attachment; filename="PU-[0-9A-F]{12}\.pdf"$/);
  assert.match(file.headers.get('cache-control')!, /no-store/);
  assert.equal((await get()).status, 401);
  assert.equal((await get(await t.sessionFor('CENTRAL_COORDINATOR'))).status, 403);
  assert.equal((await ok(t.call('GET', `/admin/purchases/${p.id}`, brand))).hasInvoice, true);
});

test('gifts: an SKU is used once, but gifts that share one from before can still be saved', async () => {
  const make = (sku: string, name = `Sku ${++n}`) => t.call('POST', '/admin/gifts', brand, { code: `S-${++n}`, name, sku });
  const race = await many(4, () => make('CAP-1'));
  assert.deepEqual([count(race, 201), count(race, 409)], [1, 3]);
  await db.giftMaster.createMany({ data: [{ code: 'OLD-1', name: 'Old 1', sku: 'OLD' }, { code: 'OLD-2', name: 'Old 2', sku: 'OLD' }] });
  const { id } = await db.giftMaster.findUniqueOrThrow({ where: { code: 'OLD-1' } });
  await ok(t.call('PUT', `/admin/gifts/${id}`, brand, { name: 'Old one', sku: 'OLD' }));
  assert.ok((await t.call('PUT', `/admin/gifts/${id}`, brand, { name: 'Old one', sku: 'CAP-1' })).error.fields?.sku);
});

test('deleting: a gift leaves its purchases, a user leaves only the name, and everything still adds up', async () => {
  const [g, h] = [await gift(), await gift()];
  const both: PurchaseDetail = await buy([[g, 10, '5'], [h, 4, '7']]), alone = await buy([[g, 1]]);
  await ok(deliver(both, [[10], [2]])); await ok(deliver(alone, [[1]]));
  await ok(t.call('PUT', `/admin/purchases/${alone.id}/invoice`, brand, PNG, 'image/png'));
  const { name } = await db.giftMaster.findUniqueOrThrow({ where: { id: g } });
  const preview = await ok(t.call('GET', `/admin/delete/gifts/${g}`, boss));
  assert.deepEqual(preview.counts.map((c: any) => c.count), [11, 2]);
  await ok(t.call('POST', `/admin/delete/gifts/${g}`, boss, { confirm: name }));
  assert.equal((await t.call('GET', `/admin/purchases/${alone.id}`, brand)).status, 404);
  const left: PurchaseDetail = await ok(t.call('GET', `/admin/purchases/${both.id}`, brand));
  assert.deepEqual([left.total, left.status, left.items.length, left.receipts[0]!.items.length], ['28.00', 'PARTLY_RECEIVED', 1, 1]);
  const { actorUserId } = await db.centralStockTransaction.findFirstOrThrow({ where: { giftId: h } });
  const user = await db.user.findUniqueOrThrow({ where: { id: actorUserId! } });
  await ok(t.call('POST', `/admin/delete/users/${user.id}`, boss, { confirm: user.name }));
  assert.equal((await ok(t.call('GET', `/admin/central/ledger?giftId=${h}`, boss))).items[0].by, null);
  assert.deepEqual((await ok(t.call('GET', '/admin/central/check', boss))).wrong, []);
});
