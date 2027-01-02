// The customer's journey over real HTTP and MySQL, with many customers at once.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PrismaClient } from '@bigday/database';
import type { RegistrationField } from '@bigday/shared-types';
import { hashToken, newToken } from './common/web.js';
import { pickWinner } from './play/winner.js';
import { ok, startTestApi, type TestApi } from './testing.js';

let t: TestApi, db: PrismaClient, boss: string, dealerA: string, dealerB: string;
const codes = new Map<string, string>();
const DAY = 86_400_000;
let n = 0;
const many = <T>(count: number, work: (i: number) => Promise<T>) => Promise.all(Array.from({ length: count }, (_, i) => work(i)));

before(async () => {
  t = await startTestApi('bigday_play_test', { name: 'test', send: async m => { codes.set(m.mobile, m.code); return {}; } });
  ({ db } = t);
  [dealerA, dealerB] = await Promise.all(['A', 'B'].map(async c => (await db.dealer.create({ data: { code: `D-${c}`, name: `Dealer ${c}` } })).id)) as [string, string];
  boss = await t.sessionFor('SUPER_ADMIN');
});
after(() => t?.stop());

/** A running campaign at dealers A and B, with these quantities at A and plenty at B. */
async function setup(stock: number[], fields: RegistrationField[] = [], campaignData: object = {}) {
  const k = ++n;
  const campaign = await db.campaign.create({ data: {
    code: `C-${k}`, name: `Campaign ${k}`, status: 'ACTIVE', startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY), termsAndConditions: 'Terms', registrationConfig: fields as object[],
    dealers: { create: [{ dealerId: dealerA }, { dealerId: dealerB }] }, ...campaignData,
  } });
  const gifts: string[] = [];
  for (const [i, quantity] of stock.entries()) {
    const gift = await db.giftMaster.create({ data: { code: `G-${k}-${i}`, name: `Gift ${i}` } });
    gifts.push(gift.id);
    await db.campaignGift.createMany({ data: [dealerA, dealerB].map(dealerId => ({ campaignId: campaign.id, dealerId, giftId: gift.id, displayOrder: i })) });
    for (const [dealerId, q] of [[dealerA, quantity], [dealerB, 50]] as [string, number][]) if (q) await add(campaign.id, gift.id, dealerId, q);
  }
  return { id: campaign.id, code: campaign.code, gifts };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const add = (campaignId: string, giftId: string, dealerId: string, quantity: number) => t.stockUp(boss, { campaignId, giftId, dealerId, quantity });
const newMobile = () => `+917${String(++n).padStart(9, '0')}`;

/** A customer whose number is already verified. */
async function verified(c: Setup, dealerId = dealerA, mobile = newMobile()): Promise<string> {
  const token = newToken();
  await db.customerSession.create({ data: { tokenHash: hashToken(token), campaignId: c.id, dealerId, mobileLookupHash: t.crypto.lookupHash('mobile', mobile), mobileEncrypted: t.crypto.encrypt(mobile), expiresAt: new Date(Date.now() + 600_000) } });
  return `bigday_customer=${token}`;
}
const register = (cookie: string, body: object = {}) => t.call('POST', '/play/register', cookie, { name: 'Visitor', consent: true, ...body });
const spin = (cookie: string, body?: object) => t.call('POST', '/play/spin', cookie, body);
const me = (cookie: string) => t.call('GET', '/play/me', cookie);
async function ready(c: Setup, dealerId = dealerA, mobile?: string) { const cookie = await verified(c, dealerId, mobile); await ok(register(cookie)); return cookie; }
const sendCode = (c: Setup, mobile: string, dealerCode = 'D-A') => t.call('POST', '/auth/otp/send', undefined, { campaignCode: c.code, dealerCode, mobile });

// ---------- Choosing a winner ----------

test('winner: equal or weighted chances, and never a gift without stock', () => {
  const gifts = [{ id: 'a', available: 1, weight: 1 }, { id: 'b', available: 0, weight: 1000 }, { id: 'c', available: 900, weight: 3 }];
  for (const [strategy, share] of [['UNIFORM_ELIGIBLE', 0.5], ['WEIGHTED', 0.25]] as const) {
    const count = { a: 0, b: 0, c: 0 } as Record<string, number>;
    for (let i = 0; i < 20_000; i++) count[pickWinner(gifts, strategy)!.id]!++;
    assert.equal(count.b, 0);
    // More than 7 standard deviations, so this does not fail by chance.
    assert.ok(Math.abs(count.a! / 20_000 - share) < 0.025, `${strategy}: ${count.a}`);
  }
  assert.equal(pickWinner([gifts[1]!], 'WEIGHTED'), null);
  assert.equal(pickWinner([], 'UNIFORM_ELIGIBLE'), null);
});

// ---------- The public page ----------

test('languages: the page, the wheel and the result carry the translations that staff typed', async () => {
  const c = await setup([1], [{ key: 'kind', label: 'You are', type: 'choice', required: true, options: ['Builder', 'Owner'] }]);
  const giftId = c.gifts[0]!;
  const details = { name: 'Big Day', startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: new Date(Date.now() + DAY).toISOString(), termsAndConditions: 'Terms', registrationFields: [{ key: 'kind', label: 'You are', type: 'choice', required: true, options: ['Builder', 'Owner'] }] };
  const { startsAt } = await db.campaign.findUniqueOrThrow({ where: { id: c.id } });
  const saveCampaign = (more: object) => t.call('PUT', `/admin/campaigns/${c.id}`, boss, { ...details, startsAt: startsAt.toISOString(), ...more });
  const translations = { ta: { name: 'பெரிய நாள்', 'choices.kind': 'கட்டுநர்\nஉரிமையாளர்' } };
  assert.deepEqual((await ok(saveCampaign({ translations }))).translations, translations);
  // Left out, as by an older page: they stay.
  assert.deepEqual((await ok(saveCampaign({}))).translations, translations);
  assert.equal((await saveCampaign({ translations: { ta: { 'choices.kind': 'ஒன்று' } } })).status, 422);
  await ok(t.call('PUT', `/admin/gifts/${giftId}`, boss, { name: 'Gift 0', translations: { ta: { name: 'பரிசு' }, te: { name: 'బహుమతి' } } }));
  // Each translation comes from the same place as its English text.
  await ok(t.call('PUT', '/admin/branding/default', boss, { welcomeMessage: 'Hello', instructions: 'Default way', translations: { ta: { welcomeMessage: 'வணக்கம்', instructions: 'வழி' } } }));
  await ok(t.call('PUT', `/admin/branding/campaigns/${c.id}`, boss, { welcomeMessage: 'Own hello' }));
  const page = await ok(t.call('GET', `/play/campaigns/${c.code}/D-A`));
  assert.deepEqual(page.campaign.translations, translations);
  assert.deepEqual([page.branding.welcomeMessage, page.branding.translations.ta], ['Own hello', { instructions: 'வழி' }]);
  assert.deepEqual(page.wheel[0].names, { ta: 'பரிசு', te: 'బహుమతి' });
  await ok(t.call('PUT', '/admin/branding/default', boss, {}));

  const cookie = await verified(c);
  // Only the English choices are accepted and stored.
  assert.equal((await register(cookie, { kind: 'கட்டுநர்' })).status, 422);
  await ok(register(cookie, { kind: 'Builder' }));
  const { result } = await ok(spin(cookie));
  assert.deepEqual([result.gift, result.names], ['Gift 0', { ta: 'பரிசு', te: 'బహుమతి' }]);
  // Renamed since: the recorded name counts, and the new translations may mean something else.
  await ok(t.call('PUT', `/admin/gifts/${giftId}`, boss, { name: 'Other gift' }));
  const later = (await ok(me(cookie))).result;
  assert.deepEqual([later.gift, later.names], ['Gift 0', {}]);
  await db.campaignGift.updateMany({ where: { campaignId: c.id }, data: { displayName: 'Special' } });
  assert.deepEqual((await ok(t.call('GET', `/play/campaigns/${c.code}/D-A`))).wheel[0].names, {});
});

test('page: every gift is shown, also without stock, but no quantities or stock IDs', async () => {
  const c = await setup([5, 0, 2]);
  const page = await ok(t.call('GET', `/play/campaigns/${c.code.toLowerCase()}/d-a`));
  assert.deepEqual(page.wheel, [{ name: 'Gift 0', names: {}, image: null, inStock: true }, { name: 'Gift 1', names: {}, image: null, inStock: false }, { name: 'Gift 2', names: {}, image: null, inStock: true }]);
  assert.equal(page.state, 'OPEN');
  assert.ok(!/inventory|available|weight/i.test(JSON.stringify(page)));
});

test('page: says whether the campaign is open, and hides drafts', async () => {
  for (const [status, dates, state] of [['PAUSED', {}, 'PAUSED'], ['COMPLETED', {}, 'ENDED'], ['SCHEDULED', { startsAt: new Date(Date.now() + DAY / 2) }, 'UPCOMING'], ['ACTIVE', { endsAt: new Date(Date.now() - 1000) }, 'ENDED']] as const) {
    const c = await setup([], [], { status, ...dates });
    assert.equal((await ok(t.call('GET', `/play/campaigns/${c.code}/D-A`))).state, state);
  }
  const draft = await setup([], [], { status: 'DRAFT' });
  assert.equal((await t.call('GET', `/play/campaigns/${draft.code}/D-A`)).status, 404);
  assert.equal((await t.call('GET', `/play/campaigns/${draft.code}/NOPE`)).status, 404);
});

test('code: leads to the dealers of the campaign, in any case, and never to a draft', async () => {
  const c = await setup([1]);
  const found = await ok(t.call('GET', `/play/campaigns/${c.code.toLowerCase()}`));
  assert.equal(found.code, c.code);
  assert.deepEqual(found.dealers.map((d: { code: string }) => d.code).filter((code: string) => code === 'D-A'), ['D-A']);
  assert.ok(found.dealers.every((d: object) => Object.keys(d).sort().join() === 'city,code,name'));
  const draft = await setup([], [], { status: 'DRAFT' });
  for (const code of [draft.code, 'NOPE']) {
    const refused = await t.call('GET', `/play/campaigns/${code}`);
    assert.deepEqual([refused.status, refused.error.fields?.code], [404, 'No campaign has this code. Please check it and try again.']);
  }
  await db.campaign.update({ where: { id: c.id }, data: { status: 'COMPLETED' } });
  assert.equal((await t.call('GET', `/play/campaigns/${c.code}`)).status, 200);
  await db.campaignDealer.updateMany({ where: { campaignId: c.id }, data: { status: 'INACTIVE' } });
  assert.equal((await t.call('GET', `/play/campaigns/${c.code}`)).status, 404);
});

// ---------- The whole journey ----------

test('journey: code, registration, spin, result, collection; then no second chance at any dealer', async () => {
  const c = await setup([2, 0]);
  const mobile = newMobile();
  const { verificationId } = await ok(sendCode(c, mobile));
  const res = await fetch(`${t.base}/auth/otp/verify`, { method: 'POST', headers: { Origin: t.config.WEB_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ verificationId, code: codes.get(mobile) }) });
  const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  assert.deepEqual(await ok(me(cookie)), { campaignCode: c.code, dealerCode: 'D-A', step: 'REGISTER', name: null, result: null });
  assert.equal((await spin(cookie)).status, 409, 'not registered yet');
  assert.equal((await ok(register(cookie, { name: ' Asha ' }))).step, 'SPIN');
  const won = await ok(spin(cookie));
  assert.equal(won.winner, 0);
  assert.equal(won.result.gift, 'Gift 0');
  assert.match(won.result.reference, /^BD-[A-Z2-9]{8}$/);
  const state = await ok(me(cookie));
  assert.deepEqual([state.step, state.name, state.result], ['DONE', 'Asha', won.result]);

  const [item] = (await ok(t.call('GET', `/admin/collections?search=${won.result.reference}`, boss))).items;
  assert.equal((await ok(t.call('POST', `/admin/collections/${item.id}/issue`, boss, {}))).status, 'ISSUED');
  assert.equal((await ok(me(cookie))).result.status, 'ISSUED');

  for (const dealer of ['D-A', 'D-B']) assert.equal((await sendCode(c, mobile, dealer)).status, 409);
  await db.otpVerification.updateMany({ data: { resendAfter: new Date(0) } });
  await ok(sendCode(await setup([1]), mobile));
});

test('journey: registered but not spun, the customer can come back to the same dealer only', async () => {
  const c = await setup([1]);
  const mobile = newMobile();
  await ready(c, dealerA, mobile);
  const other = await sendCode(c, mobile, 'D-B');
  assert.equal(other.status, 409);
  assert.match(other.error.message, /another dealer/);
  await ok(sendCode(c, mobile, 'D-A'));
  const again = await verified(c, dealerA, mobile);
  assert.equal((await ok(me(again))).step, 'SPIN');
  await ok(spin(again));
  assert.equal((await register(await verified(c, dealerB, mobile))).status, 409);
});

// ---------- Registration ----------

const FIELDS: RegistrationField[] = [
  { key: 'city', label: 'City', type: 'text', required: true, options: [] },
  { key: 'customerType', label: 'Customer type', type: 'choice', required: false, options: ['Builder', 'Home owner'] },
  { key: 'need', label: 'Need', type: 'longtext', required: false, options: [] },
];
test('journey: the same number may take part once in every campaign', async () => {
  const [first, second] = [await setup([3]), await setup([3])];
  const mobile = newMobile();
  for (const c of [first, second]) await ok(spin(await ready(c, dealerA, mobile)));
  assert.equal((await sendCode(first, mobile)).status, 409);
  assert.equal((await sendCode(second, mobile, 'D-B')).status, 409);
  assert.equal(await db.customer.count({ where: { mobileLookupHash: t.crypto.lookupHash('mobile', mobile) } }), 1);
  assert.equal(await db.participation.count({ where: { mobileLookupHash: t.crypto.lookupHash('mobile', mobile) } }), 2);
});

test('register: checks name, consent and the campaign\'s own questions', async () => {
  const cookie = await verified(await setup([1], FIELDS));
  const bad = await register(cookie, { name: 'A', consent: false, customerType: 'King' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.error.fields!).sort(), ['city', 'consent', 'customerType', 'name']);
  await ok(register(cookie, { city: 'Salem', need: 'Steel', customerType: 'Builder', extra: 'ignored', status: 'SPUN' }));
  const lead = await db.customerLead.findFirstOrThrow({ orderBy: { id: 'desc' }, include: { outbox: true, participation: true } });
  assert.deepEqual([lead.city, lead.customerType, lead.extraFields, lead.outbox?.status, lead.participation.status], ['Salem', 'Builder', { need: 'Steel' }, 'PENDING', 'REGISTERED']);
});

test('register: many at once make one entry, whichever dealer', async () => {
  const c = await setup([1]);
  const same = await verified(c);
  assert.ok((await many(8, () => register(same))).every(r => r.status === 200));
  assert.equal(await db.participation.count({ where: { campaignId: c.id } }), 1);
  const mobile = newMobile();
  const [a, b] = await Promise.all([verified(c, dealerA, mobile), verified(c, dealerB, mobile)]);
  const both = await many(8, i => register(i % 2 ? a : b));
  assert.equal(both.filter(r => r.status === 200).length, 4);
  assert.equal(both.filter(r => r.status === 409).length, 4);
  assert.equal(await db.participation.count({ where: { campaignId: c.id } }), 2);
});

// ---------- Spinning ----------

test('spin: 8 at once from one customer give one gift; a chosen gift in the request is ignored', async () => {
  const c = await setup([20, 0, 20]);
  const cookie = await ready(c);
  const replies = await many(8, () => spin(cookie, { giftId: c.gifts[1], winner: 1 }));
  assert.ok(replies.every(r => r.status === 200), JSON.stringify(replies.find(r => r.status !== 200)?.error));
  assert.equal(new Set(replies.map(r => `${r.data.winner} ${r.data.result.reference} ${r.data.result.gift}`)).size, 1);
  assert.notEqual(replies[0]!.data.winner, 1);
  assert.equal(await db.giftIssuance.count({ where: { spinResult: { participation: { campaignId: c.id } } } }), 1);
});

test('spin: 40 customers at once share 9 gifts exactly, and the empty gift never wins', async () => {
  const c = await setup([5, 0, 4]);
  const cookies: string[] = [];
  for (let i = 0; i < 40; i += 10) cookies.push(...await many(10, () => ready(c)));
  const replies = await many(40, i => spin(cookies[i]!));
  const won = replies.filter(r => r.status === 200);
  assert.deepEqual([0, 1, 2].map(i => won.filter(r => r.data.winner === i).length), [5, 0, 4]);
  assert.ok(won.every(r => r.data.wheel[r.data.winner].inStock));
  assert.ok(replies.filter(r => r.status !== 200).every(r => r.status === 409 && /out of stock/.test(r.error.message)));
  const rows = await db.dealerGiftInventory.findMany({ where: { campaignId: c.id, dealerId: dealerA } });
  assert.deepEqual(rows.map(r => [r.available, r.reserved]).sort(), [[0, 4], [0, 5]]);
  assert.equal(await db.participation.count({ where: { campaignId: c.id, status: 'REGISTERED' } }), 31);
  assert.deepEqual((await ok(t.call('GET', '/admin/inventory/check', boss))).wrong, []);
});

test('spin: with nothing in stock the customer keeps the chance', async () => {
  const c = await setup([0, 0]);
  const cookie = await ready(c);
  assert.equal((await spin(cookie)).status, 409);
  assert.equal((await ok(me(cookie))).step, 'SPIN');
  await add(c.id, c.gifts[1]!, dealerA, 1);
  assert.equal((await ok(spin(cookie))).winner, 1);
});

test('spin: not while paused, but a gift already won can still be seen', async () => {
  const c = await setup([5]);
  const [waiting, winner] = [await ready(c), await ready(c)];
  const { result } = await ok(spin(winner));
  await db.campaign.update({ where: { id: c.id }, data: { status: 'PAUSED' } });
  assert.equal((await spin(waiting)).status, 404);
  assert.deepEqual((await ok(spin(winner))).result, result);
});

test('access: a verified number is needed, and an admin session is not one', async () => {
  for (const cookie of [undefined, boss, 'bigday_customer=wrong']) {
    assert.equal((await t.call('GET', '/play/me', cookie)).status, 401);
    assert.equal((await t.call('POST', '/play/register', cookie, { name: 'X', consent: true })).status, 401);
    assert.equal((await t.call('POST', '/play/spin', cookie)).status, 401);
  }
});

test('names: every campaign keeps the name that was given in it, for staff, their search and the customer', async () => {
  const [a, b] = [await setup([3]), await setup([3])], mobile = newMobile();
  const first = await verified(a, dealerA, mobile);
  await ok(register(first, { name: 'Ravi Shankar' })); await ok(spin(first));
  const second = await verified(b, dealerA, mobile);
  await ok(register(second, { name: 'Divya Ravi' })); await ok(spin(second));
  const list = async (campaignId: string, search = '') => (await ok(t.call('GET', `/admin/collections?campaignId=${campaignId}&search=${encodeURIComponent(search)}`, boss))).items.map((i: any) => i.customer);
  assert.deepEqual([await list(a.id), await list(b.id)], [['Ravi Shankar'], ['Divya Ravi']]);
  assert.deepEqual([await list(a.id, 'Shankar'), await list(a.id, 'Divya'), await list(b.id, 'Divya')], [['Ravi Shankar'], [], ['Divya Ravi']]);
  assert.deepEqual([(await ok(me(first))).name, (await ok(me(second))).name], ['Ravi Shankar', 'Divya Ravi']);
});

// ---------- Inactive gifts and the limit per day ----------

test('inactive gift: looks the same on the wheel, never wins, and does not keep an empty wheel open', async () => {
  const c = await setup([30, 6]);
  await db.giftMaster.update({ where: { id: c.gifts[0]! }, data: { status: 'INACTIVE' } });
  const wheel = async () => (await ok(t.call('GET', `/play/campaigns/${c.code}/D-A`))).wheel.map((g: { name: string; inStock: boolean }) => [g.name, g.inStock]);
  assert.deepEqual(await wheel(), [['Gift 0', true], ['Gift 1', true]]);
  const cookies = await many(8, () => ready(c));
  const replies = await Promise.all(cookies.map(k => spin(k)));
  assert.deepEqual(replies.map(r => r.status).sort(), [200, 200, 200, 200, 200, 200, 409, 409]);
  assert.ok(replies.every(r => r.status === 409 || r.data.result.gift === 'Gift 1'));
  assert.deepEqual(await wheel(), [['Gift 0', false], ['Gift 1', false]], 'nobody is invited to spin for a gift that never wins');
  assert.match(replies.find(r => r.status === 409)!.error.message, /out of stock/);
  // Active again, it can be won by those who are still waiting.
  await db.giftMaster.update({ where: { id: c.gifts[0]! }, data: { status: 'ACTIVE' } });
  assert.equal((await ok(spin(cookies[replies.findIndex(r => r.status === 409)]!))).result.gift, 'Gift 0');
});

test('inactive gift: one that was won before can still be seen and collected', async () => {
  const c = await setup([1]);
  const cookie = await ready(c);
  await ok(spin(cookie));
  await db.giftMaster.update({ where: { id: c.gifts[0]! }, data: { status: 'INACTIVE' } });
  assert.equal((await ok(me(cookie))).result.status, 'RESERVED');
  assert.equal((await ok(spin(cookie))).winner, 0);
  const { id } = await db.giftIssuance.findFirstOrThrow({ where: { spinResult: { participation: { campaignId: c.id } } } });
  await ok(t.call('POST', `/admin/collections/${id}/issue`, boss, {}));
});

test('limit per day: 24 customers at once win the gift exactly 3 times, and again the next day', async () => {
  const c = await setup([20, 30]);
  const limited = { campaignId: c.id, giftId: c.gifts[0]! };
  // Almost every draw picks the limited gift, so the limit is what stops it.
  await db.campaign.update({ where: { id: c.id }, data: { winningStrategy: 'WEIGHTED' } });
  await db.campaignGift.updateMany({ where: limited, data: { maxPerDay: 3, weight: 1000 } });
  const results = await Promise.all((await many(24, () => ready(c))).map(k => ok(spin(k))));
  assert.equal(results.filter(r => r.result.gift === 'Gift 0').length, 3);
  const grey = async () => !(await ok(t.call('GET', `/play/campaigns/${c.code}/D-A`))).wheel[0].inStock;
  assert.equal(await grey(), true);
  // The other dealer has a count of its own.
  assert.equal((await ok(t.call('GET', `/play/campaigns/${c.code}/D-B`))).wheel[0].inStock, true);
  // As if those were won yesterday.
  await db.spinResult.updateMany({ where: { inventory: limited }, data: { createdAt: new Date(Date.now() - DAY) } });
  assert.equal(await grey(), false);
  const next = await Promise.all((await many(6, () => ready(c))).map(k => ok(spin(k))));
  assert.equal(next.filter(r => r.result.gift === 'Gift 0').length, 3);
});
