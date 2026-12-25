// For tests only: a fresh, migrated database on the local server.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './index.js';

/** The name must end in _test. An existing database of that name is replaced. Returns its URL. */
export async function createTestDatabase(name: string): Promise<string> {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^[a-z_]+_test$/.test(name)) throw new Error('Tests only run against a local test database.');
  const admin = createDatabase(url.href, 1);
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name}`);
  await admin.$executeRawUnsafe(`CREATE DATABASE ${name} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.$disconnect();
  url.pathname = `/${name}`;
  const run = spawnSync('npx prisma migrate deploy', {
    cwd: fileURLToPath(new URL('..', import.meta.url)), shell: true, encoding: 'utf8', env: { ...process.env, DATABASE_URL: url.href },
  });
  if (run.status !== 0) throw new Error(run.stdout + run.stderr);
  return url.href;
}
