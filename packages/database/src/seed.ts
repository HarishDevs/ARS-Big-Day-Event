// Roles and permissions. Needed everywhere, including production. Safe to run again.
import { createDatabase } from './index.js';
import { seedRoles } from './roles.js';

const db = createDatabase(process.env.DATABASE_URL ?? '', 1);
try {
  await seedRoles(db);
  console.log('Roles and permissions are up to date.');
} finally {
  await db.$disconnect();
}
