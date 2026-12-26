import { bench, expect, type Campaign, type Dealer } from './bench.ts';
import type { Locator, Page } from '@playwright/test';

/** What a customer does at a dealer's campaign page. */
export class CustomerJourney {
  constructor(readonly page: Page, readonly campaign: Pick<Campaign, 'code'>, readonly dealer: Pick<Dealer, 'code'>) {}
  readonly start = () => this.page.getByRole('button', { name: 'Start', exact: true });
  readonly spinButton = () => this.page.getByRole('button', { name: 'Spin now' });
  open() { return this.page.goto(`/c/${this.campaign.code}/${this.dealer.code}`); }
  async askForCode(mobile: string) {
    await this.open();
    await this.start().click();
    await this.page.getByLabel('Mobile number').fill(mobile);
    await this.page.getByRole('button', { name: 'Send code' }).click();
  }
  async enterCode(code: string) {
    await this.page.getByLabel('6-digit code').fill(code);
    await this.page.getByRole('button', { name: 'Continue' }).click();
  }
  async verify(mobile: string) {
    await this.askForCode(mobile);
    await this.page.getByLabel('6-digit code').waitFor();
    await this.enterCode(await bench.code(mobile));
    await this.page.getByRole('heading', { name: 'Your details' }).waitFor();
  }
  async register(name: string) {
    await this.page.getByLabel('Your name').fill(name);
    await this.page.getByRole('checkbox').check();
    await this.page.getByRole('button', { name: 'Continue to the wheel' }).click();
  }
  async toWheel(mobile: string, name: string) {
    await this.verify(mobile);
    await this.register(name);
    await expect(this.spinButton()).toBeEnabled();
  }
  async spin(name: string) {
    await this.spinButton().click();
    await expect(this.page.getByRole('heading', { name: `Congratulations, ${name}!` })).toBeVisible({ timeout: 15_000 });
    return { gift: (await this.page.locator('.prize .gift').textContent())!, reference: (await this.page.locator('.reference').textContent())! };
  }
}

/** An admin page with a list, its search box and its form. */
export class AdminList {
  readonly dialog: Locator;
  readonly rows: Locator;
  constructor(readonly page: Page, readonly path: string) {
    this.dialog = page.getByRole('dialog');
    this.rows = page.locator('tbody tr');
  }
  async open() {
    await this.page.goto(this.path);
    await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(this.page.locator('.table-wrapper[aria-busy=false]')).toBeVisible();
  }
  async search(text: string) {
    const reply = this.page.waitForResponse(r => r.url().includes('/api/v1/admin/') && new URL(r.url()).searchParams.get('search') === (text.trim() ? text : null));
    await this.page.getByRole('searchbox', { name: 'Search' }).fill(text);
    if (text) await reply; else reply.catch(() => {});
    await expect(this.page.locator('.table-wrapper[aria-busy=false]')).toBeVisible();
  }
  row(text: string | RegExp) { return this.rows.filter({ hasText: text }); }
  async save(button = 'Save') { await this.dialog.getByRole('button', { name: button, exact: true }).click(); }
}

export const sidewaysOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
