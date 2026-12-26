import { bench, expect, newMobile, test, WEB, type Role } from '../helpers/bench.ts';
import type { Page } from '@playwright/test';

async function person(call: any, roles: Role[] = ['BRANDING_ADMIN'], name = 'Test Admin') {
  const mobile = newMobile();
  const { data } = await call('POST', '/admin/users', await bench.session('SUPER_ADMIN'), { name, mobile, roles });
  return { id: data.id as string, mobile, name };
}
async function askCode(page: Page, mobile: string) {
  await page.goto('/admin/login');
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByRole('button', { name: 'Send code by SMS' }).click();
  await page.getByLabel('Verification code').waitFor();
}
async function signIn(page: Page, mobile: string) {
  await askCode(page, mobile);
  await page.getByLabel('Verification code').fill(await bench.code(mobile));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(`${WEB}/admin`);
}

test('signs in with a code, stays in after a refresh, and signs out @everywhere', async ({ page, call }) => {
  const { mobile, name } = await person(call);
  await signIn(page, mobile);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto('/admin/campaigns');
  await expect(page).toHaveURL(/\/admin\/login/);
});

test('wrong input is explained and sends nothing', async ({ page }) => {
  await page.goto('/admin/login');
  let asked = 0;
  page.on('request', r => { if (r.url().includes('/otp/')) asked++; });
  for (const value of ['', '12345', '1234567890', 'abcdefghij', '+1 202 555 0100']) {
    await page.getByLabel('Mobile number').fill(value);
    await page.getByRole('button', { name: 'Send code by SMS' }).click();
    await expect(page.locator('#login-error')).toHaveText('Enter a valid 10-digit mobile number.');
  }
  expect(asked).toBe(0);
});

test('a wrong code is refused, five of them lock it, and a new number can be tried', async ({ page, call }) => {
  const { mobile } = await person(call);
  await askCode(page, mobile);
  const right = await bench.code(mobile);
  const box = page.getByLabel('Verification code');
  await box.fill('12'); await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('#login-error')).toHaveText('Enter the 6-digit code.');
  for (let i = 0; i < 5; i++) {
    await box.fill(right === '000000' ? '111111' : '000000');
    const reply = page.waitForResponse('**/otp/verify');
    await box.press('Enter');
    expect((await reply).status()).toBe(422);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  }
  await box.fill(right); await box.press('Enter');
  await expect(page.locator('#login-error')).toContainText('can no longer be used');
  await page.getByRole('button', { name: 'Change number or send a new code' }).click();
  await expect(page.getByLabel('Mobile number')).toBeVisible();
});

test('an expired code is refused', async ({ page, call }) => {
  const { id, mobile } = await person(call);
  await askCode(page, mobile);
  await page.getByLabel('Verification code').waitFor();
  await bench.sql('UPDATE admin_codes SET expires_at = ? WHERE user_id = ?', '2020-01-01 00:00:00', id);
  await page.getByLabel('Verification code').fill(await bench.code(mobile));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('#login-error')).toContainText('can no longer be used');
});

test('someone without access sees the same page, and gets no code', async ({ page }) => {
  const mobile = newMobile();
  await askCode(page, mobile);
  await expect(page.getByText('If this number has admin access')).toBeVisible();
  expect(await bench.code(mobile)).toBeNull();
});

test('every admin page sends a signed-out visitor to sign in', async ({ page }) => {
  for (const path of ['', '/collections', '/stock', '/stock/history', '/reports', '/reports/audit', '/campaigns', '/campaigns/new', '/gifts', '/dealers', '/branding', '/salesforce', '/settings', '/users']) {
    await page.goto(`/admin${path}`);
    await expect(page, path).toHaveURL(/\/admin\/login/);
  }
});

test('switching a user off ends their session at once, also in an open page', async ({ page, call }) => {
  const { id, mobile, name } = await person(call);
  await signIn(page, mobile);
  await call('PUT', `/admin/users/${id}`, await bench.session('SUPER_ADMIN'), { name, roles: ['BRANDING_ADMIN'], status: 'INACTIVE' });
  await page.goto('/admin/gifts');
  await expect(page).toHaveURL(/\/admin\/login/);
  await bench.sql('DELETE FROM rate_limit_buckets WHERE bucket_key LIKE ?', 'admin-code-wait%');
  const [before] = await bench.sql('SELECT COUNT(*) n FROM admin_codes WHERE user_id = ?', id);
  await askCode(page, mobile);
  const [after] = await bench.sql('SELECT COUNT(*) n FROM admin_codes WHERE user_id = ?', id);
  expect(after!.n, 'no new code is made').toEqual(before!.n);
});

test('when the session ends while a page is open, the next action leads to sign in', async ({ page, as }) => {
  const cookie = await as('SUPER_ADMIN');
  await page.goto('/admin/dealers');
  await expect(page.locator('.table-wrapper')).toBeVisible();
  await fetch(`${WEB}/api/v1/admin/auth/logout`, { method: 'POST', headers: { Origin: WEB, Cookie: cookie } });
  await page.getByRole('searchbox', { name: 'Search' }).fill('anything');
  await expect(page.getByRole('link', { name: 'Sign in' }).or(page.getByLabel('Mobile number'))).toBeVisible();
});

test('two browsers can be signed in, and signing out ends only one', async ({ page, browser, call }) => {
  const { mobile } = await person(call);
  await signIn(page, mobile);
  await bench.sql('DELETE FROM rate_limit_buckets WHERE bucket_key LIKE ?', 'admin-code-wait%');
  const other = await browser.newContext({ baseURL: WEB });
  const second = await other.newPage();
  await signIn(second, mobile);
  await second.getByRole('button', { name: 'Sign out' }).click();
  await expect(second).toHaveURL(/\/admin\/login/);
  await page.reload();
  await expect(page).toHaveURL(`${WEB}/admin`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await other.close();
});
