import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList } from '../helpers/pages.ts';

test('dealers: add, check, duplicate, edit, switch off, and still there after a refresh @everywhere', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const list = new AdminList(page, '/admin/dealers');
  const id = unique(), name = `Sri Murugan & Sons "${id}"`;
  await list.open();
  await page.getByRole('button', { name: 'Add dealer' }).click();
  await list.save();
  await expect(list.dialog.getByLabel('Dealer name')).toHaveAttribute('aria-invalid', 'true');
  await expect(list.dialog.getByRole('alert')).toContainText('Please check the highlighted fields.');
  await list.dialog.getByLabel('Dealer name').fill(name);
  await list.dialog.getByLabel('Code', { exact: true }).fill(`d-${id}`);
  await list.dialog.getByLabel('City (optional)').fill('தஞ்சாவூர்');
  await list.dialog.getByLabel('Mobile number (optional)').fill('98400 12345');
  await list.save();
  await expect(page.getByText('Dealer added.')).toBeVisible();
  await list.search(id);
  await expect(list.row(name)).toContainText(`D-${id}`);

  await page.getByRole('button', { name: 'Add dealer' }).click();
  await list.dialog.getByLabel('Dealer name').fill('Again');
  await list.dialog.getByLabel('Code', { exact: true }).fill(`D-${id}`);
  await list.save();
  await expect(list.dialog.getByText('This code is already used.').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list.dialog).toHaveCount(0);

  await page.getByRole('button', { name: `Edit ${name}` }).click();
  await expect(list.dialog.getByLabel('Mobile number (optional)')).toHaveValue('+919840012345');
  await list.dialog.getByLabel('City (optional)').fill('Chennai');
  await list.dialog.getByLabel('Status').selectOption('INACTIVE');
  await list.save();
  await expect(page.getByText('Dealer updated.')).toBeVisible();
  await page.reload();
  await list.search(id);
  await expect(list.row(name)).toContainText('Chennai');
  await expect(list.row(name)).toContainText('Inactive');
  await page.getByLabel('Status').selectOption('ACTIVE');
  await expect(page.getByText('No dealers match.')).toBeVisible();
});

test('gifts: add with a picture, refuse a file that is not one, cancel an edit', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const list = new AdminList(page, '/admin/gifts');
  const id = unique();
  await list.open();
  await page.getByRole('button', { name: 'Add gift' }).click();
  await list.dialog.getByLabel('Gift name').fill(`Mixer ${id}`);
  await list.dialog.getByLabel('Code', { exact: true }).fill(`MIX-${id}`);
  await list.dialog.getByLabel('Picture').setInputFiles({ name: 'நோட்ஸ் #1.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(list.dialog.getByText('This picture could not be read.')).toBeVisible();
  await list.dialog.getByLabel('Picture').setInputFiles('documentation/gift-pictures/' + (await import('node:fs')).readdirSync('documentation/gift-pictures').find(f => /\.(png|webp|jpe?g)$/.test(f)));
  await expect(list.dialog.getByRole('button', { name: 'Remove: Picture' })).toBeVisible();
  await list.save();
  await expect(page.getByText('Gift added.')).toBeVisible();
  await list.search(id);
  const picture = list.row(id).locator('img');
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(15);
  await page.getByRole('button', { name: `Edit Mixer ${id}` }).click();
  await list.dialog.getByLabel('Gift name').fill('Changed');
  await list.dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(list.row(`Mixer ${id}`)).toBeVisible();
});

test('users: roles and dealers are checked, numbers are unique, nobody locks themselves out', async ({ page, as, call }) => {
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer();
  const list = new AdminList(page, '/admin/users');
  const id = unique(), mobile = newMobile();
  await list.open();
  await page.getByRole('button', { name: 'Add user' }).click();
  await list.dialog.getByLabel('Full name').fill(`User ${id}`);
  await list.dialog.getByLabel('Mobile number').fill('12345');
  await list.dialog.getByLabel('Email (optional)').fill('not-an-address');
  await list.save();
  await expect(list.dialog.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
  await expect(list.dialog.getByText('Enter a valid email address.')).toBeVisible();
  await expect(list.dialog.getByText('Choose at least one role.')).toBeVisible();
  await list.dialog.getByLabel('Mobile number').fill(mobile);
  await list.dialog.getByLabel('Email (optional)').fill('');
  await list.dialog.getByLabel('Dealer Coordinator').check();
  await list.save();
  await expect(list.dialog.getByText('Choose one dealer for a Dealer Coordinator.')).toBeVisible();
  await list.dialog.getByLabel('Search dealers').fill(dealer.code);
  await list.dialog.getByLabel(new RegExp(dealer.code)).check();
  await list.save();
  await expect(page.getByText('User added.')).toBeVisible();
  await list.search(mobile);
  await expect(list.rows).toHaveCount(1);
  await expect(list.row(`User ${id}`)).toContainText(dealer.name);
  const again = await call('POST', '/admin/users', await bench.session('SUPER_ADMIN'), { name: 'Copy', mobile: `+91 ${mobile}`, roles: ['BRANDING_ADMIN'] });
  expect(again).toMatchObject({ status: 409, error: { fields: { mobile: expect.any(String) } } });
  // The last thing a Super Admin should be able to do is to shut themselves out.
  const self = await as('SUPER_ADMIN'), me = (await call('GET', '/admin/auth/me', self)).data;
  const reply = await call('PUT', `/admin/users/${me.id}`, self, { name: me.name, roles: ['BRANDING_ADMIN'] });
  expect(reply.status).toBe(409);
  expect((await call('GET', '/admin/auth/me', self)).data.roles).toEqual(['SUPER_ADMIN']);
});

test('campaign: from an empty form to a running campaign, then paused and completed', async ({ page, as, call }) => {
  await as('BRANDING_ADMIN');
  const [dealer, id] = [await bench.dealer(), unique()];
  const boss = await bench.session('SUPER_ADMIN');
  for (const n of [1, 2]) await call('POST', '/admin/gifts', boss, { code: `W${n}-${id}`, name: `Prize ${n} ${id}` });
  await page.goto('/admin/campaigns/new');
  await page.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByText('Choose a date and time.').first()).toBeVisible();
  await page.getByLabel('Campaign name').fill(`Pongal ${id}`);
  await page.getByLabel('Code', { exact: true }).fill(`PONGAL-${id}`);
  await page.getByLabel('Starts').fill('2026-01-01T09:00');
  await page.getByLabel('Ends').fill('2025-01-01T09:00');
  await page.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByText('The end must be after the start.')).toBeVisible();
  await page.getByLabel('Ends').fill('2035-01-01T09:00');
  await page.getByRole('button', { name: 'Add a question' }).click();
  await page.getByLabel('Question', { exact: true }).fill('House type');
  await page.getByRole('combobox', { name: 'Answer' }).selectOption('choice');
  await page.getByLabel('Choices, one per line').fill('Own\nRented');
  await page.getByRole('button', { name: 'Add campaign' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Pongal ${id}` })).toBeVisible();

  const start = async () => { await page.getByRole('button', { name: 'Start now' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Start now' }).click(); };
  await start();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Add the terms and conditions first.');
  await page.keyboard.press('Escape');
  await page.getByLabel('Terms and conditions').fill('One gift each.');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  await page.getByLabel('Search dealers').fill(dealer.code);
  await page.getByLabel(new RegExp(dealer.code)).check();
  await page.getByRole('button', { name: 'Save dealers' }).click();
  await expect(page.getByText('Dealers saved.')).toBeVisible();
  await page.getByLabel('Search gifts').fill(id);
  await page.getByRole('button', { name: `Add Prize 1 ${id}` }).click();
  await page.getByRole('button', { name: `Add Prize 2 ${id}` }).click();
  await page.getByRole('button', { name: `Move Prize 2 ${id} up` }).click();
  await page.getByRole('button', { name: 'Save gifts' }).click();
  await expect(page.getByText('Gifts saved.')).toBeVisible();
  await expect(page.locator('.gift-list li b').first()).toHaveText(`Prize 2 ${id}`);
  await start();
  await expect(page.locator('.title-row .badge')).toHaveText('Active');

  const play = await call('GET', `/play/campaigns/PONGAL-${id}/${dealer.code}`);
  expect(play.data).toMatchObject({ state: 'OPEN', campaign: { startsAt: '2026-01-01T03:30:00.000Z', registrationFields: [{ key: 'houseType', options: ['Own', 'Rented'] }] } });
  expect(play.data.wheel.map((g: any) => g.name)).toEqual([`Prize 2 ${id}`, `Prize 1 ${id}`]);
  for (const [button, badge] of [['Pause', 'Paused'], ['Resume', 'Active'], ['Complete', 'Completed']] as const) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator('.title-row .badge')).toHaveText(badge);
  }
  await expect(page.getByLabel('Campaign name')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save gifts' })).toHaveCount(0);
});

test('branding: a colour and a message reach the customer page, and can be put back', async ({ page, as, browser }) => {
  await as('BRANDING_ADMIN');
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  await page.goto('/admin/branding');
  await page.getByLabel('Edit the look of').selectOption(campaign.id);
  const form = page.getByRole('form', { name: 'Branding' });
  await form.getByLabel('Main colour and buttons').fill('#7a1fa2');
  await form.getByLabel('Welcome message').fill('வணக்கம்! Win <b>big</b>');
  await form.getByRole('button', { name: 'Save branding' }).click();
  await expect(page.getByText('Branding saved.')).toBeVisible();
  const visitor = await (await browser.newContext({ baseURL: 'http://localhost:4000' })).newPage();
  await visitor.goto(`/c/${campaign.code}/${dealer.code}`);
  await expect(visitor.getByText('வணக்கம்! Win <b>big</b>')).toBeVisible();
  expect(await visitor.locator('main').evaluate(m => getComputedStyle(m).getPropertyValue('--blue').trim())).toBe('#7a1fa2');
  await form.getByRole('button', { name: 'Use the default: Main colour and buttons' }).click();
  await form.getByRole('button', { name: 'Save branding' }).click();
  await expect(form.getByRole('button', { name: 'Use the default: Main colour and buttons' })).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.locator('main.play')).toBeVisible();
  expect(await visitor.locator('main').evaluate(m => getComputedStyle(m).getPropertyValue('--blue').trim())).not.toBe('#7a1fa2');
  await visitor.context().close();
});

test('lists: pages, filters together, reset, and the last page', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const id = unique();
  for (let i = 1; i <= 27; i++) await bench.dealer(`Row ${id} ${String(i).padStart(2, '0')}`, { city: i % 2 ? 'Odd' : 'Even', status: i > 25 ? 'INACTIVE' : 'ACTIVE' });
  const list = new AdminList(page, '/admin/dealers');
  await list.open();
  await list.search(id);
  await expect(list.rows).toHaveCount(25);
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(list.rows).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByLabel('Status').selectOption('INACTIVE');
  await expect(list.rows).toHaveCount(2);
  await expect(list.rows.first()).toContainText('26');
  await page.getByLabel('Status').selectOption('');
  await expect(list.rows).toHaveCount(25);
  // Everything on page 2 goes away, as when the last gift of the day is handed over.
  await page.getByLabel('Status').selectOption('ACTIVE');
  await expect(list.rows).toHaveCount(25);
  await page.getByLabel('Status').selectOption('');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(list.rows).toHaveCount(2);
  await bench.sql('DELETE FROM dealers WHERE name LIKE ? AND status = ?', `Row ${id}%`, 'INACTIVE');
  await page.getByRole('button', { name: `Edit Row ${id} 27` }).click();
  await expect(page.getByText('Not found.')).toBeVisible();
});
