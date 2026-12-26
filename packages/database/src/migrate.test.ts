import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDatabase, databaseIsSupported, migrate } from './index.js';
import { createTestDatabase } from './testing.js';

const real = fileURLToPath(new URL('../prisma/migrations', import.meta.url));

test('migrate: agrees with Prisma, builds the same tables, and stops when something is wrong', async () => {
  // Made by Prisma's own command.
  const url = await createTestDatabase('bigday_migrate_test');
  const { applied, pending } = await migrate(url, real, false);
  assert.ok(applied.length >= 4);
  assert.deepEqual(pending, []);

  const db = createDatabase(url, 1);
  const folder = mkdtempSync(path.join(tmpdir(), 'bigday-migrations-'));
  const add = (name: string, sql: string) => { mkdirSync(path.join(folder, name), { recursive: true }); writeFileSync(path.join(folder, name, 'migration.sql'), sql); };
  const tables = async () => (await db.$queryRaw<{ t: string; c: string }[]>`SELECT CONCAT(table_name, '.', column_name) AS t, CONCAT_WS('|', column_type, is_nullable, column_default, collation_name) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name <> '_prisma_migrations' ORDER BY 1`);
  try {
    const byPrisma = await tables();
    await db.$executeRawUnsafe('DROP DATABASE bigday_migrate_test');
    await db.$executeRawUnsafe('CREATE DATABASE bigday_migrate_test CHARACTER SET latin1');
    await db.$disconnect();
    assert.equal((await migrate(url, real, false)).pending.length, applied.length);
    await migrate(url, real, true);
    assert.deepEqual(await tables(), byPrisma);

    cpSync(real, folder, { recursive: true });
    add('29990101000000_good', 'CREATE TABLE extra (id INT);');
    assert.deepEqual((await migrate(url, folder, true)).pending.map(p => p.name), ['29990101000000_good']);
    assert.equal((await migrate(url, folder, true)).pending.length, 0);
    await assert.rejects(migrate(url, real, true), /newer than this release/);
    assert.deepEqual((await migrate(url, real, true, { allowNewer: true })).unknown, ['29990101000000_good']);
    add('29990101000000_good', 'CREATE TABLE other (id INT);');
    await assert.rejects(migrate(url, folder, true), /changed after it was applied/);
    add('29990101000000_good', 'CREATE TABLE extra (id INT);');
    add('29990102000000_bad', 'CREATE TABLE half (id INT); NOT SQL;');
    await assert.rejects(migrate(url, folder, true));
    await assert.rejects(migrate(url, folder, true), /stopped half-way/);
  } finally {
    await db.$disconnect();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('database versions that ignore CHECK rules are refused', () => {
  for (const v of ['8.0.16', '8.0.45', '8.4.3', '9.1.0', '10.2.1-MariaDB', '10.6.28-MariaDB-ubu2204', '11.4.2-MariaDB']) assert.ok(databaseIsSupported(v), v);
  for (const v of ['5.7.44-log', '8.0.15', '10.1.48-MariaDB', '5.5.68-MariaDB']) assert.ok(!databaseIsSupported(v), v);
});
