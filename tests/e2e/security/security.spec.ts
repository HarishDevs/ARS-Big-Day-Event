import { bench, expect, newMobile, test, unique, WEB } from '../helpers/bench.ts';
import { CustomerJourney } from '../helpers/pages.ts';

const NASTY = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';

test('XSS: names typed by customers and staff are shown as text everywhere', async ({ page, browser, as }) => {
  const dealer = await bench.dealer(`Dealer ${unique()} ${NASTY}`);
  const campaign = await bench.campaign([dealer], [[3, 3]], [`Mug ${NASTY}`.slice(0, 118), 'Cap'], { name: `Big ${unique()} ${NASTY}`, termsAndConditions: NASTY, description: NASTY });
  const name = `Eve ${unique()} ${NASTY}`.slice(0, 119).trim();
  const customer = new CustomerJourney(page, campaign, dealer);
  await customer.toWheel(newMobile(), name);
  await customer.spin(name);
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined();
  const staff = await browser.newContext({ baseURL: WEB });
  await as('SUPER_ADMIN', [], staff);
  const admin = await staff.newPage();
  for (const path of ['/admin/collections', '/admin/stock', '/admin/campaigns', '/admin/dealers', '/admin/gifts', '/admin/reports/customers', '/admin/reports/audit', '/admin/salesforce', '/admin/settings', `/admin/campaigns/${campaign.id}`, `/admin/campaigns/${campaign.id}/qr`, '/admin/branding', '/admin']) {
    await admin.goto(path);
    await expect(admin.getByRole('heading', { level: 1 })).toBeVisible();
    await admin.waitForLoadState('networkidle');
    expect(await admin.evaluate(() => (window as any).hacked), path).toBeUndefined();
  }
  await staff.close();
});

test('CSRF: a change that does not come from our own website is refused', async ({ call }) => {
  const boss = await bench.session('SUPER_ADMIN');
  for (const origin of ['https://evil.example', 'null', 'http://localhost:4000.evil.example', 'http://localhost:4001', ''])
    expect((await call('POST', '/admin/dealers', boss, { code: `F-${unique()}`, name: 'Forged' }, { Origin: origin })).status, origin || 'no origin').toBe(403);
});

test('headers: pages and replies carry the protections, and other sites are not allowed in', async ({ call, page }) => {
  const reply = await page.goto('/admin/login');
  const h = reply!.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['content-security-policy']).toContain("object-src 'none'");
  expect(h).toMatchObject({ 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' });
  expect(h['strict-transport-security']).toBeTruthy();
  expect(h['x-powered-by']).toBeUndefined();
  const api = await call('GET', '/admin/auth/me', await bench.session('SUPER_ADMIN'), undefined, { Origin: 'https://evil.example' });
  expect(api.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  expect(api.headers['access-control-allow-origin']).not.toBe('*');
  expect(api.headers['cache-control']).toContain('no-store');
  expect(api.headers['x-powered-by']).toBeUndefined();
});

test('session cookies cannot be read by scripts or sent from other sites', async ({ page }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[3]], ['Mug']);
  await new CustomerJourney(page, campaign, dealer).verify(newMobile());
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ name: 'bigday_customer', httpOnly: true, sameSite: 'Lax', path: '/' });
  expect(cookie!.expires - Date.now() / 1000).toBeLessThan(31 * 60);
  expect(await page.evaluate(() => document.cookie)).toBe('');
});

test('replies to customers hold no stock numbers, IDs or other customers', async ({ page, call }) => {
  const dealer = await bench.dealer();
  const campaign = await bench.campaign([dealer], [[7, 0]], ['Mug', 'Cap']);
  const { text, data } = await call('GET', `/play/campaigns/${campaign.code}/${dealer.code}`);
  // The privacy text itself speaks of the mobile number. Everything else is checked.
  expect(Object.keys(data.texts).sort()).toEqual(['consent', 'privacy', 'translations']);
  expect(JSON.stringify({ ...data, texts: null })).not.toMatch(/inventoryId|available|weight|quantity|winningStrategy|mobile/i);
  expect(text).not.toContain(campaign.id);
  expect(Object.keys(data.wheel[0]).sort()).toEqual(['image', 'inStock', 'name', 'names']);
  const mobile = newMobile();
  const customer = new CustomerJourney(page, campaign, dealer);
  await customer.toWheel(mobile, 'Private Person');
  const reply = page.waitForResponse('**/play/spin');
  await customer.spinButton().click();
  expect(await (await reply).text()).not.toContain(mobile);
});

test('a spin cannot be steered: gift, dealer and customer in the request are ignored', async ({ page, call }) => {
  const [a, b] = [await bench.dealer(), await bench.dealer()];
  const campaign = await bench.campaign([a, b], [[5, 0], [5, 5]], ['Mug', 'Car']);
  await new CustomerJourney(page, campaign, a).toWheel(newMobile(), 'Cheater');
  const [cookie] = await page.context().cookies();
  const { data } = await call('POST', '/play/spin', `${cookie!.name}=${cookie!.value}`, { giftId: campaign.gifts[1]!.id, dealerId: b.id, winner: 1 });
  expect(data.result).toMatchObject({ gift: 'Mug', dealer: a.name });
});

test('uploads: only real pictures of a sensible size are kept', async ({ call }) => {
  const brand = await bench.session('BRANDING_ADMIN');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const send = (body: Buffer, type: string, cookie?: string) => call('POST', '/admin/files', cookie, body, { 'Content-Type': type });
  expect((await send(png, 'image/png')).status, 'signed out').toBe(401);
  expect((await send(png, 'image/png', await bench.session('DEALER_COORDINATOR', [await bench.dealer()]))).status, 'wrong role').toBe(403);
  for (const [what, body, type] of [['one pixel', png, 'image/png'], ['a web page', Buffer.from('<html><script>alert(1)</script>'), 'image/png'], ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'image/svg+xml'], ['nothing', Buffer.alloc(0), 'image/png'], ['a cut-off picture', png.subarray(0, 20), 'image/png'], ['a program', Buffer.from('MZ' + 'x'.repeat(200)), 'image/jpeg'], ['too large', Buffer.concat([png, Buffer.alloc(1_200_000)]), 'image/png']] as const) {
    const { status } = await send(body, type, brand);
    expect([400, 413, 422], `${what}: ${status}`).toContain(status);
  }
});

test('sign-in: the reply does not tell whether a number is an admin\'s', async ({ call }) => {
  const mobile = newMobile();
  await call('POST', '/admin/users', await bench.session('SUPER_ADMIN'), { name: 'Known Admin', mobile, roles: ['BRANDING_ADMIN'] });
  const [known, unknown] = [await call('POST', '/admin/auth/otp/send', undefined, { mobile, by: 'sms' }), await call('POST', '/admin/auth/otp/send', undefined, { mobile: newMobile(), by: 'sms' })];
  expect([known.status, unknown.status]).toEqual([200, 200]);
  expect(Object.keys(unknown.data)).toEqual(Object.keys(known.data));
});

test('no page can send a visitor to another website', async ({ page }) => {
  for (const path of ['/admin/login?next=https://evil.example', '/admin/login?returnUrl=//evil.example', '//evil.example', '/%2F%2Fevil.example', '/\\evil.example']) {
    await page.goto(WEB + path).catch(() => {});
    expect(new URL(page.url()).origin, path).toBe(WEB);
  }
});
