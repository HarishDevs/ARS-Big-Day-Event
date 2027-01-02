// Dealers, gifts, images, campaigns, wheel set-up and branding over real HTTP and MySQL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import { readImage } from './files/image.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, base: string;
let boss: string, brand: string, central: string, dealerUser: string;
let dealerA: string, dealerB: string;
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const call: TestApi['call'] = (...args) => t.call(...args);

/** A valid PNG header of the given size. */
function png(width: number, height: number, salt = 0): Buffer {
  const b = Buffer.alloc(64, salt);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b);
  b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20);
  return b;
}
let counter = 0;
const code = (prefix: string) => `${prefix}-${++counter}`;
const newGift = () => { const c = code('GIFT'); return ok(call('POST', '/admin/gifts', boss, { code: c, name: `Gift ${c}` }), 201); };
const newCampaign = (extra: object = {}) => { const c = code('CAMP'); return ok(call('POST', '/admin/campaigns', boss, { code: c, name: `Campaign ${c}`, startsAt: iso(-1), endsAt: iso(5), termsAndConditions: 'Terms', ...extra }), 201); };
const setWheel = (id: string, dealer: string, gifts: object[], extra: object = {}, cookie = boss) => call('PUT', `/admin/campaigns/${id}/dealers/${dealer}/gifts`, cookie, { gifts, ...extra });
const setStatus = (id: string, status: string, cookie = boss) => call('PUT', `/admin/campaigns/${id}/status`, cookie, { status });
/** Campaigns from before the rule of one dealer per campaign can still have several. */
const twoDealers = async (campaignId: string) => { for (const dealerId of [dealerA, dealerB]) await db.campaignDealer.upsert({ where: { campaignId_dealerId: { campaignId, dealerId } }, create: { campaignId, dealerId }, update: { status: 'ACTIVE' } }); };
async function readyCampaign(extra: object = {}) {
  const [campaign, gift] = await Promise.all([newCampaign(extra), newGift()]);
  await ok(call('PUT', `/admin/campaigns/${campaign.id}/dealers`, boss, { dealerIds: [dealerA] }));
  await ok(setWheel(campaign.id, dealerA, [{ giftId: gift.id }]));
  return { id: campaign.id as string, campaign, gift };
}

before(async () => {
  t = await startTestApi('bigday_master_test');
  ({ db, base } = t);
  dealerA = (await db.dealer.create({ data: { code: 'D-A', name: 'Dealer A' } })).id;
  dealerB = (await db.dealer.create({ data: { code: 'D-B', name: 'Dealer B' } })).id;
  boss = await t.sessionFor('SUPER_ADMIN'); brand = await t.sessionFor('BRANDING_ADMIN');
  central = await t.sessionFor('CENTRAL_COORDINATOR', [dealerA, dealerB]); dealerUser = await t.sessionFor('DEALER_COORDINATOR', [dealerA]);
});
after(() => t?.stop());

// ---------- Images ----------

test('images: type and size are read from the bytes', () => {
  assert.deepEqual(readImage(png(300, 200)), { type: 'image/png', width: 300, height: 200 });
  const jpeg = Buffer.from('ffd8ffe000040000ffc0000b080064012c01', 'hex');
  assert.deepEqual(readImage(jpeg), { type: 'image/jpeg', width: 300, height: 100 });
  const vp8x = Buffer.alloc(30); vp8x.write('RIFF', 0); vp8x.write('WEBPVP8X', 8); vp8x.writeUIntLE(299, 24, 3); vp8x.writeUIntLE(99, 27, 3);
  assert.deepEqual(readImage(vp8x), { type: 'image/webp', width: 300, height: 100 });
  for (const bad of ['', '<svg xmlns="http://www.w3.org/2000/svg"/>', '<script>alert(1)</script>', 'GIF89a......']) assert.equal(readImage(Buffer.from(bad)), null);
  assert.equal(readImage(jpeg.subarray(0, 9)), null);
});

test('images: upload, reuse, serve safely', async () => {
  const first = await ok(call('POST', '/admin/files', boss, png(300, 200, 1), 'image/png'), 201);
  const again = await ok(call('POST', '/admin/files', brand, png(300, 200, 1), 'image/png'), 201);
  assert.equal(first.id, again.id);
  const res = await fetch(base + first.path);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.match(res.headers.get('content-security-policy')!, /sandbox/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('cache-control')!, /immutable/);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png(300, 200, 1));
  assert.equal((await fetch(base + first.path, { headers: { 'If-None-Match': res.headers.get('etag')!, 'Cache-Control': 'max-age=0' } })).status, 304);
  assert.equal((await fetch(`${base}/files/00000000-0000-4000-8000-000000000000`)).status, 404);
});

test('images: wrong content, size, type and people are refused', async () => {
  const post = (body: Buffer, type = 'image/png', cookie: string | undefined = boss) => call('POST', '/admin/files', cookie, body, type).then(r => r.status);
  assert.equal(await post(Buffer.from('<script>alert(1)</script>')), 422);
  assert.equal(await post(png(9000, 200)), 422);
  assert.equal(await post(png(4, 4)), 422);
  assert.equal(await post(Buffer.from('<svg/>'), 'image/svg+xml'), 422);
  assert.equal(await post(Buffer.concat([png(300, 200), Buffer.alloc(1_100_000)])), 413);
  assert.equal(await post(png(300, 200), 'image/png', central), 403);
  assert.equal(await post(png(300, 200), 'image/png', ''), 401);
  assert.equal((await call('GET', '/files/019b5000-0000-7000-8000-000000000000')).status, 404);
  assert.equal((await call('GET', '/files/..%2f..%2f.env')).status >= 400, true);
});

// ---------- Dealers and gifts ----------

test('dealers: add, edit, duplicate code, and the number is encrypted', async () => {
  const body = { code: 'new-1', name: 'New Dealer', city: 'Chennai', mobile: '98765 43210', email: '' };
  const made = await ok(call('POST', '/admin/dealers', boss, body), 201);
  assert.equal(made.code, 'NEW-1');
  assert.equal(made.mobile, '+919876543210');
  const row = await db.dealer.findUniqueOrThrow({ where: { id: made.id } });
  assert.ok(!JSON.stringify(row).includes('9876543210'));
  const again = await call('POST', '/admin/dealers', boss, body);
  assert.equal(again.status, 409); assert.ok(again.error.fields?.code);
  const changed = await ok(call('PUT', `/admin/dealers/${made.id}`, boss, { code: 'HACK', name: 'Renamed', mobile: null }));
  assert.deepEqual([changed.code, changed.name, changed.mobile], ['NEW-1', 'Renamed', null]);
  assert.ok(!JSON.stringify(await db.auditLog.findMany({ where: { entityId: made.id } })).includes('9876543210'));
});

test('dealers: coordinators read only their own, without the number, and change nothing', async () => {
  await db.dealer.update({ where: { id: dealerA }, data: { mobileEncrypted: t.crypto.encrypt('+919876500000') } });
  assert.equal((await ok(call('GET', `/admin/dealers/${dealerA}`, dealerUser))).mobile, null);
  assert.equal((await call('GET', `/admin/dealers/${dealerB}`, dealerUser)).status, 404);
  for (const cookie of [dealerUser, central]) {
    assert.equal((await call('POST', '/admin/dealers', cookie, { code: 'X-9', name: 'No' })).status, 403);
    assert.equal((await call('PUT', `/admin/dealers/${dealerA}`, cookie, { name: 'No' })).status, 403);
  }
});

test('gifts: add, edit and search; coordinators only look', async () => {
  const gift = await newGift();
  const image = await ok(call('POST', '/admin/files', brand, png(64, 64, 7), 'image/png'), 201);
  assert.equal((await call('PUT', `/admin/gifts/${gift.id}`, central, { name: 'No' })).status, 403);
  assert.equal((await call('PUT', `/admin/gifts/${gift.id}`, brand, { name: 'Mixer', imageId: '019b5000-0000-7000-8000-000000000000' })).status, 422);
  await ok(call('PUT', `/admin/gifts/${gift.id}`, brand, { name: 'Mixer grinder', imageId: image.id, status: 'INACTIVE' }));
  const found = await ok(call('GET', '/admin/gifts?search=mixer&status=INACTIVE', central));
  assert.deepEqual(found.items.map((g: any) => [g.id, g.image.id]), [[gift.id, image.id]]);
});

// ---------- Campaigns ----------

test('campaigns: bad details are refused', async () => {
  const make = (extra: object) => call('POST', '/admin/campaigns', boss, { code: code('BAD'), name: 'Bad', startsAt: iso(1), endsAt: iso(2), ...extra });
  assert.ok((await make({ endsAt: iso(0) })).error.fields?.endsAt);
  assert.equal((await make({ startsAt: 'tomorrow' })).status, 422);
  const q = (extra: object) => ({ key: 'city', label: 'City', type: 'text', required: true, ...extra });
  for (const registrationFields of [[q({}), q({})], [q({ key: 'mobile' })], [q({ type: 'choice', options: ['One', 'One'] })]]) assert.equal((await make({ registrationFields })).status, 422);
  assert.equal((await make({ registrationFields: [q({})] })).status, 201);
  assert.equal((await call('POST', '/admin/campaigns', central, {})).status, 403);
});

test('campaigns: without a code, each gets a short one of its own', async () => {
  const made = await Promise.all(['', undefined, '  ', undefined, undefined].map(c => ok(call('POST', '/admin/campaigns', boss, { code: c, name: 'No code', startsAt: iso(1), endsAt: iso(2) }), 201)));
  for (const c of made) assert.match(c.code, /^[2-9BCDFGHJKMNPQRTVWXYZ]{6}$/);
  assert.equal(new Set(made.map(c => c.code)).size, 5);
  assert.equal((await call('POST', '/admin/campaigns', boss, { code: made[0].code.toLowerCase(), name: 'Again', startsAt: iso(1), endsAt: iso(2) })).status, 409);
});

test('campaigns: cannot go live until ready', async () => {
  const c = await newCampaign({ termsAndConditions: null });
  const path = `/admin/campaigns/${c.id}`;
  const refused = async (pattern: RegExp) => { const r = await setStatus(c.id, 'ACTIVE'); assert.equal(r.status, 409); assert.match(r.error.message, pattern); };
  await refused(/terms/i);
  await ok(call('PUT', path, boss, { name: c.name, startsAt: iso(1), endsAt: iso(5), termsAndConditions: 'T' }));
  await refused(/future/);
  await ok(call('PUT', path, boss, { name: c.name, startsAt: iso(-1), endsAt: iso(5), termsAndConditions: 'T' }));
  await refused(/dealer/);
  await ok(call('PUT', `${path}/dealers`, boss, { dealerIds: [dealerA] }));
  await refused(/Dealer A/);
  const gift = await newGift();
  await ok(setWheel(c.id, dealerA, [{ giftId: gift.id }]));
  assert.equal((await ok(setStatus(c.id, 'ACTIVE'))).status, 'ACTIVE');
  assert.equal((await setStatus(c.id, 'DRAFT')).status, 409);
  assert.equal((await setStatus(c.id, 'PAUSED', dealerUser)).status, 403);
});

test('campaigns: a running one keeps its start, terms, dealers and gifts; a finished one is closed', async () => {
  const { id, campaign, gift } = await readyCampaign();
  await ok(setStatus(id, 'ACTIVE'));
  const base = { name: 'New name', startsAt: campaign.startsAt, endsAt: iso(9), termsAndConditions: 'T' };
  const put = (extra: object) => call('PUT', `/admin/campaigns/${id}`, boss, { ...base, ...extra });
  assert.ok((await put({ startsAt: iso(-3) })).error.fields?.startsAt);
  assert.ok((await put({ endsAt: iso(-0.5) })).error.fields?.endsAt);
  assert.ok((await put({ termsAndConditions: '' })).error.fields?.termsAndConditions);
  assert.equal((await ok(put({}))).name, 'New name');
  assert.equal((await call('PUT', `/admin/campaigns/${id}/dealers`, boss, { dealerIds: [] })).status, 409);
  assert.equal((await setWheel(id, dealerA, [])).status, 409);
  assert.equal((await setWheel(id, dealerA, [{ giftId: gift.id, status: 'INACTIVE' }])).status, 409);
  await ok(setStatus(id, 'COMPLETED'));
  for (const r of [await put({}), await setWheel(id, dealerA, [{ giftId: gift.id }]), await call('PUT', `/admin/campaigns/${id}/dealers`, boss, { dealerIds: [dealerA] })]) assert.equal(r.status, 409);
  await ok(setStatus(id, 'ARCHIVED'));
});

test('campaigns: dates start and finish them, once each', async () => {
  const { id } = await readyCampaign({ startsAt: iso(1) });
  await ok(setStatus(id, 'SCHEDULED'));
  await db.campaign.update({ where: { id }, data: { startsAt: new Date(Date.now() - 1000) } });
  const views = await Promise.all(Array.from({ length: 6 }, () => ok(call('GET', `/admin/campaigns/${id}`, boss))));
  assert.ok(views.every(v => v.status === 'ACTIVE'));
  await db.campaign.update({ where: { id }, data: { endsAt: new Date(Date.now() - 500) } });
  assert.equal((await ok(call('GET', `/admin/campaigns/${id}`, boss))).status, 'COMPLETED');
  assert.equal(await db.auditLog.count({ where: { entityId: id, action: 'campaign.status', actorUserId: null } }), 2);
});

test('campaigns: coordinators see only their dealers', async () => {
  const c = await newCampaign();
  await twoDealers(c.id);
  const other = await newCampaign();
  await ok(call('PUT', `/admin/campaigns/${other.id}/dealers`, boss, { dealerIds: [dealerB] }));
  const seen = await ok(call('GET', `/admin/campaigns/${c.id}`, dealerUser));
  assert.deepEqual(seen.dealers.map((d: any) => d.code), ['D-A']);
  assert.equal((await ok(call('GET', `/admin/campaigns/${c.id}`, central))).dealers.length, 2);
  assert.equal((await call('GET', `/admin/campaigns/${other.id}`, dealerUser)).status, 404);
  assert.equal((await call('GET', `/admin/campaigns/${c.id}/dealers/${dealerB}/gifts`, dealerUser)).status, 404);
  const list = await ok(call('GET', '/admin/campaigns?pageSize=100', dealerUser));
  assert.ok(list.items.some((i: any) => i.id === c.id && i.dealerCount === 1) && !list.items.some((i: any) => i.id === other.id));
});

test('dealers: a campaign has one; one from before keeps its dealers but gets no other', async () => {
  const { id } = await newCampaign(), third = (await ok(call('POST', '/admin/dealers', boss, { code: code('D'), name: 'Third' }), 201)).id;
  const set = (...dealerIds: string[]) => call('PUT', `/admin/campaigns/${id}/dealers`, brand, { dealerIds });
  const active = async () => (await db.campaignDealer.findMany({ where: { campaignId: id, status: 'ACTIVE' } })).map(d => d.dealerId).sort();
  assert.equal((await set(dealerA, dealerB)).error.fields?.dealerIds, 'Choose one dealer.');
  await ok(set(dealerA));
  assert.equal((await set(dealerA, dealerB)).status, 422);
  await ok(set(dealerB));
  assert.deepEqual(await active(), [dealerB]);
  await twoDealers(id);
  await ok(set(dealerB, dealerA));
  assert.equal((await set(dealerA, dealerB, third)).status, 422);
  assert.equal((await set(dealerA, third)).status, 422);
  assert.deepEqual(await active(), [dealerA, dealerB].sort());
  await ok(set(dealerA));
  assert.equal((await set(dealerA, dealerB)).status, 422, 'and there is no way back to two');
});

// ---------- Wheel ----------

test('wheel: keeps the order, copies to all dealers, limits and duplicates', async () => {
  const c = await newCampaign();
  await twoDealers(c.id);
  const gifts = await Promise.all(Array.from({ length: 13 }, newGift));
  const pick = (n: number) => gifts.slice(0, n).map(g => ({ giftId: g.id }));
  await ok(setWheel(c.id, dealerA, [pick(3)[2]!, { ...pick(1)[0]!, displayName: 'Special', weight: 5 }], { copyToAll: true }));
  const read = (d: string) => ok(call('GET', `/admin/campaigns/${c.id}/dealers/${d}/gifts`, central));
  for (const d of [dealerA, dealerB]) assert.deepEqual((await read(d)).map((g: any) => [g.giftId, g.displayName, g.weight]), [[gifts[2].id, null, 1], [gifts[0].id, 'Special', 5]]);
  await ok(setWheel(c.id, dealerB, pick(4)));
  assert.equal((await read(dealerA)).length, 2);
  assert.equal((await setWheel(c.id, dealerA, pick(13))).status, 422);
  assert.equal((await setWheel(c.id, dealerA, [...pick(1), ...pick(1)])).status, 422);
  assert.equal((await setWheel(c.id, dealerA, pick(1), {}, central)).status, 403);
  await db.giftMaster.update({ where: { id: gifts[5].id }, data: { status: 'INACTIVE' } });
  assert.equal((await setWheel(c.id, dealerA, [{ giftId: gifts[5].id }])).status, 422);
});

test('wheel: a gift with stock is switched off, not deleted; so is a dealer with gifts', async () => {
  const { id, gift } = await readyCampaign();
  await db.dealerGiftInventory.create({ data: { dealerId: dealerA, campaignId: id, giftId: gift.id } });
  assert.deepEqual((await ok(setWheel(id, dealerA, []))).map((g: any) => g.status), ['INACTIVE']);
  const after = await ok(call('PUT', `/admin/campaigns/${id}/dealers`, boss, { dealerIds: [dealerB] }));
  assert.deepEqual(after.dealers.map((d: any) => [d.code, d.status]), [['D-A', 'INACTIVE'], ['D-B', 'ACTIVE']]);
});

test('wheel: simultaneous saves leave one complete result', async () => {
  const { id } = await readyCampaign();
  const gifts = await Promise.all(Array.from({ length: 8 }, newGift));
  const choices = Array.from({ length: 6 }, (_, i) => [gifts[i]!, gifts[i + 1]!, gifts[i + 2]!].map(g => ({ giftId: g.id as string })));
  const results = await Promise.all(choices.map(c => setWheel(id, dealerA, c)));
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.error)));
  const final = (await ok(call('GET', `/admin/campaigns/${id}/dealers/${dealerA}/gifts`, boss))).map((g: any) => g.giftId);
  assert.ok(choices.some(c => JSON.stringify(c.map(g => g.giftId)) === JSON.stringify(final)));
});

// ---------- Branding ----------

test('branding: campaign settings fall back to the default ones', async () => {
  const c = await newCampaign();
  await ok(call('PUT', '/admin/branding/default', brand, { theme: { primary: '#112233' }, welcomeMessage: 'Hello' }));
  const view = await ok(call('PUT', `/admin/branding/campaigns/${c.id}`, brand, { theme: { secondary: '#445566' }, termsAndConditions: 'New terms' }));
  assert.deepEqual([view.effective.theme.primary, view.effective.theme.secondary, view.effective.welcomeMessage, view.own.welcomeMessage], ['#112233', '#445566', 'Hello', null]);
  assert.equal(view.termsAndConditions, 'New terms');
  assert.equal((await call('PUT', '/admin/branding/default', brand, { theme: { primary: 'red;}body{display:none' } })).status, 422);
});

test('branding: administrators run dealers, gifts and campaigns everywhere, but not users, stock or collection', async () => {
  const dealer = await ok(call('POST', '/admin/dealers', brand, { code: code('BR'), name: 'Made by branding' }), 201);
  assert.ok((await ok(call('GET', '/admin/dealers?pageSize=100', brand))).items.length >= 3);
  const gift = await ok(call('POST', '/admin/gifts', brand, { code: code('BR'), name: 'Made by branding' }), 201);
  const c = await ok(call('POST', '/admin/campaigns', brand, { code: code('BR'), name: 'Made by branding', startsAt: iso(-1), endsAt: iso(5), termsAndConditions: 'T', winningStrategy: 'WEIGHTED' }), 201);
  assert.equal((await ok(call('PUT', `/admin/campaigns/${c.id}/dealers`, brand, { dealerIds: [dealer.id] }))).dealers.length, 1);
  assert.equal((await ok(setWheel(c.id, dealer.id, [{ giftId: gift.id, weight: 3 }], {}, brand)))[0].weight, 3);
  assert.equal((await ok(setStatus(c.id, 'ACTIVE', brand))).status, 'ACTIVE');
  for (const url of ['/admin/users', '/admin/inventory', '/admin/inventory/ledger', '/admin/collections']) assert.equal((await call('GET', url, brand)).status, 403, url);
  for (const cookie of [central, dealerUser]) assert.equal((await call('GET', '/admin/branding/default', cookie)).status, 403);
});

test('branding: a live campaign keeps its terms', async () => {
  const { id } = await readyCampaign();
  await ok(setStatus(id, 'ACTIVE'));
  assert.ok((await call('PUT', `/admin/branding/campaigns/${id}`, brand, { termsAndConditions: '' })).error.fields?.termsAndConditions);
  await ok(call('PUT', `/admin/branding/campaigns/${id}`, brand, {}));
  assert.equal((await ok(call('GET', `/admin/campaigns/${id}`, boss))).termsAndConditions, 'Terms');
});

// ---------- Starting early, and two people at once ----------

test('campaigns: "Start now" on a scheduled campaign starts it now; every other check stays', async () => {
  const { id, campaign } = await readyCampaign({ startsAt: iso(1) });
  assert.equal((await setStatus(id, 'ACTIVE')).status, 409, 'a draft with a start in the future is still refused');
  await ok(setStatus(id, 'SCHEDULED'));
  await db.campaign.update({ where: { id }, data: { termsAndConditions: null } });
  assert.match((await setStatus(id, 'ACTIVE')).error.message, /terms/i);
  await db.campaign.update({ where: { id }, data: { termsAndConditions: 'Terms' } });
  const from = Date.now();
  const started = await ok(setStatus(id, 'ACTIVE'));
  assert.equal(started.status, 'ACTIVE');
  assert.ok(Date.parse(started.startsAt) >= from - 1000 && Date.parse(started.startsAt) <= Date.now());
  const line = await db.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'campaign.status', actorUserId: { not: null } }, orderBy: { id: 'desc' } });
  assert.deepEqual([(line.before as any).startsAt, (line.after as any).startsAt], [campaign.startsAt, started.startsAt]);
  // The page that was open keeps working: only the start changed, and that is no longer edited.
  await ok(call('PUT', `/admin/campaigns/${id}`, boss, { name: 'After the start', startsAt: started.startsAt, endsAt: iso(9), termsAndConditions: 'T', seenVersion: campaign.version }));
});

test('campaigns: saving over what someone else changed is refused, unless nothing is said about what was seen', async () => {
  const { id, campaign, gift } = await readyCampaign();
  const body = { name: campaign.name, startsAt: campaign.startsAt, endsAt: campaign.endsAt, termsAndConditions: 'Mine' };
  const put = (extra: object) => call('PUT', `/admin/campaigns/${id}`, boss, { ...body, ...extra });
  // A colleague corrects the terms under Branding.
  await ok(call('PUT', `/admin/branding/campaigns/${id}`, brand, { termsAndConditions: 'Corrected' }));
  const refused = await put({ seenVersion: campaign.version });
  assert.equal(refused.status, 409);
  assert.ok(refused.error.fields?.seenVersion);
  assert.equal((await db.campaign.findUniqueOrThrow({ where: { id } })).termsAndConditions, 'Corrected');
  const now = await ok(call('GET', `/admin/campaigns/${id}`, boss));
  const saved = await ok(put({ seenVersion: now.version }));
  assert.notEqual(saved.version, now.version);
  // A new status is not a change of the details.
  await ok(setStatus(id, 'ACTIVE'));
  await ok(put({ seenVersion: saved.version }));
  await ok(put({}));

  const dealers = (dealerIds: string[], seenIds?: string[]) => call('PUT', `/admin/campaigns/${id}/dealers`, boss, { dealerIds, seenIds });
  await twoDealers(id);
  assert.equal((await dealers([dealerA], [dealerA])).status, 409);
  await ok(dealers([dealerB, dealerA], [dealerB, dealerA]));
  const seen = [{ giftId: gift.id }], second = await newGift();
  await ok(setWheel(id, dealerA, [...seen, { giftId: second.id }], { seen }));
  assert.equal((await setWheel(id, dealerA, seen, { seen })).status, 409);
  await ok(setWheel(id, dealerA, seen));
});

test('campaigns: a wheel copied to all dealers records what each of them had', async () => {
  const { id, gift } = await readyCampaign();
  await twoDealers(id);
  const other = await newGift();
  await ok(setWheel(id, dealerB, [{ giftId: other.id, weight: 7 }]));
  await ok(setWheel(id, dealerA, [{ giftId: gift.id }], { copyToAll: true }));
  const line = await db.auditLog.findFirstOrThrow({ where: { entityId: id, action: 'campaign.wheel' }, orderBy: { id: 'desc' } });
  assert.deepEqual((line.before as any).others, { 'D-B': [{ code: other.code, weight: 7, status: 'ACTIVE' }] });
});

test('campaigns: the longest texts in all five languages can be saved; other requests stay small', async () => {
  const c = await newCampaign();
  const long = (n: number) => 'அ'.repeat(n);
  const texts = { name: long(160), description: long(5000), termsAndConditions: long(20_000) };
  const languages = ['ta', 'ml', 'kn', 'te'];
  const body = { ...texts, startsAt: c.startsAt, endsAt: c.endsAt, translations: Object.fromEntries(languages.map(l => [l, texts])) };
  assert.equal((await ok(call('PUT', `/admin/campaigns/${c.id}`, boss, body))).translations.te.termsAndConditions.length, 20_000);
  const look = { welcomeMessage: long(500), instructions: long(5000) };
  await ok(call('PUT', `/admin/branding/campaigns/${c.id}`, boss, { ...look, termsAndConditions: long(20_000), translations: Object.fromEntries(languages.map(l => [l, look])) }));
  assert.equal((await call('POST', '/admin/dealers', boss, { name: long(40_000) })).status, 413);
  assert.equal((await call('POST', '/auth/otp/send', undefined, { mobile: long(40_000) })).status, 413);
  assert.equal((await call('PUT', `/admin/campaigns/${c.id}`, boss, { ...body, description: long(400_000) })).status, 413);
});

test('campaigns: the page can tell which dealers have nothing to win', async () => {
  const { id, gift } = await readyCampaign();
  const inStock = async () => (await ok(call('GET', `/admin/campaigns/${id}`, brand))).dealers.map((d: any) => d.inStock);
  assert.deepEqual(await inStock(), [false]);
  await db.dealerGiftInventory.create({ data: { campaignId: id, dealerId: dealerA, giftId: gift.id, allocated: 2, available: 2 } });
  assert.deepEqual(await inStock(), [true]);
});

test('campaigns: Central Coordinators pause and resume those of their own dealers, and nothing else', async () => {
  const dealerC = (await db.dealer.create({ data: { code: 'D-PAUSE', name: 'Dealer C' } })).id;
  const gift = (await db.giftMaster.create({ data: { code: 'PAUSE', name: 'Cup' } })).id;
  const make = async (code: string, dealers: string[], status: 'ACTIVE' | 'DRAFT' | 'SCHEDULED') => {
    const { id } = await db.campaign.create({ data: { code, name: code, status, termsAndConditions: 'T', startsAt: new Date(Date.now() + (status === 'ACTIVE' ? -1 : 1) * 3600_000), endsAt: new Date(Date.now() + 86_400_000), dealers: { create: dealers.map(dealerId => ({ dealerId })) } } });
    await db.campaignGift.createMany({ data: dealers.map(dealerId => ({ campaignId: id, dealerId, giftId: gift })) });
    return id;
  };
  const set = async (id: string, status: string, cookie = central) => (await call('PUT', `/admin/campaigns/${id}/status`, cookie, { status })).status;
  const own = await make('PAUSE-OWN', [dealerA], 'ACTIVE'), other = await make('PAUSE-OTHER', [dealerC], 'ACTIVE'), both = await make('PAUSE-BOTH', [dealerA, dealerC], 'ACTIVE');
  assert.deepEqual([await set(own, 'PAUSED', dealerUser), await set(own, 'COMPLETED'), await set(own, 'PAUSED'), await set(own, 'COMPLETED'), await set(own, 'ACTIVE')], [403, 403, 200, 403, 200]);
  assert.equal(await set(other, 'PAUSED'), 404);
  assert.equal(await set(both, 'PAUSED'), 403);
  for (const status of ['DRAFT', 'SCHEDULED'] as const) assert.equal(await set(await make(`PAUSE-${status}`, [dealerA], status), 'ACTIVE'), 403);
  assert.deepEqual((await db.campaign.findMany({ where: { id: { in: [own, other, both] } }, select: { status: true } })).map(c => c.status), ['ACTIVE', 'ACTIVE', 'ACTIVE']);
  assert.equal(await db.auditLog.count({ where: { entityId: own, action: 'campaign.status' } }), 2);
});

test('wheel: the limit per day is saved, kept by a page that does not know it, and compared with what was seen', async () => {
  const gift = (await db.giftMaster.create({ data: { code: 'LIMIT', name: 'Television' } })).id;
  const { id } = await db.campaign.create({ data: { code: 'LIMIT', name: 'L', startsAt: new Date(), endsAt: new Date(Date.now() + 86_400_000), termsAndConditions: 'T', dealers: { create: { dealerId: dealerA } } } });
  const url = `/admin/campaigns/${id}/dealers/${dealerA}/gifts`, line = { giftId: gift, displayName: null, displayImageId: null, weight: 1, status: 'ACTIVE' };
  const put = (body: object) => call('PUT', url, brand, body);
  assert.equal((await ok(put({ gifts: [{ ...line, maxPerDay: 2 }] })))[0].maxPerDay, 2);
  assert.equal((await ok(put({ gifts: [{ ...line, weight: 5 }], seen: [line] })))[0].maxPerDay, 2);
  assert.equal((await put({ gifts: [line], seen: [{ ...line, weight: 5, maxPerDay: null }] })).status, 409);
  assert.equal((await put({ gifts: [{ ...line, maxPerDay: 0 }] })).status, 422);
  assert.equal((await ok(put({ gifts: [{ ...line, maxPerDay: null }], seen: [{ ...line, weight: 5, maxPerDay: 2 }] })))[0].maxPerDay, null);
  await db.giftMaster.update({ where: { id: gift }, data: { status: 'INACTIVE' } });
  assert.equal((await ok(call('GET', url, brand)))[0].giftStatus, 'INACTIVE');
  const refused = await call('PUT', `/admin/campaigns/${id}/status`, brand, { status: 'ACTIVE' });
  assert.match(refused.error.message, /Add gifts first/, 'a campaign with nothing to win does not start');
});

// ---------- From a file, and copies ----------

test('dealers from a file: line by line, existing ones only on request, and the same file again changes nothing', async () => {
  const c = code('FILE'), send = (items: object[], extra: object = {}, cookie = brand) => ok(call('POST', '/admin/dealers/import', cookie, { items, ...extra }));
  const items = [{ code: `${c}a`, name: 'First', city: 'Salem', mobile: '98765 43211' }, { code: `${c}-b`, name: '' }, { code: 'bad code', name: 'Third' }, { code: `${c}-d`, name: 'Fourth', mobile: '123' }];
  const results = (r: any[]) => r.map(x => x.result);
  const plan = await send(items, { check: true });
  assert.deepEqual(results(plan), ['NEW', 'ERROR', 'ERROR', 'ERROR']);
  assert.equal(plan[1].message, 'Name: Enter a name.'); assert.match(plan[2].message, /^Code: /); assert.match(plan[3].message, /^Mobile: /);
  assert.equal(await db.dealer.count({ where: { code: { startsWith: c } } }), 0, 'checking saves nothing');
  assert.deepEqual(results(await send(items)), ['NEW', 'ERROR', 'ERROR', 'ERROR']);
  assert.deepEqual(results(await send(items.slice(0, 1))), ['KEPT']);
  assert.deepEqual(results(await send(items.slice(0, 1), { update: true })), ['SAME']);
  const change = [{ code: `${c}A`, name: 'Renamed', city: '', status: 'INACTIVE' }];
  assert.deepEqual(results(await send(change, { update: true, check: true })), ['CHANGED']);
  assert.deepEqual(results(await send(change, { update: true })), ['CHANGED']);
  const row = await db.dealer.findUniqueOrThrow({ where: { code: `${c}A` } });
  assert.deepEqual([row.name, row.city, row.status, t.crypto.decrypt(row.mobileEncrypted!)], ['Renamed', 'Salem', 'INACTIVE', '+919876543211'], 'empty cells keep what is saved');
  const log = await db.auditLog.findMany({ where: { entityId: row.id }, orderBy: { createdAt: 'asc' } });
  assert.deepEqual(log.map(l => l.action), ['dealer.create', 'dealer.update']);
  assert.ok(!JSON.stringify(log).includes('9876543211'));
  assert.equal((await call('POST', '/admin/dealers/import', brand, { items: Array(51).fill(items[0]) })).status, 422);
});

test('copies: a draft per dealer with details, look and wheel, without stock; the same request makes no second one', async () => {
  const { id, gift } = await readyCampaign({ reservationDays: 7, registrationFields: [{ key: 'need', label: 'Need', type: 'text', required: true }], translations: { ta: { name: 'பெயர்', termsAndConditions: 'விதிகள்' } } });
  const off = await newGift();
  await ok(setWheel(id, dealerA, [{ giftId: gift.id, weight: 4, maxPerDay: 2, displayName: 'Nice mug' }, { giftId: off.id }]));
  await ok(call('PUT', `/admin/gifts/${off.id}`, boss, { name: off.name, status: 'INACTIVE' }));
  await ok(call('PUT', `/admin/branding/campaigns/${id}`, boss, { theme: { primary: '#112233' }, welcomeMessage: 'Welcome' }));
  const source = await ok(call('GET', `/admin/campaigns/${id}`, boss));
  const targets = await ok(call('GET', `/admin/campaigns/${id}/copies`, brand));
  assert.equal(targets.find((d: any) => d.id === dealerA).taken, true); assert.equal(targets.find((d: any) => d.id === dealerB).taken, false);
  const body = { name: source.name, startsAt: iso(2), endsAt: iso(9), copies: [{ id: randomUUID(), dealerId: dealerB }] };
  const made = await ok(call('POST', `/admin/campaigns/${id}/copies`, brand, body));
  assert.deepEqual(made.leftOut, [off.name]);
  assert.match(made.copies[0].code, /^[2-9B-Z]{6}$/);
  const again = await Promise.all([1, 2].map(() => ok(call('POST', `/admin/campaigns/${id}/copies`, brand, body))));
  for (const a of again) assert.deepEqual(a.copies, made.copies);
  assert.equal(await db.campaign.count({ where: { name: source.name } }), 2);
  const copy = await ok(call('GET', `/admin/campaigns/${body.copies[0]!.id}`, boss));
  assert.deepEqual([copy.status, copy.startsAt, copy.endsAt, copy.reservationDays, copy.termsAndConditions], ['DRAFT', body.startsAt, body.endsAt, 7, 'Terms']);
  assert.deepEqual([copy.registrationFields, copy.translations], [source.registrationFields, source.translations]);
  assert.deepEqual(copy.dealers.map((d: any) => [d.id, d.giftCount, d.inStock]), [[dealerB, 1, false]]);
  const [g] = await ok(call('GET', `/admin/campaigns/${copy.id}/dealers/${dealerB}/gifts`, boss));
  assert.deepEqual([g.giftId, g.weight, g.maxPerDay, g.displayName], [gift.id, 4, 2, 'Nice mug']);
  const look = await ok(call('GET', `/admin/branding/campaigns/${copy.id}`, boss));
  assert.deepEqual([look.own.theme.primary, look.own.welcomeMessage], ['#112233', 'Welcome']);
  // Another name: its translation does not fit any more.
  const renamed = await ok(call('POST', `/admin/campaigns/${id}/copies`, brand, { ...body, name: 'Another name', copies: [{ id: randomUUID(), dealerId: dealerB }] }));
  assert.deepEqual((await ok(call('GET', `/admin/campaigns/${renamed.copies[0].id}`, boss))).translations, { ta: { termsAndConditions: 'விதிகள்' } });
  assert.equal((await call('POST', `/admin/campaigns/${id}/copies`, brand, { ...body, copies: [{ ...body.copies[0], dealerId: dealerA }] })).status, 409, 'an ID belongs to one dealer');
  assert.equal((await call('POST', `/admin/campaigns/${id}/copies`, brand, { ...body, endsAt: iso(1) })).status, 422);
  assert.equal((await call('POST', `/admin/campaigns/${id}/copies`, brand, { ...body, copies: [{ id: randomUUID(), dealerId: randomUUID() }] })).status, 422);
  // The list shows the dealer, and finds the campaign by it. Coordinators still see only their own.
  const list = await ok(call('GET', `/admin/campaigns?search=${encodeURIComponent('Dealer B')}&pageSize=100`, boss));
  assert.equal(list.items.find((c: any) => c.id === copy.id).dealerName, 'Dealer B');
  assert.ok(!(await ok(call('GET', '/admin/campaigns?search=D-B&pageSize=100', dealerUser))).items.length);
});
