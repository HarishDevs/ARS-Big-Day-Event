import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDatabase, type PrismaClient } from '@bigday/database';
import { createTestDatabase } from '@bigday/database/testing';
import { loadConfig, type AppConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import { SalesforceSync } from './salesforce/sync.service.js';
import { prepareDatabase, sendLeadsRegularly } from './start.js';

let config: AppConfig;
let db: PrismaClient;
const run = async (change: Partial<AppConfig> = {}) => { const lines: string[] = []; await prepareDatabase({ ...config, ...change }, line => lines.push(line)); return lines.join('\n'); };

before(async () => {
  const url = await createTestDatabase('bigday_start_test');
  config = { ...loadConfig({ ...process.env, NODE_ENV: 'test' }), DATABASE_URL: url };
  db = createDatabase(url, 3);
  await db.$executeRawUnsafe('DROP DATABASE bigday_start_test');
  await db.$executeRawUnsafe('CREATE DATABASE bigday_start_test CHARACTER SET latin1');
  await db.$disconnect();
  db = createDatabase(url, 3);
});
after(() => db?.$disconnect());

test('start: two copies prepare one empty database, with one Super Admin', async () => {
  const first = { FIRST_ADMIN_NAME: 'First Admin', FIRST_ADMIN_MOBILE: '9000000001' };
  const said = await Promise.all([run(first), run(first)]);
  assert.equal(said.filter(s => s.includes('Applied: ')).length, 1);
  const users = await db.user.findMany({ include: { roles: { include: { role: true } } } });
  assert.deepEqual(users.map(u => [u.name, u.mobileLast4, u.roles[0]!.role.code]), [['First Admin', '0001', 'SUPER_ADMIN']]);
  assert.equal(new CryptoService(config).decrypt(users[0]!.mobileEncrypted), '+919000000001');
  assert.equal(await db.auditLog.count({ where: { action: 'user.create' } }), 1);
  assert.ok(!said.join().includes('9000000001'));
});

test('start: later starts change nothing, and the first-admin settings cannot add another', async () => {
  const said = await run({ FIRST_ADMIN_NAME: 'Someone Else', FIRST_ADMIN_MOBILE: '9000000002' });
  assert.match(said, /up to date/);
  assert.match(said, /Remove the FIRST_ADMIN settings/);
  assert.equal(await db.user.count(), 1);
});

test('start: an email address is added once, only to that Super Admin', async () => {
  const email = async () => (await db.user.findFirstOrThrow()).email;
  await run({ FIRST_ADMIN_MOBILE: '9000000002', FIRST_ADMIN_EMAIL: 'other@example.com' });
  assert.equal(await email(), null);
  assert.match(await run({ FIRST_ADMIN_MOBILE: '9000000001', FIRST_ADMIN_EMAIL: 'first@example.com' }), /email address was added/);
  assert.equal(await email(), 'first@example.com');
  await run({ FIRST_ADMIN_MOBILE: '9000000001', FIRST_ADMIN_EMAIL: 'other@example.com' });
  assert.equal(await email(), 'first@example.com');
});

test('start: a wrong first-admin number does not stop the API', async () => {
  await db.user.updateMany({ data: { status: 'INACTIVE' } });
  assert.match(await run({ FIRST_ADMIN_NAME: 'X Y', FIRST_ADMIN_MOBILE: '12345' }), /was not created/);
  assert.match(await run(), /There is no Super Admin yet/);
  assert.equal(await db.user.count(), 1);
});

test('start: an earlier version still runs on a newer database, but not on a half-changed one', async () => {
  await db.$executeRaw`INSERT INTO _prisma_migrations (id, checksum, migration_name, finished_at) VALUES ('x', 'x', '29990101000000_later', NOW(3))`;
  assert.match(await run(), /newer version: 29990101000000_later/);
  await db.$executeRaw`UPDATE _prisma_migrations SET finished_at = NULL WHERE id = 'x'`;
  await assert.rejects(run(), /stopped half-way/);
});

test('leads are sent on a timer, one run at a time, and a failure does not end it', async t => {
  t.mock.method(console, 'error', () => {});
  let runs = 0, now = 0, most = 0;
  const sync = { run: async () => { runs++; most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 45)); now--; if (runs === 1) throw new Error('down'); } };
  const stop = sendLeadsRegularly({ get: (what: unknown) => (assert.equal(what, SalesforceSync), sync) } as never, 10);
  const keepAlive = setTimeout(() => {}, 5000);
  while (runs < 3) await new Promise(r => setTimeout(r, 10));
  stop(); clearTimeout(keepAlive);
  assert.equal(most, 1);
});

test('settings: the five database settings of the host are put together', () => {
  const { DATABASE_URL: _, ...env } = process.env;
  const host = { ...env, DB_HOST: 'db.example', DB_PORT: '3307', DB_NAME: 'shop', DB_USER: 'me', DB_PASSWORD: 'p@s/s:#%' };
  const url = new URL(loadConfig(host).DATABASE_URL);
  assert.deepEqual([url.hostname, url.port, url.pathname, url.username, decodeURIComponent(url.password)], ['db.example', '3307', '/shop', 'me', 'p@s/s:#%']);
  assert.equal(loadConfig({ ...host, DATABASE_URL: 'mysql://a:b@c/d' }).DATABASE_URL, 'mysql://a:b@c/d');
  assert.throws(() => loadConfig(env), /DATABASE_URL/);
});
