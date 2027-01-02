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
