var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { Prisma } from '@bigday/database';
import { maskMobile, normalizeMobile } from '@bigday/validation';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
const include = {
    roles: { include: { role: true } },
    dealers: { include: { dealer: { select: { id: true, code: true, name: true } } } },
};
const view = (u) => ({
    id: u.id, name: u.name, email: u.email, mobile: maskMobile(u.mobileLast4), status: u.status,
    roles: u.roles.map(r => r.role.code), dealers: u.dealers.map(d => d.dealer), lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
});
const auditView = (u) => ({ name: u.name, email: u.email, mobile: maskMobile(u.mobileLast4), status: u.status, roles: u.roles.map(r => r.role.code), dealers: u.dealers.map(d => d.dealer.code) });
let UsersService = class UsersService {
    database;
    crypto;
    audit;
    constructor(database, crypto, audit) {
        this.database = database;
        this.crypto = crypto;
        this.audit = audit;
    }
    async list(q) {
        const mobile = normalizeMobile(q.search);
        const where = {
            ...(q.status && { status: q.status }),
            ...(q.role && { roles: { some: { role: { code: q.role } } } }),
            ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ name: { contains: q.search } }, { email: { contains: q.search } }] })),
        };
        const [rows, total] = await Promise.all([
            this.database.client.user.findMany({ where, include, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
            this.database.client.user.count({ where }),
        ]);
        return { items: rows.map(view), total, page: q.page, pageSize: q.pageSize };
    }
    async one(id) {
        return view(await this.database.client.user.findUniqueOrThrow({ where: { id }, include }));
    }
    create(input, actor, req) {
        return this.write(async (tx) => {
            const user = await tx.user.create({
                data: { name: input.name, email: input.email, status: input.status, ...this.mobile(input.mobile), ...(await this.links(tx, input)) }, include,
            });
            await this.audit.record(tx, req, { action: 'user.create', entityType: 'user', entityId: user.id, actorUserId: actor.userId, after: auditView(user) });
            return view(user);
        });
    }
    update(id, input, actor, req) {
        if (id === actor.userId && (input.status !== 'ACTIVE' || !input.roles.includes('SUPER_ADMIN')))
            throw new AppError('CONFLICT', 409, 'You cannot deactivate yourself or remove your own Super Admin role.');
        return this.write(async (tx) => {
            // One change at a time, so two Super Admins cannot remove each other.
            await tx.$queryRaw `SELECT id FROM roles WHERE code = 'SUPER_ADMIN' FOR UPDATE`;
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
            if (newNumber || user.status !== 'ACTIVE')
                await this.revoke(tx, id);
            await this.audit.record(tx, req, { action: 'user.update', entityType: 'user', entityId: id, actorUserId: actor.userId, before: auditView(before), after: auditView(user) });
            return view(user);
        });
    }
    async revokeSessions(id, actor, req) {
        return this.write(async (tx) => {
            await tx.user.findUniqueOrThrow({ where: { id }, select: { id: true } });
            const revoked = await this.revoke(tx, id);
            await this.audit.record(tx, req, { action: 'user.revoke_sessions', entityType: 'user', entityId: id, actorUserId: actor.userId, after: { revoked } });
            return { revoked };
        });
    }
    async revoke(tx, userId) {
        return (await tx.adminSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })).count;
    }
    mobile(mobile) {
        return { mobileLookupHash: this.crypto.lookupHash('mobile', mobile), mobileEncrypted: this.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) };
    }
    async links(tx, input) {
        const roles = await tx.role.findMany({ where: { code: { in: input.roles } } });
        if (roles.length !== input.roles.length)
            throw new Error('Roles are missing. Run npm run db:seed.');
        if (await tx.dealer.count({ where: { id: { in: input.dealerIds } } }) !== input.dealerIds.length)
            throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', { dealerIds: 'One of these dealers no longer exists.' });
        return { roles: { create: roles.map(r => ({ roleId: r.id })) }, dealers: { create: input.dealerIds.map(dealerId => ({ dealerId })) } };
    }
    async write(work) {
        try {
            return await retryDeadlock(() => this.database.client.$transaction(work, { timeout: 10_000 }));
        }
        catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                const field = JSON.stringify(error.meta ?? {}).includes('email') ? 'email' : 'mobile';
                throw new AppError('CONFLICT', 409, 'This user already exists.', { [field]: 'Another user already has this.' });
            }
            throw error;
        }
    }
};
UsersService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, CryptoService, AuditService])
], UsersService);
export { UsersService };
//# sourceMappingURL=users.service.js.map