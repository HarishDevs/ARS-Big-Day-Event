// One test per bug found in the audit of December 2026. The numbers are those in documentation/TESTING/reports/BUG_REPORT.md.
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';

test('BUG-005: a space or a word in the stock count is refused, and never saved as 0', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[8]], ['Mug']);
  const list = new AdminList(page, `/admin/stock?campaignId=${campaign.id}`);
  await list.open();
  await page.getByLabel('Campaign').selectOption(campaign.id);
  await expect(list.rows).toHaveCount(1);
  await list.rows.getByRole('button', { name: /^Count/ }).click();
  await list.dialog.getByLabel('Reason').fill('Evening count');
  for (const text of [' ', '', '1e3', '0x10', '-1', '2.5', 'ten']) {
    await list.dialog.getByLabel('How many are at the dealer now?').fill(text);
    await list.save();
    await expect(list.dialog.getByText('Enter a whole number.')).toBeVisible();
  }
  const [row] = await bench.sql('SELECT available FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(row!.available).toBe(8);
  await list.dialog.getByLabel('How many are at the dealer now?').fill(' 6 ');
  await list.save();
  await expect(page.getByText(/corrected to 6\./)).toBeVisible();
});

test('BUG-006: when the last row of the last page goes away, the list shows the page before it', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const id = unique();
  for (let i = 1; i <= 26; i++) await bench.dealer(`Tail ${id} ${String(i).padStart(2, '0')}`);
  const list = new AdminList(page, '/admin/dealers');
  await list.open();
  await list.search(id);
  await page.getByLabel('Status').selectOption('ACTIVE');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(list.rows).toHaveCount(1);
  await page.getByRole('button', { name: `Edit Tail ${id} 26` }).click();
  await list.dialog.getByLabel('Status').selectOption('INACTIVE');
  await list.save();
  await expect(list.rows).toHaveCount(25);
});

test('BUG-007: a connection lost right after the code was accepted does not cost the customer another code', async ({ page }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  const customer = new CustomerJourney(page, campaign, dealer), mobile = newMobile();
  await customer.askForCode(mobile);
  await page.getByLabel('6-digit code').waitFor();
  await page.route('**/play/me', route => route.abort());
  await customer.enterCode(await bench.code(mobile));
  await expect(page.locator('form').getByRole('alert')).toContainText('Could not reach ARS Big Day');
  await page.unroute('**/play/me');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible();
});

test('BUG-009: every admin page has a title of its own', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const titles = new Set<string>();
  for (const [path, title] of [['', 'Admin'], ['/stock', 'Stock'], ['/dealers', 'Dealers'], ['/users', 'Users'], ['/reports/customers', 'Reports']]) {
    await page.goto(`/admin${path}`);
    await expect(page).toHaveTitle(`${title} | ARS Big Day`);
    titles.add(await page.title());
  }
  expect(titles.size).toBe(5);
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Gifts', exact: true }).click();
  await expect(page).toHaveTitle('Gifts | ARS Big Day');
});

test('BUG-010: many people signing in at the same moment all get in', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  let signedIn = 0;
  // Before the fix about one in twenty failed, so 120 of them find it.
  await Promise.all(Array.from({ length: 12 }, async (_, w) => {
    for (let i = 0; i < 10; i++) {
      const mobile = newMobile(), from = { 'X-Forwarded-For': `104.${w}.${i}.7` };
      expect((await call('POST', '/admin/users', boss, { name: 'Rush Hour', mobile, roles: ['BRANDING_ADMIN'] })).status).toBe(201);
      const { data } = await call('POST', '/admin/auth/otp/send', undefined, { mobile, by: 'sms' }, from);
      const reply = await call('POST', '/admin/auth/otp/verify', undefined, { verificationId: data.verificationId, code: await bench.code(mobile) }, from);
      expect(reply.status, reply.text).toBe(200);
      signedIn++;
    }
  }));
  expect(signedIn).toBe(120);
});

test('BUG-012: a form opened right after saving shows the new stock, not the old', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[10], [0]], ['Mug']);
  const list = new AdminList(page, '/admin/stock');
  await list.open();
  await page.getByLabel('Campaign').selectOption(campaign.id);
  await expect(list.rows).toHaveCount(2);
  // The list is slow to come back after saving, as on a weak connection.
  let release = () => {};
  const held = new Promise<void>(done => { release = done; });
  await page.route(/admin\/inventory\?/, async route => { await held; await route.continue(); });
  await list.row(a.name).getByRole('button', { name: /^Count/ }).click();
  await list.dialog.getByLabel('How many are at the dealer now?').fill('15');
  await list.dialog.getByLabel('Reason').fill('Counted again');
  await list.save();
  await expect(page.getByText(/corrected to 15/)).toBeVisible();
  await list.row(a.name).getByRole('button', { name: /^Move/ }).click();
  await expect(list.dialog).toContainText('10 available');
  release();
  await expect(list.dialog).toContainText('15 available');
  await list.dialog.getByLabel('How many to move?').fill('12');
  await list.dialog.getByLabel('Move to').selectOption(b.id);
  await list.save('Move');
  await expect(page.getByText(/^Moved 12\./)).toBeVisible();
});

test('BUG-013: a step takes the focus before it is drawn, so early typing is not lost', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).late = [];
    new MutationObserver(changes => {
      for (const c of changes) for (const n of c.addedNodes) {
        const title = n instanceof HTMLElement ? n.querySelector('form h1') ?? (n.matches('form h1') ? n : null) : null;
        if (title && document.activeElement !== title) (window as any).late.push(title.textContent);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  await new CustomerJourney(page, campaign, dealer).verify(newMobile());
  expect(await page.evaluate(() => (window as any).late)).toEqual([]);
});

// From the audit of the whole product, see BIG_DAY_PRODUCT_AUDIT.md.
test('BUG-015: "Start now" on a scheduled campaign says that the start changes, and starts it', async ({ page, as, call }) => {
  const dealer = await bench.dealer(), boss = await as('SUPER_ADMIN');
  const campaign = await bench.campaign([dealer], [[0]], ['Mug']);
  await bench.sql('UPDATE campaigns SET status = "SCHEDULED", starts_at = ?, ends_at = ? WHERE id = ?', '2034-05-06 04:30:00', '2034-06-06 04:30:00', campaign.id);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  await page.getByRole('button', { name: 'Start now' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(/planned for 6 May 2034.*The start changes to this moment/);
  await expect(dialog).toContainText(`No gifts in stock at ${dealer.name}.`);
  await dialog.getByRole('button', { name: 'Start now' }).click();
  await expect(page.locator('.title-row .badge')).toHaveText('Active');
  const { data } = await call('GET', `/admin/campaigns/${campaign.id}`, boss);
  expect(Math.abs(Date.parse(data.startsAt) - Date.now())).toBeLessThan(60_000);
});

test('BUG-016: two people editing one campaign: the second is told, keeps what they typed, and can choose', async ({ page, as, call }) => {
  await as('BRANDING_ADMIN');
  const [first, second] = [await bench.dealer(), await bench.dealer()], boss = await bench.session('SUPER_ADMIN');
  const campaign = await bench.campaign([first], [[3]], ['Mug']);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const form = page.getByRole('form', { name: 'Campaign details' });
  await form.getByLabel('Description').fill('Mine, typed for ten minutes');
  const { code: _, ...now } = (await call('GET', `/admin/campaigns/${campaign.id}`, boss)).data;
  expect((await call('PUT', `/admin/campaigns/${campaign.id}`, boss, { ...now, name: 'Their new name', seenVersion: undefined })).status).toBe(200);
  await form.getByRole('button', { name: 'Save details' }).click();
  await expect(form.getByRole('alert')).toContainText('Someone else changed this');
  await expect(form).toContainText('Campaign name, now "Their new name"');
  await expect(form.getByLabel('Description')).toHaveValue('Mine, typed for ten minutes');
  expect((await call('GET', `/admin/campaigns/${campaign.id}`, boss)).data).toMatchObject({ name: 'Their new name', description: now.description });
  await form.getByRole('button', { name: 'Save my version anyway' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  expect((await call('GET', `/admin/campaigns/${campaign.id}`, boss)).data).toMatchObject({ name: campaign.name, description: 'Mine, typed for ten minutes' });

  const dealers = page.getByRole('form', { name: 'Dealer' });
  await dealers.getByLabel(new RegExp(first.code)).uncheck();
  await expect(dealers).toContainText(`the QR codes of ${first.name} stop working`);
  await call('PUT', `/admin/campaigns/${campaign.id}/dealers`, boss, { dealerIds: [second.id] });
  await dealers.getByRole('button', { name: 'Save dealer' }).click();
  await expect(dealers.getByRole('alert').first()).toContainText('Someone else changed this');
  await dealers.getByRole('button', { name: 'Show who takes part now' }).click();
  await expect(dealers.getByLabel(new RegExp(second.code))).toBeChecked();
  await call('PUT', `/admin/campaigns/${campaign.id}/dealers`, boss, { dealerIds: [first.id] });
  await page.reload();

  const wheel = page.getByRole('form', { name: 'Gifts on the wheel' });
  await wheel.getByRole('combobox', { name: 'Dealer' }).selectOption(first.id);
  await wheel.getByText('Options').click();
  await wheel.getByLabel('Name in this campaign').fill('My mug');
  await call('PUT', `/admin/campaigns/${campaign.id}/dealers/${first.id}/gifts`, boss, { gifts: [{ giftId: campaign.gifts[0]!.id, displayName: 'Their mug', displayImageId: null, weight: 1, status: 'ACTIVE' }] });
  await wheel.getByRole('button', { name: 'Save gifts' }).click();
  await expect(wheel.getByRole('alert').last()).toContainText('Someone else changed this');
  await wheel.getByRole('button', { name: 'Show the current gifts' }).click();
  await expect(wheel.locator('.gift-list b')).toHaveText('Their mug');
});

test('BUG-017: a long name does not push the home page sideways on a phone', async ({ page, as }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const dealer = await bench.dealer('Thiruvananthapurammarthandavarmabuildingmaterials');
  await as('DEALER_COORDINATOR', [dealer]);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
});

test('BUG-019: a dealer that is unticked stays in the list, also when there are many dealers', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  for (let i = 0; i < 21; i++) await bench.dealer(`AAA ${unique()}`);
  const dealer = await bench.dealer(`Zzz ${unique()}`), campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const box = page.getByRole('form', { name: 'Dealer' }).getByLabel(new RegExp(dealer.code));
  await expect(page.getByText('Search to see more dealers.')).toBeVisible();
  await box.click();
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();
});

test('BUG-018: on a tablet every action of a stock line can be seen without scrolling sideways', async ({ page, as }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await as('SUPER_ADMIN');
  const campaign = await bench.campaign([await bench.dealer('Sri Murugan Steels and Hardware')], [[5]], ['Mixer grinder']);
  const list = new AdminList(page, `/admin/stock?campaignId=${campaign.id}`);
  await list.open();
  const box = await list.rows.first().getByRole('link', { name: /^History/ }).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(820);
});
