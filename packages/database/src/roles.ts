import { PERMISSIONS, ROLES, type PermissionCode, type RoleCode } from '@bigday/shared-types';
import type { PrismaClient } from './index.js';

/** Creates the roles and permissions, and adds any that are missing. */
export async function seedRoles(db: PrismaClient): Promise<void> {
  await db.$transaction(async tx => {
    for (const [code, name] of Object.entries(ROLES)) await tx.role.upsert({ where: { code }, create: { code, name }, update: { name } });
    for (const code of Object.keys(PERMISSIONS)) await tx.permission.upsert({ where: { code }, create: { code }, update: {} });
    const roles = await tx.role.findMany();
    const permissions = await tx.permission.findMany();
    await tx.rolePermission.createMany({
      skipDuplicates: true,
      data: roles.flatMap(role => permissions
        .filter(p => role.code === 'SUPER_ADMIN' || (PERMISSIONS[p.code as PermissionCode] as readonly RoleCode[] | undefined)?.includes(role.code as RoleCode))
        .map(p => ({ roleId: role.id, permissionId: p.id }))),
    });
  }, { timeout: 30_000 });
}
