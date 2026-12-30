import { test as base, expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';

export { expect };
export const WEB = 'http://localhost:4000';
export type Role = 'SUPER_ADMIN' | 'CENTRAL_COORDINATOR' | 'DEALER_COORDINATOR' | 'BRANDING_ADMIN';
export interface Dealer { id: string; code: string; name: string }
export interface Campaign { id: string; code: string; name: string; gifts: { id: string; code: string; name: string }[] }

async function ask<T>(action: string, input: object = {}): Promise<T> {
  const reply = await fetch('http://127.0.0.1:4001', { method: 'POST', body: JSON.stringify({ action, ...input }) });
  const { result, error } = await reply.json() as { result: T; error?: string };
  if (error) throw new Error(`${action}: ${error}`);
  return result;
}
let n = 0;
/** Different in every test, worker and run. */
export const unique = () => `${(Date.now() % 1e8).toString(36)}${process.pid.toString(36)}${(++n).toString(36)}`.toUpperCase();
export const newMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

export const bench = {
  code: (mobile: string) => ask<string>('code', { mobile: `+91${mobile.slice(-10)}` }),
  thanks: (mobile: string) => ask<{ name: string; gift: string; campaign: string }[]>('thanks', { mobile: `+91${mobile.slice(-10)}` }),
  gateway: (state: 'works' | 'fails') => ask('gateway', { state }),
  session: (roles: Role | Role[], dealers: Dealer[] = []) => ask<string>('session', { roles, dealerIds: dealers.map(d => d.id) }),
  dealer: (name = `Dealer ${unique()}`, data = {}) => ask<Dealer>('dealer', { data: { code: `D-${unique()}`, name, ...data } }),
  campaign: (dealers: Dealer[], stock: number[][], gifts: string[], data = {}) => {
    const id = unique();
    return ask<Campaign>('campaign', { dealers, stock, gifts, data: { code: `C-${id}`, name: `Campaign ${id}`, ...data } });
  },
  sql: <T = Record<string, any>>(query: string, ...values: unknown[]) => ask<T[]>('sql', { query, values }),
};

/** Problems that a person would not see: script errors, failed or blocked requests. Every test fails if there are any. */
function watch(page: Page, problems: string[]) {
  page.on('pageerror', e => problems.push(`script error on ${page.url()}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/status of (4\d\d|503)|ERR_FAILED|ERR_INTERNET|NetworkError|access control|CORS|cancelled/i.test(m.text())) problems.push(`console on ${page.url()}: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 500 && r.status() !== 503) problems.push(`${r.status()} from ${r.request().method()} ${r.url()}`); });
}
type Fixtures = {
  problems: string[];
  /** Signs this browser in without the code step. */
  as: (roles: Role | Role[], dealers?: Dealer[], context?: BrowserContext) => Promise<string>;
  /** Calls the API directly, as a script would. */
  call: (method: string, path: string, cookie?: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; data: any; error: any; headers: Record<string, string>; text: string }>;
};
export const test = base.extend<Fixtures>({
  // Each test is a visitor with an address of its own.
  extraHTTPHeaders: async ({}, use) => use({ 'X-Forwarded-For': `103.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }),
  problems: [async ({ context }, use) => {
    const problems: string[] = [];
    context.on('page', page => watch(page, problems));
    await use(problems);
    expect(problems, 'errors behind the page').toEqual([]);
  }, { auto: true }],
  as: async ({ context }, use) => use(async (roles, dealers = [], into = context) => {
    const cookie = await bench.session(roles, dealers);
    const [name, value] = cookie.split('=') as [string, string];
    await into.addCookies([{ name, value, url: WEB, httpOnly: true, sameSite: 'Lax' }]);
    return cookie;
  }),
  call: async ({ playwright }, use) => {
    const request: APIRequestContext = await playwright.request.newContext();
    await use(async (method, path, cookie, body, headers = {}) => {
      const raw = Buffer.isBuffer(body) || typeof body === 'string';
      const reply = await request.fetch(`${WEB}/api/v1${path}`, { method, maxRedirects: 0,
        headers: { Origin: WEB, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers }, ...(body !== undefined && { data: raw ? body : JSON.stringify(body) }) });
      const text = await reply.text();
      let json: any = {}; try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: reply.status(), data: json.data, error: json.error, headers: reply.headers(), text };
    });
    await request.dispose();
  },
});
