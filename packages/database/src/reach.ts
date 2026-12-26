import { createConnection, type SqlError } from 'mariadb';
import { connectionOptions } from './index.js';

const HINTS: Record<string, string> = {
  ENOTFOUND: 'The database address does not exist.',
  ECONNREFUSED: 'Nothing answers at the database address.',
  ER_ACCESS_DENIED_ERROR: 'The database refuses the user name or password.',
  ER_DBACCESS_DENIED_ERROR: 'This user may not use this database.',
  ER_BAD_DB_ERROR: 'There is no database with this name.',
};
/** What went wrong, in one line. The driver's messages name the user and address, never the password. */
export function reasonOf(error: unknown): string {
  const { code, errno, message, cause } = error as SqlError & { cause?: { code?: string; message?: string } };
  const name = cause?.code ?? code ?? '';
  const text = String(cause?.message ?? message).replace(/^\(conn:[^)]*\)\s*/, '').split('\n')[0];
  return `${HINTS[name] ? `${HINTS[name]} ` : ''}[${name || 'no code'}${errno ? ` ${errno}` : ''}] ${text}`;
}

/** Makes the database on the server if it is not there. Never changes one that exists. */
async function createMissing(options: ReturnType<typeof connectionOptions>): Promise<void> {
  const { database, ...server } = options;
  const db = await createConnection({ ...server, connectTimeout: 10_000 });
  try { await db.query(`CREATE DATABASE IF NOT EXISTS \`${database.replaceAll('`', '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`); } finally { await db.end().catch(() => {}); }
}

/**
 * Prefers an encrypted connection: GoDaddy's MySQL refuses a first sign-in without one.
 * Connects once, without a pool, because a pool hides why it cannot connect. Tries again for a while: a database may still be starting.
 * If the server has no such database yet, makes it. Returns the address to use, with ssl=true added if the server can encrypt.
 */
export async function reachDatabase(databaseUrl: string, say: (line: string) => void, { seconds = 45, pause = 3000 } = {}): Promise<string> {
  const secure = new URL(databaseUrl);
  secure.searchParams.set('ssl', 'true');
  const end = Date.now() + seconds * 1000;
  for (let said = ''; ;) {
    const reasons: string[] = [];
    for (const [way, url] of [['encrypted', secure.href], ['plain', databaseUrl]] as const) {
      const from = Date.now();
      try {
        const db = await createConnection({ ...connectionOptions(url), connectTimeout: 10_000 });
        try { await db.query('SELECT 1'); } finally { await db.end().catch(() => {}); }
        const took = Date.now() - from;
        if (said || took > 1000 || way === 'plain') say(`Database reached in ${took} ms, ${way}.`);
        return url;
      } catch (error) {
        reasons.push(`${way}: ${reasonOf(error)}`);
        if (!['ER_BAD_DB_ERROR', 'ER_DBACCESS_DENIED_ERROR'].includes((error as SqlError).code ?? '')) continue;
        try {
          await createMissing(connectionOptions(url));
          await (await createConnection({ ...connectionOptions(url), connectTimeout: 10_000 })).end();
          say(`There was no database "${connectionOptions(url).database}". Created a new, empty one.`);
          return url;
        } catch (failed) { reasons.push(`${way}, creating it: ${reasonOf(failed)}`); }
      }
    }
    const now = reasons.join('\n  ');
    const { hostname, port } = secure;
    if (now !== said) say(`Cannot reach the database at ${hostname}:${port || 3306} yet.\n  ${now}`);
    said = now;
    if (Date.now() + pause > end) throw new Error(`The database could not be reached. The last reasons:\n  ${now}`);
    await new Promise(r => setTimeout(r, pause));
  }
}
