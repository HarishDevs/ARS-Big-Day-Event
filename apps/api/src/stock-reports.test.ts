// The overview, the alerts and the reports of gift buying, over real HTTP and MySQL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { REPORTS, type ReportKind } from '@bigday/shared-types';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, boss: string, brand: string, own: string, foreign: string, dealer: string, elsewhere: string, mug: string, cap: string, first: string, second: string, bill: string;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const post = (url: string, body: object, cookie = brand) => t.call('POST', url, cookie, body);
const kinds = (Object.keys(REPORTS) as ReportKind[]).filter(k => k.startsWith('stock-'));
const report = async (kind: string, query = '', cookie = brand) => ok(t.call('GET', `/admin/reports/${kind}?pageSize=100&${query}`, cookie));
/** One line as { column: value }. */
const lines = async (kind: string, query = '') => { const r = await report(kind, query); return r.items.map((cells: unknown[]) => Object.fromEntries(cells.map((c, i) => [r.columns[i].label, c]))); };

// 1,000 mugs bought, 300 and 100 to a campaign, 200 given by hand, 5 by the wheel; then 190 back, 3 broken and 2 missing.
before(async () => {
  t = await startTestApi('bigday_stock_reports_test');
  const { db } = t;
  [dealer, elsewhere] = await Promise.all(['A', 'B'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string];
  boss = await t.sessionFor('SUPER_ADMIN'); brand = await t.sessionFor('BRANDING_ADMIN'); own = await t.sessionFor('DEALER_COORDINATOR', [dealer]); foreign = await t.sessionFor('DEALER_COORDINATOR', [elsewhere]);
  [mug, cap] = await Promise.all([['MUG', 'Mug', 'Kitchen'], ['CAP', 'Cap', 'Clothes']].map(async ([code, name, category]) => (await db.giftMaster.create({ data: { code: code!, name: name!, category: category! } })).id)) as [string, string];
  const campaign = async (code: string, dealerId: string, giftId: string) => {
    const c = await db.campaign.create({ data: { code, name: `Campaign ${code}`, status: 'ACTIVE', termsAndConditions: 'T', startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + 86_400_000), dealers: { create: { dealerId } } } });
    await db.campaignGift.create({ data: { campaignId: c.id, dealerId, giftId, displayOrder: 0 } });
    return c.id;
  };
  [first, second] = [await campaign('ONE', dealer, mug), await campaign('TWO', elsewhere, cap)];
  const supplier = await ok(post('/admin/suppliers', { name: 'Good Mugs' }), 201);
  bill = (await ok(post('/admin/purchases', { requestId: randomUUID(), supplierId: supplier.id, purchaseDate: today(), items: [{ giftId: mug, quantity: 1000, unitPrice: '50.50', tax: '100.00' }] }), 201)).id;
  const { items: [item] } = await ok(t.call('GET', `/admin/purchases/${bill}`, brand));
  await ok(post(`/admin/purchases/${bill}/receipts`, { requestId: randomUUID(), receivedOn: today(), items: [{ itemId: item.id, received: 1000, damaged: 0 }] }));
  for (const quantity of [300, 100]) await ok(post('/admin/central/allocations', { requestId: randomUUID(), campaignId: first, dealerId: dealer, items: [{ giftId: mug, quantity }] }));
  await t.stockUp(brand, { campaignId: second, dealerId: elsewhere, giftId: cap, quantity: 20 });
  const entry = (giftId: string, quantity: number, extra: object = {}) => ({ requestId: randomUUID(), giftId, quantity, givenOn: today(), recipientName: 'Asha', recipientType: 'EMPLOYEE', ...extra });
  await ok(post('/admin/distributions', { campaignId: first, dealerId: dealer, items: [entry(mug, 200, { mobile: '9876500001' })] }, own));
  const { ids: [wrong] } = await ok(post('/admin/distributions', { campaignId: first, dealerId: dealer, items: [entry(mug, 7)] }, own));
  await ok(post(`/admin/distributions/${wrong}/reverse`, { reason: 'Wrong person' }));
  await ok(post('/admin/distributions', { campaignId: second, dealerId: elsewhere, items: [entry(cap, 19)] }, foreign));
});
after(() => t?.stop());

test('overview: totals, campaigns and months agree with what happened', async () => {
  const { totals, used, campaigns, months, gifts } = await ok(t.call('GET', '/admin/central/overview', brand));
  assert.deepEqual(totals, { categories: 2, gifts: 2, inHouse: 600, allocated: 420, given: 219, remaining: 201, returned: 0, damaged: 0, missing: 0, low: 0 });
  assert.equal(used, 52);
  assert.deepEqual(gifts.map((g: any) => [g.name, g.available]), [['Mug', 600]]);
  assert.deepEqual(campaigns.map((c: any) => [c.name, c.allocated, c.given, c.remaining]).sort(), [['Campaign ONE', 400, 200, 200], ['Campaign TWO', 20, 19, 1]]);
  assert.equal(months.length, 12);
  assert.deepEqual([months[11].month, months[11].bought, months[11].given, months[11].spent], [today().slice(0, 7), 1000, 219, 50600]);
});

test('alerts: each person gets their own, and they go away by themselves', async () => {
  const alerts = async (cookie: string, query = '') => ok(t.call('GET', `/admin/stock-alerts${query}`, cookie));
  assert.deepEqual((await alerts(foreign)).items.map((a: any) => [a.kind, a.name]), [['CAMPAIGN_LOW', 'Campaign TWO']]);
  assert.deepEqual((await alerts(own)).items, []);
  const asked = await ok(post('/admin/stock-requests', { requestId: randomUUID(), campaignId: second, dealerId: elsewhere, giftId: cap, quantity: 5 }, foreign));
  await ok(t.call('PUT', `/admin/central/gifts/${mug}`, brand, { unit: 'Nos', unitCost: '50.50', supplierId: null, minimum: 600 }));
  const all = await alerts(brand, '?full=1');
  assert.deepEqual([all.requests, all.items.map((a: any) => a.kind).sort()], [1, ['CAMPAIGN_LOW', 'IN_HOUSE_LOW', 'REQUESTS']]);
  await t.db.stockRequest.updateMany({ where: { reference: asked.reference }, data: { status: 'WITHDRAWN', closedAt: new Date() } });
  await t.db.campaign.update({ where: { id: second }, data: { status: 'COMPLETED' } });
  const later = await alerts(brand);
  assert.equal(later.requests, 0);
  assert.match(later.items.find((a: any) => a.kind === 'NOT_RETURNED').text, /1 gifts have not come back/);
  // A number changed behind the history's back.
  const { id } = await t.db.dealerGiftInventory.findFirstOrThrow({ where: { campaignId: second } });
  await t.db.dealerGiftInventory.update({ where: { id }, data: { available: 0, missing: 1 } });
  assert.match((await alerts(brand, '?full=1')).items.find((a: any) => a.kind === 'WRONG').text, /Cap at Dealer B/);
  await t.db.dealerGiftInventory.update({ where: { id }, data: { available: 1, missing: 0 } });
});

test('reports: every one opens with every choice, and is downloaded with as many lines as it shows', async () => {
  for (const kind of kinds) {
    const { choice } = REPORTS[kind] as { choice?: { options: Record<string, string> } };
    for (const c of ['', ...Object.keys(choice?.options ?? {})]) {
      const shown = await report(kind, c && `choice=${c}`);
      for (const row of shown.items) assert.equal(row.length, shown.columns.length, `${kind} ${c}`);
      const file = await ok(post(`/admin/reports/${kind}/export`, c ? { choice: c } : {}));
      assert.equal(file.rows, shown.total, `${kind} ${c}`);
    }
    assert.ok((await report(kind)).total > 0 || kind === 'stock-returns', kind);
    assert.equal((await report(kind, 'search=%25')).total, 0, kind);
    assert.equal((await t.call('GET', `/admin/reports/${kind}`, own)).status, 403);
  }
  assert.equal((await t.call('GET', '/admin/reports/customers', brand)).status, 403);
});

test('reports: the numbers', async () => {
  await ok(post('/admin/central/returns', { requestId: randomUUID(), campaignId: first, dealerId: dealer, returnedOn: today(), remarks: 'Broken on the way', items: [{ giftId: mug, expected: 200, returned: 190, damaged: 3, missing: 2 }] }));
  const [line] = await lines('stock-reconciliation', `campaignId=${first}`);
  assert.deepEqual([line['First gifts'], line.Additional, line['Given without a spin'], line.Returned, line.Damaged, line.Missing, line.Remaining, line.State], [300, 100, 200, 190, 3, 2, 5, 'Running']);
  const ledger = await lines('stock-ledger', 'search=Kitchen');
  assert.deepEqual(ledger.map((l: any) => [l.Movement, l.In, l.Out, l['In house after'], l['At the dealer after']]).reverse(), [
    ['Bought or delivery reversed', 1000, null, 1000, null], ['To a campaign', null, 300, 700, null], ['To a campaign', null, 100, 600, null], ['Given to a person', null, 200, null, 200],
    ['Given to a person', null, 7, null, 193], ['Given to a person', 7, null, null, 200], ['Back from a campaign', 190, null, 790, null], ['Damaged, missing or thrown away', null, 2, null, 5],
  ]);
  assert.equal((await report('stock-ledger', `campaignId=${first}`)).total, 7);
  const [month] = await lines('stock-months', 'search=Mug');
  assert.deepEqual([month['At the start'], month['Bought or opening'], month['To campaigns'], month.Returned, month['Counts and losses'], month['At the end']], [0, 1000, 400, 190, 0, 790]);
  const [spent] = await lines('stock-suppliers');
  assert.deepEqual([spent.Purchases, spent.Good, spent.Spent], [1, 1000, 50600]);
  assert.deepEqual((await lines('stock-given', 'search=98765%2000001')).map((l: any) => [l.Mobile, l.Quantity]), [['9876500001', 200]]);
  assert.deepEqual((await lines('stock-given', 'from=2020-01-01&to=2020-01-31')), []);
  assert.equal((await lines('stock-use', 'search=Mug'))[0]['Used %'], 50);
});

test('in-house history: opening and closing balance of a period, and the way to the campaign', async () => {
  const history = (query: string) => ok(t.call('GET', `/admin/central/ledger?giftId=${mug}&${query}`, brand));
  const now = await history(`from=${today()}&to=${today()}`);
  assert.deepEqual(now.balance, { opening: 0, closing: 790 });
  assert.deepEqual((await history('from=2099-01-01')).balance, { opening: 790, closing: 790 });
  assert.equal((await history('')).balance, null);
  assert.deepEqual(now.items.filter((r: any) => r.campaignId === first).map((r: any) => r.type).sort(), ['ALLOCATE', 'ALLOCATE', 'RETURN']);
});

test('customers are found by their number, but only at the coordinator\'s own dealers', async () => {
  const mobile = '+919812345678', mobileLookupHash = t.crypto.lookupHash('mobile', mobile);
  await t.db.participation.create({ data: { reference: 'REF-1', consentAt: new Date(), mobileLookupHash, campaignDealer: { connect: { campaignId_dealerId: { campaignId: first, dealerId: dealer } } }, customer: { create: { name: 'Ravi', mobileLookupHash, mobileEncrypted: t.crypto.encrypt(mobile), mobileLast4: '5678' } } } });
  assert.equal((await report('customers', 'search=98123%2045678', own)).total, 1);
  assert.equal((await report('customers', 'search=9812345678', foreign)).total, 0);
});

test('home: texts by SMS of the last day, and campaigns without gifts', async () => {
  const home = await ok(t.call('GET', '/admin/dashboard', boss));
  assert.deepEqual([home.system.sms, home.system.hidden], [{ sent: 0, failed: 0 }, null]);
  await t.db.campaignGift.updateMany({ where: { campaignId: second }, data: { status: 'ACTIVE' } });
  await t.db.campaign.update({ where: { id: second }, data: { status: 'SCHEDULED', startsAt: new Date(Date.now() + 86_400_000), endsAt: new Date(Date.now() + 172_800_000) } });
  await ok(post('/admin/distributions', { campaignId: second, dealerId: elsewhere, items: [{ requestId: randomUUID(), giftId: cap, quantity: 1, givenOn: today(), recipientName: 'Asha', recipientType: 'GUEST' }] }, foreign));
  const off = 'Codes by SMS are off, so nobody can take part. A Super Admin can set this up under Settings.';
  assert.deepEqual((await ok(t.call('GET', '/admin/dashboard', brand))).setup.attention.map((a: any) => [a.name, a.problems]), [['Campaign ONE', [off]], ['Campaign TWO', ['No gifts in stock at Dealer B.', off]]]);
});
