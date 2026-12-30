// The WhatsApp message after a gift is given: settings, sending, and where its two buttons lead.
import AxeBuilder from '@axe-core/playwright';
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { AdminList, CustomerJourney, sidewaysOverflow } from '../helpers/pages.ts';
import { ta } from '../../../apps/web/lib/words/ta.ts';

const shot = (name: string) => (process.env.QA_SHOTS ? { path: `${process.env.QA_SHOTS}/${name}.png`, fullPage: true } : {});
const GROUP = 'https://chat.whatsapp.com/AbC123xyz';

// One test, because the settings count for the whole site.
test('thank-you message: set up, sent when the gift is given, sent again after a refusal, and both buttons lead on', async ({ page, as, browser }) => {
  test.slow();
  const phone = await browser.newContext({ baseURL: 'http://localhost:4000', viewport: { width: 360, height: 740 } });
  const customer = await phone.newPage();
  await customer.goto('/join?lang=en');
  await expect(customer.getByText('This link is not ready yet. Please ask the dealer.')).toBeVisible();

  await as('SUPER_ADMIN');
  await page.goto('/admin/settings');
  const form = page.getByRole('form', { name: 'Thank-you message' });
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByLabel('Template name')).toHaveAttribute('aria-invalid', 'true');
  await form.getByLabel('Template name').fill('gift_received_v1');
  await form.getByLabel('WhatsApp group or community').fill('https://elsewhere.example/chat.whatsapp.com');
  await form.getByLabel('ARS website').fill('https://website.example/');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByLabel('WhatsApp group or community')).toHaveAttribute('aria-invalid', 'true');
  await form.getByLabel('WhatsApp group or community').fill(GROUP);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Thank-you message: saved.')).toBeVisible();
  await form.getByRole('button', { name: 'Send me a test message' }).click();
  await expect(page.getByText('A test message is on its way to your own number.')).toBeVisible();
  await form.screenshot(process.env.QA_SHOTS ? { path: `${process.env.QA_SHOTS}/thanks-settings.png` } : {});

  const list = new AdminList(page, '/admin/collections');
  for (const [gift, told] of [['Umbrella', 'Thank-you message sent'], ['Refused lamp', 'Thank-you message was not sent']] as const) {
    const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2]], [gift]);
    const mobile = newMobile(), name = `Guest ${unique()}`;
    const visit = await browser.newContext({ baseURL: 'http://localhost:4000' });
    const journey = new CustomerJourney(await visit.newPage(), campaign, dealer);
    await bench.sql('DELETE FROM rate_limit_buckets');
    await journey.toWheel(mobile, name); await journey.spin(name); await visit.close();
    await list.open(); await list.search(name);
    await list.row(name).getByRole('button', { name: /^Give/ }).click();
    await list.dialog.getByRole('button', { name: /gift|given/i }).first().click();
    await expect(list.dialog).toBeHidden();
    await expect.poll(async () => (await bench.thanks(mobile)).length).toBe(1);
    expect((await bench.thanks(mobile))[0]).toMatchObject({ name, gift, campaign: campaign.name });
    // Given gifts are not in the list that opens first.
    await list.open(); await page.getByRole('combobox', { name: 'Status' }).selectOption('ISSUED'); await list.search(name);
    await expect(list.row(name)).toContainText(told);
    const again = list.row(name).getByRole('button', { name: /^Send (thanks|again) to/ });
    if (gift === 'Umbrella') { await expect(again).toHaveCount(0); continue; }
    await page.screenshot(shot('thanks-list'));
    await again.click();
    await list.dialog.getByRole('button', { name: 'Send on WhatsApp' }).click();
    await expect(page.getByText(`The message to ${name} is on its way.`)).toBeVisible();
    await expect.poll(async () => (await bench.thanks(mobile)).length).toBe(2);
  }

  await customer.goto('/join?lang=ta');
  const open = customer.getByRole('link', { name: ta['Open in WhatsApp'] });
  await expect(open).toHaveAttribute('href', GROUP);
  expect(await sidewaysOverflow(customer)).toBe(0);
  await customer.screenshot(shot('thanks-join-ta'));
  const { violations } = await new AxeBuilder({ page: customer }).analyze();
  expect(violations.map(v => v.id)).toEqual([]);
  // No real site is opened.
  await phone.route('https://website.example/**', r => r.fulfill({ contentType: 'text/html', body: '<title>ARS website</title>' }));
  await customer.goto('/website');
  await expect(customer).toHaveURL('https://website.example/');
  await phone.close();
});
