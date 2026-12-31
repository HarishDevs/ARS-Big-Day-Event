import { bench, expect, newMobile, test, type Role } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

const PAGES = { '/admin/collections': 'Gift collection', '/admin/given': 'Gifts without a spin', '/admin/stock': 'Stock', '/admin/stock-requests': 'Stock requests', '/admin/reports': 'Reports', '/admin/campaigns': 'Campaigns', '/admin/gifts': 'Gifts', '/admin/dealers': 'Dealers', '/admin/branding': 'Branding', '/admin/overview': 'Stock overview', '/admin/in-house': 'In-house stock', '/admin/purchases': 'Purchases', '/admin/suppliers': 'Suppliers', '/admin/salesforce': 'Salesforce', '/admin/users': 'Users', '/admin/settings': 'Settings' };
const MAY: Record<Role, (keyof typeof PAGES)[]> = {
  SUPER_ADMIN: Object.keys(PAGES) as (keyof typeof PAGES)[],
  CENTRAL_COORDINATOR: ['/admin/collections', '/admin/given', '/admin/stock', '/admin/stock-requests', '/admin/reports', '/admin/campaigns', '/admin/gifts', '/admin/dealers', '/admin/salesforce'],
  DEALER_COORDINATOR: ['/admin/collections', '/admin/given', '/admin/stock', '/admin/stock-requests', '/admin/reports', '/admin/campaigns', '/admin/gifts', '/admin/dealers'],
  BRANDING_ADMIN: ['/admin/given', '/admin/stock-requests', '/admin/reports', '/admin/campaigns', '/admin/gifts', '/admin/dealers', '/admin/branding', '/admin/overview', '/admin/in-house', '/admin/purchases', '/admin/suppliers'],
};
for (const role of Object.keys(MAY) as Role[]) test(`${role}: the menu shows what they may use, and typing another address does not open it`, async ({ page, as }) => {
  await as(role, role.includes('COORDINATOR') ? [await bench.dealer()] : []);
  await page.goto('/admin');
  const menu = page.getByRole('navigation', { name: 'Admin' });
  await expect(menu.getByRole('link')).toHaveText(['Home', ...MAY[role].map(p => PAGES[p])]);
  for (const [path, title] of Object.entries(PAGES)) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MAY[role].includes(path as keyof typeof PAGES) ? title : 'No access');
  }
  const add = MAY[role].includes('/admin/branding');
  for (const [path, button] of [['/admin/dealers', 'Add dealer'], ['/admin/gifts', 'Add gift']] as const) {
    await page.goto(path);
    await expect(page.locator('.table-wrapper')).toBeVisible();
    await expect(page.getByRole('button', { name: button })).toHaveCount(add ? 1 : 0);
  }
  await page.goto('/admin/campaigns/new');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add campaign' }), 'the new campaign form').toHaveCount(add ? 1 : 0);
});

test('a coordinator sees only their own dealer: lists, addresses, reports and downloads', async ({ page, browser, as, call }) => {
  const [mine, other] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([mine, other], [[5], [5]], ['Mug']);
  const [mobileMine, mobileOther] = [newMobile(), newMobile()];
  for (const [dealer, mobile, name] of [[mine, mobileMine, 'Mine Person'], [other, mobileOther, 'Other Person']] as const) {
    const visitor = await browser.newContext({ baseURL: 'http://localhost:4000' });
    const journey = new CustomerJourney(await visitor.newPage(), campaign, dealer);
    await journey.toWheel(mobile, name);
    await journey.spin(name);
    await visitor.close();
  }
  const cookie = await as('DEALER_COORDINATOR', [mine]);
  const list = new AdminList(page, '/admin/collections');
  await list.open();
  await expect(list.rows).toHaveCount(1);
  await expect(list.rows).toContainText('Mine Person');
  await expect(page.getByRole('button', { name: /^Cancel gift/ })).toHaveCount(0);
  await list.search(mobileOther);
  await expect(page.getByText('No match under "Waiting".')).toBeVisible();

  const [won] = await bench.sql('SELECT g.id FROM gift_issuances g JOIN spin_results s ON s.id = g.spin_result_id JOIN participations p ON p.id = s.participation_id WHERE p.dealer_id = ?', other.id);
  for (const [method, path, body] of [
    ['GET', `/admin/collections?dealerId=${other.id}`], ['GET', `/admin/inventory?dealerId=${other.id}`], ['GET', `/admin/inventory/ledger?dealerId=${other.id}`], ['GET', `/admin/dealers/${other.id}`],
    ['GET', `/admin/reports/customers?dealerId=${other.id}`], ['POST', '/admin/reports/customers/export', { dealerId: other.id }], ['GET', `/admin/dashboard?dealerId=${other.id}`],
    ['POST', `/admin/collections/${won!.id}/issue`, {}], ['GET', `/admin/campaigns/${campaign.id}/dealers/${other.id}/gifts`],
    ['GET', `/admin/distributions?dealerId=${other.id}`], ['POST', '/admin/distributions', { campaignId: campaign.id, dealerId: other.id, items: [{ requestId: crypto.randomUUID(), giftId: campaign.gifts[0]!.id, quantity: 1, givenOn: '2026-01-01', recipientName: 'Someone', recipientType: 'GUEST' }] }],
    ['POST', '/admin/stock-requests', { requestId: crypto.randomUUID(), campaignId: campaign.id, dealerId: other.id, giftId: campaign.gifts[0]!.id, quantity: 1 }],
  ] as const) expect((await call(method, path, cookie, body)).status, `${method} ${path}`).toBe(404);
  const everything = await call('POST', '/admin/reports/customers/export', cookie, {});
  expect(everything.data.content).toContain('Mine Person');
  expect(everything.data.content).not.toContain('Other Person');
});
