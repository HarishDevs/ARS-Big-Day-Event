// Gifts from in-house stock to a campaign, and coordinators asking for more.
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';

/** A running campaign with two gifts on the wheel, none at the dealer, and 100 mugs in house. */
async function prepare(call: any) {
  const boss = await bench.session('SUPER_ADMIN'), dealer = await bench.dealer();
  const names = [`Mug ${unique()}`, `Cap ${unique()}`];
  const campaign = await bench.campaign([dealer], [[0, 0]], names);
  expect((await call('POST', '/admin/central/change', boss, { kind: 'OPENING', requestId: crypto.randomUUID(), giftId: campaign.gifts[0]!.id, quantity: 100 })).status).toBe(200);
  return { boss, dealer, campaign, mug: names[0]!, cap: names[1]! };
}

test('@everywhere giving: from the campaign page, with too many refused, and the customer can then win', async ({ page, browser, as, call }, info) => {
  test.slow();
  const { boss, dealer, campaign, mug, cap } = await prepare(call);
  await as('BRANDING_ADMIN');
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const panel = page.getByRole('region', { name: 'Gift stock', exact: true });
  const line = panel.locator('tbody tr').filter({ hasText: mug });
  await expect(line.locator('td').nth(0)).toHaveText('100');
  await expect(line).toContainText('Out of stock');
  await panel.getByRole('button', { name: `Give gifts to ${dealer.name}` }).click();
  const dialog = page.getByRole('dialog'), give = dialog.getByRole('button', { name: 'Give', exact: true });
  await give.click();
  await expect(dialog.getByText('Enter how many to give.')).toBeVisible();
  await dialog.getByLabel(mug).fill('101'); await dialog.getByLabel(cap).fill('1');
  await give.click();
  await expect(dialog.getByText('Only 100 in house.')).toBeVisible();
  await expect(dialog.getByText('None in house.')).toBeVisible();
  await dialog.getByLabel(mug).fill('30'); await dialog.getByLabel(cap).fill('');
  await dialog.getByLabel('Note (optional)').fill('For the opening');
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('dialog.png') });
  await give.dblclick();
  await expect(page.getByText(/^Given to .* Reference AL-/)).toBeVisible();
  await expect(line.locator('td')).toHaveText(['70', '30', '30', '0', '0']);
  await panel.getByText('What was given (1)').click();
  await expect(panel).toContainText(`30 ${mug}`);
  await expect(panel).toContainText('For the opening');
  await page.screenshot({ path: info.outputPath('panel.png'), fullPage: true });
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);

  const c = await browser.newContext({ baseURL: 'http://localhost:4000' });
  const j = new CustomerJourney(await c.newPage(), campaign, dealer);
  await j.toWheel(newMobile(), 'Lucky Person'); await j.spin('Lucky Person'); await c.close();
  await page.reload();
  await expect(line.locator('td')).toHaveText(['70', '30', '29', '1', '0']);
  await page.goto(`/admin/in-house/history?type=ALLOCATE&giftId=${campaign.gifts[0]!.id}`);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody tr')).toContainText(campaign.name);
  for (const path of ['central', 'inventory']) expect((await call('GET', `/admin/${path}/check`, boss)).data.wrong).toEqual([]);
});

test('giving: someone else took the gifts in the meantime; the form says so at the right gift', async ({ page, as, call }) => {
  const { boss, campaign, dealer, mug } = await prepare(call);
  await as('BRANDING_ADMIN');
  await page.goto(`/admin/campaigns/${campaign.id}`);
  await page.getByRole('button', { name: `Give gifts to ${dealer.name}` }).click();
  await call('POST', '/admin/central/change', boss, { kind: 'WRITE_OFF', requestId: crypto.randomUUID(), giftId: campaign.gifts[0]!.id, quantity: 95, reason: 'Lost' });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(mug).fill('10');
  await dialog.getByRole('button', { name: 'Give', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Nothing was given.');
  await expect(dialog.getByText('Only 5 in house.')).toBeVisible();
  await expect(dialog.getByLabel(mug)).toHaveAttribute('aria-invalid', 'true');
});

test('requests: a coordinator asks, Branding gives fewer, and the coordinator reads the answer', async ({ page, as, call }, info) => {
  const { dealer, campaign, mug, cap } = await prepare(call);
  await as('DEALER_COORDINATOR', [dealer]);
  const stock = new AdminList(page, `/admin/stock?campaignId=${campaign.id}`), asked = new AdminList(page, '/admin/stock-requests');
  for (const [name, quantity] of [[mug, '40'], [cap, '5']] as const) {
    await stock.open();
    await stock.row(name).getByRole('button', { name: /^Ask for more/ }).click();
    await stock.dialog.getByLabel('How many more do you need?').fill(quantity);
    await stock.dialog.getByLabel('Note (optional)').fill('For Sunday');
    await stock.save('Ask');
    await expect(page.getByText(`Asked for ${quantity} ${name}.`)).toBeVisible();
  }
  await stock.row(mug).getByRole('button', { name: /^Ask for more/ }).click();
  await stock.dialog.getByLabel('How many more do you need?').fill('1');
  await stock.save('Ask');
  await expect(stock.dialog.getByRole('alert')).toContainText('40 were already asked for');
  await asked.open();
  await expect(asked.rows).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Give|^Decline/ })).toHaveCount(0);

  await as('BRANDING_ADMIN');
  await asked.open();
  await expect(asked.row(mug)).toContainText('For Sunday');
  await page.screenshot({ path: info.outputPath('requests.png'), fullPage: true });
  await asked.row(cap).getByRole('button', { name: /^Decline/ }).click();
  await asked.dialog.getByLabel('Reason').fill('Not bought any more');
  await asked.save('Decline');
  await expect(asked.row(cap)).toHaveCount(0);
  await asked.row(mug).getByRole('button', { name: /^Give/ }).click();
  await expect(asked.dialog.getByLabel(mug)).toHaveValue('40');
  await asked.dialog.getByLabel(mug).fill('25');
  await asked.save('Give');
  await expect(asked.row(mug)).toHaveCount(0);

  await as('DEALER_COORDINATOR', [dealer]);
  await asked.open();
  await page.getByLabel('Status').selectOption('');
  await expect(asked.row(mug)).toContainText('25 given');
  await expect(asked.row(cap)).toContainText('Not bought any more');
  await stock.open();
  await expect(stock.row(mug).locator('td').nth(2)).toHaveText('25');
});
