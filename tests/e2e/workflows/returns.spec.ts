// Gifts without a spin, from the form and from a file; returning what is left, closing, and the overview.
import { bench, expect, test, unique } from '../helpers/bench.ts';
import { AdminList, sidewaysOverflow } from '../helpers/pages.ts';

/** A running campaign with 50 mugs and 5 caps at its dealer, given from in-house stock. */
async function prepare(call: any) {
  const boss = await bench.session('SUPER_ADMIN'), dealer = await bench.dealer();
  const names = [`Mug ${unique()}`, `Cap ${unique()}`], campaign = await bench.campaign([dealer], [[0, 0]], names);
  for (const { id: giftId } of campaign.gifts) expect((await call('POST', '/admin/central/change', boss, { kind: 'OPENING', requestId: crypto.randomUUID(), giftId, quantity: 100 })).status).toBe(200);
  expect((await call('POST', '/admin/central/allocations', boss, { requestId: crypto.randomUUID(), campaignId: campaign.id, dealerId: dealer.id, items: campaign.gifts.map((g, i) => ({ giftId: g.id, quantity: [50, 5][i] })) })).status).toBe(200);
  return { boss, dealer, campaign, mug: names[0]!, cap: names[1]! };
}
const checkAll = async (call: any, boss: string) => { for (const path of ['central', 'inventory']) expect((await call('GET', `/admin/${path}/check`, boss)).data.wrong).toEqual([]); };

test('@everywhere without a spin: a coordinator gives a gift, finds it by number, and Branding undoes it', async ({ page, as, call }, info) => {
  const { boss, dealer, campaign, mug } = await prepare(call);
  await as('DEALER_COORDINATOR', [dealer]);
  const list = new AdminList(page, `/admin/given?campaignId=${campaign.id}`);
  await list.open();
  await page.getByRole('button', { name: 'Give a gift' }).click();
  await list.save();
  await expect(list.dialog.getByText('Choose a campaign.')).toBeVisible();
  await list.dialog.getByLabel('Campaign').selectOption(campaign.id);
  await list.dialog.getByLabel('Gift', { exact: true }).selectOption({ label: `${mug}: 50 left` });
  await list.dialog.getByLabel('How many').fill('51');
  await list.save();
  await expect(list.dialog.getByText('Only 50 left.')).toBeVisible();
  await list.dialog.getByLabel('How many').fill('3');
  await list.save();
  await expect(list.dialog.getByLabel('Name of the person')).toHaveAttribute('aria-invalid', 'true');
  await list.dialog.getByLabel('Name of the person').fill('Asha Kumar');
  await list.dialog.getByLabel('Who is it?').selectOption({ label: 'Employee' });
  await list.dialog.getByLabel('Mobile number (optional)').fill('9876500099');
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('form.png') });
  await list.dialog.getByRole('button', { name: 'Save', exact: true }).dblclick();
  await expect(page.getByText(`Saved: 3 ${mug}.`)).toBeVisible();
  await list.search('98765 00099');
  await expect(list.rows).toHaveCount(1);
  await expect(list.rows).toContainText('Asha Kumar');
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('list.png'), fullPage: true });

  await as('BRANDING_ADMIN');
  await list.open();
  await page.getByRole('button', { name: 'Undo: Asha Kumar' }).click();
  await list.dialog.getByLabel('Reason').fill('Wrong person');
  await list.save('Undo');
  await expect(list.rows).toContainText('Undone');
  await expect(list.rows).toContainText('Wrong person');
  await checkAll(call, boss);
});

test('from a file: mistakes are shown line by line, good lines are saved, and the same file does not count twice', async ({ page, as, call }, info) => {
  const { boss, dealer, campaign } = await prepare(call);
  await as('DEALER_COORDINATOR', [dealer]);
  await page.goto('/admin/given/import');
  await page.getByLabel('Campaign', { exact: true }).selectOption(campaign.id);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the template' }).click();
  expect((await download).suggestedFilename()).toBe('big-day-gifts-given.csv');
  const [mug, cap] = campaign.gifts.map(g => g.code);
  const file = (rows: string[]) => ({ name: 'given.csv', mimeType: 'text/csv', buffer: Buffer.from(['Gift code,Quantity,Given on,Name,Type,Their reference,Mobile,Remarks', ...rows].join('\r\n')) });
  const good = Array.from({ length: 30 }, (_, i) => `${mug},1,01-12-2026,Person ${i},Guest,,,`);
  await page.getByLabel('Your file').setInputFiles(file([...good, 'NOPE,0,31-02-2026,,,,,']));
  await expect(page.getByRole('status').filter({ hasText: '30 of 31 lines are fine, 30 gifts in all. 1 cannot be saved.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Lines with mistakes' })).toContainText('No gift with the code NOPE');
  await page.screenshot({ path: info.outputPath('check.png'), fullPage: true });
  await page.getByRole('button', { name: 'Save 30 lines' }).click();
  await expect(page.getByText('30 saved.')).toBeVisible();

  // The corrected file: the old lines are known, the new one has more than there are.
  await page.getByLabel('Your file').setInputFiles(file([...good, `${cap},6,02-12-2026,Late Person,,,,`]));
  await page.getByRole('button', { name: 'Save 31 lines' }).click();
  await expect(page.getByText(/^0 saved\. The rest was not saved\..*Line 32:/)).toBeVisible();
  await page.getByLabel('Your file').setInputFiles(file([...good, `${cap},5,02-12-2026,Late Person,,,,`]));
  await page.getByRole('button', { name: 'Save 31 lines' }).click();
  await expect(page.getByText('1 saved, 30 were already saved before.')).toBeVisible();
  const [sum] = await bench.sql('SELECT SUM(distributed) AS n FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(Number(sum!.n)).toBe(35);
  await checkAll(call, boss);
});

test('@everywhere return: what is left comes back, damage needs a reason, and the stock is closed', async ({ page, as, call }, info) => {
  test.slow();
  const { boss, dealer, campaign, mug, cap } = await prepare(call);
  await as('BRANDING_ADMIN');
  await page.goto('/admin/overview');
  await expect(page.getByRole('region', { name: 'Campaigns', exact: true }).first()).toContainText(campaign.name);
  await page.screenshot({ path: info.outputPath('overview.png'), fullPage: true });
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);

  await bench.sql("UPDATE campaigns SET status = 'COMPLETED', ends_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) WHERE id = ?", campaign.id);
  await page.goto('/admin');
  await page.getByRole('region', { name: 'Stock needs attention' }).getByRole('listitem').filter({ hasText: campaign.name }).getByRole('link').click();
  const panel = page.getByRole('region', { name: 'Gift stock', exact: true });
  await expect(panel.getByText('The campaign has ended and 55 gifts are still at the dealer.')).toBeVisible();
  await panel.getByRole('button', { name: `Take gifts back from ${dealer.name}` }).click();
  const dialog = page.getByRole('dialog'), part = (name: string) => dialog.getByRole('group', { name });
  await part(cap).getByRole('button', { name: /^All .* came back/ }).click();
  await part(mug).getByLabel('Good', { exact: true }).fill('51');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByText('Together at most 50.')).toBeVisible();
  await part(mug).getByLabel('Good', { exact: true }).fill('45'); await part(mug).getByLabel('Damaged').fill('3'); await part(mug).getByLabel('Missing').fill('2');
  await expect(part(mug).getByText('All are accounted for.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.getByLabel('Remarks')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Remarks').fill('Box fell');
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('return.png') });
  await dialog.getByRole('button', { name: 'Save', exact: true }).dblclick();
  await expect(page.getByText(/^Return saved\. Reference RT-/)).toBeVisible();
  await panel.getByText('What came back (1)').click();
  await expect(panel).toContainText(`${mug}: 45 good, 3 damaged, 2 missing, of 50`);
  await panel.getByRole('button', { name: 'Close the stock' }).click();
  await dialog.getByRole('button', { name: 'Close the stock' }).click();
  await expect(panel.getByText(/Every gift is accounted for/)).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Give gifts|^Take gifts|^Undo/ })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('closed.png'), fullPage: true });
  await panel.getByRole('button', { name: 'Open it again' }).click();
  await dialog.getByLabel('Reason').fill('One was found');
  await dialog.getByRole('button', { name: 'Open it' }).click();
  await expect(panel.getByText('Every gift is accounted for. You can close the stock.')).toBeVisible();
  const { data } = await call('GET', `/admin/campaigns/${campaign.id}/stock`, boss);
  expect(data.dealers[0].gifts.map((g: any) => [g.returned, g.damaged, g.missing, g.available])).toEqual(expect.arrayContaining([[45, 3, 2, 0], [5, 0, 0, 0]]));
  await checkAll(call, boss);
});

test('reports: found on the list, filtered from a link, and printed with every line', async ({ page, as, call }, info) => {
  const { campaign, mug } = await prepare(call);
  await as('BRANDING_ADMIN');
  await page.goto('/admin/reports');
  await expect(page.getByRole('link', { name: 'Customers', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Low stock', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Stock' })).toHaveValue('LOW');
  await page.goto(`/admin/reports/stock-ledger?campaignId=${campaign.id}`);
  await expect(page.locator('.table-wrapper tbody tr')).toHaveCount(2);
  await page.evaluate(() => { window.print = () => { document.title = 'printed'; }; });
  await page.getByRole('button', { name: 'Print or PDF' }).click();
  await expect(page).toHaveTitle('printed');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-sheet')).toBeVisible();
  await expect(page.locator('.print-sheet tbody tr')).toHaveCount(2);
  await expect(page.locator('.print-sheet')).toContainText(mug);
  await expect(page.locator('.table-wrapper')).toBeHidden();
  await page.screenshot({ path: info.outputPath('paper.png'), fullPage: true });
});
