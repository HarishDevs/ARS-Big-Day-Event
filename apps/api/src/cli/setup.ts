// Brings the database up to date: tables, then roles and permissions. Safe to run again.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDatabase, migrate, seedRoles } from '@bigday/database';
import { loadConfig } from '../common/config.js';

/** In a release the migrations are next to the code; in the project they belong to the database package. */
export const MIGRATIONS = ['../../../../migrations', '../../../../packages/database/prisma/migrations'].map(p => fileURLToPath(new URL(p, import.meta.url))).find(existsSync)!;

if (process.argv[1] === fileURLToPath(import.meta.url) || process.env.BIGDAY_COMMAND === 'setup') {
  try {
    const { DATABASE_URL } = loadConfig(process.env);
    const { pending } = await migrate(DATABASE_URL, MIGRATIONS, true);
    console.log(pending.length ? `Applied: ${pending.map(p => p.name).join(', ')}` : 'The tables are up to date.');
    const db = createDatabase(DATABASE_URL, 1);
    try { await seedRoles(db); } finally { await db.$disconnect(); }
    console.log('Roles and permissions are up to date.');
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
