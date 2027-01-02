import AxeBuilder from '@axe-core/playwright';
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, sidewaysOverflow } from '../helpers/pages.ts';

const file = (rows: string[]) => ({ name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\r\n')) });
const DEALERS = 'Code,Name,Address,City,State,Contact person,Mobile,Email,Status';

test('dealers from a file: 120 at once, mistakes left out, again without doubles, and changes only when ticked @everywhere', async ({ page, as }, info) => {
  await as('BRANDING_ADMIN');
  const id = unique(), good = Array.from({ length: 120 }, (_, i) => `${id}-${i},Dealer ${i} ${id},,Salem,,,,,`);
  await page.goto('/admin/dealers');
  await page.getByRole('link', { name: 'From a file' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the template' }).click();
  expect((await download).suggestedFilename()).toBe('big-day-dealers.csv');
  await page.getByLabel('Your file').setInputFiles(file([DEALERS, ...good, `${id}-X,,,,,,,,`, `${id}-Y,Bad,,,,,12,,`]));
  await expect(page.getByText('120 dealers will be added.')).toBeVisible();
  await expect(page.getByText('2 lines have mistakes and are left out.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Lines with mistakes' })).toContainText('Name: Enter a name.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('check.png'), fullPage: true });
  await page.getByRole('button', { name: 'Save 120 dealers' }).click();
  // Each dealer is saved by itself, which takes a while on a busy computer.
  await expect(page.getByText('120 dealers added.')).toBeVisible({ timeout: 25_000 });
  const count = async () => Number((await bench.sql('SELECT COUNT(*) AS n FROM dealers WHERE code LIKE ?', `${id}-%`))[0]!.n);
  expect(await count()).toBe(120);

  await page.getByLabel('Your file').setInputFiles(file([DEALERS, ...good.slice(0, 3), `${id}-4,New name,,,,,,,`, `${id}-Z,One more,,,,,,,`]));
  await expect(page.getByText('1 dealer will be added.')).toBeVisible();
  await expect(page.getByText('1 dealer with this code exists already and stays as it is.')).toBeVisible();
  await page.getByLabel('Also change dealers that exist already').check();
  await expect(page.getByText('1 dealer will be changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Save 2 dealers' }).click();
  await expect(page.getByText('1 dealer added, 1 changed.')).toBeVisible();
  expect(await count()).toBe(121);
  expect((await bench.sql('SELECT name, city FROM dealers WHERE code = ?', `${id}-4`))[0]).toEqual({ name: 'New name', city: 'Salem' });
});

test('users from a file: with the codes of their dealers', async ({ page, as }) => {
  await as('SUPER_ADMIN');
  const dealer = await bench.dealer(), id = unique();
  await page.goto('/admin/users');
  await page.getByRole('link', { name: 'From a file' }).click();
  await page.getByLabel('Your file').setInputFiles(file(['Name,Mobile,Email,Role,Dealer codes,Status', `Ravi ${id},${newMobile()},,Dealer Coordinator,${dealer.code},`, `Uma ${id},${newMobile()},,Dealer Coordinator,NOPE-${id},`, `Boss ${id},${newMobile()},,Super Admin,,`]));
  await expect(page.getByText('1 user will be added.')).toBeVisible();
  const wrong = page.getByRole('region', { name: 'Lines with mistakes' });
  await expect(wrong).toContainText(`No dealer with the code NOPE-${id}`);
  await expect(wrong).toContainText('Super Admins are added and changed on the Users page only.');
  await page.getByRole('button', { name: 'Save 1 user' }).click();
  await expect(page.getByText('1 user added.')).toBeVisible();
  await page.getByRole('link', { name: 'See the list' }).click();
  const list = new AdminList(page, '/admin/users');
  await list.search(id);
  await expect(list.row(`Ravi ${id}`)).toContainText(dealer.name);
});

test('copy a campaign to many dealers, and find each one by its dealer @everywhere', async ({ page, as }, info) => {
  const city = `City ${unique()}`, source = await bench.dealer(), campaign = await bench.campaign([source], [[3, 3]], ['Mug', 'Cap']);
  const dealers = await Promise.all(Array.from({ length: 23 }, (_, i) => bench.dealer(`Dealer ${i} ${city}`, { city })));
  await as('BRANDING_ADMIN');
  await page.goto(`/admin/campaigns/${campaign.id}`);
  await page.getByRole('link', { name: 'Copy to dealers' }).click();
  // The page before has a search box with the same name.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Copy to other dealers');
  await page.getByRole('searchbox', { name: 'Search dealers' }).fill(city);
  await page.getByRole('button', { name: 'Choose 23 dealers without this campaign' }).click();
  await page.getByLabel(dealers[0]!.name + ' (').uncheck();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('copy.png'), fullPage: true });
  await page.getByRole('button', { name: 'Make 22 copies' }).click();
  await expect(page.getByRole('heading', { name: '22 campaigns were made' })).toBeVisible();
  const copies = await bench.sql("SELECT c.status, COUNT(g.id) AS gifts FROM campaigns c JOIN campaign_gifts g ON g.campaign_id = c.id WHERE c.name = ? AND c.id <> ? GROUP BY c.id, c.status", campaign.name, campaign.id);
  expect(copies.map(c => [c.status, Number(c.gifts)])).toEqual(Array(22).fill(['DRAFT', 2]));
  await expect(page.getByRole('button', { name: 'Choose 1 dealer without this campaign' })).toBeVisible();
  await page.goto('/admin/campaigns');
  await page.getByRole('searchbox', { name: 'Search' }).fill(dealers[5]!.code);
  await expect(page.getByRole('row').filter({ hasText: dealers[5]!.name })).toContainText('Draft');
  await expect(page.getByRole('row').filter({ hasText: campaign.name })).toHaveCount(1);
});

test('many together: gifts up to a number, never twice, then scheduled and started, with the others named @everywhere', async ({ page, as, call }, info) => {
  const mark = unique(), boss = await bench.session('SUPER_ADMIN'), gift = `Mug ${mark}`, cap = `Cap ${mark}`;
  const dealers = await Promise.all([1, 2, 3].map(i => bench.dealer(`Dealer ${i} ${mark}`)));
  const first = await bench.campaign([dealers[0]!], [[4, 0]], [gift, cap], { status: 'DRAFT' });
  const copies = (await call('POST', `/admin/campaigns/${first.id}/copies`, boss, { name: first.name, startsAt: new Date(Date.now() - 86_400_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), copies: dealers.slice(1).map(d => ({ id: crypto.randomUUID(), dealerId: d.id })) })).data.copies;
  // The third one starts later, so it cannot be started now while it is a draft.
  await bench.sql('UPDATE campaigns SET starts_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 HOUR) WHERE id = ?', copies[1].id);
  const mug = first.gifts[0]!.id;
  expect((await call('POST', '/admin/central/change', boss, { kind: 'ADJUST', requestId: crypto.randomUUID(), giftId: mug, quantity: 30, expected: 0, reason: 'Counted' })).status).toBe(200);
  const stock = async () => (await bench.sql('SELECT available FROM dealer_gift_inventory WHERE gift_id = ? ORDER BY available', mug)).map(r => r.available);

  await as('BRANDING_ADMIN');
  await page.goto('/admin/campaigns');
  await page.getByRole('link', { name: 'Many together' }).click();
  await expect(page.getByRole('heading', { name: 'Many campaigns together' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search' }).fill(mark);
  await page.getByRole('button', { name: 'Choose all 3 shown' }).click();
  const box = page.getByLabel(gift), give = page.getByRole('button', { name: 'Give gifts to 3 campaigns' });
  await give.click();
  await expect(page.getByText('Enter how many each campaign should have.')).toBeVisible();
  await box.fill('12');
  await give.click();
  await expect(page.getByText('32 are needed, and 30 are in house.')).toBeVisible();
  await box.fill('10');
  await expect(page.getByText('30 in house, 26 needed')).toBeVisible();
  await expect(page.getByText('32 are needed')).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('together.png'), fullPage: true });
  await give.click();
  await expect(page.getByText('3 campaigns got gifts.')).toBeVisible({ timeout: 20_000 });
  expect(await stock()).toEqual([10, 10, 10]);
  await box.fill('10');
  await give.click();
  await expect(page.getByText('All chosen campaigns have this many already.')).toBeVisible();
  expect(await stock()).toEqual([10, 10, 10]);

  await page.getByRole('button', { name: 'Start now', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Start 2 campaigns?');
  await expect(dialog).toContainText(`${dealers[2]!.name} starts on`);
  await dialog.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('2 campaigns started.')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(dialog.getByRole('heading')).toHaveText('Schedule 1 campaign?');
  await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByText('1 campaign scheduled.')).toBeVisible({ timeout: 20_000 });
  expect((await bench.sql('SELECT status FROM campaigns WHERE name = ? ORDER BY status', first.name)).map(c => c.status).sort()).toEqual(['ACTIVE', 'ACTIVE', 'SCHEDULED']);
});

test('many together: a lost reply does not give gifts twice, and the others still get theirs', async ({ page, as, call }) => {
  const mark = unique(), boss = await bench.session('SUPER_ADMIN'), dealers = await Promise.all([1, 2].map(i => bench.dealer(`Dealer ${i} ${mark}`)));
  const first = await bench.campaign([dealers[0]!], [[0]], [`Mug ${mark}`]), mug = first.gifts[0]!.id;
  await call('POST', `/admin/campaigns/${first.id}/copies`, boss, { name: first.name, startsAt: new Date(Date.now() - 86_400_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), copies: [{ id: crypto.randomUUID(), dealerId: dealers[1]!.id }] });
  await call('POST', '/admin/central/change', boss, { kind: 'OPENING', requestId: crypto.randomUUID(), giftId: mug, quantity: 50 });
  await as('BRANDING_ADMIN');
  await page.goto('/admin/campaigns/together');
  await page.getByLabel('Status').selectOption('');
  await page.getByRole('searchbox', { name: 'Search' }).fill(mark);
  await page.getByRole('button', { name: 'Choose all 2 shown' }).click();
  // The first request arrives, but its reply is an error.
  let lost = false;
  await page.route('**/admin/central/allocations', async route => { if (lost) return route.continue(); lost = true; await route.fetch(); await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Busy.' } }) }); });
  await page.getByLabel(`Mug ${mark}`).fill('5');
  await page.getByRole('button', { name: 'Give gifts to 2 campaigns' }).click();
  await expect(page.getByText('1 campaign got gifts. 1 did not work:')).toBeVisible();
  await page.getByRole('button', { name: 'Give gifts to 2 campaigns' }).click();
  await expect(page.getByText('All chosen campaigns have this many already.')).toBeVisible();
  const [sum] = await bench.sql('SELECT SUM(available) AS n FROM dealer_gift_inventory WHERE gift_id = ?', mug);
  expect(Number(sum!.n)).toBe(10);
});
