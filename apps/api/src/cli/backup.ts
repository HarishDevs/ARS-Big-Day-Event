// Backs up the database and pictures, and restores them.
//   backup                                   run daily by cron; keeps the newest 14
//   restore --database <file> [--pictures <file>]   only into an empty database
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { createGunzip, createGzip } from 'node:zlib';
import { createDatabase } from '@bigday/database';
import { loadConfig } from '../common/config.js';

const KEEP = 14;
const NAME = /^bigday-[\dTZ-]+-(database\.sql|pictures\.tar)\.gz$/;

/** Starts the first of these programs that exists. MariaDB servers may have either name. */
async function start(programs: string[], args: string[]) {
  for (const program of programs) {
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    if (!await new Promise<boolean>((resolve, reject) => { child.once('spawn', () => resolve(true)); child.once('error', (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? resolve(false) : reject(e))); })) continue;
    let problem = '';
    child.stderr.on('data', (d: Buffer) => { problem = (problem + d.toString()).slice(-600); });
    const ended = new Promise<void>((resolve, reject) => child.once('close', code => (code ? reject(new Error(`${program} failed: ${problem.trim()}`)) : resolve())));
    ended.catch(() => {});
    return { child, ended };
  }
  throw new Error(`${programs.join(' and ')} are not available on this server. Use the Backup page of cPanel.`);
}

/** The password goes in a private file: on a command line other accounts on the server could see it. */
async function withLogin<T>(databaseUrl: string, work: (option: string, database: string) => Promise<T>): Promise<T> {
  const url = new URL(databaseUrl);
  const folder = await mkdtemp(path.join(tmpdir(), 'bigday-'));
  const quote = (text: string) => `"${decodeURIComponent(text).replace(/[\\"]/g, '\\$&')}"`;
  try {
    const file = path.join(folder, 'login.cnf');
    await writeFile(file, `[client]\nhost=${url.hostname}\nport=${url.port || 3306}\nuser=${quote(url.username)}\npassword=${quote(url.password)}\n`, { mode: 0o600 });
    return await work(`--defaults-extra-file=${file}`, decodeURIComponent(url.pathname.slice(1)));
  } finally { await rm(folder, { recursive: true, force: true }); }
}

async function backup(config: ReturnType<typeof loadConfig>) {
  const folder = config.BACKUP_DIR;
  if (!folder) throw new Error('Set BACKUP_DIR first.');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const target = (what: string) => path.join(folder, `bigday-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}Z-${what}.gz`);
  const files = [target('database.sql'), target('pictures.tar')] as const;
  try {
    await withLogin(config.DATABASE_URL, async (login, database) => {
      const { child, ended } = await start(['mysqldump', 'mariadb-dump'], [login, '--single-transaction', '--quick', '--no-tablespaces', '--default-character-set=utf8mb4', '--hex-blob', database]);
      let end = '';
      const watch = new Transform({ transform(chunk: Buffer, _, next) { end = (end + chunk.toString('latin1')).slice(-300); next(null, chunk); } });
      await pipeline(child.stdout, watch, createGzip(), createWriteStream(`${files[0]}.part`, { mode: 0o600 }));
      await ended;
      if (!end.includes('-- Dump completed')) throw new Error('The database copy is not complete.');
    });
    await mkdir(config.UPLOAD_DIR, { recursive: true });
    const { child, ended } = await start(['tar'], ['-C', config.UPLOAD_DIR, '-czf', '-', '.']);
    await pipeline(child.stdout, createWriteStream(`${files[1]}.part`, { mode: 0o600 }));
    await ended;
    for (const file of files) await rename(`${file}.part`, file);
  } catch (error) {
    for (const file of files) await rm(`${file}.part`, { force: true });
    throw error;
  }
  const all = (await readdir(folder)).filter(name => NAME.test(name)).sort().reverse();
  for (const kind of ['database.sql.gz', 'pictures.tar.gz']) for (const old of all.filter(name => name.endsWith(kind)).slice(KEEP)) await rm(path.join(folder, old));
  console.log(`Saved ${files.map(f => path.basename(f)).join(' and ')} in ${folder}. Copy them to another place too.`);
}

async function restore(config: ReturnType<typeof loadConfig>, file: string, pictures?: string) {
  const db = createDatabase(config.DATABASE_URL, 1);
  try {
    const [row] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()`;
    if (Number(row!.n)) throw new Error('This database is not empty. Make a new, empty one, put it in DATABASE_URL and try again.');
  } finally { await db.$disconnect(); }
  await withLogin(config.DATABASE_URL, async (login, database) => {
    const { child, ended } = await start(['mysql', 'mariadb'], [login, '--default-character-set=utf8mb4', database]);
    child.stdout.resume();
    // If the program stops early, its own message says more than "broken pipe".
    await pipeline(createReadStream(file), createGunzip(), child.stdin).catch(async (error: unknown) => { await ended; throw error; });
    await ended;
  });
  if (pictures) {
    await mkdir(config.UPLOAD_DIR, { recursive: true });
    const { child, ended } = await start(['tar'], ['-C', config.UPLOAD_DIR, '-xzf', '-']);
    child.stdout.resume();
    await pipeline(createReadStream(pictures), child.stdin);
    await ended;
  }
  console.log('Restored. Now run setup and check.');
}

try {
  const config = loadConfig(process.env);
  if (process.env.BIGDAY_COMMAND === 'restore') {
    const { values } = parseArgs({ options: { database: { type: 'string' }, pictures: { type: 'string' } } });
    if (!values.database) throw new Error('Name the file: restore --database <file> [--pictures <file>]');
    await restore(config, values.database, values.pictures);
  } else await backup(config);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
