var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
import { hashToken, readCookie } from '../common/web.js';
import { DatabaseService } from '../database/database.module.js';
import { RULE } from './access.js';
export const ADMIN_SESSION_MS = 12 * 3_600_000;
export const ADMIN_IDLE_MS = 2 * 3_600_000;
const SEEN_EVERY_MS = 5 * 60_000;
let AccessGuard = class AccessGuard {
    reflector;
    database;
    config;
    constructor(reflector, database, config) {
        this.reflector = reflector;
        this.database = database;
        this.config = config;
    }
    async canActivate(context) {
        const rule = this.reflector.getAllAndOverride(RULE, [context.getHandler(), context.getClass()]);
        if (!rule)
            return false;
        if (rule.who === 'anyone')
            return true;
        const req = context.switchToHttp().getRequest();
        context.switchToHttp().getResponse().setHeader('Cache-Control', 'no-store');
        if (rule.who === 'customer') {
            const token = readCookie(req, this.config, 'customer');
            const session = token && await this.database.client.customerSession.findFirst({ where: { tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: new Date() } } });
            if (!session)
                throw new AppError('UNAUTHENTICATED', 401, 'Please verify your mobile number.');
            req.customer = session;
            return true;
        }
        req.admin = await this.loadAdmin(readCookie(req, this.config, 'admin'));
        const { permissions } = req.admin;
        if (rule.anyOf && !rule.anyOf.some(p => permissions.has(p)))
            throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
        return true;
    }
    /** Read on every request, so a change to a user takes effect at once. */
    async loadAdmin(token) {
        const now = Date.now();
        const session = token && await this.database.client.adminSession.findFirst({
            where: { tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: new Date(now) }, lastSeenAt: { gt: new Date(now - ADMIN_IDLE_MS) }, user: { status: 'ACTIVE' } },
            include: { user: { include: {
                        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
                        dealers: { include: { dealer: { select: { id: true, code: true, name: true, status: true } } } },
                    } } },
        });
        if (!session || !session.user.roles.length)
            throw new AppError('UNAUTHENTICATED', 401, 'Please sign in.');
        if (now - session.lastSeenAt.getTime() > SEEN_EVERY_MS)
            await this.database.client.adminSession.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
        const { user } = session;
        const roles = user.roles.map(r => r.role.code);
        return {
            sessionId: session.id, userId: user.id, name: user.name, roles,
            permissions: new Set(user.roles.flatMap(r => r.role.permissions.map(p => p.permission.code))),
            dealers: roles.includes('SUPER_ADMIN') ? 'ALL' : user.dealers.filter(d => d.dealer.status === 'ACTIVE').map(({ dealer: { id, code, name } }) => ({ id, code, name })),
        };
    }
};
AccessGuard = __decorate([
    Injectable(),
    __param(2, Inject(CONFIG)),
    __metadata("design:paramtypes", [Reflector,
        DatabaseService, Object])
], AccessGuard);
export { AccessGuard };
//# sourceMappingURL=access.guard.js.map