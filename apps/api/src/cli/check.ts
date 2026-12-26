// Checks a server before it is used: settings, database, folders and what is still missing. Changes nothing.
import { access, constants, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDatabase, databaseIsSupported, migrate } from '@bigday/database';
import { loadConfig } from '../common/config.js';
import { MIGRATIONS } from './setup.js';

let failed = false;
const say = (mark: 'OK  ' | 'FAIL' | 'NOTE', text: string) => { if (mark === 'FAIL') failed = true; console.log(`${mark}  ${text}`); };
async function step(name: string, work: () => Promise<string>) {
  try { say('OK  ', `${name}: ${await work()}`); } catch (error) { say('FAIL', `${name}: ${(error as Error).message.split('\n').filter(Boolean).at(-1)}`); }
}
async function writable(folder: string) {
  await mkdir(folder, { recursive: true });
  await access(folder, constants.W_OK);
  const probe = path.join(folder, `.check-${process.pid}`);
  await writeFile(probe, '');
  await rm(probe);
  return folder;
}

try {
  const config = loadConfig(process.env);
  say('OK  ', `Settings are complete. Node.js ${process.versions.node}, ${config.NODE_ENV}, website ${config.WEB_ORIGIN}`);
  if (config.NODE_ENV !== 'production') say('NOTE', 'NODE_ENV is not production. Set it on every server, staging too.');
  const db = createDatabase(config.DATABASE_URL, 1);
  try {
    await step('Database', async () => {
      const [row] = await db.$queryRaw<{ v: string }[]>`SELECT VERSION() AS v`;
      if (!databaseIsSupported(row!.v)) throw new Error(`${row!.v} is too old. MySQL 8.0.16 or MariaDB 10.2.1 is needed.`);
      return row!.v;
    });
    await step('Tables', async () => {
      const { applied, pending } = await migrate(config.DATABASE_URL, MIGRATIONS, false);
      if (pending.length) throw new Error(`${pending.length} changes are waiting. Run setup.`);
      return `${applied.length} changes applied`;
    });
    await step('Super Admin', async () => {
      const count = await db.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPER_ADMIN' } } } } });
      if (!count) throw new Error('none yet. Run admin:create.');
      return `${count}`;
    });
  } finally { await db.$disconnect(); }
  await step('Pictures folder', () => writable(config.UPLOAD_DIR));
  if (config.BACKUP_DIR) await step('Backup folder', () => writable(config.BACKUP_DIR!));
  else say('NOTE', 'BACKUP_DIR is empty, so the backup command cannot run.');
  if (!config.FIREBASE_PROJECT_ID) say('NOTE', 'Firebase is not set up: nobody can sign in to the admin site.');
  if (config.SMS_PROVIDER === 'none') say('NOTE', 'No SMS gateway: customers cannot get a code.');
  if (!config.SALESFORCE_LOGIN_URL) say('NOTE', 'Salesforce is not set up: leads wait in the queue.');
} catch (error) { say('FAIL', (error as Error).message); }
if (failed) process.exitCode = 1;
