// Every route of the API, tried by everyone. A new route has to be added to the table on purpose.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { RoleCode } from '@bigday/shared-types';
import { hashToken, newToken } from './common/web.js';
import { startTestApi, type TestApi } from './testing.js';

const S: RoleCode = 'SUPER_ADMIN', C: RoleCode = 'CENTRAL_COORDINATOR', D: RoleCode = 'DEALER_COORDINATOR', B: RoleCode = 'BRANDING_ADMIN';
const ROLES = [S, C, D, B];
type Who = 'anyone' | 'customer' | RoleCode[];
const TABLE: Record<string, Who> = {
  'GET /health': 'anyone', 'GET /health/ready': 'anyone', 'GET /files/:id': 'anyone', 'GET /play/campaigns/:campaign': 'anyone', 'GET /play/campaigns/:campaign/:dealer': 'anyone', 'GET /play/links': 'anyone',
  'POST /auth/otp/send': 'anyone', 'POST /auth/otp/verify': 'anyone', 'POST /admin/auth/firebase/verify': 'anyone',
  'GET /admin/auth/ways': 'anyone', 'POST /admin/auth/otp/send': 'anyone', 'POST /admin/auth/otp/verify': 'anyone',
  'GET /auth/session': 'customer', 'POST /auth/logout': 'customer', 'GET /play/me': 'customer', 'POST /play/register': 'customer', 'POST /play/spin': 'customer',
  'GET /admin/auth/me': ROLES, 'POST /admin/auth/logout': ROLES, 'GET /admin/dashboard': ROLES,
  'GET /admin/users': [S], 'GET /admin/users/:id': [S], 'POST /admin/users': [S], 'POST /admin/users/import': [S], 'PUT /admin/users/:id': [S], 'POST /admin/users/:id/revoke-sessions': [S],
  'GET /admin/dealers': ROLES, 'GET /admin/dealers/:id': ROLES, 'POST /admin/dealers': [S, B], 'POST /admin/dealers/import': [S, B], 'PUT /admin/dealers/:id': [S, B],
  'GET /admin/gifts': ROLES, 'POST /admin/gifts': [S, B], 'PUT /admin/gifts/:id': [S, B], 'POST /admin/files': [S, B],
  'GET /admin/campaigns': ROLES, 'GET /admin/campaigns/:id': ROLES, 'GET /admin/campaigns/:id/dealers/:dealerId/gifts': ROLES,
  'POST /admin/campaigns': [S, B], 'GET /admin/campaigns/together': [S, B], 'GET /admin/campaigns/:id/copies': [S, B], 'POST /admin/campaigns/:id/copies': [S, B], 'PUT /admin/campaigns/:id': [S, B], 'PUT /admin/campaigns/:id/status': [S, B, C], 'PUT /admin/campaigns/:id/dealers': [S, B], 'PUT /admin/campaigns/:id/dealers/:dealerId/gifts': [S, B],
  'GET /admin/branding/default': [S, B], 'PUT /admin/branding/default': [S, B], 'GET /admin/branding/campaigns/:id': [S, B], 'PUT /admin/branding/campaigns/:id': [S, B],
  'GET /admin/inventory': [S, C, D], 'GET /admin/inventory/ledger': [S, C, D], 'GET /admin/inventory/check': [S, C, D],
  'GET /admin/campaigns/:id/stock': [S, B], 'GET /admin/central/allocations': [S, B], 'POST /admin/central/allocations': [S, B],
  'GET /admin/central/overview': [S, B], 'GET /admin/stock-alerts': ROLES, 'GET /admin/central/returns': [S, B], 'POST /admin/central/returns': [S, B], 'POST /admin/central/returns/:id/reverse': [S, B], 'GET /admin/central/returns/:id/file': [S, B], 'PUT /admin/central/returns/:id/file': [S, B], 'PUT /admin/campaigns/:id/stock/closed': [S, B],
  'GET /admin/distributions': ROLES, 'POST /admin/distributions': ROLES, 'POST /admin/distributions/:id/reverse': [S, B, C], 'GET /admin/distributions/:id/file': ROLES, 'PUT /admin/distributions/:id/file': ROLES,
  'GET /admin/stock-requests': ROLES, 'POST /admin/stock-requests': [S, C, D], 'POST /admin/stock-requests/:id/withdraw': [S, C, D], 'POST /admin/stock-requests/:id/decline': [S, B],
  'POST /admin/inventory/count': [S, C, D], 'POST /admin/inventory/transfers': [S, C],
  ...Object.fromEntries(['GET /admin/central/stock', 'GET /admin/central/ledger', 'GET /admin/central/check', 'POST /admin/central/change', 'PUT /admin/central/gifts/:id', 'GET /admin/suppliers', 'POST /admin/suppliers', 'PUT /admin/suppliers/:id',
    'GET /admin/purchases', 'POST /admin/purchases', 'GET /admin/purchases/:id', 'PUT /admin/purchases/:id', 'POST /admin/purchases/:id/cancel', 'POST /admin/purchases/:id/receipts', 'POST /admin/purchases/:id/receipts/:receiptId/reverse',
    'GET /admin/purchases/:id/invoice', 'PUT /admin/purchases/:id/invoice'].map(route => [route, [S, B]])),
  'GET /admin/collections': [S, C, D], 'POST /admin/collections/:id/issue': [S, C, D], 'POST /admin/collections/:id/cancel': [S, C], 'POST /admin/collections/:id/message': [S, C, D],
  'GET /admin/reports/:kind': [S, C, D], 'POST /admin/reports/:kind/export': [S, C, D],
  'GET /admin/salesforce': [S, C], 'GET /admin/salesforce/leads': [S, C], 'PUT /admin/salesforce/settings': [S], 'POST /admin/salesforce/check': [S],
  'GET /admin/settings': [S], 'PUT /admin/settings/:section': [S], 'POST /admin/settings/test/:channel': [S], 'GET /admin/delete/:kind/:id': [S], 'POST /admin/delete/:kind/:id': [S],
  'POST /admin/salesforce/run': [S], 'POST /admin/salesforce/retry-failed': [S], 'POST /admin/salesforce/leads/:id/retry': [S],
};
let t: TestApi;
before(async () => { t = await startTestApi('bigday_access_test'); });
after(() => t?.stop());

interface Layer { route?: { path: string; methods: Record<string, boolean> } }
const routes = () => (t.app.getHttpAdapter().getInstance().router.stack as Layer[]).flatMap(({ route }) => (route ? Object.keys(route.methods).map(m => `${m.toUpperCase()} ${route.path.replace('/api/v1', '')}`) : [])).sort();

test('the table lists every route', () => assert.deepEqual(routes(), Object.keys(TABLE).sort()));

test('every route refuses everyone who is not in the table, and lets the others through', async () => {
  const dealer = await t.db.dealer.create({ data: { code: 'A', name: 'A' } });
  const campaign = await t.db.campaign.create({ data: { code: 'A', name: 'A', startsAt: new Date(0), endsAt: new Date(1), dealers: { create: [{ dealerId: dealer.id }] } } });
  const wrong: string[] = [];
  for (const [route, who] of Object.entries(TABLE)) {
    const [method, path] = route.split(' ') as [string, string];
    const url = path.replace(':kind', 'customers').replace(':section', 'texts').replace(':channel', 'sms').replaceAll(/:\w+/g, () => randomUUID());
    for (const person of ['nobody', 'customer', ...ROLES] as const) {
      let cookie: string | undefined;
      if (person === 'customer') {
        const token = newToken();
        await t.db.customerSession.create({ data: { tokenHash: hashToken(token), campaignId: campaign.id, dealerId: dealer.id, mobileLookupHash: 'x', mobileEncrypted: t.crypto.encrypt('+919000000000'), expiresAt: new Date(Date.now() + 60_000) } });
        cookie = `bigday_customer=${token}`;
      } else if (person !== 'nobody') cookie = await t.sessionFor(person, [dealer.id]);
      const { status, error } = await t.call(method, url, cookie, method === 'GET' ? undefined : {});
      const refused = (status === 401 || status === 403) && !(route === 'POST /admin/auth/firebase/verify');
      const expected = who === 'anyone' || (who === 'customer' ? person === 'customer' : (who as string[]).includes(person));
      // Someone allowed in may still be told that the record does not exist or the form is empty, but nothing may break.
      if (refused === expected || status >= 500 && !(status === 503 && error)) wrong.push(`${route} as ${person}: ${status}`);
    }
  }
  assert.deepEqual(wrong, []);
});
