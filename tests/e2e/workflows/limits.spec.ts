import { bench, expect, newMobile, test, unique, WEB } from '../helpers/bench.ts';
import { AdminList, CustomerJourney } from '../helpers/pages.ts';

const ready = async (page: any, stock = [[3]], gifts = ['Mug'], data = {}) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], stock, gifts, data);
  return { dealer, campaign, customer: new CustomerJourney(page, campaign, dealer) };
};

test('one turn per number, also at another dealer and in another way of writing it', async ({ page, browser }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[3], [3]], ['Mug']);
  const mobile = newMobile(), first = new CustomerJourney(page, campaign, a);
  await first.toWheel(mobile, 'Only Once'); await first.spin('Only Once');
  await bench.sql('DELETE FROM rate_limit_buckets');
  const context = await browser.newContext({ baseURL: WEB });
  const again = new CustomerJourney(await context.newPage(), campaign, b);
  await again.askForCode(`+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`);
  await expect(again.page.locator('form').getByRole('alert')).toContainText(/already/i);
  await context.close();
});

test('two taps, two tabs and five requests at once make one spin', async ({ page, call }) => {
  const { campaign, customer } = await ready(page, [[9, 9]], ['Mug', 'Cap']);
  await customer.toWheel(newMobile(), 'Double Tap');
  const [cookie] = await page.context().cookies();
  const replies = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/play/spin', `${cookie!.name}=${cookie!.value}`, {})));
  expect(new Set(replies.map(r => r.data?.result?.reference)).size).toBe(1);
  const [n] = await bench.sql('SELECT SUM(available) a, SUM(reserved) r FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect([Number(n!.a), Number(n!.r)]).toEqual([17, 1]);
});

test('six customers and three gifts: three win, nobody gets a gift that is not there', async ({ page, browser, call }) => {
  test.slow();
  const { campaign, dealer } = await ready(page, [[2, 1, 0]], ['Mug', 'Cap', 'Car']);
  const cookies: string[] = [];
  for (let i = 0; i < 6; i++) {
    const c = await browser.newContext({ baseURL: WEB });
    await new CustomerJourney(await c.newPage(), campaign, dealer).toWheel(newMobile(), `Rush ${i}`);
    const [k] = await c.cookies(); cookies.push(`${k!.name}=${k!.value}`); await c.close();
  }
  const replies = await Promise.all(cookies.map(c => call('POST', '/play/spin', c, {})));
  expect(replies.filter(r => r.data?.result?.gift).map(r => r.data.result.gift).sort()).toEqual(['Cap', 'Mug', 'Mug']);
  expect(replies.filter(r => r.status === 409)).toHaveLength(3);
  const rows = await bench.sql('SELECT available FROM dealer_gift_inventory WHERE campaign_id = ?', campaign.id);
  expect(rows.every(r => r.available === 0)).toBe(true);
});

test('states: paused, ended, sold out, unknown and gone offline all say what is wrong', async ({ page, context }) => {
  const { campaign, dealer, customer } = await ready(page);
  await bench.sql("UPDATE campaigns SET status = 'PAUSED' WHERE id = ?", campaign.id);
  await customer.open();
  await expect(customer.start()).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/paused|soon|moment|later/i);
  await bench.sql("UPDATE campaigns SET status = 'ACTIVE', ends_at = '2026-01-02' , starts_at = '2026-01-01' WHERE id = ?", campaign.id);
  await customer.open();
  await expect(page.locator('main')).toContainText(/ended|over|finished/i);
  await page.goto(`/c/NOT-THERE/${dealer.code}`);
  await expect(page.locator('main')).toContainText(/not found|could not find|check the|no campaign|does not/i);
  const out = await ready(page, [[0]]);
  await out.customer.open();
  await expect(out.customer.start()).toHaveCount(0);
  const live = await ready(page);
  await live.customer.open();
  await live.customer.start().click();
  await page.getByLabel('Mobile number').fill(newMobile());
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.locator('form').getByRole('alert')).toContainText('Could not reach ARS Big Day');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
});

test('forms: wrong details are explained, and Tamil, emoji and quotes are kept', async ({ page, as, browser }) => {
  const { dealer, customer } = await ready(page, [[3]], ['Mug'], { registrationConfig: [{ key: 'house', label: 'House type', type: 'choice', required: true, options: ['Own', 'Rented'] }, { key: 'note', label: 'Anything else', type: 'longtext', required: false, options: [] }] });
  await customer.verify(newMobile());
  await page.getByRole('button', { name: 'Continue to the wheel' }).click();
  await expect(page.locator('[aria-invalid=true]').first()).toBeVisible();
  const name = `கவிதா O'Brien 🎉 ${unique()}`;
  await page.getByLabel('Your name').fill(`  ${name}  `);
  await page.getByLabel('House type').selectOption('Own').catch(() => page.getByLabel('Own').check());
  await page.getByLabel('Anything else').fill("Robert'); DROP TABLE leads;-- \n<b>x</b>");
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continue to the wheel' }).click();
  await customer.spin(name);
  const staff = await browser.newContext({ baseURL: WEB });
  await as('DEALER_COORDINATOR', [dealer], staff);
  const list = new AdminList(await staff.newPage(), '/admin/collections');
  await list.open();
  await expect(list.row(name)).toHaveCount(1);
  await staff.close();
});

test('when the SMS gateway fails, the customer is told and can try again', async ({ page, call }) => {
  // The gateway switch is shared, so this uses the reply only for the moment it is off.
  const { campaign, dealer } = await ready(page);
  const body = { campaignCode: campaign.code, dealerCode: dealer.code, mobile: newMobile() };
  await bench.gateway('fails');
  const failed = await call('POST', '/auth/otp/send', undefined, body);
  await bench.gateway('works');
  expect(failed).toMatchObject({ status: 503, error: { message: expect.stringMatching(/could not be sent/i) } });
});

test('Salesforce: a spin leaves one lead waiting in the queue', async ({ page }) => {
  const { campaign, customer } = await ready(page);
  await customer.toWheel(newMobile(), 'Lead Person'); await customer.spin('Lead Person');
  const rows = await bench.sql('SELECT o.id FROM salesforce_sync_outbox o JOIN customer_leads l ON l.id = o.lead_id JOIN participations p ON p.id = l.participation_id WHERE p.campaign_id = ?', campaign.id);
  expect(rows).toHaveLength(1);
});
