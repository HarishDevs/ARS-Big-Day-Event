import { randomUUID } from 'node:crypto';
import { bench, expect, newMobile, test, unique, type Dealer } from '../helpers/bench.ts';

const LISTS = ['/admin/users', '/admin/dealers', '/admin/gifts', '/admin/campaigns', '/admin/inventory', '/admin/collections', '/admin/salesforce/leads', '/admin/reports/performance', '/admin/reports/customers', '/admin/reports/gifts', '/admin/reports/salesforce', '/admin/reports/users', '/admin/reports/audit'];

test('lists: no search text, however odd, breaks a list', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const wrong: string[] = [];
  for (const path of LISTS) for (const text of ["' OR '1'='1", '"; DROP TABLE users; --', '%', '_', '\\', '\\%', '\u0000', '🎁', 'தமிழ்', '<script>alert(1)</script>', '${7*7}', 'x'.repeat(100)]) {
    const { status } = await call('GET', `${path}?search=${encodeURIComponent(text)}`, boss);
    if (status !== 200) wrong.push(`${path} ${JSON.stringify(text)}: ${status}`);
  }
  expect(wrong).toEqual([]);
});

test('lists: % and _ are looked for as they are, not as "anything"', async ({ call }) => {
  const id = unique();
  await bench.dealer(`Plain ${id}`); await bench.dealer(`100% ${id}`); await bench.dealer(`Under_score ${id}`);
  const boss = await bench.session('SUPER_ADMIN');
  const found = async (text: string) => (await call('GET', `/admin/dealers?pageSize=100&search=${encodeURIComponent(text)}`, boss)).data.items.map((d: Dealer) => d.name);
  expect(await found(`100% ${id}`)).toEqual([`100% ${id}`]);
  expect(await found(`Under_score ${id}`)).toEqual([`Under_score ${id}`]);
  expect((await found('%')).every((n: string) => n.includes('%')), 'searching for %').toBe(true);
  expect((await found('_')).every((n: string) => n.includes('_')), 'searching for _').toBe(true);
  expect((await found(`plain ${id}`)), 'capitals do not matter').toEqual([`Plain ${id}`]);
});

test('lists: page numbers and sizes outside the list are refused or empty, never an error', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const wrong: string[] = [];
  for (const path of LISTS) for (const query of ['page=0', 'page=-1', 'page=1.5', 'page=x', 'page=99999', 'page=9007199254740991', 'page=1e300', 'pageSize=0', 'pageSize=101', 'page=1&page=2', 'dealerId=x', "campaignId=1'"]) {
    const { status } = await call('GET', `${path}?${query}`, boss);
    if (status !== 200 && status !== 422) wrong.push(`${path}?${query}: ${status}`);
  }
  expect(wrong).toEqual([]);
});

test('reports: any date gives a list or a message', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const wrong: string[] = [];
  for (const kind of ['performance', 'customers', 'salesforce', 'users', 'audit']) for (const query of ['from=0001-01-01', 'to=9999-12-31', 'from=0000-01-01', 'from=2026-02-29', 'from=2026-13-01', 'from=yesterday', 'from=2026-12-31&to=2026-01-01', 'from=1970-01-01&to=2100-01-01']) {
    const { status } = await call('GET', `/admin/reports/${kind}?${query}`, boss);
    if (status !== 200 && status !== 422) wrong.push(`${kind}?${query}: ${status}`);
  }
  expect(wrong).toEqual([]);
});

test('campaigns: extreme dates are refused with a message', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const wrong: string[] = [];
  for (const [startsAt, endsAt] of [['0001-01-01T00:00:00Z', '2030-01-01T00:00:00Z'], ['0000-01-01T00:00:00Z', '0000-01-02T00:00:00Z'], ['2030-01-01T00:00:00Z', '9999-12-31T23:59:59.999-12:00'], ['2030-02-30T00:00:00Z', '2030-03-01T00:00:00Z']]) {
    const { status, data } = await call('POST', '/admin/campaigns', boss, { code: `X-${unique()}`, name: 'Extreme', startsAt, endsAt });
    if (status !== 201 && status !== 422) wrong.push(`${startsAt} to ${endsAt}: ${status}`);
    if (status === 201 && (Date.parse(data.startsAt) !== Date.parse(startsAt!) || Date.parse(data.endsAt) !== Date.parse(endsAt!))) wrong.push(`${startsAt} to ${endsAt}: saved as ${data.startsAt} to ${data.endsAt}`);
  }
  expect(wrong).toEqual([]);
});

test('requests of the wrong shape get a 4xx and no technical details', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const wrong: string[] = [];
  const bodies: [string, unknown][] = [['nothing', undefined], ['null', 'null'], ['a list', []], ['text', '"text"'], ['a number', '5'], ['broken JSON', '{"a":'], ['wrong types', { name: { $ne: null }, code: 5, mobile: [], roles: 'SUPER_ADMIN', status: 'BOSS' }], ['a prototype', '{"__proto__":{"admin":true}}'], ['too much', { name: 'x'.repeat(200_000) }]];
  for (const path of ['/admin/users', '/admin/dealers', '/admin/gifts', '/admin/campaigns', '/admin/inventory/add', '/admin/inventory/transfers', '/admin/auth/otp/send', '/admin/auth/otp/verify', '/admin/auth/firebase/verify', '/auth/otp/send', '/auth/otp/verify'])
    for (const [what, body] of bodies) {
      const { status, error, text } = await call('POST', path, boss, body);
      if (status < 400 || status >= 500 || !error?.message || /node_modules|prisma|SELECT |at \w+ \(/i.test(text)) wrong.push(`${path} with ${what}: ${status} ${text.slice(0, 120)}`);
    }
  for (const id of ['x', '..%2Fusers', '%00', '%E0%A4%A', randomUUID()]) {
    const { status } = await call('GET', `/admin/dealers/${id}`, boss);
    if (status < 400 || status >= 500) wrong.push(`dealer ${id}: ${status}`);
  }
  expect(wrong).toEqual([]);
});

test('status codes: made, found, refused, missing, clashing and unknown', async ({ call }) => {
  const [boss, dealerStaff] = [await bench.session('SUPER_ADMIN'), await bench.session('BRANDING_ADMIN')];
  const code = `S-${unique()}`;
  const body = { code, name: 'Status dealer' };
  expect((await call('POST', '/admin/dealers', boss, body)).status).toBe(201);
  expect(await call('POST', '/admin/dealers', boss, body)).toMatchObject({ status: 409, error: { fields: { code: expect.any(String) } } });
  expect((await call('GET', '/admin/dealers')).status).toBe(401);
  expect((await call('GET', '/admin/users', dealerStaff)).status).toBe(403);
  expect((await call('GET', `/admin/dealers/${randomUUID()}`, boss)).status).toBe(404);
  expect((await call('POST', '/admin/dealers', boss, { code: '!', name: '' })).status).toBe(422);
  expect((await call('DELETE', '/admin/dealers', boss)).status).toBe(404);
  expect((await call('GET', '/nowhere')).status).toBe(404);
});

test('stock: a repeated request with another number is refused, so nobody is told the wrong stock', async ({ call }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[10], [10]], ['Mug']);
  const boss = await bench.session('SUPER_ADMIN');
  const target = { requestId: randomUUID(), campaignId: campaign.id, dealerId: a.id, giftId: campaign.gifts[0]!.id };
  expect((await call('POST', '/admin/inventory/add', boss, { ...target, quantity: 5 })).data.available).toBe(15);
  expect((await call('POST', '/admin/inventory/add', boss, { ...target, quantity: 5 })).data.available, 'the same again changes nothing').toBe(15);
  expect((await call('POST', '/admin/inventory/add', boss, { ...target, quantity: 50 })).status, 'a different quantity').toBe(409);
  const count = { ...target, requestId: randomUUID(), expected: 15, reason: 'Counted' };
  expect((await call('POST', '/admin/inventory/count', boss, { ...count, counted: 12 })).data.available).toBe(12);
  expect((await call('POST', '/admin/inventory/count', boss, { ...count, counted: 3 })).status, 'a different count').toBe(409);
  const move = { requestId: randomUUID(), campaignId: campaign.id, fromDealerId: a.id, toDealerId: b.id };
  const items = (quantity: number) => ({ ...move, items: [{ giftId: target.giftId, quantity }] });
  const { reference } = (await call('POST', '/admin/inventory/transfers', boss, items(2))).data;
  expect((await call('POST', '/admin/inventory/transfers', boss, items(2))).data.reference).toBe(reference);
  expect((await call('POST', '/admin/inventory/transfers', boss, items(9))).status, 'a different move').toBe(409);
  const [row] = await bench.sql('SELECT available FROM dealer_gift_inventory WHERE dealer_id = ? AND gift_id = ?', a.id, target.giftId);
  expect(row!.available).toBe(10);
});

test('the same request many times at once makes one record', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  const code = `T-${unique()}`, mobile = newMobile();
  const dealers = await Promise.all(Array.from({ length: 6 }, () => call('POST', '/admin/dealers', boss, { code, name: 'Twice' })));
  expect(dealers.map(r => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
  const users = await Promise.all(Array.from({ length: 6 }, () => call('POST', '/admin/users', boss, { name: 'Twice', mobile, roles: ['BRANDING_ADMIN'] })));
  expect(users.map(r => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
});

test('a failed change leaves nothing half done', async ({ call }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[10, 1], [0, 0]], ['Mug', 'Cap']);
  const boss = await bench.session('SUPER_ADMIN');
  const reply = await call('POST', '/admin/inventory/transfers', boss, { requestId: randomUUID(), campaignId: campaign.id, fromDealerId: a.id, toDealerId: b.id, items: campaign.gifts.map(g => ({ giftId: g.id, quantity: 5 })) });
  expect(reply.status).toBe(409);
  const rows = await bench.sql('SELECT dealer_id d, available FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(rows.filter(r => r.d === a.id).map(r => r.available).sort()).toEqual([1, 10]);
  expect(rows.filter(r => r.d === b.id).every(r => r.available === 0)).toBe(true);
  expect(await bench.sql('SELECT id FROM inventory_transfers WHERE campaign_id = ?', campaign.id)).toEqual([]);
});
