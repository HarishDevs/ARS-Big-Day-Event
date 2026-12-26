import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { OtpSent } from '@bigday/shared-types';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService, retryDeadlock } from '../common/rate-limit.service.js';
import { Gateways, smsFailure, type SmsSender } from '../customer-auth/sms.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';

export type Channel = 'sms' | 'whatsapp';

/**
 * Admin sign-in codes, by SMS or WhatsApp. They share the SMS gateway with customers and nothing else: they have their own table, limits and sessions,
 * and a code from one side never works on the other. Replies do not tell a stranger whether a number is an admin's.
 */
@Injectable()
export class AdminCodeService {
  private readonly logger = new Logger('AdminCode');
  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly limits: RateLimitService,
    private readonly settings: SettingsService,
    private readonly gateways: Gateways,
  ) {}

  /** Which ways are set up and switched on. */
  async ways(): Promise<Record<Channel, boolean>> {
    const [sms, whatsapp] = await Promise.all([this.sender('sms'), this.sender('whatsapp')]);
    return { sms: !!sms, whatsapp: !!whatsapp };
  }
  private async sender(channel: Channel): Promise<SmsSender | null> {
    const settings = await this.settings.current();
    if (!settings[channel === 'sms' ? 'ADMIN_SMS' : 'ADMIN_WHATSAPP']) return null;
    const sender = await this.gateways[channel]();
    return sender.name === 'none' ? null : sender;
  }

  /** userId is null for a number that is not an active admin's. Nothing is sent then, but the reply is the same. */
  async send(channel: Channel, mobile: string, userId: string | null): Promise<OtpSent> {
    const config = await this.settings.current();
    const sender = await this.sender(channel);
    if (!sender) throw new AppError('SERVICE_UNAVAILABLE', 503, 'This way of signing in is not set up yet.');
    const db = this.database.client;
    const numberHash = this.crypto.lookupHash('mobile', mobile);
    await this.limits.hit(`admin-code-wait:${channel}:${numberHash}`, 1, config.OTP_RESEND_SECONDS);
    await this.limits.hit(`admin-code:${numberHash}`, config.OTP_HOURLY_PER_MOBILE, 3600);
    const id = randomUUID();
    if (userId) {
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      await retryDeadlock(() => db.$transaction(async tx => {
        await tx.adminCode.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
        await tx.adminCode.create({ data: {
          id, userId, codeHash: this.codeHash(id, code), maxAttempts: config.OTP_MAX_ATTEMPTS, provider: sender.name,
          expiresAt: new Date(Date.now() + config.OTP_EXPIRY_SECONDS * 1000),
        } });
      }));
      try {
        const { providerMessageId } = await sender.send({ mobile, code, expiresInMinutes: Math.floor(config.OTP_EXPIRY_SECONDS / 60) });
        await db.adminCode.update({ where: { id }, data: { delivery: 'SENT', providerMessageId: providerMessageId ?? null } });
      } catch (error) {
        const reason = smsFailure(error);
        this.logger.error({ event: 'code-failed', provider: sender.name, reason });
        await db.adminCode.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SUPERSEDED', delivery: 'FAILED', errorCode: reason } });
        throw new AppError('SERVICE_UNAVAILABLE', 503, 'The code could not be sent. Please try again shortly.');
      }
    }
    return { verificationId: id, expiresInSeconds: config.OTP_EXPIRY_SECONDS, resendInSeconds: config.OTP_RESEND_SECONDS };
  }

  /** Returns whose code it was and what sent it. It can be used once. */
  async verify(id: string, code: string): Promise<{ userId: string; provider: string }> {
    const db = this.database.client;
    // Count the attempt before looking at the code, so parallel guesses cannot exceed the limit.
    const counted = await db.$executeRaw`UPDATE admin_codes SET attempts = attempts + 1 WHERE id = ${id} AND status = 'PENDING' AND expires_at > ${new Date()} AND attempts < max_attempts`;
    const row = counted ? await db.adminCode.findUnique({ where: { id } }) : null;
    const right = !!row && timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(this.codeHash(id, code)));
    if (row && !right && row.attempts >= row.maxAttempts) await db.adminCode.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'LOCKED' } });
    // Always the same words, whatever was wrong.
    if (!right || !(await db.adminCode.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'VERIFIED', verifiedAt: new Date() } })).count)
      throw new AppError('VALIDATION_FAILED', 422, 'That code is not correct or can no longer be used. Check it, or ask for a new one.');
    return row;
  }

  private codeHash(id: string, code: string): string {
    return this.crypto.lookupHash('admin-otp', `${id}:${code}`);
  }
}
