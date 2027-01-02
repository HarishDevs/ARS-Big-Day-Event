import { Injectable } from '@nestjs/common';
import type { AdminUser, ImportResult, Page, RoleCode } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { maskMobile, normalizeMobile, userCreateSchema, userUpdateSchema, type UserCreate, type UserImport, type UserUpdate } from '@bigday/validation';
import type { Request } from 'express';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { checked, given, lineResult, same } from '../common/import.js';
import { literal } from '../common/list.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';

const include = {
  roles: { include: { role: true } },
  dealers: { include: { dealer: { select: { id: true, code: true, name: true } } } },
} satisfies Prisma.UserInclude;
type Row = Prisma.UserGetPayload<{ include: typeof include }>;

const view = (crypto: CryptoService) => (u: Row): AdminUser => ({
  id: u.id, name: u.name, email: u.email, mobile: crypto.showMobile(u), status: u.status,
  roles: u.roles.map(r => r.role.code as RoleCode), dealers: u.dealers.map(d => d.dealer), lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
});
/** The audit log is kept for good, so numbers stay masked there. */
const auditView = (u: Row) => ({ name: u.name, email: u.email, mobile: maskMobile(u.mobileLast4), status: u.status, roles: u.roles.map(r => r.role.code), dealers: u.dealers.map(d => d.dealer.code) });

@Injectable()
export class UsersService {
  constructor(private readonly database: DatabaseService, private readonly crypto: CryptoService, private readonly audit: AuditService) {}

  async list(q: { page: number; pageSize: number; search: string; status?: 'ACTIVE' | 'INACTIVE' | undefined; role?: RoleCode | undefined }): Promise<Page<AdminUser>> {
    const mobile = normalizeMobile(q.search);
    const where: Prisma.UserWhereInput = {
      ...(q.status && { status: q.status }),
      ...(q.role && { roles: { some: { role: { code: q.role } } } }),
      ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ name: { contains: literal(q.search) } }, { email: { contains: literal(q.search) } }] })),
    };
    const [rows, total] = await Promise.all([
      this.database.client.user.findMany({ where, include, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.database.client.user.count({ where }),
    ]);
    return { items: rows.map(view(this.crypto)), total, page: q.page, pageSize: q.pageSize };
  }

  async one(id: string): Promise<AdminUser> {
    return view(this.crypto)(await this.database.client.user.findUniqueOrThrow({ where: { id }, include }));
  }

  create(input: UserCreate, actor: AdminAccess, req: Request): Promise<AdminUser> {
    return this.write(async tx => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, status: input.status, ...this.mobile(input.mobile), ...(await this.links(tx, input)) }, include,
      });
      await this.audit.record(tx, req, { action: 'user.create', entityType: 'user', entityId: user.id, actorUserId: actor.userId, after: auditView(user) });
      return view(this.crypto)(user);
    });
  }

  update(id: string, input: UserUpdate, actor: AdminAccess, req: Request): Promise<AdminUser> {
    if (id === actor.userId && (input.status !== 'ACTIVE' || !input.roles.includes('SUPER_ADMIN')))
      throw new AppError('CONFLICT', 409, 'You cannot deactivate yourself or remove your own Super Admin role.');
    return this.write(async tx => {
      // One change at a time, so two Super Admins cannot remove each other.
      await tx.$queryRaw`SELECT id FROM roles WHERE code = 'SUPER_ADMIN' FOR UPDATE`;
      const before = await tx.user.findUniqueOrThrow({ where: { id }, include });
      const mobile = input.mobile === undefined ? null : this.mobile(input.mobile);
      const newNumber = !!mobile && mobile.mobileLookupHash !== before.mobileLookupHash;
      const links = await this.links(tx, input);
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.dealerUser.deleteMany({ where: { userId: id } });
      const user = await tx.user.update({
        where: { id }, include, data: { name: input.name, email: input.email, status: input.status, ...links, ...(newNumber && { ...mobile, firebaseUid: null }) },
      });
      if (!(await tx.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPER_ADMIN' } } } } })))
        throw new AppError('CONFLICT', 409, 'At least one active Super Admin is needed.');
      // Whoever signed in with the old number or address may be someone else.
      if (newNumber) await tx.adminCode.updateMany({ where: { userId: id, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
      if (newNumber || (before.email && user.email !== before.email) || user.status !== 'ACTIVE') await this.revoke(tx, id);
      await this.audit.record(tx, req, { action: 'user.update', entityType: 'user', entityId: id, actorUserId: actor.userId, before: auditView(before), after: auditView(user) });
      return view(this.crypto)(user);
    });
  }

  /** Line by line; people are recognised by their mobile number. Super Admins are left alone: a mistake in a file must not give or take full access. */
  async import({ items, update, check }: UserImport, actor: AdminAccess, req: Request): Promise<ImportResult[]> {
    const db = this.database.client, mobiles = items.map(i => normalizeMobile(i.mobile));
    const hashes = mobiles.map(m => m && this.crypto.lookupHash('mobile', m));
    const emails = items.map(i => i.email.trim().toLowerCase());
    const codes = items.map(i => i.dealerCodes.map(c => c.trim().toUpperCase()).filter(Boolean));
    const [people, owners, dealers] = await Promise.all([
      db.user.findMany({ where: { mobileLookupHash: { in: hashes.filter(h => h !== null) } }, include }),
      db.user.findMany({ where: { email: { in: emails.filter(Boolean) } }, select: { id: true, email: true } }),
      db.dealer.findMany({ where: { code: { in: [...new Set(codes.flat())] } }, select: { id: true, code: true } }),
    ]);
    const results: ImportResult[] = [];
    for (const [i, item] of items.entries()) {
      const before = people.find(p => p.mobileLookupHash === hashes[i]);
      results.push(await lineResult(!!before, async () => {
        if (before && !update) return 'KEPT';
        const refuse = (message: string) => { throw new AppError('VALIDATION_FAILED', 422, message); };
        if (item.roles.includes('SUPER_ADMIN') || before?.roles.some(r => r.role.code === 'SUPER_ADMIN')) refuse('Super Admins are added and changed on the Users page only.');
        const unknown = codes[i]!.filter(c => !dealers.some(d => d.code === c));
        if (unknown.length) refuse(`No dealer with the code ${unknown.slice(0, 5).join(', ')}.`);
        if (emails[i] && owners.some(o => o.email?.toLowerCase() === emails[i] && o.id !== before?.id)) refuse('Email: another user already has this.');
        const dealerIds = dealers.filter(d => codes[i]!.includes(d.code)).map(d => d.id);
        const { dealerCodes: _, mobile: _number, ...cells } = item;
        if (!before) {
          const input = checked(userCreateSchema, { name: item.name, ...given(cells), roles: item.roles, mobile: item.mobile, dealerIds });
          if (!check) await this.create(input, actor, req);
          return 'NEW';
        }
        const old = { name: before.name, email: before.email, status: before.status, roles: before.roles.map(r => r.role.code).sort(), dealerIds: before.dealers.map(d => d.dealerId).sort() };
        const roles = item.roles.length ? [...item.roles].sort() : old.roles;
        // Without a dealer in the file the saved ones stay, unless the new role has none.
        const coordinates = roles.some(r => r === 'CENTRAL_COORDINATOR' || r === 'DEALER_COORDINATOR');
        const input = checked(userUpdateSchema, { ...old, ...given(cells), roles, dealerIds: dealerIds.length ? dealerIds.sort() : coordinates ? old.dealerIds : [] });
        if (same(old, input)) return 'SAME';
        if (!check) await this.update(before.id, input, actor, req);
        return 'CHANGED';
      }));
    }
    return results;
  }

  async revokeSessions(id: string, actor: AdminAccess, req: Request): Promise<{ revoked: number }> {
    return this.write(async tx => {
      await tx.user.findUniqueOrThrow({ where: { id }, select: { id: true } });
      const revoked = await this.revoke(tx, id);
      await this.audit.record(tx, req, { action: 'user.revoke_sessions', entityType: 'user', entityId: id, actorUserId: actor.userId, after: { revoked } });
      return { revoked };
    });
  }

  private async revoke(tx: Prisma.TransactionClient, userId: string): Promise<number> {
    return (await tx.adminSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })).count;
  }

  private mobile(mobile: string) {
    return { mobileLookupHash: this.crypto.lookupHash('mobile', mobile), mobileEncrypted: this.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) };
  }

  private async links(tx: Prisma.TransactionClient, input: { roles: RoleCode[]; dealerIds: string[] }) {
    const roles = await tx.role.findMany({ where: { code: { in: input.roles } } });
    if (roles.length !== input.roles.length) throw new Error('Roles are missing. Run npm run db:seed.');
    if (await tx.dealer.count({ where: { id: { in: input.dealerIds } } }) !== input.dealerIds.length)
      throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', { dealerIds: 'One of these dealers no longer exists.' });
    return { roles: { create: roles.map(r => ({ roleId: r.id })) }, dealers: { create: input.dealerIds.map(dealerId => ({ dealerId })) } };
  }

  private async write<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await retryDeadlock(() => this.database.client.$transaction(work, { timeout: 10_000 }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const field = JSON.stringify(error.meta ?? {}).includes('email') ? 'email' : 'mobile';
        throw new AppError('CONFLICT', 409, 'This user already exists.', { [field]: 'Another user already has this.' });
      }
      throw error;
    }
  }
}
