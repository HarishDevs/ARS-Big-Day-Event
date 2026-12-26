// Deleting for good, over real HTTP and MySQL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { StockService } from './inventory/stock.service.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, boss: string, n = 0;
const DAY = 86_400_000;
before(async () => { t = await startTestApi('bigday_deleting_test'); ({ db } = t); boss = await t.sessionFor('SUPER_ADMIN'); });
after(() => t?.stop());

const post = (path: string, body: object, cookie = boss) => t.call('POST', path, cookie, body);
const preview = (kind: string, id: string) => ok(t.call('GET', `/admin/delete/${kind}/${id}`, boss));
const remove = (kind: string, id: string, confirm: string, cookie = boss) => post(`/admin/delete/${kind}/${id}`, { confirm }, cookie);
const stockIsRight = async () => assert.deepEqual((await ok(t.call('GET', '/admin/inventory/check', boss))).wrong, []);

/** Two dealers, two gifts, 10 of each everywhere, 2 moved from the first dealer to the second. */
async function world() {
  const k = ++n;
  const picture = async () => (await db.fileAsset.create({ data: { mimeType: 'image/png', sizeBytes: 1, sha256: 'x', content: { create: { bytes: Buffer.from('x') } } } })).id;
  const pictures = [await picture(), await picture(), await picture()] as const;
  const [a, b] = await Promise.all(['A', 'B'].map(c => db.dealer.create({ data: { code: `${c}${k}`, name: `Dealer ${c} ${k}` } })));
  const [cap, pen] = [await db.giftMaster.create({ data: { code: `CAP${k}`, name: `Cap ${k}`, imageId: pictures[0] } }), await db.giftMaster.create({ data: { code: `PEN${k}`, name: `Pen ${k}` } })];
  const campaign = await db.campaign.create({ data: { code: `C${k}`, name: `Campaign  ${k}`, status: 'ACTIVE', termsAndConditions: 'T', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: [{ dealerId: a!.id }, { dealerId: b!.id }] }, branding: { create: { scopeKey: `scope-${k}`, bannerId: pictures[1] } } } });
  await db.campaignGift.createMany({ data: [a!, b!].flatMap(d => [cap, pen].map(g => ({ campaignId: campaign.id, dealerId: d.id, giftId: g.id, displayImageId: g === pen ? pictures[2] : null }))) });
  for (const d of [a!, b!]) for (const g of [cap, pen]) await ok(post('/admin/inventory/add', { requestId: randomUUID(), campaignId: campaign.id, dealerId: d.id, giftId: g.id, quantity: 10 }));
  await ok(post('/admin/inventory/transfers', { requestId: randomUUID(), campaignId: campaign.id, fromDealerId: a!.id, toDealerId: b!.id, items: [{ giftId: cap.id, quantity: 2 }], giftId: cap.id, quantity: 2, reason: null }));
  return { k, a: a!, b: b!, cap, pen, campaign, pictures };
}
type World = Awaited<ReturnType<typeof world>>;
/** A customer with everything that can belong to one. Pass a mobile number to let someone take part again. */
async function visit(w: World, dealerId: string, giftId: string | null, end?: 'issue' | 'cancel', mobile = `+919${String(++n).padStart(9, '0')}`) {
  const mobileLookupHash = t.crypto.lookupHash('mobile', mobile), mobileEncrypted = t.crypto.encrypt(mobile);
  const customer = await db.customer.upsert({ where: { mobileLookupHash }, update: {}, create: { name: `Customer ${n}`, mobileLookupHash, mobileEncrypted, mobileLast4: mobile.slice(-4) } });
  const place = { campaignId: w.campaign.id, dealerId };
  const p = await db.participation.create({ data: { ...place, reference: `BD-D${++n}`, customerId: customer.id, mobileLookupHash, consentAt: new Date(), lead: { create: { customerName: customer.name, outbox: { create: { status: 'SUCCESS', salesforceLeadId: `00Q${n}`, logs: { create: { attempt: 1, status: 'SUCCESS' } } } } } } } });
  await db.customerSession.create({ data: { ...place, tokenHash: randomUUID(), mobileLookupHash, mobileEncrypted, customerId: customer.id, expiresAt: new Date(Date.now() + DAY) } });
  await db.otpVerification.create({ data: { ...place, mobileLookupHash, mobileEncrypted, codeHash: 'x', maxAttempts: 5, expiresAt: new Date(), resendAfter: new Date(), deliveries: { create: { provider: 'test' } } } });
  if (giftId) {
    const stock = t.app.get(StockService, { strict: false });
    const { id: inventoryId } = await db.dealerGiftInventory.findFirstOrThrow({ where: { ...place, giftId } });
    const won = await stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'Won', strategy: 'UNIFORM_ELIGIBLE', reservationDays: null }));
    if (end) await ok(post(`/admin/collections/${won!.issuanceId}/${end}`, { remarks: 'Given to the brother' }));
  }
  return { customer, mobile, participation: p };
}
const stockOf = (w: World, dealerId: string, giftId: string) => db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId: w.campaign.id, dealerId, giftId }, select: { id: true, available: true, reserved: true, issued: true } });

test('only a Super Admin can delete, and only after typing the name', async () => {
  const w = await world();
  for (const role of ['CENTRAL_COORDINATOR', 'DEALER_COORDINATOR', 'BRANDING_ADMIN'] as const) assert.equal((await remove('campaigns', w.campaign.id, w.campaign.name, await t.sessionFor(role, [w.a.id]))).status, 403);
  const wrong = await remove('campaigns', w.campaign.id, w.campaign.code);
  assert.equal(wrong.status, 422); assert.match(wrong.error.fields!.confirm!, /Type the name/);
  assert.equal((await remove('campaigns', w.campaign.id, '')).status, 422);
  assert.equal((await remove('campaigns', randomUUID(), 'x')).status, 404);
  assert.equal((await remove('files', w.campaign.id, 'x')).status, 404);
  assert.ok(await db.campaign.findUnique({ where: { id: w.campaign.id } }));
  // Capitals and extra spaces do not matter.
  await ok(remove('campaigns', w.campaign.id, ` CAMPAIGN ${w.k} `));
});

test('campaign: everything in it goes, and other campaigns, customers and pictures stay', async () => {
  const w = await world(), other = await world();
  const loyal = await visit(w, w.a.id, w.cap.id, 'issue');
  await visit(other, other.a.id, other.cap.id, undefined, loyal.mobile);
  await visit(w, w.a.id, w.pen.id); await visit(w, w.b.id, null); await visit(w, w.b.id, w.cap.id, 'cancel');
  const { counts, notes } = await preview('campaigns', w.campaign.id);
  assert.deepEqual(counts.map((c: { count: number }) => c.count), [4, 3, 1, 1, 38]);
  assert.match(notes.join(' '), /running now.*4 leads were already sent to Salesforce/s);
  await ok(remove('campaigns', w.campaign.id, w.campaign.name));
  const where = { campaignId: w.campaign.id };
  const left = await Promise.all([db.campaign.count({ where: { id: w.campaign.id } }), db.campaignDealer.count({ where }), db.campaignGift.count({ where }), db.dealerGiftInventory.count({ where }), db.participation.count({ where }), db.inventoryTransfer.count({ where }), db.otpVerification.count({ where }), db.customerSession.count({ where }), db.brandingSetting.count({ where })]);
  assert.deepEqual(left, Array(9).fill(0));
  assert.deepEqual(await Promise.all([db.participation.count({ where: { campaignId: other.campaign.id } }), db.customer.count({ where: { id: loyal.customer.id } }), db.customer.count({ where: { participations: { none: {} } } })]), [1, 1, 0]);
  assert.deepEqual(await Promise.all([db.customerLead.count(), db.salesforceSyncLog.count(), db.giftIssuance.count()]), [1, 1, 1], 'only the other campaign has any left');
  // The gift master still shows the first picture. The banner and the wheel's own picture are not used any more.
  assert.deepEqual((await db.fileAsset.findMany({ where: { id: { in: [...w.pictures] } } })).map(f => f.id), [w.pictures[0]]);
  assert.equal((await t.call('GET', `/play/campaigns/${w.campaign.code}/${w.a.code}`)).status, 404);
  await stockIsRight();
  const log = await db.auditLog.findFirstOrThrow({ where: { action: 'campaign.delete', entityId: w.campaign.id } });
  assert.deepEqual(log.after, { name: w.campaign.name, entries: 4, customers: 3, stockLines: 4 });
});

test('dealer: the other dealer keeps the stock that was moved, and the audit log keeps the name', async () => {
  const w = await world();
  await visit(w, w.a.id, w.cap.id); await visit(w, w.b.id, w.cap.id, 'issue');
  const helper = await t.sessionFor('DEALER_COORDINATOR', [w.a.id]);
  assert.ok((await preview('dealers', w.a.id)).counts.some((c: { label: string; count: number }) => c.label.startsWith('Users') && c.count === 1));
  await ok(remove('dealers', w.a.id, w.a.name));
  const { id, ...cap } = await stockOf(w, w.b.id, w.cap.id);
  assert.deepEqual(cap, { available: 11, reserved: 0, issued: 1 });
  const moved = await db.inventoryTransaction.findFirstOrThrow({ where: { inventoryId: id, type: 'TRANSFER_IN' } });
  assert.deepEqual([moved.transferId, moved.reason], [null, `Moved from or to ${w.a.name}, since deleted`]);
  await stockIsRight();
  const lines = await ok(t.call('GET', '/admin/reports/audit?pageSize=100', boss));
  assert.ok(lines.items.some((r: string[]) => r[2] === 'dealer.delete' && r[4] === w.a.name));
  assert.ok(lines.items.filter((r: string[]) => r[2] === 'inventory.add' && r[4] === w.a.name).length >= 2, 'older lines still name the dealer');
  assert.deepEqual((await ok(t.call('GET', '/admin/auth/me', helper))).dealers, []);
  assert.equal(await db.participation.count({ where: { campaignId: w.campaign.id } }), 1);
});

test('gift: taken off every wheel with its winners, and other gifts stay', async () => {
  const w = await world();
  await visit(w, w.a.id, w.cap.id, 'issue'); const keeps = await visit(w, w.a.id, w.pen.id); const waits = await visit(w, w.b.id, null);
  await ok(remove('gifts', w.cap.id, w.cap.name));
  assert.deepEqual((await db.participation.findMany({ where: { campaignId: w.campaign.id } })).map(p => p.id).sort(), [keeps.participation.id, waits.participation.id].sort());
  assert.deepEqual(await Promise.all([db.campaignGift.count({ where: { campaignId: w.campaign.id } }), db.inventoryTransfer.count({ where: { campaignId: w.campaign.id } }), db.fileAsset.count({ where: { id: w.pictures[0] } })]), [2, 0, 0]);
  await stockIsRight();
});

test('customer: gone from every campaign, a waiting gift returns, a given one stays counted, and the number can play again', async () => {
  const w = await world(), v = await world();
  const { customer, mobile } = await visit(w, w.a.id, w.cap.id);
  await visit(v, v.a.id, v.cap.id, 'issue', mobile);
  const rows = await ok(t.call('GET', `/admin/reports/customers?campaignId=${w.campaign.id}`, boss));
  assert.deepEqual(rows.customers, [customer.id]);
  assert.equal((await ok(t.call('GET', `/admin/reports/customers?campaignId=${w.campaign.id}`, await t.sessionFor('DEALER_COORDINATOR', [w.a.id])))).customers, undefined);
  await ok(remove('customers', customer.id, customer.name));
  const { id, ...back } = await stockOf(w, w.a.id, w.cap.id);
  assert.deepEqual(back, { available: 8, reserved: 0, issued: 0 });
  assert.deepEqual((({ id: _, ...s }) => s)(await stockOf(v, v.a.id, v.cap.id)), { available: 7, reserved: 0, issued: 1 });
  await stockIsRight();
  const hash = t.crypto.lookupHash('mobile', mobile);
  assert.deepEqual(await Promise.all([db.customer.count({ where: { id: customer.id } }), db.participation.count({ where: { mobileLookupHash: hash } }), db.otpVerification.count({ where: { mobileLookupHash: hash } }), db.customerSession.count({ where: { mobileLookupHash: hash } })]), [0, 0, 0, 0]);
  const ledger = await db.inventoryTransaction.findMany({ where: { inventoryId: id, type: { in: ['RESERVE', 'RELEASE'] } } });
  assert.deepEqual(ledger.map(l => [l.spinResultId, l.reason]), [[null, 'Customer deleted'], [null, 'Customer deleted']]);
  const log = JSON.stringify(await db.auditLog.findFirstOrThrow({ where: { action: 'customer.delete' } }));
  assert.ok(!log.includes(customer.name) && !log.includes(mobile.slice(3)));
  assert.equal((await visit(w, w.b.id, w.cap.id, undefined, mobile)).customer.name.length > 0, true);
});

test('user: what they did stays with their name, but not yourself and never the last Super Admin', async () => {
  const w = await world();
  const cookie = await t.sessionFor('CENTRAL_COORDINATOR', [w.a.id, w.b.id]);
  const { userId } = await db.adminSession.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
  await db.user.update({ where: { id: userId }, data: { name: 'Leaving Person' } });
  await db.adminCode.create({ data: { userId, codeHash: 'x', maxAttempts: 5, provider: 'test', expiresAt: new Date() } });
  const { cap, a, b, campaign } = w;
  await ok(post('/admin/inventory/transfers', { requestId: randomUUID(), campaignId: campaign.id, fromDealerId: a.id, toDealerId: b.id, giftId: cap.id, items: [{ giftId: cap.id, quantity: 1 }], quantity: 1, reason: null }, cookie));
  await ok(remove('users', userId, 'leaving person'));
  assert.equal((await t.call('GET', '/admin/auth/me', cookie)).status, 401);
  await stockIsRight();
  const lines = await ok(t.call('GET', '/admin/reports/audit?search=Leaving', boss));
  assert.ok(lines.items.some((r: string[]) => r[1] === 'Leaving Person' && r[2] === 'inventory.transfer'));
  assert.equal((await t.call('GET', '/admin/inventory/ledger?pageSize=100', boss)).status, 200);
  const me = (await ok(t.call('GET', '/admin/auth/me', boss)));
  assert.equal((await remove('users', me.id, me.name)).status, 409);
});

test('two Super Admins deleting each other at the same moment: one stays', async () => {
  const two = [await t.sessionFor('SUPER_ADMIN'), await t.sessionFor('SUPER_ADMIN')];
  const ids = await Promise.all(two.map(async c => (await ok(t.call('GET', '/admin/auth/me', c))).id as string));
  // Nobody else may be a Super Admin during this test.
  await db.user.updateMany({ where: { id: { notIn: ids }, roles: { some: { role: { code: 'SUPER_ADMIN' } } } }, data: { status: 'INACTIVE' } });
  const replies = await Promise.all([remove('users', ids[1]!, 'SUPER_ADMIN', two[0]), remove('users', ids[0]!, 'SUPER_ADMIN', two[1])]);
  assert.equal(replies.filter(r => r.status === 200).length, 1, JSON.stringify(replies.map(r => r.status)));
  assert.equal(await db.user.count({ where: { id: { in: ids } } }), 1);
  await db.user.updateMany({ where: { roles: { some: { role: { code: 'SUPER_ADMIN' } } } }, data: { status: 'ACTIVE' } });
});

test('deleting while customers register and spin: no broken replies, nothing left behind', async () => {
  // Each time a little later, so the deletion meets customers at every step.
  for (const wait of [10, 40, 70, 100, 150, 250]) {
    const w = await world();
    const cookies = await Promise.all(Array.from({ length: 12 }, async () => {
      const mobile = `+918${String(++n).padStart(9, '0')}`, token = `token-${randomUUID()}`;
      const { hashToken } = await import('./common/web.js');
      await db.customerSession.create({ data: { campaignId: w.campaign.id, dealerId: w.a.id, tokenHash: hashToken(token), mobileLookupHash: t.crypto.lookupHash('mobile', mobile), mobileEncrypted: t.crypto.encrypt(mobile), expiresAt: new Date(Date.now() + DAY) } });
      return `bigday_customer=${token}`;
    }));
    const play = cookies.map(async (cookie, i) => {
      await new Promise(r => setTimeout(r, i * 12));
      const replies = [await t.call('POST', '/play/register', cookie, { name: 'Busy Customer', consent: true })];
      replies.push(await t.call('POST', '/play/spin', cookie, {}));
      return replies.map(r => r.status);
    });
    const [gone, ...statuses] = await Promise.all([new Promise(r => setTimeout(r, wait)).then(() => remove('campaigns', w.campaign.id, w.campaign.name)), ...play]);
    assert.equal(gone.status, 200, JSON.stringify(gone.error));
    assert.deepEqual(statuses.flat().filter(s => s >= 500), [], `after ${wait} ms`);
    assert.deepEqual(await Promise.all([db.participation.count({ where: { campaignId: w.campaign.id } }), db.customer.count({ where: { name: 'Busy Customer' } })]), [0, 0]);
  }
});
