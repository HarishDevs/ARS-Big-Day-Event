// For tests only: the real API over HTTP with a database and upload folder of its own.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDatabase, seedRoles } from '@bigday/database';
import { createTestDatabase } from '@bigday/database/testing';
import type { RoleCode } from '@bigday/shared-types';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import type { SmsSender } from './customer-auth/sms.js';
import { hashToken, newToken } from './common/web.js';

export interface Reply { status: number; data: any; error: { code: string; message: string; fields?: Record<string, string> } }
export type TestApi = Awaited<ReturnType<typeof startTestApi>>;

export async function ok(work: Promise<Reply>, status = 200): Promise<any> {
  const res = await work;
  assert.equal(res.status, status, JSON.stringify(res.error));
  return res.data;
}

export async function startTestApi(database: string, sms?: SmsSender, env: NodeJS.ProcessEnv = {}) {
  const uploads = await mkdtemp(path.join(tmpdir(), 'bigday-uploads-'));
  const config = {
    ...loadConfig({ ...process.env, NODE_ENV: 'test', FIREBASE_PROJECT_ID: 'bigday-test', FIREBASE_AUTH_EMULATOR: 'false', SALESFORCE_LOGIN_URL: '', SALESFORCE_CLIENT_ID: '', SALESFORCE_CLIENT_SECRET: '', ...env }),
    DATABASE_URL: await createTestDatabase(database), UPLOAD_DIR: uploads,
  };
  const crypto = new CryptoService(config);
  const db = createDatabase(config.DATABASE_URL, 5);
  await seedRoles(db);
  const app = await createApp(config, [], { firebaseKeys: async () => { throw new Error('unused'); }, ...(sms && { sms }) });
  // The browser test needs the port that the website was built for.
  await app.listen(Number(env.TEST_API_PORT ?? 0), '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`;

  async function call(method: string, url: string, cookie?: string, body?: unknown, type = 'application/json'): Promise<Reply> {
    const res = await fetch(base + url, {
      method, headers: { Origin: config.WEB_ORIGIN, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': type }) },
      ...(body !== undefined && { body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) }),
    });
    const json = await res.json() as any;
    return { status: res.status, data: json.data, error: json.error };
  }
  let next = 8000000000;
  /** Signs in a new user directly in the database. Returns the cookie. */
  async function sessionFor(roles: RoleCode | RoleCode[], dealerIds: string[] = []): Promise<string> {
    const mobile = `+91${++next}`;
    const token = newToken();
    const found = await db.role.findMany({ where: { code: { in: [roles].flat() } } });
    await db.user.create({ data: {
      name: [roles].flat().join('+'), mobileLookupHash: crypto.lookupHash('mobile', mobile), mobileEncrypted: crypto.encrypt(mobile), mobileLast4: mobile.slice(-4),
      roles: { create: found.map(r => ({ roleId: r.id })) }, dealers: { create: dealerIds.map(dealerId => ({ dealerId })) },
      sessions: { create: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 86_400_000), lastSeenAt: new Date() } },
    } });
    return `bigday_admin=${token}`;
  }
  const stop = async () => { await app.close(); await db.$disconnect(); await rm(uploads, { recursive: true, force: true }); };
  return { app, base, config, crypto, db, call, sessionFor, stop };
}
