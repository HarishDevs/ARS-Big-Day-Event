import { randomInt } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Post, Put, Req } from '@nestjs/common';
import { SETTING_SECTIONS, type SettingSection } from '@bigday/shared-types';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService } from '../common/rate-limit.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Gateways, smsFailure } from '../customer-auth/sms.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from './settings.service.js';

const names = <T extends string>(all: readonly T[]) => new ParseEnumPipe(Object.fromEntries(all.map(n => [n, n])) as Record<T, T>, { errorHttpStatusCode: 404 });
const CHANNELS = ['sms', 'whatsapp', 'gift-message'] as const;

@Controller('admin/settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService, private readonly audit: AuditService, private readonly gateways: Gateways,
    private readonly database: DatabaseService, private readonly crypto: CryptoService, private readonly limits: RateLimitService,
  ) {}

  @RequirePermission('settings.manage') @Get()
  view() { return this.settings.view(); }

  @RequirePermission('settings.manage') @Put(':section')
  save(@Param('section', names(Object.keys(SETTING_SECTIONS) as SettingSection[])) section: SettingSection, @Body(new ZodPipe(z.record(z.string(), z.unknown()))) body: Record<string, unknown>, @Admin() admin: AdminAccess, @Req() req: Request) {
    return this.settings.save(section, body, admin, req, this.audit);
  }

  /** Sends a code that opens nothing, or an example of the gift message, to the person's own number, to see whether the saved connection works. */
  @RequirePermission('settings.manage') @Post('test/:channel') @HttpCode(200)
  async test(@Param('channel', names(CHANNELS)) channel: (typeof CHANNELS)[number], @Admin() admin: AdminAccess, @Req() req: Request): Promise<{ sent: true }> {
    const gifts = channel === 'gift-message' ? await this.gateways.gifts() : null;
    const codes = channel === 'gift-message' ? null : await this.gateways[channel]();
    if (!gifts && (!codes || codes.name === 'none')) throw new AppError('CONFLICT', 409, 'This connection is not set up yet. Save it first.');
    await this.limits.hit(`settings-test:${admin.userId}`, 10, 3600);
    const { name, mobileEncrypted } = await this.database.client.user.findUniqueOrThrow({ where: { id: admin.userId }, select: { name: true, mobileEncrypted: true } });
    const mobile = this.crypto.decrypt(mobileEncrypted);
    let reason: string | null = null;
    try {
      if (gifts) await gifts.send({ mobile, name, gift: 'Test gift', campaign: 'Test campaign' });
      else await codes!.send({ mobile, code: String(randomInt(1_000_000)).padStart(6, '0'), expiresInMinutes: 5 });
    } catch (error) { reason = smsFailure(error); }
    await this.audit.record(this.database.client, req, { action: 'settings.test', entityType: 'setting', entityId: channel, actorUserId: admin.userId, after: { result: reason ?? 'sent' } });
    if (reason) throw new AppError('SERVICE_UNAVAILABLE', 503, `The test message was not accepted. The answer was: ${reason}.`);
    return { sent: true };
  }
}
