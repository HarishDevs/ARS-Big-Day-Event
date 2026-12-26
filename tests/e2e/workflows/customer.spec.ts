import { bench, expect, newMobile, test } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

test('customer wins a gift and the coordinator hands it over @everywhere', async ({ page, browser, as }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[2, 0, 1], [5, 5, 5]], ['Mug', 'Umbrella', 'Cap']);
  const mobile = newMobile();
  const customer = new CustomerJourney(page, campaign, a);
  await customer.toWheel(mobile, 'Asha Rao');
  const won = await customer.spin('Asha Rao');
  expect(won.gift).not.toBe('Umbrella');

  // The database agrees with the screen, and nothing was handed over yet.
  const saved = () => bench.sql(`SELECT s.gift_name gift, p.reference, i.available, i.reserved, i.issued, g.status FROM participations p JOIN spin_results s ON s.participation_id = p.id
    JOIN gift_issuances g ON g.spin_result_id = s.id JOIN dealer_gift_inventory i ON i.id = s.inventory_id WHERE p.campaign_id = ?`, campaign.id);
  const [before] = await saved();
  expect(before).toMatchObject({ ...won, reserved: 1, issued: 0, status: 'RESERVED' });

  // A refresh keeps the result.
  await page.reload();
  await expect(page.getByText(won.reference)).toBeVisible();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(customer.start()).toBeVisible();

  // The same number has no second chance, here or at another dealer.
  for (const dealer of [a, b]) {
    await new CustomerJourney(page, campaign, dealer).askForCode(mobile);
    await expect(page.getByText('already taken part in this campaign')).toBeVisible();
  }

  const staff = await browser.newContext({ baseURL: 'http://localhost:4000', viewport: page.viewportSize() });
  await as('DEALER_COORDINATOR', [a], staff);
  const list = new AdminList(await staff.newPage(), '/admin/collections');
  await list.open();
  await list.search(won.reference);
  await list.page.getByRole('button', { name: 'Give gift to Asha Rao' }).click();
  await expect(list.dialog).toContainText(mobile);
  await list.save('Gift given');
  await expect(list.page.getByText(`${won.gift} given to Asha Rao.`)).toBeVisible();
  const [after] = await saved();
  expect(after).toMatchObject({ available: before!.available, reserved: 0, issued: 1, status: 'ISSUED' });
  await staff.close();
});
