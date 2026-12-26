import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Prisma } from '@bigday/database';
import type { AdminProfile, AdminSignInWays } from '@bigday/shared-types';
import { adminOtpSendSchema, otpVerifySchema } from '@bigday/validation';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Admin, AnyAdmin, Public, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService, retryDeadlock } from '../common/rate-limit.service.js';
import { clearCookie, hashToken, newToken, setCookie } from '../common/web.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { AdminCodeService } from './admin-code.service.js';
import { FirebaseService } from './firebase.service.js';

const verifySchema = z.object({ idToken: z.string().min(20).max(5000) });
type Found = Prisma.UserGetPayload<{ include: { roles: true } }>;
const mayEnter = (user: Found | null): user is Found => user?.status === 'ACTIVE' && user.roles.length > 0;

@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly firebase: FirebaseService,
    private readonly codes: AdminCodeService,
    private readonly crypto: CryptoService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public() @Post('firebase/verify') @HttpCode(200)
  async firebaseSignIn(@Body(new ZodPipe(verifySchema)) { idToken }: z.output<typeof verifySchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.limit(req);
    const proven = await this.firebase.verify(idToken);
    const on = await this.firebaseWays();
    if (!('mobile' in proven ? on.phone : on.google)) throw new AppError('SERVICE_UNAVAILABLE', 503, 'This way of signing in is switched off.');
    if ('mobile' in proven) return this.open(await this.find({ mobileLookupHash: this.crypto.lookupHash('mobile', proven.mobile) }), 'firebase', req, res, proven.uid);
    // MySQL treats letters with and without accents as equal, so compare the address again.
    const user = await this.find({ email: proven.email });
    return this.open(user?.email?.toLowerCase() === proven.email ? user : null, 'google', req, res);
  }

  @Public() @Get('ways')
  async ways(): Promise<AdminSignInWays> {
    const { FIREBASE_PROJECT_ID: projectId, FIREBASE_WEB_API_KEY: apiKey, FIREBASE_AUTH_DOMAIN: authDomain } = await this.settings.current();
    return { ...await this.codes.ways(), ...await this.firebaseWays(), firebase: projectId && apiKey && authDomain ? { projectId, apiKey, authDomain } : null };
  }

  @Public() @Post('otp/send') @HttpCode(200)
  async sendCode(@Body(new ZodPipe(adminOtpSendSchema)) { mobile, by }: z.output<typeof adminOtpSendSchema>, @Req() req: Request) {
    await this.limit(req);
    const user = await this.find({ mobileLookupHash: this.crypto.lookupHash('mobile', mobile) });
    const allowed = mayEnter(user);
    const reply = await this.codes.send(by, mobile, allowed ? user.id : null);
    if (!allowed) await this.refused(req, user);
    return reply;
  }

  @Public() @Post('otp/verify') @HttpCode(200)
  async codeSignIn(@Body(new ZodPipe(otpVerifySchema)) { verificationId, code }: z.output<typeof otpVerifySchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.limit(req);
    const { userId, provider } = await this.codes.verify(verificationId, code);
    return this.open(await this.find({ id: userId }), provider, req, res);
  }

  private async firebaseWays(): Promise<{ google: boolean; phone: boolean }> {
    const c = await this.settings.current();
    return { google: !!c.FIREBASE_PROJECT_ID && c.ADMIN_GOOGLE, phone: !!c.FIREBASE_PROJECT_ID && c.ADMIN_FIREBASE_PHONE };
  }
  private async limit(req: Request) {
    return this.limits.hit(`admin-sign-in:${this.crypto.lookupHash('ip', req.ip ?? '')}`, (await this.settings.current()).ADMIN_SIGN_INS_PER_15_MINUTES, 900);
  }
  private find(where: { id: string } | { mobileLookupHash: string } | { email: string }): Promise<Found | null> {
    return this.database.client.user.findUnique({ where, include: { roles: true } });
  }
  private refused(req: Request, user: Found | null) {
    return this.audit.record(this.database.client, req, { action: 'auth.sign_in_refused', entityType: 'user', ...(user && { entityId: user.id }) });
  }

  /** Starts the session of someone who has just proven a number or address. uid: only when Firebase proved the number. */
  private async open(user: Found | null, by: string, req: Request, res: Response, uid?: string) {
    if (!mayEnter(user)) {
      await this.refused(req, user);
      throw new AppError('FORBIDDEN', 403, 'This number or account does not have admin access. Please ask a Super Admin.');
    }
    const token = newToken();
    const now = new Date();
    const { ADMIN_SESSION_HOURS, ADMIN_IDLE_MINUTES } = await this.settings.current();
    const expiresAt = new Date(now.getTime() + ADMIN_SESSION_HOURS * 3_600_000);
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      // The verified mobile number decides who this is; keep the Firebase ID in step with it.
      if (uid && user.firebaseUid !== uid) {
        await tx.user.updateMany({ where: { firebaseUid: uid }, data: { firebaseUid: null } });
        await tx.user.update({ where: { id: user.id }, data: { firebaseUid: uid } });
      }
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
      await tx.adminSession.deleteMany({ where: { userId: user.id, OR: [{ expiresAt: { lt: now } }, { lastSeenAt: { lt: new Date(now.getTime() - ADMIN_IDLE_MINUTES * 60_000) } }] } });
      await tx.adminSession.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt, lastSeenAt: now, ipHash: this.crypto.lookupHash('ip', req.ip ?? ''), userAgent: req.headers['user-agent']?.slice(0, 255) ?? null } });
      await this.audit.record(tx, req, { action: 'auth.sign_in', entityType: 'user', entityId: user.id, actorUserId: user.id, after: { by } });
    }));
    setCookie(res, this.config, 'admin', token, expiresAt);
    return { signedIn: true };
  }

  @AnyAdmin() @Get('me')
  me(@Admin() admin: AdminAccess): AdminProfile {
    return { id: admin.userId, name: admin.name, roles: admin.roles, permissions: [...admin.permissions], dealers: admin.dealers };
  }

  @AnyAdmin() @Post('logout') @HttpCode(200)
  async signOut(@Admin() admin: AdminAccess, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      await tx.adminSession.updateMany({ where: { id: admin.sessionId }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, req, { action: 'auth.sign_out', entityType: 'user', entityId: admin.userId, actorUserId: admin.userId });
    }));
    clearCookie(res, this.config, 'admin');
    return { signedOut: true };
  }
}
