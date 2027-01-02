import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { bench, expect, newMobile, test } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

async function scan(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return violations.map(v => `${where}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
}

test('customer: every step passes the WCAG 2.2 AA rules that a program can check', async ({ page }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3, 0, 2]], ['Mug', 'Cap', 'Car']);
  const customer = new CustomerJourney(page, campaign, dealer), found: string[] = [], mobile = newMobile();
  await customer.open(); await customer.start().waitFor(); found.push(...await scan(page, 'landing'));
  await customer.start().click(); found.push(...await scan(page, 'number'));
  await page.getByRole('button', { name: 'Send code' }).click(); found.push(...await scan(page, 'number error'));
  await page.getByLabel('Mobile number').fill(mobile); await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').waitFor(); found.push(...await scan(page, 'code'));
  await customer.enterCode(await bench.code(mobile));
  await page.getByRole('heading', { name: 'Your details' }).waitFor(); found.push(...await scan(page, 'details'));
  await customer.register('Access Person'); await expect(customer.spinButton()).toBeEnabled(); found.push(...await scan(page, 'wheel'));
  await customer.spin('Access Person'); found.push(...await scan(page, 'result'));
  expect(found).toEqual([]);
});

test('admin: every page and form passes the same rules', async ({ page, as }) => {
  test.slow();
  await page.goto('/admin/login');
  await page.getByLabel('Mobile number').waitFor();
  const found = await scan(page, 'login');
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  for (const path of ['', '/collections', '/stock', '/stock/history', '/stock-requests', '/given', '/given/import', '/overview', '/reports', '/reports/stock-ledger', '/reports/customers', '/reports/audit', '/campaigns', '/campaigns/new', `/campaigns/${campaign.id}`, `/campaigns/${campaign.id}/qr`, '/gifts', '/dealers', '/dealers/import', '/campaigns/together', '/users/import', `/campaigns/${campaign.id}/copy`, '/in-house', '/in-house/history', '/purchases', '/purchases/new', '/suppliers', '/branding', '/salesforce', '/settings', '/users']) {
    await page.goto(`/admin${path}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    found.push(...await scan(page, path || 'home'));
  }
  for (const [path, button] of [['/admin/users', 'Add user'], ['/admin/dealers', 'Add dealer'], ['/admin/gifts', 'Add gift'], ['/admin/suppliers', 'Add supplier']] as const) {
    const list = new AdminList(page, path);
    await list.open(); await page.getByRole('button', { name: button }).click(); await list.save();
    found.push(...await scan(page, `${button} with errors`));
  }
  expect(found).toEqual([]);
});

test('keyboard: a dialog takes the focus, keeps it, closes with Escape and gives it back', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const list = new AdminList(page, '/admin/dealers');
  await list.open();
  const add = page.getByRole('button', { name: 'Add dealer' });
  await add.focus(); await page.keyboard.press('Enter');
  await expect(list.dialog).toBeVisible();
  for (let i = 0; i < 20; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true); }
  await page.keyboard.press('Escape');
  await expect(list.dialog).toHaveCount(0);
  await expect(add).toBeFocused();
});

test('keyboard: a customer can play without a mouse', async ({ page }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  const customer = new CustomerJourney(page, campaign, dealer), mobile = newMobile();
  await customer.open(); await customer.start().focus(); await page.keyboard.press('Enter');
  await page.getByLabel('Mobile number').focus(); await page.keyboard.type(mobile); await page.keyboard.press('Enter');
  await page.getByLabel('6-digit code').waitFor(); await page.getByLabel('6-digit code').focus(); await page.keyboard.type(await bench.code(mobile)); await page.keyboard.press('Enter');
  await page.getByLabel('Your name').focus(); await page.keyboard.type('Key Person'); await page.getByRole('checkbox').focus(); await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Continue to the wheel' }).focus(); await page.keyboard.press('Enter');
  await customer.spinButton().focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Congratulations, Key Person!' })).toBeVisible({ timeout: 15_000 });
});
