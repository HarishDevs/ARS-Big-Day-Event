import AxeBuilder from '@axe-core/playwright';
import { bench, expect, newMobile, test } from '../helpers/bench.ts';
import { CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';

test('pause: a Central Coordinator stops a campaign and starts it again, and can do nothing else to it @everywhere', async ({ page, as }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2]], ['Mug']);
  await as('CENTRAL_COORDINATOR', [dealer]);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(button('Pause')).toBeVisible();
  await expect(button('Complete')).toHaveCount(0);
  for (const [name, state] of [['Pause', 'PAUSED'], ['Resume', 'ACTIVE']] as const) {
    await button(name).click();
    await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
    // The message of the first change may still be there, so wait for the other button.
    await expect(button(name === 'Pause' ? 'Resume' : 'Pause')).toBeVisible();
    expect((await bench.sql('SELECT status FROM campaigns WHERE id = ?', campaign.id))[0]!.status).toBe(state);
  }
  await expect(button('Pause')).toBeVisible();
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await as('DEALER_COORDINATOR', [dealer]);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(campaign.name);
  await expect(button('Pause')).toHaveCount(0);
});

test('limit per day and inactive gift: set by Branding, seen by the customer', async ({ page, as }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[5, 5, 5]], ['Television', 'Mug', 'Mixer']);
  const [tv, , mixer] = campaign.gifts;
  await as('BRANDING_ADMIN');
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const wheel = page.getByRole('form', { name: 'Gifts on the wheel' }), item = wheel.locator('.gift-list li').filter({ hasText: tv!.code });
  await item.locator('summary').click();
  await item.getByLabel('Most per day').fill('1');
  await expect(item).toContainText('at most 1 a day');
  expect((await new AxeBuilder({ page }).include('#wheel').analyze()).violations).toEqual([]);
  await wheel.getByRole('button', { name: 'Save gifts' }).click();
  await expect(page.getByText('Gifts saved.')).toBeVisible();
  // Switched off on the Gifts page.
  await page.goto(`/admin/gifts?search=`);
  await page.getByRole('searchbox', { name: 'Search' }).fill(mixer!.code);
  await page.getByRole('button', { name: `Edit ${mixer!.name}` }).click();
  await expect(page.getByRole('dialog')).toContainText('nobody can win it');
  await page.getByRole('dialog').getByLabel('Status').selectOption('INACTIVE');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Gift updated.')).toBeVisible();
  await page.goto(`/admin/campaigns/${campaign.id}`);
  await expect(wheel.locator('.gift-list li').filter({ hasText: mixer!.code })).toContainText('inactive: shown, but never won');
  // The mug is switched off for a moment, so the first customer can only win the television.
  const mug = (status: string) => bench.sql('UPDATE gift_master SET status = ? WHERE id = ?', status, campaign.gifts[1]!.id);
  const customer = new CustomerJourney(page, campaign, dealer);
  await mug('INACTIVE');
  await page.context().clearCookies();
  await customer.toWheel(newMobile(), 'Ravi');
  expect((await customer.spin('Ravi')).gift).toBe('Television');
  await mug('ACTIVE');
  await page.context().clearCookies();
  await customer.open();
  await expect(page.locator('li.out')).toHaveCount(1);
  await expect(page.locator('li.out')).toContainText('Television');
  await customer.toWheel(newMobile(), 'Latha');
  expect((await customer.spin('Latha')).gift).toBe('Mug');
});

test('answers: dealer staff read them in the report, with a column each for one campaign', async ({ page, as }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[2]], ['Mug'], { registrationConfig: [{ key: 'need', label: 'Immediate need', type: 'text', required: false, options: [] }] });
  const customer = new CustomerJourney(page, campaign, dealer);
  await customer.verify(newMobile());
  await page.getByLabel('Immediate need').fill('5 tonnes');
  await customer.register('Meena');
  await expect(customer.spinButton()).toBeEnabled();
  await as('DEALER_COORDINATOR', [dealer]);
  await page.goto('/admin/reports/customers');
  await expect(page.locator('tbody tr')).toContainText('Immediate need: 5 tonnes');
  await page.goto(`/admin/reports/customers?campaignId=${campaign.id}`);
  await expect(page.getByRole('columnheader', { name: 'Immediate need' })).toBeVisible();
  await expect(page.locator('tbody tr td[data-label="Immediate need"]')).toHaveText('5 tonnes');
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
});
