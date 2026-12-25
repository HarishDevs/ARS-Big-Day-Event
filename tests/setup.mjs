// Shared by the browser and load tests: a campaign set up through the API, as staff would.
import { randomUUID } from 'node:crypto';
import { ok } from '../apps/api/dist/testing.js';

export const DAY = 86_400_000;
let n = 0;
/** stock: for each dealer, the quantity of each gift. */
export async function campaign(t, boss, dealers, stock, giftNames, data = {}) {
  const k = ++n;
  const row = await t.db.campaign.create({ data: {
    code: `BIGDAY-${k}`, name: `Big Day ${k}`, status: 'ACTIVE', startsAt: new Date(Date.now() - 20 * DAY), endsAt: new Date(Date.now() + DAY), termsAndConditions: 'Test terms',
    dealers: { create: dealers.map(d => ({ dealerId: d.id })) }, ...data,
  } });
  const gifts = [];
  for (const [i, name] of giftNames.entries()) gifts.push(await t.db.giftMaster.create({ data: { code: `GIFT-${k}-${i}`, name } }));
  await t.db.campaignGift.createMany({ data: dealers.flatMap(d => gifts.map((g, i) => ({ campaignId: row.id, dealerId: d.id, giftId: g.id, displayOrder: i }))) });
  for (const [d, dealer] of dealers.entries()) for (const [i, gift] of gifts.entries()) {
    const quantity = stock[d][i];
    if (quantity) await ok(t.call('POST', '/admin/inventory/add', boss, { requestId: randomUUID(), campaignId: row.id, dealerId: dealer.id, giftId: gift.id, quantity }));
  }
  return { ...row, gifts };
}
