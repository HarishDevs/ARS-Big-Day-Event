import { bench, expect, newMobile, test } from '../helpers/bench.ts';
import { CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';

const SIZES = [[1920, 1080], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]] as const;
const LONG = 'Sri Venkateswara Hardware and Construction Materials Trading Company of Kancheepuram';

for (const [width, height] of SIZES) test(`${width}x${height}: nothing sticks out, on any page`, async ({ page, as }, info) => {
  test.slow();
  await page.setViewportSize({ width, height });
  const dealer = await bench.dealer(LONG, { city: 'Thiruvananthapuram' });
  const campaign = await bench.campaign([dealer], [[3, 0, 2]], ['Stainless steel pressure cooker, 5 litres', 'Cap', 'Car'], { name: `${LONG} festival` });
  const wide: string[] = [];
  const look = async (name: string) => {
    const over = await sidewaysOverflow(page);
    if (over > 0) wide.push(`${name}: ${over}px too wide`);
    await page.screenshot({ path: info.outputPath(`${name.replaceAll('/', '_')}.png`) });
  };
  const customer = new CustomerJourney(page, campaign, dealer);
  await customer.open(); await customer.start().waitFor(); await look('customer landing');
  await customer.toWheel(newMobile(), LONG); await look('customer wheel');
  await customer.spin(LONG); await look('customer result');
  await page.goto('/'); await page.getByRole('textbox').waitFor(); await look('main page');
  await page.goto('/join'); await page.getByRole('heading', { level: 1 }).waitFor(); await look('join');
  await page.goto('/admin/login'); await page.getByLabel('Mobile number').waitFor(); await look('login');
  await as('SUPER_ADMIN');
  for (const path of ['', '/collections', '/stock', '/stock/history', '/stock-requests', '/given', '/given/import', '/overview', '/reports', '/reports/stock-ledger', '/reports/customers', '/campaigns', `/campaigns/${campaign.id}`, '/gifts', '/dealers', '/dealers/import', '/campaigns/together', '/users/import', `/campaigns/${campaign.id}/copy`, '/in-house', '/in-house/history', '/purchases', '/purchases/new', '/suppliers', '/branding', '/salesforce', '/settings', '/users']) {
    await page.goto(`/admin${path}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    await look(`admin${path}`);
  }
  const menu = page.getByRole('button', { name: 'Menu' });
  if (width < 860) { await menu.click(); await expect(page.getByRole('link', { name: 'Stock', exact: true })).toBeVisible(); await look('admin menu'); }
  else await expect(menu).toBeHidden();
  await page.goto('/admin/dealers'); await page.getByRole('button', { name: 'Add dealer' }).click();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).scrollIntoViewIfNeeded(); await look('dialog');
  expect(wide).toEqual([]);
});
