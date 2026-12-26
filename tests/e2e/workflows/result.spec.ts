import { bench, expect, newMobile, test } from '../helpers/bench.ts';
import { CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';

test('result: shows what the server recorded, copies the reference and closes for good @everywhere', async ({ page, context, browserName }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2, 2]], ['Mug', 'Cap'], { reservationDays: 5 });
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const journey = new CustomerJourney(page, campaign, dealer), mobile = newMobile();
  await journey.verify(mobile);
  await expect(page.getByLabel('Verified number')).toHaveValue(new RegExp(mobile.slice(-4)));
  await expect(page.getByLabel('Verified number')).toBeDisabled();
  await expect(page.getByRole('list', { name: 'Progress' }).locator('[aria-current=step]')).toContainText('Your details');
  await journey.register('Copy Person');
  const won = await journey.spin('Copy Person');
  const [row] = await bench.sql<{ gift: string; expires: string | null }>('SELECT s.gift_name gift, i.expires_at expires FROM spin_results s JOIN participations p ON p.id = s.participation_id JOIN gift_issuances i ON i.spin_result_id = s.id WHERE p.reference = ?', won.reference);
  expect(won.gift).toBe(row!.gift);
  expect(row!.expires).not.toBeNull();
  await expect(page.getByText(/to collect your gift by \d/)).toBeVisible();
  await expect(page.getByText('Take a screenshot')).toBeVisible();
  expect(await sidewaysOverflow(page)).toBe(0);
  await page.getByRole('button', { name: 'Copy the reference' }).click();
  if (browserName === 'chromium') {
    await expect(page.getByText('Copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(won.reference);
  } else await expect(page.getByText(/Copied|Please write it down/)).toBeVisible();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(journey.start()).toBeVisible();
  await page.reload();
  await expect(journey.start()).toBeVisible();
  await expect(page.getByText(won.reference)).toHaveCount(0);
});

for (const [status, words] of [['CANCELLED', 'This gift was cancelled'], ['EXPIRED', 'The time to collect this gift has passed']] as const) {
  test(`result: a gift that is ${status.toLowerCase()} is not celebrated`, async ({ page }) => {
    const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2, 2]], ['Mug', 'Cap']);
    const journey = new CustomerJourney(page, campaign, dealer);
    await journey.toWheel(newMobile(), 'Late Person');
    const won = await journey.spin('Late Person');
    await bench.sql('UPDATE gift_issuances i JOIN spin_results s ON s.id = i.spin_result_id JOIN participations p ON p.id = s.participation_id SET i.status = ?, i.closed_at = UTC_TIMESTAMP(3) WHERE p.reference = ?', status, won.reference);
    await page.reload();
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your gift, Late Person' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Congratulations/ })).toHaveCount(0);
  });
}

test('gifts: a ready-made picture can be chosen', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  await page.goto('/admin/gifts');
  await page.getByRole('button', { name: 'Add gift' }).click();
  const dialog = page.getByRole('dialog'), code = `PIC-${newMobile()}`;
  await dialog.getByLabel('Gift name').fill('Picture mug'); await dialog.getByLabel('Code').fill(code);
  await dialog.getByText('Use a ready-made picture').click();
  await dialog.getByRole('button', { name: 'Mug' }).click();
  await expect(dialog.locator('.image-row img')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Gift added.')).toBeVisible();
  const [gift] = await bench.sql<{ image: string | null }>('SELECT image_id image FROM gift_master WHERE code = ?', code);
  expect(gift!.image).not.toBeNull();
});
