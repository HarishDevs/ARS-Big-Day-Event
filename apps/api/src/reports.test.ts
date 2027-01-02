// Dashboard, reports, downloads and the audit log over real HTTP and MySQL, compared with figures worked out by hand.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { REPORTS, type ReportPage } from '@bigday/shared-types';
import { dayOf, startOfDay } from './common/days.js';
import { StockService } from './inventory/stock.service.js';
import { toCsv } from './reports/csv.js';
import { changes, MAX_EXPORT } from './reports/reports.service.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, boss: string, central: string, dealerUser: string, branding: string, A: string, B: string, C: string, one: string, two: string, gift: string;
const DAY = 86_400_000, ZONE = 'Asia/Kolkata';
const today = dayOf(new Date(), ZONE);
let n = 0;

before(async () => {
  t = await startTestApi('bigday_reports_test', undefined, { SMS_PROVIDER: 'file' });
  ({ db } = t);
  [A, B, C] = await Promise.all(['A', 'B', 'C'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string, string];
  boss = await t.sessionFor('SUPER_ADMIN'); central = await t.sessionFor('CENTRAL_COORDINATOR', [A, B]); dealerUser = await t.sessionFor('DEALER_COORDINATOR', [A]); branding = await t.sessionFor('BRANDING_ADMIN');
  gift = (await db.giftMaster.create({ data: { code: 'CAP', name: 'Cap' } })).id;
  const campaign = async (code: string, dealers: string[], status: 'ACTIVE' | 'PAUSED') => {
    const c = await db.campaign.create({ data: { code, name: `Campaign ${code}`, status, termsAndConditions: 'T', startsAt: new Date(Date.now() - 30 * DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: dealers.map(dealerId => ({ dealerId })) } } });
    await db.campaignGift.createMany({ data: dealers.map(dealerId => ({ campaignId: c.id, dealerId, giftId: gift })) });
    return c.id;
  };
  [one, two] = [await campaign('ONE', [A, B, C], 'ACTIVE'), await campaign('TWO', [A], 'PAUSED')];
  for (const [campaignId, dealerId] of [[one, A], [one, C], [two, A]] as [string, string][]) await t.stockUp(boss, { campaignId, dealerId, giftId: gift, quantity: 10 });
  // Campaign ONE. A: 4 customers, 3 spins (1 given, 1 cancelled, 1 waiting). C: 2 customers, 1 waiting. B: nobody.
  await visit(one, A, 'Asha', 'ISSUED'); await visit(one, A, 'Bala', 'CANCELLED'); await visit(one, A, '=HYPERLINK("http://x")', 'RESERVED'); await visit(one, A, 'Devi, "D"', null, 1);
  await visit(one, C, 'Hidden from others', 'RESERVED'); await visit(one, C, 'Esha', null, 20);
  // Campaign TWO. A: 1 customer, waiting.
  await visit(two, A, 'கவிதா', 'RESERVED');
});
after(() => t?.stop());

async function visit(campaignId: string, dealerId: string, name: string, gift: 'RESERVED' | 'ISSUED' | 'CANCELLED' | null, daysAgo = 0) {
  const mobile = `+919${String(++n).padStart(9, '0')}`, mobileLookupHash = t.crypto.lookupHash('mobile', mobile);
  const p = await db.participation.create({ data: {
    reference: `BD-REF${n}`, consentAt: new Date(), createdAt: new Date(startOfDay(today, ZONE, -daysAgo).getTime() + 1000), mobileLookupHash, campaignDealer: { connect: { campaignId_dealerId: { campaignId, dealerId } } }, lead: { create: { customerName: name, city: 'Salem', outbox: { create: {} } } },
    customer: { create: { name, mobileLookupHash, mobileEncrypted: t.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) } },
  } });
  if (!gift) return;
  const stock = t.app.get(StockService, { strict: false });
  const { id: inventoryId } = await db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId, dealerId } });
  const won = await stock.transaction(tx => stock.reserve(tx, { participationId: p.id, inventoryId, giftName: 'Cap', strategy: 'UNIFORM_ELIGIBLE', reservationDays: null }));
  if (gift !== 'RESERVED') await ok(t.call('POST', `/admin/collections/${won!.issuanceId}/${gift === 'ISSUED' ? 'issue' : 'cancel'}`, boss, { remarks: 'Test reason' }));
}
const report = (kind: string, query = '', cookie = boss): Promise<ReportPage> => ok(t.call('GET', `/admin/reports/${kind}?${query}`, cookie));
const download = (kind: string, body: object = {}, cookie = boss) => t.call('POST', `/admin/reports/${kind}/export`, cookie, body);
const dashboard = (cookie: string, query = '') => ok(t.call('GET', `/admin/dashboard?${query}`, cookie));

test('dashboard: totals for everything, one dealer and one campaign', async () => {
  const all = await dashboard(boss);
  assert.deepEqual(all.campaigns, { total: 2, active: 1 });
  const { daily, ...activity } = all.activity;
  assert.deepEqual(activity, { customers: 7, spins: 5, waiting: 3, given: 1, returned: 1 });
  assert.deepEqual([daily.length, daily.at(-1), daily.at(-2).customers, daily.reduce((s: number, d: { customers: number }) => s + d.customers, 0)], [14, { day: today, customers: 5 }, 1, 6], 'the customer of 20 days ago is outside the chart');
  // 30 in, 3 waiting, 1 given. The cancelled gift is back. B has a gift on the wheel without stock.
  assert.deepEqual(all.stock, { available: 26, reserved: 3, outOfStock: 1 });
  assert.deepEqual(all.salesforce, { waiting: 7, failed: 0 });
  assert.equal(all.system.salesforce, false);
  const a = await dashboard(boss, `dealerId=${A}&campaignId=${one}`);
  assert.deepEqual([a.activity.customers, a.activity.spins, a.stock.available, a.salesforce.waiting], [4, 3, 8, 4]);
});

test('dashboard: everyone sees only what belongs to them', async () => {
  const c = await dashboard(central);
  assert.deepEqual([c.activity.customers, c.stock.available, c.stock.outOfStock, c.salesforce.waiting, c.setup, c.system], [5, 17, 1, 5, null, null]);
  const d = await dashboard(dealerUser);
  assert.deepEqual([d.activity.customers, d.campaigns.total, d.salesforce, d.setup, d.system], [5, 2, null, null, null]);
  const b = await dashboard(branding);
  assert.deepEqual([b.campaigns.total, b.activity, b.stock, b.salesforce, b.system, b.setup.gifts, b.setup.giftsWithoutPicture], [2, null, null, null, null, 1, 1]);
  assert.equal((await t.call('GET', `/admin/dashboard?dealerId=${C}`, central)).status, 404);
  assert.equal((await t.call('GET', '/admin/dashboard')).status, 401);
  // Both roles at once: every campaign, but customers and stock of the own dealer only.
  const both = await t.sessionFor(['BRANDING_ADMIN', 'DEALER_COORDINATOR'], [B]);
  const other = await dashboard(both, `dealerId=${C}`);
  assert.deepEqual([other.campaigns.total, other.activity.customers, other.stock.available], [1, 0, 0]);
});

test('dashboard: campaigns that are not ready are named', async () => {
  const c = await db.campaign.create({ data: { code: 'NEW', name: 'New one', status: 'DRAFT', startsAt: new Date(Date.now() + DAY), endsAt: new Date(Date.now() + 2 * DAY), dealers: { create: [{ dealerId: A }] } } });
  assert.deepEqual((await dashboard(branding)).setup.attention, [{ id: one, name: 'Campaign ONE', problems: ['No gifts in stock at Dealer B.'] }, { id: c.id, name: 'New one', problems: ['No terms and conditions.', 'No gifts for Dealer A.'] }]);
  await db.campaign.delete({ where: { id: c.id } }).catch(async () => { await db.campaignDealer.deleteMany({ where: { campaignId: c.id } }); await db.campaign.delete({ where: { id: c.id } }); });
});

test('campaigns and dealers: lines, totals, dates, grouping and search', async () => {
  const both = await report('performance');
  assert.deepEqual(both.columns.map(c => c.label), ['Campaign', 'Campaign code', 'Dealer', 'Dealer code', 'Customers', 'Spins', 'Waiting', 'Given', 'Cancelled', 'Not collected in time']);
  assert.deepEqual(both.items.map(r => [r[1], r[3], ...r.slice(4)]), [['ONE', 'D-A', 4, 3, 1, 1, 1, 0], ['ONE', 'D-C', 2, 1, 1, 0, 0, 0], ['TWO', 'D-A', 1, 1, 1, 0, 0, 0], ['ONE', 'D-B', 0, 0, 0, 0, 0, 0]]);
  assert.deepEqual((await report('performance', 'choice=campaign')).items.map(r => r.slice(1, 4)), [['ONE', 6, 4], ['TWO', 1, 1]]);
  assert.deepEqual((await report('performance', 'choice=dealer')).items.map(r => r.slice(1, 4)), [['D-A', 5, 4], ['D-C', 2, 1], ['D-B', 0, 0]]);
  assert.deepEqual((await report('performance', `choice=campaign&from=${today}&to=${today}`)).items.map(r => r[2]), [4, 1]);
  const page = await report('performance', 'pageSize=1&page=2');
  assert.deepEqual([page.total, page.items.length, page.items[0]![3]], [4, 1, 'D-C']);
  assert.equal((await report('performance', 'search=TWO')).total, 1);
  assert.equal((await report('performance', 'search=%25')).total, 0, 'a percent sign is searched as it is');
});

test('customers and gifts: status, dates, search, and full numbers', async () => {
  assert.equal((await report('customers')).total, 7);
  const given = await report('customers', 'choice=ISSUED');
  assert.deepEqual([given.items[0]![0], given.items[0]![8], given.items[0]![9], given.items[0]![12], given.items[0]![13]], ['Asha', 'Cap', 'Given', 'SUPER_ADMIN', 'Test reason']);
  assert.equal((await report('customers', 'choice=NONE')).total, 2);
  assert.equal((await report('customers', `from=${today}`)).total, 5);
  assert.equal((await report('customers', `to=${dayOf(startOfDay(today, ZONE, -1), ZONE)}`)).total, 2);
  assert.equal((await report('customers', 'search=BD-REF1')).total, 1);
});

test('gift stock and Salesforce', async () => {
  const stock = await report('gifts', `dealerId=${A}&campaignId=${one}`);
  assert.deepEqual(stock.items[0]!.slice(4), [10, 8, 1, 1, 0, 0, 20]);
  assert.equal((await report('gifts', 'choice=OUT')).total, 1);
  assert.deepEqual([(await report('salesforce')).total, (await report('salesforce', 'choice=WAITING')).total, (await report('salesforce', 'choice=FAILED')).total, (await report('salesforce', `from=${today}`)).total], [7, 7, 0, 5]);
});

test('reports: other dealers and other roles are refused, also for downloads', async () => {
  for (const kind of ['performance', 'customers', 'gifts', 'salesforce']) {
    const mine = JSON.stringify([await report(kind, 'pageSize=100', central), await ok(download(kind, {}, central))]);
    assert.ok(!/Dealer C|D-C|Hidden|Esha/.test(mine), kind);
    assert.equal((await t.call('GET', `/admin/reports/${kind}?dealerId=${C}`, central)).status, 404);
    assert.equal((await download(kind, { dealerId: C }, central)).status, 404);
    assert.equal((await t.call('GET', `/admin/reports/${kind}`, branding)).status, 403);
  }
  for (const kind of ['users', 'audit']) for (const who of [central, dealerUser, branding]) {
    assert.equal((await t.call('GET', `/admin/reports/${kind}`, who)).status, 403);
    assert.equal((await download(kind, {}, who)).status, 403);
  }
  assert.equal((await t.call('GET', '/admin/reports/salesforce', dealerUser)).status, 403);
  // A coordinator without any dealer sees nothing rather than everything.
  const none = await t.sessionFor('CENTRAL_COORDINATOR', []);
  for (const kind of ['performance', 'customers', 'gifts', 'salesforce']) assert.equal((await report(kind, '', none)).total, 0, kind);
  assert.equal((await dashboard(none)).activity.customers, 0);
  assert.equal((await t.call('GET', '/admin/reports/toString', boss)).status, 404);
  assert.equal((await t.call('GET', '/admin/reports/customers?choice=WRONG', boss)).status, 422);
  assert.equal((await t.call('GET', '/admin/reports/customers?from=2026-13-40', boss)).status, 422);
  assert.match((await t.call('GET', '/admin/reports/customers?from=2026-12-02&to=2026-12-01', boss)).error.message, /first date/);
});

test('downloads: same lines as the screen, safe for Excel, and recorded', async () => {
  const file = await ok(download('customers', { search: 'BD-REF' }));
  assert.equal(file.rows, 7);
  assert.match(file.fileName, /^big-day-customers-\d{4}-\d\d-\d\d\.csv$/);
  assert.ok(file.content.startsWith('\uFEFFCustomer,Mobile,'));
  assert.ok(file.content.includes('"\'=HYPERLINK(""http://x"")"'), 'a formula is turned into text');
  assert.ok(file.content.includes('"Devi, ""D"""') && file.content.includes('கவிதா'));
  // Each customer's own number, in full. n-th visit has number n.
  for (const line of file.content.trim().split('\r\n').slice(1)) assert.equal(/,(\d{10}),BD-REF/.exec(line)?.[1], `9${/BD-REF(\d+)/.exec(line)![1]!.padStart(9, '0')}`);
  const leads = await ok(download('salesforce', {}, central));
  assert.deepEqual([leads.rows, leads.content.match(/,9\d{9},BD-REF/g)?.length], [5, 5]);
  for (const hidden of ['9000000005', '9000000006']) for (const kind of ['customers', 'salesforce']) assert.ok(!(await ok(download(kind, {}, central))).content.includes(hidden), 'not for customers of other dealers');
  // The screen shows the same full numbers, and only those of this person's dealers.
  for (const kind of ['customers', 'salesforce']) {
    const { items } = await report(kind, 'pageSize=100', central);
    assert.ok(items.length > 0);
    for (const row of items) assert.equal(row[1], `9${/BD-REF(\d+)/.exec(String(row[2]))![1]!.padStart(9, '0')}`);
    assert.ok(!/900000000[56]/.test(JSON.stringify(items)), kind);
  }
  // One damaged record does not stop the list.
  const [damaged] = await db.customer.findMany({ take: 1, where: { participations: { some: { reference: { startsWith: 'BD-REF' } } } } });
  await db.customer.update({ where: { id: damaged!.id }, data: { mobileEncrypted: 'v1.a.b.c' } });
  assert.ok((await report('customers', 'pageSize=100')).items.some(row => row[1] === `••••••${damaged!.mobileLast4}`));
  await db.customer.update({ where: { id: damaged!.id }, data: { mobileEncrypted: damaged!.mobileEncrypted } });
  const log = await db.auditLog.findFirstOrThrow({ where: { action: 'report.export', entityId: 'customers', actor: { name: 'SUPER_ADMIN' } }, orderBy: { createdAt: 'desc' } });
  assert.deepEqual(log.after, { rows: 7, searched: true, fullMobiles: true });
  assert.equal(toCsv([{ label: 'When', type: 'date' }, { label: 'N', type: 'number' }], [['2026-12-24T20:00:00.000Z', -5], [null, null]], ZONE), '\uFEFFWhen,N\r\n2026-12-25 01:30:00,-5\r\n,\r\n');
});

test('downloads: longer than one batch, and too long', async () => {
  const extra = await db.dealer.create({ data: { code: 'BULK', name: 'Bulk' } });
  const at = new Date(Date.now() - 1000);
  const add = async (from: number, count: number) => { for (let i = 0; i < count; i += 5000) await db.auditLog.createMany({ data: Array.from({ length: Math.min(5000, count - i) }, (_, k) => ({ action: 'dealer.update', entityType: 'dealer', entityId: extra.id, createdAt: at, after: { n: from + i + k } })) }); };
  await add(0, 2500);
  const file = await ok(download('audit', { search: extra.id }));
  assert.equal(file.rows, 2500);
  assert.equal(new Set(file.content.match(/n: \d+/g)).size, 2500, 'every line once, although all have the same time');
  await add(2500, MAX_EXPORT - 2499);
  assert.match((await download('audit', { search: extra.id })).error.message, /20,001 lines/);
});

test('audit log and user activity', async () => {
  const log = await report('audit', 'choice=gift');
  assert.ok(log.items.some(r => r[1] === 'SUPER_ADMIN' && r[2] === 'gift.issue' && r[4] === 'Dealer A' && String(r[5]).includes('status: RESERVED → ISSUED')));
  assert.ok(log.items.every(r => String(r[2]).startsWith('gift.')));
  const users = await report('users', 'search=SUPER');
  assert.deepEqual([users.items[0]![0], users.items[0]![2], users.items[0]![5]], ['SUPER_ADMIN', 'Super Admin', 5], '3 stock additions, 1 given, 1 cancelled; downloads are not changes');
  assert.equal(changes({ a: 1, b: 'x', c: [1] }, { a: 1, b: 'y', d: null }), 'b: x → y; c was [1]; d: none');
});

test('days start at midnight in India, and follow clock changes elsewhere', () => {
  assert.equal(startOfDay('2026-12-25', ZONE).toISOString(), '2026-12-24T18:30:00.000Z');
  assert.equal(startOfDay('2026-12-31', ZONE, 1).toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(startOfDay('2026-03-29', 'Europe/London', 1).toISOString(), '2026-03-29T23:00:00.000Z');
  assert.equal(dayOf(new Date('2026-12-24T18:30:00Z'), ZONE), '2026-12-25');
  assert.equal(Object.keys(REPORTS).length, 16);
});

test('customers and gifts: answers to extra questions, for dealer staff too, one column each when a campaign is chosen', async () => {
  const c = await db.campaign.create({ data: { code: 'ASK', name: 'Campaign ASK', status: 'ACTIVE', termsAndConditions: 'T', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), dealers: { create: [{ dealerId: A }, { dealerId: C }] },
    registrationConfig: [{ key: 'city', label: 'City', type: 'text', required: false, options: [] }, { key: 'need', label: '=Immediate need', type: 'text', required: false, options: [] }, { key: 'site', label: 'City', type: 'text', required: false, options: [] }] } });
  await visit(c.id, A, 'Farah', null); await visit(c.id, A, 'Gopal', null);
  const lead = async (name: string, extraFields: object) => db.customerLead.updateMany({ where: { customerName: name }, data: { extraFields } });
  await lead('Farah', { need: '=5 tonnes', site: 'Erode', removed: 'Old answer' });
  const all = await report('customers', 'search=Farah', dealerUser);
  assert.equal(all.columns.at(-1)!.label, 'Other answers');
  assert.equal(all.items[0]!.at(-1), '=Immediate need: =5 tonnes; City: Erode; removed: Old answer');
  const chosen = await report('customers', `campaignId=${c.id}`, dealerUser);
  assert.deepEqual(chosen.columns.slice(-3).map(x => x.label), ['=Immediate need', 'City', 'removed']);
  assert.deepEqual(chosen.items.map(r => [r[0], ...r.slice(-3)]).sort(), [['Farah', '=5 tonnes', 'Erode', 'Old answer'], ['Gopal', null, null, null]]);
  const { content } = await ok(download('customers', { campaignId: c.id }, dealerUser));
  assert.match(content, /'=Immediate need,City,removed/); assert.match(content, /'=5 tonnes,Erode,Old answer/);
  // Another dealer's campaign does not even show its questions.
  const hidden = await db.campaign.create({ data: { code: 'ASK-C', name: 'Hidden', status: 'ACTIVE', startsAt: new Date(), endsAt: new Date(Date.now() + DAY), dealers: { create: { dealerId: C } }, registrationConfig: [{ key: 'x', label: 'Secret question', type: 'text', required: false, options: [] }] } });
  const none = await report('customers', `campaignId=${hidden.id}`, dealerUser);
  assert.ok(!none.columns.some(x => x.label === 'Secret question')); assert.equal(none.total, 0);
  assert.equal((await t.call('GET', '/admin/reports/customers', branding)).status, 403);
});
