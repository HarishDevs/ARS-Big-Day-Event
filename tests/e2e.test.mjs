// The main scenario of the spec, in a real browser with the built website, the real API and MySQL.
// Needs Chrome or Edge, a finished build, and a free port 4000. Uses a database of its own.
import assert from 'node:assert/strict';
import { cpSync, existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startTestApi } from '../apps/api/dist/testing.js';
import { loadWebsite } from '../apps/api/dist/website.js';
import { campaign } from './setup.mjs';

const web = fileURLToPath(new URL('../apps/web/', import.meta.url));
const site = `${web}.next/standalone/apps/web/`;
const WEB = 'http://localhost:4000';
const codes = new Map(), problems = [];
let t, server, browser, a, b, main, empty, boss;

before(async () => {
  assert.ok(existsSync(`${site}server.js`), 'Run npm run build first.');
  // The same steps as a deployment: the standalone folder needs these two next to it.
  cpSync(`${web}.next/static`, `${site}.next/static`, { recursive: true });
  cpSync(`${web}public`, `${site}public`, { recursive: true });
  // One app, as on the host: the API hands the pages to the website.
  server = await loadWebsite(`${site}server.js`, 4000);
  // The host allows one port, which is the API's.
  assert.ok(!process.getActiveResourcesInfo().includes('TCPServerWrap'), 'the website opened a port of its own');
  t = await startTestApi('bigday_browser_test', { name: 'test', send: async m => { codes.set(m.mobile, m.code); return {}; } }, { TEST_API_PORT: '4000', WEB_ORIGIN: WEB }, server.pages);
  [a, b] = await Promise.all(['A', 'B'].map(c => t.db.dealer.create({ data: { code: `DEALER-${c}`, name: `Dealer ${c}` } })));
  boss = await t.sessionFor('SUPER_ADMIN');
  main = await campaign(t, boss, [a, b], [[2, 0, 3, 1, 4], [9, 9, 9, 9, 9]], ['Mug', 'Umbrella', 'Cap', 'Toolbox', 'Bottle']);
  empty = await campaign(t, boss, [a], [[0, 0]], ['Mug', 'Cap']);
  browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
});
after(async () => { await browser?.close(); await server?.close(); await t?.stop(); });

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`error: ${e.message}`));
  // Includes anything that the website's security policy blocks. A refused request (4xx) is part of some steps.
  page.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) problems.push(m.text()); });
  return page;
}
async function askForCode(page, c, dealer, mobile) {
  await page.goto(`${WEB}/c/${c.code}/${dealer.code}`);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByRole('button', { name: 'Send code' }).click();
}
async function toWheel(page, mobile, name) {
  await askForCode(page, main, a, mobile);
  await page.getByLabel('6-digit code').waitFor();
  await page.getByLabel('6-digit code').fill(codes.get(`+91${mobile}`));
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continue to the wheel' }).click();
  await page.getByRole('button', { name: 'Spin now' }).waitFor();
}
/** The parts of the wheel as drawn: name, colour and angle. */
const parts = page => page.locator('.wheel svg').first().evaluate(svg => [...svg.children].map(g => {
  const [, x1, y1, x2, y2] = g.querySelector('path').getAttribute('d').match(/L([-\d.]+) ([-\d.]+)A.* ([-\d.]+) ([-\d.]+)Z/).map(Number);
  const angle = (Math.atan2(x2, -y2) - Math.atan2(x1, -y1)) * 180 / Math.PI;
  return { name: g.querySelector('text').textContent, fill: g.querySelector('path').getAttribute('fill'), angle: (angle + 360) % 360, out: g.textContent.includes('Out of stock') };
}));

test('customer: page, code, registration, spin and result, then collection by the coordinator', async () => {
  const page = await open({ reducedMotion: 'reduce' });
  await toWheel(page, '9876500001', 'Asha');
  const wheel = await parts(page);
  assert.deepEqual(wheel.map(p => p.name), ['Mug', 'Umbrella', 'Cap', 'Toolbox', 'Bottle']);
  for (const p of wheel) assert.ok(Math.abs(p.angle - 72) < 0.1, `${p.name} has ${p.angle} degrees`);
  assert.deepEqual(wheel.filter(p => p.out).map(p => p.name), ['Umbrella']);
  assert.equal(wheel.filter(p => p.fill === wheel[1].fill).length, 1);

  await page.getByRole('button', { name: 'Spin now' }).click();
  const turned = await page.waitForFunction(() => document.querySelector('.wheel svg')?.style.transform.match(/[\d.]+/)?.[0]);
  const underPointer = Math.floor(((360 - Number(await turned.jsonValue()) % 360) % 360) / 72);
  await page.getByRole('heading', { name: 'Congratulations, Asha!' }).waitFor();
  const shown = { gift: await page.locator('.prize .gift').textContent(), reference: await page.locator('.reference').textContent() };
  const won = await t.db.spinResult.findFirstOrThrow({ include: { participation: true, inventory: true, issuance: true } });
  assert.deepEqual(shown, { gift: won.giftName, reference: won.participation.reference });
  assert.equal(wheel[underPointer].name, won.giftName, 'the wheel stops on the gift that the API chose');
  assert.notEqual(won.giftName, 'Umbrella');
  assert.equal(won.inventory.reserved, 1);
  await page.reload();
  await page.getByText(shown.reference).waitFor();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).waitFor();

  // The same number at another dealer, and again at this one.
  await askForCode(page, main, b, '9876500001');
  await page.getByText('already taken part in this campaign').waitFor();

  const staff = await open({ viewport: { width: 1280, height: 800 } });
  const [name, value] = (await t.sessionFor('DEALER_COORDINATOR', [a.id])).split('=');
  await staff.context().addCookies([{ name, value, url: WEB, httpOnly: true }]);
  await staff.goto(`${WEB}/admin/collections`);
  await staff.getByRole('row', { name: new RegExp(shown.reference) }).getByRole('button', { name: 'Give gift to Asha' }).click();
  await staff.getByRole('button', { name: 'Gift given' }).click();
  await staff.getByText(`${shown.gift} given to Asha.`).waitFor();
  const stock = await t.db.dealerGiftInventory.findUniqueOrThrow({ where: { id: won.inventoryId } });
  assert.deepEqual([stock.available, stock.reserved, stock.issued], [won.inventory.available, 0, 1], 'collection does not deduct again');
});

test('customer: the full animation also ends on the result', async () => {
  const page = await open();
  await toWheel(page, '9876500002', 'Ravi');
  await page.getByRole('button', { name: 'Spin now' }).click();
  await page.getByRole('heading', { name: 'Congratulations, Ravi!' }).waitFor({ timeout: 15_000 });
});

test('customer: with no stock the wheel is grey and there is no way to start', async () => {
  const page = await open();
  await page.goto(`${WEB}/c/${empty.code}/${a.code}`);
  await page.getByText('All gifts are currently out of stock').waitFor();
  assert.ok((await parts(page)).every(p => p.out));
  assert.equal(await page.getByRole('button', { name: 'Start', exact: true }).count(), 0);
});

test('admin: signs in with a code by SMS, and WhatsApp is not offered while it is off', async () => {
  const user = await t.db.user.findFirstOrThrow({ where: { roles: { some: { role: { code: 'SUPER_ADMIN' } } } } });
  const mobile = t.crypto.decrypt(user.mobileEncrypted);
  const page = await open();
  await page.goto(`${WEB}/admin/login`);
  await page.getByLabel('Mobile number').fill(mobile.slice(3));
  await page.getByRole('button', { name: 'Send code by SMS' }).click();
  await page.getByLabel('Verification code').waitFor();
  await page.getByLabel('Verification code').fill(codes.get(mobile));
  assert.equal(await page.getByRole('button', { name: 'Send code on WhatsApp' }).count(), 0);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
  await page.getByRole('heading', { level: 1 }).waitFor();
});

test('admin: every page opens, and signed-out visitors are sent to sign in', async () => {
  const page = await open({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${WEB}/admin/collections`);
  await page.waitForURL('**/admin/login**');
  const [name, value] = boss.split('=');
  await page.context().addCookies([{ name, value, url: WEB, httpOnly: true }]);
  await page.goto(`${WEB}/admin`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const links = await page.locator('nav a').evaluateAll(all => [...new Set(all.map(a => a.pathname))]);
  assert.ok(links.length >= 8, links.join());
  for (const link of [...links, ...['performance', 'customers', 'gifts', 'salesforce', 'users', 'audit'].map(k => `/admin/reports/${k}`), `/admin/campaigns/${main.id}`]) {
    const reply = await page.goto(WEB + link);
    assert.equal(reply.status(), 200, link);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.getByText(/Something went wrong|Could not reach/).count(), 0, link);
  }
});

test('no page reported an error or was blocked by the security policy', () => assert.deepEqual(problems, []));
