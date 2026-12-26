import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';
export { seedRoles } from './roles.js';

export { databaseIsSupported, migrate } from './migrate.js';
export { reachDatabase } from './reach.js';

export function connectionOptions(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    // MySQL 8 logins without TLS need this. Only safe on the same machine, or on a host's own network when asked for.
    allowPublicKeyRetrieval: local || url.searchParams.get('allowPublicKeyRetrieval') === 'true',
    // Encrypted, but the certificate is not checked: a host's own database rarely has one that can be.
    ...(url.searchParams.get('ssl') === 'true' && { ssl: { rejectUnauthorized: false } }),
  };
}

export function createDatabase(databaseUrl: string, poolSize = 5): PrismaClient {
  // Fail quickly in an outage: the host allows few requests at once.
  const adapter = new PrismaMariaDb({ ...connectionOptions(databaseUrl), connectionLimit: poolSize, connectTimeout: 5_000, acquireTimeout: 5_000 });
  return new PrismaClient({ adapter });
}
