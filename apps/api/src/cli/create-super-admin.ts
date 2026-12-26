// Creates a Super Admin on this computer, for the first sign-in. On the host, FIRST_ADMIN_NAME and FIRST_ADMIN_MOBILE do this.
// npm run admin:create -- --name "Full Name" --mobile 9XXXXXXXXX --email name@example.com
import { parseArgs } from 'node:util';
import { createDatabase } from '@bigday/database';
import { loadConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { createSuperAdmin } from '../users/first-admin.js';

const { values } = parseArgs({ options: { name: { type: 'string' }, mobile: { type: 'string' }, email: { type: 'string' } } });
const config = loadConfig(process.env);
const db = createDatabase(config.DATABASE_URL, 1);
try {
  await createSuperAdmin(db, new CryptoService(config), values, 'command line');
  console.log('Super Admin created. They can now sign in with this mobile number.');
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
