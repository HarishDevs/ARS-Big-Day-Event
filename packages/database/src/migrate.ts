// Applies migrations without the Prisma command line, which may not run on shared hosting.
// Keeps Prisma's own table, so `prisma migrate` and this can both be used on one database.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createConnection } from 'mariadb';
import { connectionOptions } from './index.js';

interface Done { migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null }
/** unknown: changes made by a newer release. */
export interface Plan { applied: string[]; pending: { name: string; sql: string; checksum: string }[]; unknown: string[] }

function compare(directory: string, rows: Done[], allowNewer: boolean): Plan {
  const unknown: string[] = [];
  const files = readdirSync(directory).filter(name => existsSync(path.join(directory, name, 'migration.sql'))).sort().map(name => {
    const sql = readFileSync(path.join(directory, name, 'migration.sql'), 'utf8');
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  });
  const done = rows.filter(r => !r.rolled_back_at);
  for (const row of done) {
    if (!row.finished_at) throw new Error(`The change "${row.migration_name}" stopped half-way. Restore the last backup before going on.`);
    const file = files.find(f => f.name === row.migration_name);
    if (!file && allowNewer) { unknown.push(row.migration_name); continue; }
    if (!file) throw new Error(`The database is newer than this release: it has "${row.migration_name}".`);
    if (file.checksum !== row.checksum) throw new Error(`"${row.migration_name}" was changed after it was applied.`);
  }
  return { applied: done.map(r => r.migration_name), pending: files.filter(f => !done.some(r => r.migration_name === f.name)), unknown };
}

/** Without apply, only reports what is waiting. afterwards runs before another copy may begin. */
export async function migrate(databaseUrl: string, directory: string, apply: boolean, { allowNewer = false, afterwards }: { allowNewer?: boolean; afterwards?: (plan: Plan) => Promise<void> } = {}): Promise<Plan> {
  const db = await createConnection({ ...connectionOptions(databaseUrl), multipleStatements: true, connectTimeout: 10_000 });
  try {
    const [lock] = await db.query("SELECT GET_LOCK('bigday_migrate', 300) AS ok") as { ok: unknown }[];
    if (Number(lock?.ok) !== 1) throw new Error('Another set-up is running.');
    const known = await db.query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '_prisma_migrations'") as unknown[];
    if (!known.length && apply)
      await db.query('CREATE TABLE `_prisma_migrations` (`id` VARCHAR(36) PRIMARY KEY NOT NULL, `checksum` VARCHAR(64) NOT NULL, `finished_at` DATETIME(3), `migration_name` VARCHAR(255) NOT NULL, `logs` TEXT, `rolled_back_at` DATETIME(3), `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `applied_steps_count` INTEGER UNSIGNED NOT NULL DEFAULT 0) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    const rows = known.length || apply ? await db.query('SELECT migration_name, checksum, finished_at, rolled_back_at FROM `_prisma_migrations` ORDER BY started_at') as Done[] : [];
    const plan = compare(directory, rows, allowNewer);
    if (apply) for (const { name, sql, checksum } of plan.pending) {
      const id = randomUUID();
      // MySQL cannot undo a change to tables, so an unfinished one stays marked as unfinished.
      await db.query('INSERT INTO `_prisma_migrations` (id, checksum, migration_name) VALUES (?, ?, ?)', [id, checksum, name]);
      await db.query(sql);
      await db.query('UPDATE `_prisma_migrations` SET finished_at = CURRENT_TIMESTAMP(3), applied_steps_count = 1 WHERE id = ?', [id]);
    }
    await afterwards?.(plan);
    return plan;
  } finally { await db.end(); }
}

/** Older versions accept CHECK rules but ignore them. */
export function databaseIsSupported(version: string): boolean {
  const [major = 0, minor = 0, patch = 0] = version.match(/\d+/g)?.map(Number) ?? [];
  const at = (a: number, b: number, c: number) => major > a || (major === a && (minor > b || (minor === b && patch >= c)));
  return /mariadb/i.test(version) ? at(10, 2, 1) : at(8, 0, 16);
}
