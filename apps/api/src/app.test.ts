// Runs the real HTTP app against the local database.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Prisma } from '@bigday/database';
import { mobileSchema } from '@bigday/validation';
import { z } from 'zod';
import { Public } from './access/access.js';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { DatabaseService } from './database/database.module.js';
import { ZodPipe } from './common/zod.pipe.js';

@Public()
@Controller('probe')
class ProbeController {
  @Get('crash') crash() { throw new Error('secret detail 9876543210'); }
  @Get('duplicate') duplicate() { throw new Prisma.PrismaClientKnownRequestError('secret detail', { code: 'P2002', clientVersion: 'x' }); }
  @Post('echo') echo(@Body(new ZodPipe(z.object({ mobile: mobileSchema }))) body: { mobile: string }) { return body; }
}
@Module({ controllers: [ProbeController] })
class ProbeModule {}

interface Reply { success: boolean; data: Record<string, string>; error: { code: string; fields: Record<string, string> }; requestId: string }
const json = async (res: Response) => (await res.json()) as Reply;

const config = loadConfig({ ...process.env, NODE_ENV: 'test' });
const apps: NestExpressApplication[] = [];
let base: string;
async function start(change = {}, extra = [ProbeModule]) {
  const app = await createApp({ ...config, ...change }, extra);
  apps.push(app);
  await app.listen(0, '127.0.0.1');
  return `${await app.getUrl()}/api/v1`;
}
const post = (body: string) => fetch(`${base}/probe/echo`, { method: 'POST', body, headers: { 'Content-Type': 'application/json', Origin: config.WEB_ORIGIN } });
before(async () => { base = await start(); });
after(() => Promise.all(apps.map(a => a.close())));

test('health and database readiness', async () => {
  const live = await fetch(`${base}/health`);
  const body = await json(live);
  assert.equal(live.status, 200);
  assert.deepEqual([body.success, body.data.status], [true, 'ok']);
  assert.equal(body.requestId, live.headers.get('x-request-id'));
  assert.equal((await fetch(`${base}/health/ready`)).status, 200);
});

test('readiness fails when the database is unreachable, but the app stays up', async () => {
  const url = await start({ DATABASE_URL: 'mysql://u:p@127.0.0.1:1/none' });
  const started = performance.now();
  const ready = await fetch(`${url}/health/ready`);
  assert.ok(performance.now() - started < 4_000);
  assert.equal(ready.status, 503);
  assert.equal((await json(ready)).error.code, 'NOT_READY');
  assert.equal((await fetch(`${url}/health`)).status, 200);
});

test('when no database connection comes free, people are asked to try again', async () => {
  const url = await start({ DATABASE_POOL_SIZE: 1 });
  const { client } = apps.at(-1)!.get(DatabaseService, { strict: false });
  const hold = client.$transaction(async tx => { await tx.$queryRaw`SELECT SLEEP(7)`; }, { timeout: 15_000 });
  await new Promise(resolve => setTimeout(resolve, 300));
  // The first reads, the second starts with a transaction.
  const replies = await Promise.all([
    fetch(`${url}/admin/auth/me`, { headers: { Cookie: 'bigday_admin=none' } }),
    fetch(`${url}/auth/otp/verify`, { method: 'POST', body: JSON.stringify({ verificationId: crypto.randomUUID(), code: '123456' }), headers: { 'Content-Type': 'application/json', Origin: config.WEB_ORIGIN } }),
  ]);
  for (const reply of replies) {
    assert.equal(reply.status, 503);
    assert.equal(reply.headers.get('retry-after'), '5');
    assert.equal((await json(reply)).error.code, 'SERVICE_UNAVAILABLE');
  }
  await hold;
});

test('validation returns clean values or field messages', async () => {
  assert.equal((await json(await post('{"mobile":"098765 43210"}'))).data.mobile, '+919876543210');
  const bad = await post('{"mobile":"123"}');
  assert.equal(bad.status, 422);
  assert.ok((await json(bad)).error.fields.mobile);
});

test('broken JSON, oversized bodies and unknown paths get the standard error', async () => {
  const cases: [Response, number, string][] = [
    [await post('{'), 400, 'BAD_REQUEST'],
    [await post(JSON.stringify({ mobile: 'x'.repeat(200_000) })), 413, 'PAYLOAD_TOO_LARGE'],
    [await fetch(`${base}/nope`), 404, 'NOT_FOUND'],
    [await fetch(`${base}/probe/duplicate`), 409, 'CONFLICT'],
  ];
  for (const [res, status, code] of cases) {
    assert.equal(res.status, status);
    assert.equal((await json(res)).error.code, code);
  }
});

test('an unexpected error reveals nothing', async () => {
  const res = await fetch(`${base}/probe/crash`);
  const text = await res.text();
  assert.equal(res.status, 500);
  assert.ok(!text.includes('secret') && !text.includes('9876543210') && !text.includes(' at '));
});

test('only our own website may call the API from a browser', async () => {
  const from = async (origin: string) => (await fetch(`${base}/health`, { headers: { Origin: origin } })).headers;
  const own = await from(config.WEB_ORIGIN);
  assert.equal(own.get('access-control-allow-origin'), config.WEB_ORIGIN);
  assert.equal(own.get('access-control-allow-credentials'), 'true');
  assert.equal((await from('https://evil.example')).get('access-control-allow-origin'), null);
  assert.ok(own.get('x-content-type-options'));
  assert.equal(own.get('x-powered-by'), null);
});
