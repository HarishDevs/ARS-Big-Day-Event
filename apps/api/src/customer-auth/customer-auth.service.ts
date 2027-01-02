import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { OtpSent } from '@bigday/shared-types';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService, retryDeadlock } from '../common/rate-limit.service.js';
import { hashToken, newToken } from '../common/web.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { certainlyNotSent, Gateways, smsFailure } from './sms.js';

const HOUR = 3600;

@Injectable()
export class CustomerAuthService {
  private readonly logger = new Logger('Otp');
  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly limits: RateLimitService,
    private readonly clock: CampaignClock,
    private readonly settings: SettingsService,
    private readonly gateways: Gateways,
  ) {}

  async send(input: { campaignCode: string; dealerCode: string; mobile: string }, ip: string): Promise<OtpSent> {
    const db = this.database.client;
    const config = await this.settings.current();
    const sms = await this.gateways.sms();
    const ipHash = this.crypto.lookupHash('ip', ip);
    await this.limits.hit(`otp-send-ip:${ipHash}`, config.OTP_HOURLY_PER_IP, HOUR);
    const { campaignId, dealerId } = await this.clock.requireOpen({ dealer: { code: input.dealerCode }, campaign: { code: input.campaignCode } });
    const mobileLookupHash = this.crypto.lookupHash('mobile', input.mobile);
    const entry = await db.participation.findUnique({ where: { campaignId_mobileLookupHash: { campaignId, mobileLookupHash } }, select: { status: true, dealerId: true } });
    // Someone who registered here but has not spun yet may verify again and carry on.
    if (entry && (entry.status === 'SPUN' || entry.dealerId !== dealerId))
      throw new AppError('CONFLICT', 409, entry.status === 'SPUN' ? 'This mobile number has already taken part in this campaign.' : 'This mobile number has already registered at another dealer in this campaign.');

    const id = randomUUID();
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const { delivery, counted } = await retryDeadlock(() => db.$transaction(async tx => {
      // This also makes simultaneous requests for one number wait for each other.
      const counted = await this.limits.hit(`otp-send:${mobileLookupHash}`, config.OTP_HOURLY_PER_MOBILE, HOUR, tx);
      const now = Date.now();
      const last = await tx.otpVerification.findFirst({ where: { mobileLookupHash, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
      const wait = last ? Math.ceil((last.resendAfter.getTime() - now) / 1000) : 0;
      if (wait > 0) throw new AppError('RATE_LIMITED', 429, `Please wait ${wait} seconds before asking for another code.`, undefined, wait);
      await tx.otpVerification.updateMany({ where: { mobileLookupHash, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
      await tx.otpVerification.create({ data: {
        id, campaignId, dealerId, mobileLookupHash, ipHash, mobileEncrypted: this.crypto.encrypt(input.mobile), codeHash: this.codeHash(id, code),
        maxAttempts: config.OTP_MAX_ATTEMPTS, createdAt: new Date(now),
        expiresAt: new Date(now + config.OTP_EXPIRY_SECONDS * 1000), resendAfter: new Date(now + config.OTP_RESEND_SECONDS * 1000),
      } });
      return { counted, delivery: await tx.smsDeliveryLog.create({ data: { otpVerificationId: id, provider: sms.name } }) };
    }));

    try {
      const { providerMessageId } = await sms.send({ mobile: input.mobile, code, expiresInMinutes: Math.floor(config.OTP_EXPIRY_SECONDS / 60) });
      await db.smsDeliveryLog.update({ where: { id: delivery.id }, data: { status: 'SENT', providerMessageId: providerMessageId ?? null } });
    } catch (error) {
      const reason = smsFailure(error);
      this.logger.error({ event: 'sms-failed', provider: sms.name, reason });
      await db.smsDeliveryLog.update({ where: { id: delivery.id }, data: { status: 'FAILED', errorCode: reason } });
      await db.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
      // The customer got nothing, so it does not cost them one of their codes. The limit per connection still counts it.
      if (certainlyNotSent(error)) await this.limits.giveBack(counted);
      throw new AppError('SERVICE_UNAVAILABLE', 503, 'The code could not be sent. Please try again shortly.');
    }
    return { verificationId: id, expiresInSeconds: config.OTP_EXPIRY_SECONDS, resendInSeconds: config.OTP_RESEND_SECONDS };
  }

  async verify(input: { verificationId: string; code: string }, ip: string): Promise<{ token: string; expiresAt: Date }> {
    const db = this.database.client;
    const config = await this.settings.current();
    await this.limits.hit(`otp-verify-ip:${this.crypto.lookupHash('ip', ip)}`, config.OTP_HOURLY_PER_IP * 3, HOUR);
    const { verificationId: id } = input;
    // Count the attempt before looking at the code, so parallel guesses cannot exceed the limit.
    const counted = await db.$executeRaw`UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ${id} AND status = 'PENDING' AND expires_at > ${new Date()} AND attempts < max_attempts`;
    const otp = counted ? await db.otpVerification.findUnique({ where: { id } }) : null;
    if (!otp) throw new AppError('BAD_REQUEST', 400, 'This code has expired or can no longer be used. Please ask for a new one.');
    if (!timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(this.codeHash(id, input.code)))) {
      const locked = otp.attempts >= otp.maxAttempts;
      if (locked) await db.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'LOCKED' } });
      throw new AppError('VALIDATION_FAILED', 422, locked ? 'Too many wrong codes. Please ask for a new one.' : 'That code is not correct.', { code: 'That code is not correct.' });
    }
    const token = newToken();
    const expiresAt = new Date(Date.now() + config.CUSTOMER_SESSION_MINUTES * 60_000);
    await retryDeadlock(() => db.$transaction(async tx => {
      const { count } = await tx.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'VERIFIED', verifiedAt: new Date() } });
      if (!count) throw new AppError('BAD_REQUEST', 400, 'This code has already been used. Please ask for a new one.');
      await tx.customerSession.create({ data: {
        tokenHash: hashToken(token), campaignId: otp.campaignId, dealerId: otp.dealerId, mobileLookupHash: otp.mobileLookupHash, mobileEncrypted: otp.mobileEncrypted, expiresAt,
      } });
    }));
    return { token, expiresAt };
  }

  /**
   * Deletes used codes and ended customer sessions after KEEP_CODES_DAYS, because they hold mobile numbers. Entries and gifts stay.
   * A small part at a time, so that nobody has to wait for it. Returns how many went.
   */
  async forgetOld(): Promise<number> {
    const db = this.database.client;
    const old = { expiresAt: { lt: new Date(Date.now() - (await this.settings.current()).KEEP_CODES_DAYS * 86_400_000) } };
    const part = { where: old, select: { id: true }, orderBy: { expiresAt: 'asc' }, take: 500 } as const;
    const codes = (await db.otpVerification.findMany(part)).map(o => o.id), sessions = (await db.customerSession.findMany(part)).map(s => s.id);
    if (codes.length) await retryDeadlock(() => db.$transaction([
      db.smsDeliveryLog.deleteMany({ where: { otpVerificationId: { in: codes } } }), db.otpVerification.deleteMany({ where: { id: { in: codes } } }),
    ]));
    if (sessions.length) await retryDeadlock(() => db.customerSession.deleteMany({ where: { id: { in: sessions } } }));
    return codes.length + sessions.length;
  }

  private codeHash(id: string, code: string): string {
    return this.crypto.lookupHash('otp', `${id}:${code}`);
  }
}
