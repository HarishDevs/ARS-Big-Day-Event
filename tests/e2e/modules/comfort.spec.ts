// The small things that save people time and mistakes: filters that stay, warnings before work is lost, going back to where one was.
import { bench, expect, newMobile, test, unique, WEB } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

test('filters and the page number stay after a refresh and Back, but the search text is never in the address', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const id = unique();
  for (let i = 0; i < 27; i++) await bench.dealer(`Stay ${id} ${i}`);
  const list = new AdminList(page, '/admin/dealers');
  await list.open();
  await page.getByLabel('Status').selectOption('ACTIVE');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(/\/admin\/dealers\?status=ACTIVE&page=2$/);
  await expect(page.getByText(/^Showing 26 to/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Status')).toHaveValue('ACTIVE');
  await expect(page.getByText(/^Showing 26 to/)).toBeVisible();
  await page.goto('/admin/gifts');
  await page.goBack();
  await expect(page.getByLabel('Status')).toHaveValue('ACTIVE');
  await list.search(id);
  await expect(page.getByText('Showing 1 to 25 of 27')).toBeVisible();
  expect(page.url()).not.toContain(id);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(`${WEB}/admin/dealers`);
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
  // The menu always opens the whole list.
  await page.getByLabel('Status').selectOption('INACTIVE');
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Dealers', exact: true }).click();
  await expect(page.getByLabel('Status')).toHaveValue('');
});

test('a value in the address that does not exist is explained and can be cleared', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  await page.goto('/admin/dealers?status=NONSENSE&page=-4');
  await page.getByRole('main').getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

test('leaving a page with unsaved work asks first, and saved work does not ask', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const campaign = await bench.campaign([await bench.dealer()], [[3]], ['Mug']);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const asked: string[] = [];
  let stay = true;
  page.on('dialog', d => { asked.push(d.message()); void (stay ? d.dismiss() : d.accept()); });
  await page.getByLabel('Description').fill('Not saved yet');
  await page.getByRole('link', { name: 'All campaigns' }).click();
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.getByLabel('Description')).toHaveValue('Not saved yet');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  await page.getByRole('link', { name: 'All campaigns' }).click();
  await expect(page).toHaveURL(`${WEB}/admin/campaigns`);
  expect(asked).toHaveLength(1);
  await page.goto('/admin/branding');
  await page.getByLabel('Welcome message').fill('Hello');
  await page.getByLabel('Edit the look of').selectOption(campaign.id);
  await expect.poll(() => asked.length).toBe(2);
  await expect(page.getByLabel('Welcome message')).toHaveValue('Hello');
  stay = false;
  await page.getByLabel('Edit the look of').selectOption(campaign.id);
  await expect(page.getByLabel('Welcome message')).toHaveValue('');
  expect(asked[2]).toBe('You have changes that are not saved. Leave without saving them?');
});

test('branding does not put old terms back that somebody changed meanwhile', async ({ page, as, call }) => {
  await as('BRANDING_ADMIN');
  const campaign = await bench.campaign([await bench.dealer()], [[3]], ['Mug']), boss = await bench.session('SUPER_ADMIN');
  await page.goto('/admin/branding');
  await page.getByLabel('Edit the look of').selectOption(campaign.id);
  await page.getByLabel('Welcome message').fill('Hello');
  const { code: _, ...now } = (await call('GET', `/admin/campaigns/${campaign.id}`, boss)).data;
  await call('PUT', `/admin/campaigns/${campaign.id}`, boss, { ...now, termsAndConditions: 'New terms' });
  await page.getByRole('button', { name: 'Save branding' }).click();
  await expect(page.getByText('Branding saved.')).toBeVisible();
  expect((await call('GET', `/admin/campaigns/${campaign.id}`, boss)).data.termsAndConditions).toBe('New terms');
});

test('the first box that is wrong takes the focus, and a long text says how much still fits', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  await page.goto('/admin/campaigns/new');
  await page.getByLabel('Campaign name').fill('x'.repeat(150));
  await expect(page.getByText('10 characters left.')).toBeVisible();
  await page.getByLabel('Terms and conditions').click();
  await page.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByLabel('Code', { exact: true })).toBeFocused();
});

test('after signing in, a person returns to the page they wanted; a made-up address leads nowhere else', async ({ page, call }) => {
  test.slow();
  const boss = await bench.session('SUPER_ADMIN');
  const signIn = async () => {
    const mobile = newMobile();
    await call('POST', '/admin/users', boss, { name: 'Back Again', mobile, roles: ['BRANDING_ADMIN'] });
    await page.getByLabel('Mobile number').fill(mobile);
    await page.getByRole('button', { name: 'Send code by SMS' }).click();
    await page.getByLabel('Verification code').waitFor();
    await page.getByLabel('Verification code').fill(await bench.code(mobile));
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  await page.goto('/admin/gifts?status=ACTIVE');
  await expect(page).toHaveURL(/\/admin\/login\?next=/);
  await signIn();
  await expect(page).toHaveURL(`${WEB}/admin/gifts?status=ACTIVE`);
  for (const next of ['https://evil.example', '//evil.example', '/admin/../..//evil.example', '/adminevil', '/admin//evil.example', '/admin\\evil.example', '/admin/login']) {
    await page.context().clearCookies();
    await page.goto(`/admin/login?next=${encodeURIComponent(next)}`);
    await signIn();
    await expect(page, next).toHaveURL(`${WEB}/admin`);
  }
});

test('gift collection: a search that finds nothing waiting offers to look everywhere', async ({ page, as, browser }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  const phone = await (await browser.newContext({ baseURL: WEB })).newPage();
  const customer = new CustomerJourney(phone, campaign, dealer), name = `Given ${unique()}`;
  await customer.toWheel(newMobile(), name);
  await customer.spin(name);
  await as('DEALER_COORDINATOR', [dealer]);
  const list = new AdminList(page, '/admin/collections');
  await list.open();
  await list.search(name);
  await list.row(name).getByRole('button', { name: `Give gift to ${name}` }).click();
  await list.save('Gift given');
  await expect(list.rows).toHaveCount(0);
  await page.getByRole('button', { name: 'Look under every status' }).click();
  await expect(list.row(name)).toHaveCount(1);
});

test('stock: the form shows what the number leads to', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const campaign = await bench.campaign([await bench.dealer()], [[8]], ['Mug']);
  const list = new AdminList(page, `/admin/stock?campaignId=${campaign.id}`);
  await list.open();
  await expect(list.rows).toHaveCount(1);
  await list.rows.getByRole('button', { name: /^Add/ }).click();
  await list.dialog.getByLabel('How many arrived?').fill('5');
  await expect(list.dialog.getByText('13 will be available.')).toBeVisible();
  await page.keyboard.press('Escape');
  await list.rows.getByRole('button', { name: /^Count/ }).click();
  await list.dialog.getByLabel('How many are at the dealer now?').fill('6');
  await expect(list.dialog.getByText('That is 2 fewer than our records say.')).toBeVisible();
});

test('QR codes: one page can be printed alone, and the link copied', async ({ page, as, browserName }) => {
  await as('BRANDING_ADMIN');
  const [a, b] = [await bench.dealer(), await bench.dealer()], campaign = await bench.campaign([a, b], [[1], [1]], ['Mug']);
  await page.goto(`/admin/campaigns/${campaign.id}/qr`);
  await page.evaluate(() => { window.print = () => { (window as any).shown = [...document.querySelectorAll('.poster:not(.screen-only)')].map(p => p.querySelector('.poster-dealer')!.textContent); }; });
  await page.getByRole('button', { name: `Print the page for ${b.name}` }).click();
  expect(await page.evaluate(() => (window as any).shown)).toEqual([b.name]);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('.poster.screen-only')).toHaveCount(0);
  if (browserName !== 'chromium') return;
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: `Copy link for ${a.name}` }).click();
  await expect(page.getByText('Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${WEB}/c/${campaign.code}/${a.code}`.toLowerCase());
});

test('a customer who mistyped the number finds it in the box again', async ({ page }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[3]], ['Mug']), mobile = newMobile();
  await new CustomerJourney(page, campaign, dealer).askForCode(mobile);
  await page.getByRole('button', { name: 'Change number' }).click();
  await expect(page.getByLabel('Mobile number')).toHaveValue(mobile);
});
