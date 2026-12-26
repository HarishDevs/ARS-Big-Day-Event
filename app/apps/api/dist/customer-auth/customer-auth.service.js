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
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { RateLimitService, retryDeadlock } from '../common/rate-limit.service.js';
import { hashToken, newToken } from '../common/web.js';
import { DatabaseService } from '../database/database.module.js';
import { SMS_SENDER } from './sms.js';
const HOUR = 3600;
const SESSION_MS = 30 * 60_000;
let CustomerAuthService = class CustomerAuthService {
    database;
    crypto;
    limits;
    clock;
    config;
    sms;
    logger = new Logger('Otp');
    constructor(database, crypto, limits, clock, config, sms) {
        this.database = database;
        this.crypto = crypto;
        this.limits = limits;
        this.clock = clock;
        this.config = config;
        this.sms = sms;
    }
    async send(input, ip) {
        const db = this.database.client;
        const ipHash = this.crypto.lookupHash('ip', ip);
        await this.limits.hit(`otp-send-ip:${ipHash}`, this.config.OTP_HOURLY_PER_IP, HOUR);
        const { campaignId, dealerId } = await this.clock.requireOpen({ dealer: { code: input.dealerCode }, campaign: { code: input.campaignCode } });
        const mobileLookupHash = this.crypto.lookupHash('mobile', input.mobile);
        const entry = await db.participation.findUnique({ where: { campaignId_mobileLookupHash: { campaignId, mobileLookupHash } }, select: { status: true, dealerId: true } });
        // Someone who registered here but has not spun yet may verify again and carry on.
        if (entry && (entry.status === 'SPUN' || entry.dealerId !== dealerId))
            throw new AppError('CONFLICT', 409, entry.status === 'SPUN' ? 'This mobile number has already taken part in this campaign.' : 'This mobile number has already registered at another dealer in this campaign.');
        const id = randomUUID();
        const code = String(randomInt(1_000_000)).padStart(6, '0');
        const delivery = await retryDeadlock(() => db.$transaction(async (tx) => {
            // This also makes simultaneous requests for one number wait for each other.
            await this.limits.hit(`otp-send:${mobileLookupHash}`, this.config.OTP_HOURLY_PER_MOBILE, HOUR, tx);
            const now = Date.now();
            const last = await tx.otpVerification.findFirst({ where: { mobileLookupHash, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
            const wait = last ? Math.ceil((last.resendAfter.getTime() - now) / 1000) : 0;
            if (wait > 0)
                throw new AppError('RATE_LIMITED', 429, `Please wait ${wait} seconds before asking for another code.`, undefined, wait);
            await tx.otpVerification.updateMany({ where: { mobileLookupHash, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
            await tx.otpVerification.create({ data: {
                    id, campaignId, dealerId, mobileLookupHash, ipHash, mobileEncrypted: this.crypto.encrypt(input.mobile), codeHash: this.codeHash(id, code),
                    maxAttempts: this.config.OTP_MAX_ATTEMPTS, createdAt: new Date(now),
                    expiresAt: new Date(now + this.config.OTP_EXPIRY_SECONDS * 1000), resendAfter: new Date(now + this.config.OTP_RESEND_SECONDS * 1000),
                } });
            return tx.smsDeliveryLog.create({ data: { otpVerificationId: id, provider: this.sms.name } });
        }));
        try {
            const { providerMessageId } = await this.sms.send({ mobile: input.mobile, code, expiresInMinutes: Math.floor(this.config.OTP_EXPIRY_SECONDS / 60) });
            await db.smsDeliveryLog.update({ where: { id: delivery.id }, data: { status: 'SENT', providerMessageId: providerMessageId ?? null } });
        }
        catch (error) {
            // The message may hold the number or code, so log only the type.
            this.logger.error({ event: 'sms-failed', provider: this.sms.name, name: error.name });
            await db.smsDeliveryLog.update({ where: { id: delivery.id }, data: { status: 'FAILED' } });
            await db.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'SUPERSEDED' } });
            throw new AppError('SERVICE_UNAVAILABLE', 503, 'The code could not be sent. Please try again shortly.');
        }
        return { verificationId: id, expiresInSeconds: this.config.OTP_EXPIRY_SECONDS, resendInSeconds: this.config.OTP_RESEND_SECONDS };
    }
    async verify(input, ip) {
        const db = this.database.client;
        await this.limits.hit(`otp-verify-ip:${this.crypto.lookupHash('ip', ip)}`, this.config.OTP_HOURLY_PER_IP * 3, HOUR);
        const { verificationId: id } = input;
        // Count the attempt before looking at the code, so parallel guesses cannot exceed the limit.
        const counted = await db.$executeRaw `UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ${id} AND status = 'PENDING' AND expires_at > ${new Date()} AND attempts < max_attempts`;
        const otp = counted ? await db.otpVerification.findUnique({ where: { id } }) : null;
        if (!otp)
            throw new AppError('BAD_REQUEST', 400, 'This code has expired or can no longer be used. Please ask for a new one.');
        if (!timingSafeEqual(Buffer.from(otp.codeHash), Buffer.from(this.codeHash(id, input.code)))) {
            const locked = otp.attempts >= otp.maxAttempts;
            if (locked)
                await db.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'LOCKED' } });
            throw new AppError('VALIDATION_FAILED', 422, locked ? 'Too many wrong codes. Please ask for a new one.' : 'That code is not correct.', { code: 'That code is not correct.' });
        }
        const token = newToken();
        const expiresAt = new Date(Date.now() + SESSION_MS);
        await db.$transaction(async (tx) => {
            const { count } = await tx.otpVerification.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'VERIFIED', verifiedAt: new Date() } });
            if (!count)
                throw new AppError('BAD_REQUEST', 400, 'This code has already been used. Please ask for a new one.');
            await tx.customerSession.create({ data: {
                    tokenHash: hashToken(token), campaignId: otp.campaignId, dealerId: otp.dealerId, mobileLookupHash: otp.mobileLookupHash, mobileEncrypted: otp.mobileEncrypted, expiresAt,
                } });
        });
        return { token, expiresAt };
    }
    codeHash(id, code) {
        return this.crypto.lookupHash('otp', `${id}:${code}`);
    }
};
CustomerAuthService = __decorate([
    Injectable(),
    __param(4, Inject(CONFIG)),
    __param(5, Inject(SMS_SENDER)),
    __metadata("design:paramtypes", [DatabaseService,
        CryptoService,
        RateLimitService,
        CampaignClock, Object, Object])
], CustomerAuthService);
export { CustomerAuthService };
//# sourceMappingURL=customer-auth.service.js.map