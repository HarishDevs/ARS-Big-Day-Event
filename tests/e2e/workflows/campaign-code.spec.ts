import AxeBuilder from '@axe-core/playwright';
import { bench, expect, test } from '../helpers/bench.ts';
import { sidewaysOverflow } from '../helpers/pages.ts';
import { ta } from '../../../apps/web/lib/words/ta.ts';

test('campaign code: the main page opens the campaign, and says so when a code is wrong @everywhere', async ({ page }, info) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2]], ['Mug']);
  await page.goto('/');
  const box = page.getByLabel('Campaign code'), open = page.getByRole('button', { name: 'Open campaign' });
  await open.click();
  const message = page.locator('.field .error');
  await expect(message).toHaveText('Enter the campaign code.');
  await expect(box).toBeFocused();
  for (const wrong of ['NOT-A-CODE', '?']) {
    await box.fill(wrong);
    await open.click();
    await expect(message).toHaveText('No campaign has this code. Please check it and try again.');
    if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/code-${info.project.name}.png` });
    await box.fill('');
    await open.click();
    await expect(message).toHaveText('Enter the campaign code.');
  }
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  // In small letters and with a space, as phones do.
  await box.fill(` ${campaign.code.toLowerCase()} `);
  await box.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/c/${campaign.code}/${dealer.code}$`, 'i'));
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await page.goBack();
  await expect(open).toBeEnabled();
});

test('campaign code: an older campaign with several dealers asks which one, in the chosen language', async ({ page }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()], campaign = await bench.campaign([a, b], [[1], [1]], ['Mug']);
  await page.goto('/');
  await page.getByRole('button', { name: 'தமிழ்' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ta['Enter your campaign code']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel(ta['Campaign code']).fill(campaign.code);
  await page.getByRole('button', { name: ta['Open campaign'] }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ta['Choose your dealer']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: b.name }).click();
  await expect(page).toHaveURL(new RegExp(`/${b.code}$`, 'i'));
});
