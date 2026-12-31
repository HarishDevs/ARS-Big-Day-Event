import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { loadConfig } from './config.js';
import { CryptoService } from './crypto.service.js';
import { warnIfAddressHidden } from './web.js';

const valid = {
  WEB_ORIGIN: 'https://bigday.example', DATABASE_URL: 'mysql://u:p@localhost/db',
  MOBILE_HASH_KEY: randomBytes(32).toString('base64'), MOBILE_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
};

test('valid settings load', () => assert.equal(loadConfig(valid).DATABASE_POOL_SIZE, 5));

test('bad settings stop the app, and secrets are not printed', () => {
  const bad = (change: object, pattern: RegExp) => assert.throws(() => loadConfig({ ...valid, ...change }), pattern);
  bad({ MOBILE_HASH_KEY: undefined }, /MOBILE_HASH_KEY/);
  bad({ MOBILE_ENCRYPTION_KEY: valid.MOBILE_HASH_KEY }, /must differ/);
  bad({ WEB_ORIGIN: 'https://bigday.example/path' }, /WEB_ORIGIN/);
  bad({ NODE_ENV: 'production', WEB_ORIGIN: 'http://bigday.example' }, /https/);
  bad({ BUSINESS_TIMEZONE: 'Mars/Base' }, /BUSINESS_TIMEZONE/);
  assert.throws(() => loadConfig({ ...valid, MOBILE_HASH_KEY: 'my-secret' }), (e: Error) => !e.message.includes('my-secret'));
});

test('hashing is repeatable, keyed and separated by purpose', () => {
  const a = new CryptoService(loadConfig(valid));
  const b = new CryptoService(loadConfig({ ...valid, MOBILE_HASH_KEY: randomBytes(32).toString('base64') }));
  assert.equal(a.lookupHash('mobile', '+919876543210'), a.lookupHash('mobile', '+919876543210'));
  assert.notEqual(a.lookupHash('mobile', 'x'), a.lookupHash('ip', 'x'));
  assert.notEqual(a.lookupHash('mobile', 'x'), b.lookupHash('mobile', 'x'));
  assert.match(a.lookupHash('mobile', 'x'), /^[0-9a-f]{64}$/);
});

test('encryption round-trips, differs each time and detects tampering', () => {
  const c = new CryptoService(loadConfig(valid));
  const stored = c.encrypt('+919876543210');
  assert.equal(c.decrypt(stored), '+919876543210');
  assert.notEqual(stored, c.encrypt('+919876543210'));
  assert.ok(stored.length <= 255);
  const parts = stored.split('.');
  parts[3] = (parts[3]!.startsWith('A') ? 'B' : 'A') + parts[3]!.slice(1);
  assert.throws(() => c.decrypt(parts.join('.')));
});

test('the log says once when visitors\' addresses are hidden behind a proxy', t => {
  const warn = t.mock.method(Logger.prototype, 'warn', () => {});
  let passed = 0;
  const visit = (check: ReturnType<typeof warnIfAddressHidden>, ip: string | undefined, forwarded?: string) => check({ ip, headers: { 'x-forwarded-for': forwarded } } as unknown as Request, {} as Response, () => { passed++; });
  const fine = warnIfAddressHidden();
  for (const ip of ['203.0.113.9', '::ffff:203.0.113.9', '2001:db8::1', '172.32.0.1']) visit(fine, ip);
  assert.equal(warn.mock.callCount(), 0);
  for (const ip of [undefined, '127.0.0.1', '::1', '::ffff:10.0.0.3', '172.16.0.1']) { const hidden = warnIfAddressHidden(); visit(hidden, '127.0.0.1'); visit(hidden, ip, '203.0.113.9, 10.0.0.2'); visit(hidden, ip); }
  assert.equal(warn.mock.callCount(), 5);
  assert.match(String(warn.mock.calls[0]!.arguments[0]), /passed 2 known proxies/);
  assert.equal(passed, 19);
});
