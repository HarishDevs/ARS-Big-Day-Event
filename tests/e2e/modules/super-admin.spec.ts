// What only Super Admins can do: delete for good, and change the settings of the app.
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

test('a Super Admin deletes a gift only after typing its name, and can still turn back', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer(), id = unique();
  await bench.campaign([dealer], [[3, 3]], [`Mug ${id}`, `Cap ${id}`]);
  const list = new AdminList(page, '/admin/gifts');
  await list.open(); await list.search(id);
  await page.getByRole('button', { name: `Delete Mug ${id}` }).click();
  await expect(list.dialog.getByRole('heading', { name: `Delete Mug ${id}?` })).toBeVisible();
  await expect(list.dialog).toContainText('This cannot be undone.');
  await expect(list.dialog.locator('dl')).toContainText('Gifts in stock');
  // Nothing dangerous has the focus, and Enter with an empty box deletes nothing.
  await expect(list.dialog.getByLabel('Type the name to confirm')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(list.dialog.getByText('Type the name exactly')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list.dialog).toBeHidden();
  await expect(list.row(`Mug ${id}`)).toHaveCount(1);
  await page.getByRole('button', { name: `Delete Mug ${id}` }).click();
  await list.dialog.getByLabel('Type the name to confirm').fill(`mug ${id}`);
  await list.save('Delete for good');
  await expect(page.getByText(`Mug ${id} was deleted.`)).toBeVisible();
  await expect(list.row(`Mug ${id}`)).toHaveCount(0);
  await expect(list.row(`Cap ${id}`)).toHaveCount(1);
});

test('deleting a customer from the report lets that number play again', async ({ page, as, browser }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[1]], ['Lamp']);
  const mobile = newMobile(), name = `Guest ${unique()}`;
  const phone = await browser.newContext({ baseURL: 'http://localhost:4000' });
  const first = new CustomerJourney(await phone.newPage(), campaign, dealer);
  await first.toWheel(mobile, name); await first.spin(name);
  await phone.close();
  await as('SUPER_ADMIN');
  await page.goto(`/admin/reports/customers?campaignId=${campaign.id}`);
  await page.getByRole('button', { name: /^Delete / }).first().waitFor();
  const reply = page.waitForResponse(r => r.url().includes('search='));
  await page.getByRole('searchbox', { name: 'Search' }).fill(name); await reply;
  await page.locator('tbody tr').filter({ hasText: name }).getByRole('button', { name: /^Delete / }).click();
  await page.getByRole('dialog').getByLabel('Type the name to confirm').fill(name);
  await page.getByRole('dialog').getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByText(`${name} was deleted.`)).toBeVisible();
  const again = await browser.newContext({ baseURL: 'http://localhost:4000' });
  const second = new CustomerJourney(await again.newPage(), campaign, dealer);
  await bench.sql('DELETE FROM rate_limit_buckets');
  await second.toWheel(mobile, name);
  expect((await second.spin(name)).gift).toBe('Lamp');
  await again.close();
});

test('other admins see no Delete buttons and no Settings', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  for (const path of ['/admin/gifts', '/admin/dealers', `/admin/campaigns/${campaign.id}`]) {
    await page.goto(path); await page.getByRole('heading', { level: 1 }).waitFor(); await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  }
  await expect(page.locator('a[href="/admin/settings"]')).toHaveCount(0);
  await page.goto('/admin/settings');
  await expect(page.getByRole('heading', { name: 'No access' })).toBeVisible();
  await expect(page.locator('form.panel')).toHaveCount(0);
});

test('settings: a new consent text shows to customers at once, and wrong numbers are explained', async ({ page, as, browser }) => {
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[3]], ['Mug']), text = `I agree to be called. ${unique()}`;
  await page.goto('/admin/settings');
  const texts = page.getByRole('form', { name: 'Texts for customers' });
  await texts.getByLabel('What customers agree to').fill(text);
  await texts.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Texts for customers: saved.')).toBeVisible();
  const phone = await browser.newContext({ baseURL: 'http://localhost:4000' });
  const customer = new CustomerJourney(await phone.newPage(), campaign, dealer);
  await customer.verify(newMobile());
  await expect(customer.page.getByRole('checkbox', { name: text })).toBeVisible();
  await phone.close();
  await texts.getByLabel('What customers agree to').fill('');
  await texts.getByRole('button', { name: 'Save' }).click();
  await expect(texts.getByLabel('What customers agree to')).toHaveValue(/^I accept the terms/);

  const signIn = page.getByRole('form', { name: 'Signing in and codes' });
  const minutes = signIn.getByLabel('A code works for (minutes)');
  await expect(minutes).toHaveValue('5');
  await minutes.fill('0');
  await signIn.getByRole('button', { name: 'Save' }).click();
  await expect(signIn.getByText('Enter a number from 1 to 30.')).toBeVisible();
  await expect(minutes).toBeFocused();
  // A secret is never in the page.
  const sms = page.getByRole('form', { name: 'SMS', exact: true });
  await sms.getByRole('combobox').selectOption({ label: 'SmartPing, through the relay on cPanel' });
  await expect(sms.getByLabel('Relay key')).toHaveAttribute('type', 'password');
  await expect(sms.getByLabel('Relay key')).toHaveValue('');
});
