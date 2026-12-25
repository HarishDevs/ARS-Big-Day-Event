import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { AdminProfile } from '@bigday/shared-types';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ADMIN_IDLE_MS, ADMIN_SESSION_MS } from '../access/access.guard.js';
import { Admin, AnyAdmin, Public, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { clearCookie, hashToken, newToken, setCookie } from '../common/web.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { FirebaseService } from './firebase.service.js';

const verifySchema = z.object({ idToken: z.string().min(20).max(5000) });

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly firebase: FirebaseService,
    private readonly crypto: CryptoService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public() @Post('firebase/verify') @HttpCode(200)
  async signIn(@Body(new ZodPipe(verifySchema)) { idToken }: z.output<typeof verifySchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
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
    await db.$transaction(async tx => {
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

  @AnyAdmin() @Get('me')
  me(@Admin() admin: AdminAccess): AdminProfile {
    return { id: admin.userId, name: admin.name, roles: admin.roles, permissions: [...admin.permissions], dealers: admin.dealers };
  }

  @AnyAdmin() @Post('logout') @HttpCode(200)
  async signOut(@Admin() admin: AdminAccess, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.database.client.$transaction(async tx => {
      await tx.adminSession.updateMany({ where: { id: admin.sessionId }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, req, { action: 'auth.sign_out', entityType: 'user', entityId: admin.userId, actorUserId: admin.userId });
    });
    clearCookie(res, this.config, 'admin');
    return { signedOut: true };
  }
}
