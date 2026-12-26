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
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { z } from 'zod';
import { ADMIN_IDLE_MS, ADMIN_SESSION_MS } from '../access/access.guard.js';
import { Admin, AnyAdmin, Public } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { clearCookie, hashToken, newToken, setCookie } from '../common/web.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { FirebaseService } from './firebase.service.js';
const verifySchema = z.object({ idToken: z.string().min(20).max(5000) });
let AdminAuthController = class AdminAuthController {
    database;
    firebase;
    crypto;
    limits;
    audit;
    config;
    constructor(database, firebase, crypto, limits, audit, config) {
        this.database = database;
        this.firebase = firebase;
        this.crypto = crypto;
        this.limits = limits;
        this.audit = audit;
        this.config = config;
    }
    async signIn({ idToken }, req, res) {
        const db = this.database.client;
        const ipHash = this.crypto.lookupHash('ip', req.ip ?? '');
        await this.limits.hit(`admin-sign-in:${ipHash}`, 30, 900);
        const { uid, mobile } = await this.firebase.verify(idToken);
        const user = await db.user.findUnique({ where: { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) }, include: { roles: true } });
        if (!user || user.status !== 'ACTIVE' || !user.roles.length) {
            await this.audit.record(db, req, { action: 'auth.sign_in_refused', entityType: 'user', ...(user && { entityId: user.id }) });
            throw new AppError('FORBIDDEN', 403, 'This number does not have admin access. Please ask a Super Admin.');
        }
        const token = newToken();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + ADMIN_SESSION_MS);
        await db.$transaction(async (tx) => {
            // The verified mobile number decides who this is; keep the Firebase ID in step with it.
            if (user.firebaseUid !== uid) {
                await tx.user.updateMany({ where: { firebaseUid: uid }, data: { firebaseUid: null } });
                await tx.user.update({ where: { id: user.id }, data: { firebaseUid: uid } });
            }
            await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
            await tx.adminSession.deleteMany({ where: { userId: user.id, OR: [{ expiresAt: { lt: now } }, { lastSeenAt: { lt: new Date(now.getTime() - ADMIN_IDLE_MS) } }] } });
            await tx.adminSession.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt, lastSeenAt: now, ipHash, userAgent: req.headers['user-agent']?.slice(0, 255) ?? null } });
            await this.audit.record(tx, req, { action: 'auth.sign_in', entityType: 'user', entityId: user.id, actorUserId: user.id });
        });
        setCookie(res, this.config, 'admin', token, expiresAt);
        return { signedIn: true };
    }
    me(admin) {
        return { id: admin.userId, name: admin.name, roles: admin.roles, permissions: [...admin.permissions], dealers: admin.dealers };
    }
    async signOut(admin, req, res) {
        await this.database.client.$transaction(async (tx) => {
            await tx.adminSession.updateMany({ where: { id: admin.sessionId }, data: { revokedAt: new Date() } });
            await this.audit.record(tx, req, { action: 'auth.sign_out', entityType: 'user', entityId: admin.userId, actorUserId: admin.userId });
        });
        clearCookie(res, this.config, 'admin');
        return { signedOut: true };
    }
};
__decorate([
    Public(),
    Post('firebase/verify'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(verifySchema))),
    __param(1, Req()),
    __param(2, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminAuthController.prototype, "signIn", null);
__decorate([
    AnyAdmin(),
    Get('me'),
    __param(0, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Object)
], AdminAuthController.prototype, "me", null);
__decorate([
    AnyAdmin(),
    Post('logout'),
    HttpCode(200),
    __param(0, Admin()),
    __param(1, Req()),
    __param(2, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminAuthController.prototype, "signOut", null);
AdminAuthController = __decorate([
    Controller('admin/auth'),
    __param(5, Inject(CONFIG)),
    __metadata("design:paramtypes", [DatabaseService,
        FirebaseService,
        CryptoService,
        RateLimitService,
        AuditService, Object])
], AdminAuthController);
export { AdminAuthController };
//# sourceMappingURL=admin-auth.controller.js.map