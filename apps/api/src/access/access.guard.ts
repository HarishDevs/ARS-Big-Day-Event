import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode, RoleCode } from '@bigday/shared-types';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { hashToken, readCookie } from '../common/web.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { RULE, type AdminAccess, type RequestWithAccess, type Rule } from './access.js';

const SEEN_EVERY_MS = 5 * 60_000;

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
    private readonly settings: SettingsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<Rule | undefined>(RULE, [context.getHandler(), context.getClass()]);
    if (!rule) return false;
    if (rule.who === 'anyone') return true;
    const req = context.switchToHttp().getRequest<RequestWithAccess>();
    context.switchToHttp().getResponse().setHeader('Cache-Control', 'no-store');
    if (rule.who === 'customer') {
      const token = readCookie(req, this.config, 'customer');
      const session = token && await this.database.client.customerSession.findFirst({ where: { tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: new Date() } } });
      if (!session) throw new AppError('UNAUTHENTICATED', 401, 'Please verify your mobile number.');
      req.customer = session;
      return true;
    }
    req.admin = await this.loadAdmin(readCookie(req, this.config, 'admin'));
    const { permissions } = req.admin;
    if (rule.anyOf && !rule.anyOf.some(p => permissions.has(p))) throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
    return true;
  }

  /** Read on every request, so a change to a user takes effect at once. */
  private async loadAdmin(token: string | undefined): Promise<AdminAccess> {
    const now = Date.now();
    const { ADMIN_IDLE_MINUTES } = await this.settings.current();
    const session = token && await this.database.client.adminSession.findFirst({
      where: { tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: new Date(now) }, lastSeenAt: { gt: new Date(now - ADMIN_IDLE_MINUTES * 60_000) }, user: { status: 'ACTIVE' } },
      include: { user: { include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        dealers: { include: { dealer: { select: { id: true, code: true, name: true, status: true } } } },
      } } },
    });
    if (!session || !session.user.roles.length) throw new AppError('UNAUTHENTICATED', 401, 'Please sign in.');
    if (now - session.lastSeenAt!.getTime() > SEEN_EVERY_MS)
      await this.database.client.adminSession.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
    const { user } = session;
    const roles = user.roles.map(r => r.role.code as RoleCode);
    return {
      sessionId: session.id, userId: user.id, name: user.name, roles,
      permissions: new Set(user.roles.flatMap(r => r.role.permissions.map(p => p.permission.code as PermissionCode))),
      dealers: roles.includes('SUPER_ADMIN') ? 'ALL' : user.dealers.filter(d => d.dealer.status === 'ACTIVE').map(({ dealer: { id, code, name } }) => ({ id, code, name })),
    };
  }
}
