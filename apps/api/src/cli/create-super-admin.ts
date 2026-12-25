// Creates a Super Admin from the server, for the first sign-in.
// npm run admin:create -- --name "Full Name" --mobile 9XXXXXXXXX
import { parseArgs } from 'node:util';
import { createDatabase } from '@bigday/database';
import { userCreateSchema } from '@bigday/validation';
import { loadConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';

const { values } = parseArgs({ options: { name: { type: 'string' }, mobile: { type: 'string' } } });
const input = userCreateSchema.safeParse({ ...values, roles: ['SUPER_ADMIN'] });
if (!input.success) {
  console.error(input.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n'));
  process.exit(1);
}
const config = loadConfig(process.env);
const crypto = new CryptoService(config);
const db = createDatabase(config.DATABASE_URL, 1);
try {
  const role = await db.role.findUnique({ where: { code: 'SUPER_ADMIN' } });
  if (!role) throw new Error('Run npm run db:seed first.');
  const { name, mobile } = input.data;
  const mobileLookupHash = crypto.lookupHash('mobile', mobile);
  if (await db.user.findUnique({ where: { mobileLookupHash } })) throw new Error('A user with this mobile number already exists.');
  await db.$transaction(async tx => {
    const user = await tx.user.create({ data: { name, mobileLookupHash, mobileEncrypted: crypto.encrypt(mobile), mobileLast4: mobile.slice(-4), roles: { create: { roleId: role.id } } } });
    await tx.auditLog.create({ data: { action: 'user.create', entityType: 'user', entityId: user.id, after: { name, roles: ['SUPER_ADMIN'], source: 'command line' } } });
  });
  console.log('Super Admin created. They can now sign in with this mobile number.');
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
