// The finished app with a database of its own, for the Playwright tests: website and API on port 4000, as on the host.
// Port 4001 is for the tests only: codes that would have gone out by SMS, signed-in people, campaigns and the database.
import { cpSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { startTestApi } from '../../../apps/api/dist/testing.js';
import { SmsRefused } from '../../../apps/api/dist/customer-auth/sms.js';
import { loadWebsite } from '../../../apps/api/dist/website.js';
import { campaign } from '../../setup.mjs';

const web = fileURLToPath(new URL('../../../apps/web/', import.meta.url));
const site = `${web}.next/standalone/apps/web/`;
if (!existsSync(`${site}server.js`)) throw new Error('Run npm run build first.');
cpSync(`${web}.next/static`, `${site}.next/static`, { recursive: true });
cpSync(`${web}public`, `${site}public`, { recursive: true });

const codes = new Map<string, string>();
const thanks = new Map<string, object[]>();
let gateway: 'works' | 'fails' = 'works';
const website = await loadWebsite(`${site}server.js`, 4000);
const sms = { name: 'test', send: async (m: { mobile: string; code: string }) => { if (gateway === 'fails') throw new Error('down'); codes.set(m.mobile, m.code); return {}; } };
/** The WhatsApp message to customers. A gift called "Refused…" is not accepted. */
const gifts = { send: async (m: { mobile: string; name: string; gift: string; campaign: string }) => {
  thanks.set(m.mobile, [...(thanks.get(m.mobile) ?? []), m]);
  if (m.gift.startsWith('Refused')) throw new SmsRefused('http 400');
  return { providerMessageId: 'wamid.1' };
} };
// One known proxy, as on the host, so that every test can be a visitor of its own.
const t = await startTestApi('bigday_qa_test', sms, { TEST_API_PORT: '4000', WEB_ORIGIN: 'http://localhost:4000', TRUST_PROXY_HOPS: '1', OTP_HOURLY_PER_IP: '10000', CEOITBOX_API_KEY: 'test-only', ADMIN_WHATSAPP: 'false' }, website.pages, gifts);
const boss = await t.sessionFor('SUPER_ADMIN');

const actions: Record<string, (input: any) => unknown> = {
  code: ({ mobile }) => codes.get(mobile) ?? null,
  thanks: ({ mobile }) => thanks.get(mobile) ?? [],
  gateway: ({ state }) => { gateway = state; },
  session: ({ roles, dealerIds = [] }) => t.sessionFor(roles, dealerIds),
  dealer: ({ data }) => t.db.dealer.create({ data }),
  campaign: ({ dealers, stock, gifts, data = {} }) => campaign(t, boss, dealers, stock, gifts, data),
  // Reading and arranging the test database. Numbers may come back as BigInt.
  sql: ({ query, values = [] }) => (/^\s*select/i.test(query) ? t.db.$queryRawUnsafe(query, ...values) : t.db.$executeRawUnsafe(query, ...values)),
};
createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', part => parts.push(part)).on('end', async () => {
    try {
      const { action, ...input } = JSON.parse(Buffer.concat(parts).toString() || '{"action":"none"}');
      const result = await actions[action]?.(input);
      res.end(JSON.stringify({ result: result ?? null }, (_, v) => (typeof v === 'bigint' ? Number(v) : v)));
    } catch (error) { res.statusCode = 500; res.end(JSON.stringify({ error: String(error) })); }
  });
}).listen(4001, '127.0.0.1', () => console.log('ready'));
