import AxeBuilder from '@axe-core/playwright';
import { bench, expect, newMobile, test, unique } from '../helpers/bench.ts';
import { sidewaysOverflow } from '../helpers/pages.ts';
import { kn } from '../../../apps/web/lib/words/kn.ts';
import { ml } from '../../../apps/web/lib/words/ml.ts';
import { ta } from '../../../apps/web/lib/words/ta.ts';
import { te } from '../../../apps/web/lib/words/te.ts';

const GIFTS = {
  ta: ['கலவை இயந்திரம்', 'குடை', 'அளவு நாடா', 'கருவிப் பெட்டி'], ml: ['മിക്സർ ഗ്രൈൻഡർ', 'കുട', 'അളവ് ടേപ്പ്', 'ടൂൾ ബോക്സ്'],
  kn: ['ಮಿಕ್ಸರ್ ಗ್ರೈಂಡರ್', 'ಛತ್ರಿ', 'ಅಳತೆ ಟೇಪ್', 'ಉಪಕರಣ ಪೆಟ್ಟಿಗೆ'], te: ['మిక్సర్ గ్రైండర్', 'గొడుగు', 'కొలత టేప్', 'పనిముట్ల పెట్టె'],
};
const TYPED = {
  ta: { name: 'ஏ.ஆர்.எஸ் பெரிய நாள்', 'question.kind': 'நீங்கள் யார்?', 'choices.kind': 'கட்டுநர்\nவீட்டு உரிமையாளர்' }, ml: { name: 'എ.ആർ.എസ് ബിഗ് ഡേ', 'question.kind': 'നിങ്ങൾ ആരാണ്?', 'choices.kind': 'നിർമ്മാതാവ്\nവീട്ടുടമ' },
  kn: { name: 'ಎ.ಆರ್.ಎಸ್ ಬಿಗ್ ಡೇ', 'question.kind': 'ನೀವು ಯಾರು?', 'choices.kind': 'ಬಿಲ್ಡರ್\nಮನೆ ಮಾಲೀಕರು' }, te: { name: 'ఏ.ఆర్.ఎస్ బిగ్ డే', 'question.kind': 'మీరు ఎవరు?', 'choices.kind': 'బిల్డర్\nఇంటి యజమాని' },
};
const BOOKS = { ta, ml, kn, te };

for (const language of ['ta', 'ml', 'kn', 'te'] as const) {
  test(`language: the whole journey in ${language} @everywhere`, async ({ page }, info) => {
    const w = BOOKS[language];
    const dealer = await bench.dealer('ARS Traders', { city: 'Chennai' });
    const campaign = await bench.campaign([dealer], [[3, 3, 3, 0]], ['Mixer grinder', 'Umbrella', 'Tape measure', 'Tool box'], {
      reservationDays: 5, registrationConfig: [{ key: 'kind', label: 'Who are you?', type: 'choice', required: true, options: ['Builder', 'Home owner'] }], translations: { [language]: TYPED[language] },
    });
    for (const [i, gift] of campaign.gifts.entries()) await bench.sql('UPDATE gift_master SET translations = ? WHERE id = ?', JSON.stringify({ [language]: { name: GIFTS[language][i] } }), gift.id);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    /** Nothing runs off the page, and no English is left except names. */
    const look = async (step: string) => {
      if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/${language}-${info.project.name}-${step}.png`, fullPage: true });
      expect(await sidewaysOverflow(page), step).toBe(0);
      if (info.project.name === 'chromium') {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        expect(violations.map(v => `${v.id}: ${v.nodes[0]!.target}`), step).toEqual([]);
        // The smallest phones: the page clips what sticks out, so look at each word and button.
        await page.setViewportSize({ width: 320, height: 640 });
        expect(await page.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, p, button, label, small, summary, li, span)')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !e.closest('[aria-hidden=true]') && (r.right > 321 || r.left < -1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline'); }).map(e => `${e.tagName} ${e.className} ${e.textContent!.slice(0, 40)}`)), `${step} at 320 px`).toEqual([]);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
      const text = (await page.locator('main').innerText()).replace(/ARS Green Steel|ARS Traders|ARS Big Day|Chennai|Priya|English|SMS|QR|BD-\w+|Test terms/gi, '');
      expect(text.match(/[A-Za-z]{3,}/g) ?? [], `${step}: English words`).toEqual([]);
    };

    await page.goto(`/c/${campaign.code}/${dealer.code}?lang=${language}`);
    await expect(page.getByRole('heading', { level: 1, name: TYPED[language].name })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    expect(page.url()).not.toContain('lang=');
    await look('1-start');
    await button(w['Start']).click();
    await button(w['Send code']).click();
    await expect(page.getByText(w['Enter a valid 10-digit mobile number.'])).toBeVisible();
    await look('2-number');
    const mobile = newMobile();
    await page.getByLabel(w['Mobile number']).fill(mobile);
    await button(w['Send code']).click();
    const box = page.getByLabel(w['6-digit code']);
    await box.waitFor();
    const code = await bench.code(mobile);
    await box.fill(code === '111111' ? '222222' : '111111');
    await button(w['Continue']).click();
    await expect(page.locator('#code-error')).toHaveText(w['That code is not correct.']);
    await look('3-code');
    await box.fill(code);
    await button(w['Continue']).click();

    await expect(page.getByRole('heading', { name: w['Your details'] })).toBeVisible();
    await button(w['Continue to the wheel']).click();
    await expect(page.getByText(w['Please accept the terms to take part.'])).toBeVisible();
    await look('4-details');
    await page.getByLabel(w['Your name']).fill('Priya');
    await page.getByLabel(TYPED[language]['question.kind']).selectOption({ label: TYPED[language]['choices.kind'].split('\n')[1]! });
    await page.getByRole('checkbox').check();
    await button(w['Continue to the wheel']).click();
    await expect(button(w['Spin now'])).toBeEnabled();
    await look('5-wheel');
    await button(w['Spin now']).click();
    await expect(page.getByRole('heading', { name: w['Congratulations, {name}!'].replace('{name}', 'Priya') })).toBeVisible({ timeout: 15_000 });
    await look('6-result');

    // What is stored is English, whatever was shown.
    const reference = (await page.locator('.reference').textContent())!;
    const [row] = await bench.sql<{ gift: string; kind: string }>('SELECT s.gift_name gift, JSON_UNQUOTE(JSON_EXTRACT(l.extra_fields, \'$.kind\')) kind FROM participations p JOIN spin_results s ON s.participation_id = p.id JOIN customer_leads l ON l.participation_id = p.id WHERE p.reference = ?', reference);
    expect(row!.kind).toBe('Home owner');
    await expect(page.locator('.prize .gift')).toHaveText(GIFTS[language][campaign.gifts.findIndex(g => g.name === row!.gift)]!);
  });
}

test('language: can be changed at any time, is kept, and falls back to English', async ({ page }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2, 2]], ['Mug', 'Cap'], { description: 'Only in English' });
  await page.goto(`/c/${campaign.code}/${dealer.code}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByLabel('Mobile number').fill('123');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
  // The message that is already on the page changes too, and what was typed stays.
  await page.getByRole('button', { name: 'తెలుగు' }).click();
  await expect(page.getByText(te['Enter a valid 10-digit mobile number.'])).toBeVisible();
  await expect(page.getByLabel(te['Mobile number'])).toHaveValue('123');
  await page.getByRole('button', { name: 'മലയാളം' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: ml['Start'], exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: campaign.name })).toBeVisible();
  await expect(page.getByText('Only in English')).toBeVisible();
  await expect(page.locator('.gifts')).toContainText('Mug');
  await page.goto(`/c/${campaign.code}/none?lang=xx`);
  await expect(page.getByText(ml['This page does not exist. Please check the QR code or address.'])).toBeVisible();
});

test('language: a phone that is set to Kannada opens the page in Kannada', async ({ browser }) => {
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2]], ['Mug']);
  const context = await browser.newContext({ locale: 'kn-IN' });
  const page = await context.newPage();
  await page.goto(`http://localhost:4000/c/${campaign.code}/${dealer.code}`);
  await expect(page.getByRole('button', { name: kn['Start'], exact: true })).toBeVisible();
  await context.close();
});

test('language: staff add translations to a campaign, a gift and the branding, and print posters', async ({ page, as }) => {
  await as('BRANDING_ADMIN');
  const dealer = await bench.dealer(), campaign = await bench.campaign([dealer], [[2]], [`Mug ${unique()}`]);
  await page.goto(`/admin/campaigns/${campaign.id}`);
  const form = page.getByRole('form', { name: 'Campaign details' });
  await form.getByRole('button', { name: 'Add a question' }).click();
  await form.getByLabel('Question', { exact: true }).fill('Trade');
  await form.getByRole('group', { name: 'Question 1' }).getByRole('combobox').selectOption('choice');
  await form.getByLabel('Choices, one per line').fill('Mason\nEngineer');
  await form.getByText('Tamil (').click();
  await form.getByLabel('Campaign name, in Tamil').fill('பெரிய நாள்');
  await form.getByLabel('Trade, in Tamil', { exact: true }).fill('தொழில்');
  await form.getByLabel('Choices of "Trade", in Tamil').fill('கொத்தனார்');
  await form.getByRole('button', { name: 'Save details' }).click();
  await expect(form.getByText('Tamil: give "Trade" exactly 2 choices')).toBeVisible();
  await form.getByLabel('Choices of "Trade", in Tamil').fill('கொத்தனார்\nபொறியாளர்');
  await form.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  await expect(form.getByLabel('Trade, in Tamil', { exact: true })).toHaveValue('தொழில்');
  const saved = async () => JSON.parse((await bench.sql<{ t: string }>('SELECT CAST(translations AS CHAR) t FROM campaigns WHERE id = ?', campaign.id))[0]!.t);
  expect(await saved()).toEqual({ ta: { name: 'பெரிய நாள்', 'question.trade': 'தொழில்', 'choices.trade': 'கொத்தனார்\nபொறியாளர்' } });
  // A question that is removed takes its translations along.
  await form.getByRole('button', { name: 'Remove question 1' }).click();
  await form.getByRole('button', { name: 'Save details' }).click();
  await expect.poll(saved).toEqual({ ta: { name: 'பெரிய நாள்' } });

  await page.goto('/admin/gifts');
  await page.getByRole('searchbox', { name: 'Search' }).fill(campaign.gifts[0]!.name);
  await page.getByRole('button', { name: `Edit ${campaign.gifts[0]!.name}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Tamil (').click();
  await dialog.getByLabel('Gift name, in Tamil').fill('குவளை');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Gift updated.')).toBeVisible();

  await page.goto('/admin/branding');
  await page.getByLabel('Edit the look of').selectOption(campaign.id);
  await page.getByLabel('Welcome message', { exact: true }).fill('Welcome');
  await page.getByText('Tamil (').click();
  await page.getByLabel('Welcome message, in Tamil').fill('வரவேற்கிறோம்');
  await page.getByRole('button', { name: 'Save branding' }).click();
  await expect(page.getByText('Branding saved.')).toBeVisible();

  await page.goto(`/admin/campaigns/${campaign.id}/qr`);
  await page.getByLabel('Language of the posters').selectOption('ta');
  const poster = page.locator('.poster');
  await expect(poster).toContainText(ta['Scan to Spin & Win']);
  await expect(poster.getByRole('heading')).toHaveText('பெரிய நாள்');
  if (process.env.QA_SHOTS) await poster.screenshot({ path: `${process.env.QA_SHOTS}/poster-ta.png` });
  if (process.env.QA_SHOTS) { await page.getByLabel('Language of the posters').selectOption('en'); await poster.screenshot({ path: `${process.env.QA_SHOTS}/poster-en.png` }); await page.getByLabel('Language of the posters').selectOption('ta'); }
  const target = await poster.getByRole('link', { name: /Open/ }).getAttribute('href');
  expect(target).toMatch(/\?lang=ta$/);
  await page.goto(target!);
  for (const text of ['பெரிய நாள்', 'வரவேற்கிறோம்', 'குவளை']) await expect(page.getByText(text).first()).toBeVisible();
});
