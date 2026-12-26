import type { PrismaClient } from '@bigday/database';
import { userCreateSchema } from '@bigday/validation';
import type { CryptoService } from '../common/crypto.service.js';

/** Creates a Super Admin without anybody being signed in. Throws a message that can be shown. */
export async function createSuperAdmin(db: PrismaClient, crypto: CryptoService, given: { name?: string | undefined; mobile?: string | undefined }, source: string): Promise<void> {
  const input = userCreateSchema.safeParse({ ...given, roles: ['SUPER_ADMIN'] });
  if (!input.success) throw new Error(input.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('\n'));
  const role = await db.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
  const { name, mobile } = input.data;
  const mobileLookupHash = crypto.lookupHash('mobile', mobile);
  if (await db.user.findUnique({ where: { mobileLookupHash } })) throw new Error('A user with this mobile number already exists.');
  await db.$transaction(async tx => {
    const user = await tx.user.create({ data: { name, mobileLookupHash, mobileEncrypted: crypto.encrypt(mobile), mobileLast4: mobile.slice(-4), roles: { create: { roleId: role.id } } } });
    await tx.auditLog.create({ data: { action: 'user.create', entityType: 'user', entityId: user.id, after: { name, roles: ['SUPER_ADMIN'], source } } });
  });
}
