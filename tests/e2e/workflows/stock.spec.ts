import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

test('stock: count and move through the page; history and audit agree', async ({ page, as, call }) => {
  const cookie = await as('SUPER_ADMIN');
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[10], [0]], ['Mug']);
  const list = new AdminList(page, '/admin/stock');
  await list.open();
  await page.getByLabel('Campaign').selectOption(campaign.id);
  await expect(list.rows).toHaveCount(2);
  await list.row(a.name).getByRole('button', { name: /^Count/ }).click();
  await list.dialog.getByLabel('How many are at the dealer now?').fill('15');
  await list.dialog.getByLabel('Reason').fill('Found a box');
  await list.save();
  await expect(page.getByText(/corrected to 15/)).toBeVisible();
  await list.row(a.name).getByRole('button', { name: /^Move/ }).click();
  await list.dialog.getByLabel('How many to move?').fill('16');
  await list.save('Move');
  await expect(list.dialog.getByText('Enter a whole number from 1 to 15.')).toBeVisible();
  await list.dialog.getByLabel('How many to move?').fill('4');
  await list.dialog.getByLabel('Move to').selectOption(b.id);
  await list.dialog.getByRole('button', { name: 'Move', exact: true }).dblclick();
  await expect(page.getByText(/^Moved 4\. Reference TR-/)).toBeVisible();
  const rows = await bench.sql('SELECT dealer_id d, available n FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(Object.fromEntries(rows.map(r => [r.d, r.n]))).toEqual({ [a.id]: 11, [b.id]: 4 });
  const history = await call('GET', `/admin/inventory/ledger?campaignId=${campaign.id}`, cookie);
  expect(history.data.items.map((r: any) => `${r.type} ${r.quantity}`)).toEqual(expect.arrayContaining(['ADJUST 5', 'TRANSFER_OUT 4', 'TRANSFER_IN 4']));
  const audit = await bench.sql('SELECT action FROM audit_logs WHERE dealer_id IN (?, ?)', a.id, b.id);
  expect(audit.map(r => r.action).sort()).toEqual(expect.arrayContaining(['inventory.count', 'inventory.transfer', 'inventory.transfer']));
});

test('collection: hand over once, cancel returns the gift, and neither can be undone', async ({ page, browser, as, call }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[5]], ['Mug']);
  const names = [`Asha ${unique()}`, `Balu ${unique()}`];
  for (const name of names) {
    const c = await browser.newContext({ baseURL: 'http://localhost:4000' });
    const j = new CustomerJourney(await c.newPage(), campaign, dealer);
    await j.toWheel(newMobile(), name); await j.spin(name); await c.close();
  }
  const cookie = await as('CENTRAL_COORDINATOR', [dealer]);
  const list = new AdminList(page, '/admin/collections');
  await list.open();
  const ids = Object.fromEntries((await call('GET', '/admin/collections', cookie)).data.items.map((i: any) => [i.customer, i.id]));
  await list.row(names[0]!).getByRole('button', { name: /^Give gift/ }).click();
  await list.dialog.getByRole('button', { name: 'Gift given' }).click();
  await expect(list.dialog).toHaveCount(0);
  await list.row(names[1]!).getByRole('button', { name: /^Cancel gift/ }).click();
  await list.dialog.getByRole('button', { name: /^Cancel gift/ }).click();
  await expect(list.dialog.getByText('Say why it is cancelled.')).toBeVisible();
  await list.dialog.getByRole('textbox').fill('Customer refused it');
  await list.dialog.getByRole('button', { name: /^Cancel gift/ }).click();
  await expect(list.dialog).toHaveCount(0);
  const [stock] = await bench.sql('SELECT available, reserved, issued FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(stock).toMatchObject({ available: 4, reserved: 0, issued: 1 });
  expect(Object.keys(ids).sort()).toEqual([...names].sort());
  expect((await call('POST', `/admin/collections/${ids[names[0]!]}/cancel`, cookie, { remarks: 'Changed my mind' })).status).toBe(409);
  expect((await call('POST', `/admin/collections/${ids[names[1]!]}/issue`, cookie, {})).status).toBe(409);
  expect((await call('GET', '/admin/inventory/check', cookie)).data.wrong).toEqual([]);
});

test('home page and reports show the same numbers as the database', async ({ page, browser, as, call }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[2, 2]], ['Mug', 'Cap']);
  for (const spin of [true, true, false]) {
    const c = await browser.newContext({ baseURL: 'http://localhost:4000' });
    const j = new CustomerJourney(await c.newPage(), campaign, dealer);
    await j.toWheel(newMobile(), 'Counted Person'); if (spin) await j.spin('Counted Person'); await c.close();
  }
  const cookie = await as('DEALER_COORDINATOR', [dealer]);
  const { data } = await call('GET', '/admin/reports/performance', cookie);
  expect(data.total).toBe(1);
  const [[people], [spins], [left]] = await Promise.all([
    bench.sql('SELECT COUNT(*) n FROM participations WHERE dealer_id = ?', dealer.id),
    bench.sql('SELECT COUNT(*) n FROM spin_results s JOIN participations p ON p.id = s.participation_id WHERE p.dealer_id = ?', dealer.id),
    bench.sql('SELECT SUM(available) n FROM dealer_gift_inventory WHERE dealer_id = ?', dealer.id)]);
  expect([Number(people!.n), Number(spins!.n), Number(left!.n)]).toEqual([3, 2, 2]);
  expect(JSON.stringify(data.items[0])).toMatch(/3/);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const text = await page.locator('main').innerText();
  expect(text).toMatch(/Customers\D*3\b|\b3\D*Customers/i);
  await page.goto('/admin/reports/customers');
  await expect(page.locator('tbody tr')).toHaveCount(3);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /download/i }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
});
