import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';
export { seedRoles } from './roles.js';

export function createDatabase(databaseUrl: string, poolSize = 5): PrismaClient {
  const url = new URL(databaseUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: poolSize,
    // Fail quickly in an outage: the host allows few requests at once.
    connectTimeout: 2_000,
    acquireTimeout: 5_000,
    // MySQL 8 logins without TLS need this. Only safe when the server is on the same machine.
    allowPublicKeyRetrieval: local,
  });
  return new PrismaClient({ adapter });
}
