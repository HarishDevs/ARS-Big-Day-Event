// Measures the API with a full campaign's data and with many customers at once, using the small connection pool of the host.
// npm run test:load. Uses a database of its own. The figures are for this computer, not for GoDaddy.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ok, startTestApi } from '../apps/api/dist/testing.js';
import { campaign, DAY } from './setup.mjs';

const PAST = Number(process.env.PAST ?? 30_000), DEALERS = 50, AT_ONCE = Number(process.env.AT_ONCE ?? 100);
const codes = new Map();
const t = await startTestApi('bigday_load_test', { name: 'test', send: async m => { codes.set(m.mobile, m.code); return {}; } }, { DATABASE_POOL_SIZE: process.env.POOL ?? '5', OTP_HOURLY_PER_IP: '10000' });
const { db } = t;
const summary = times => { const s = times.toSorted((a, b) => a - b); const at = p => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); return { middle: at(0.5), 'slowest 5%': at(0.95), slowest: at(1) }; };
const timed = async (times, work) => { const from = performance.now(); const result = await work(); times.push(performance.now() - from); return result; };
try {
  const boss = await t.sessionFor('SUPER_ADMIN');
  await db.dealer.createMany({ data: Array.from({ length: DEALERS }, (_, i) => ({ code: `D${i}`, name: `Dealer ${i}`, city: 'Chennai' })) });
  const dealers = await db.dealer.findMany({ orderBy: { code: 'asc' } });
  const names = ['Mug', 'Cap', 'Bottle', 'Umbrella', 'Toolbox', 'Tape', 'Polo', 'Bag'];
  const c = await campaign(t, boss, dealers, dealers.map((_, d) => names.map(() => (d ? 200 : 12))), names);
  const stock = await db.dealerGiftInventory.findMany();

  // Past customers, all with a gift that was given. Totals and history are kept in step, so the stock check below still means something.
  const running = new Map(stock.map(s => [s.id, { ...s }]));
  const later = dealers.slice(1).flatMap(d => stock.filter(s => s.dealerId === d.id));
  const encrypted = t.crypto.encrypt('+919000000000');
  for (let from = 0; from < PAST; from += 2_000) {
    const rows = Array.from({ length: Math.min(2_000, PAST - from) }, (_, i) => {
      const k = from + i, s = running.get(later[k % later.length].id), hash = t.crypto.lookupHash('mobile', `past-${k}`);
      const at = new Date(Date.now() - 19 * DAY + (k / PAST) * 18 * DAY);
      return { k, s, hash, at, customer: randomUUID(), entry: randomUUID(), lead: randomUUID(), spin: randomUUID(), issue: randomUUID() };
    });
    await db.customer.createMany({ data: rows.map(r => ({ id: r.customer, name: `Customer ${r.k}`, mobileLookupHash: r.hash, mobileEncrypted: encrypted, mobileLast4: '0000' })) });
    await db.participation.createMany({ data: rows.map(r => ({ id: r.entry, reference: `PAST-${r.k}`, campaignId: c.id, dealerId: r.s.dealerId, customerId: r.customer, mobileLookupHash: r.hash, status: 'SPUN', consentAt: r.at, createdAt: r.at })) });
    await db.customerLead.createMany({ data: rows.map(r => ({ id: r.lead, participationId: r.entry, customerName: `Customer ${r.k}`, createdAt: r.at })) });
    await db.salesforceSyncOutbox.createMany({ data: rows.map(r => ({ leadId: r.lead, status: 'SUCCESS', syncedAt: r.at })) });
    await db.spinResult.createMany({ data: rows.map(r => ({ id: r.spin, participationId: r.entry, inventoryId: r.s.id, giftName: 'Gift', strategy: 'UNIFORM_ELIGIBLE', createdAt: r.at })) });
    await db.giftIssuance.createMany({ data: rows.map(r => ({ id: r.issue, spinResultId: r.spin, status: 'ISSUED', reservedAt: r.at, closedAt: r.at })) });
    await db.inventoryTransaction.createMany({ data: rows.flatMap(({ s, ...r }) => [
      { inventoryId: s.id, type: 'RESERVE', quantity: 1, availableAfter: --s.available, reservedAfter: 1, issuedAfter: s.issued, idempotencyKey: `reserve:${r.issue}`, spinResultId: r.spin, createdAt: r.at },
      { inventoryId: s.id, type: 'ISSUE', quantity: 1, availableAfter: s.available, reservedAfter: 0, issuedAfter: ++s.issued, idempotencyKey: `issue:${r.issue}`, spinResultId: r.spin, createdAt: r.at },
    ]) });
    await db.auditLog.createMany({ data: rows.map(r => ({ action: 'gift.issue', entityType: 'collection', entityId: r.issue, dealerId: r.s.dealerId, createdAt: r.at })) });
  }
  for (const s of running.values()) await db.dealerGiftInventory.update({ where: { id: s.id }, data: { available: s.available, issued: s.issued } });
  await db.$executeRawUnsafe('ANALYZE TABLE participations, customers, customer_leads, spin_results, gift_issuances, inventory_transactions, audit_logs, salesforce_sync_outbox');

  console.log(`\nStaff pages, ${PAST} past customers at ${DEALERS} dealers (ms, 7 requests one after another)`);
  const dealerStaff = await t.sessionFor('DEALER_COORDINATOR', [dealers[1].id]);
  const pages = {};
  for (const [who, cookie] of [['Super Admin', boss], ['Dealer', dealerStaff]])
    for (const path of ['/admin/dashboard', '/admin/collections', '/admin/collections?search=Customer 299', '/admin/inventory', '/admin/inventory/ledger', '/admin/inventory/check',
      '/admin/reports/performance', '/admin/reports/customers', '/admin/reports/customers?page=200', '/admin/reports/gifts', ...(who === 'Dealer' ? [] : ['/admin/reports/salesforce', '/admin/reports/users', '/admin/reports/audit'])]) {
      const times = [];
      for (let i = 0; i < 7; i++) await timed(times, () => ok(t.call('GET', path, cookie)));
      pages[`${who} ${path}`] = summary(times);
    }
  const download = [];
  const file = await timed(download, () => ok(t.call('POST', '/admin/reports/customers/export', boss, { from: new Date(Date.now() - 12 * DAY).toISOString().slice(0, 10) })));
  pages[`Download of ${file.rows} customers`] = summary(download);
  console.table(pages);

  // Every one of them at the dealer that has 96 gifts, so the last few must be refused.
  console.log(`${AT_ONCE} customers in one second at one dealer with ${12 * names.length} gifts (ms for each request)`);
  const steps = { page: [], code: [], verify: [], register: [], spin: [] };
  const from = performance.now();
  const failed = {};
  const spins = await Promise.all(Array.from({ length: AT_ONCE }, async (_, i) => {
    // All arrive within one second.
    await new Promise(resolve => setTimeout(resolve, (i / AT_ONCE) * 1000));
    try { return await journey(i); } catch (error) { const why = String(error.message).slice(0, 160); failed[why] = (failed[why] ?? 0) + 1; return 0; }
  }));
  async function journey(i) {
    const mobile = `+9198765${String(i).padStart(5, '0')}`;
    await timed(steps.page, () => ok(t.call('GET', `/play/campaigns/${c.code}/D0`)));
    const { verificationId } = await timed(steps.code, () => ok(t.call('POST', '/auth/otp/send', undefined, { campaignCode: c.code, dealerCode: 'D0', mobile })));
    const reply = await timed(steps.verify, () => fetch(`${t.base}/auth/otp/verify`, { method: 'POST', headers: { Origin: t.config.WEB_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ verificationId, code: codes.get(mobile) }) }));
    assert.equal(reply.status, 200);
    const cookie = reply.headers.get('set-cookie').split(';')[0];
    await timed(steps.register, () => ok(t.call('POST', '/play/register', cookie, { name: `Visitor ${i}`, consent: true })));
    return (await timed(steps.spin, () => t.call('POST', '/play/spin', cookie))).status;
  }
  console.table(Object.fromEntries(Object.entries(steps).map(([k, v]) => [k, summary(v)])));
  console.log(`All done in ${((performance.now() - from) / 1000).toFixed(1)} s. ${spins.filter(s => s === 200).length} won, ${spins.filter(s => s === 409).length} were told there is no stock.`);
  if (Object.keys(failed).length || spins.some(s => ![0, 200, 409].includes(s))) console.log('Failed:', failed, 'spins:', spins.filter(s => ![0, 200, 409].includes(s)));

  assert.equal(spins.filter(s => s === 200).length, 12 * names.length);
  assert.equal(spins.filter(s => s === 409).length, AT_ONCE - 12 * names.length);
  const left = await db.dealerGiftInventory.findMany({ where: { dealerId: dealers[0].id } });
  assert.ok(left.every(s => s.available === 0 && s.reserved === 12), 'every gift is reserved once and none twice');
  console.log(`Memory in use, API and test together: ${Math.round(process.memoryUsage().rss / 1048576)} MB`);
  console.log('Stock check:', JSON.stringify(await ok(t.call('GET', '/admin/inventory/check', boss))));
} finally { await t.stop(); }
