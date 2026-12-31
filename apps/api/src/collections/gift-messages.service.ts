import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import type { Collection } from '@bigday/shared-types';
import type { GiftMessage, Prisma } from '@bigday/database';
import { CryptoService } from '../common/crypto.service.js';
import { enteredName } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { Gateways, NOT_REACHED, reasonOf, smsFailure, SmsRefused } from '../customer-auth/sms.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';

const MINUTE = 60_000;
const ABANDONED = 10 * MINUTE;
const TOO_LATE = 2 * 24 * 60 * MINUTE;
const MAX_ATTEMPTS = 6;
const NO_ANSWER = 'no answer';

/**
 * Thanks customers on WhatsApp for a gift they received. The message is queued with the handover and sent afterwards, so WhatsApp can never hold up a dealer.
 * It is only repeated by itself when it certainly did not go out: a customer must not get it twice.
 */
@Injectable()
export class GiftMessages implements OnApplicationShutdown {
  private readonly logger = new Logger('GiftMessages');
  private running: Promise<unknown> = Promise.resolve();
  constructor(private readonly database: DatabaseService, private readonly settings: SettingsService, private readonly gateways: Gateways, private readonly crypto: CryptoService) {}

  async on(): Promise<boolean> { return (await this.settings.current()).GIFT_MESSAGE && !!await this.gateways.gifts(); }

  static view(message: Pick<GiftMessage, 'status' | 'lastError'> | null): Collection['message'] {
    if (!message) return null;
    if (message.status === 'SUCCESS') return 'SENT';
    return message.status !== 'FAILED' ? 'WAITING' : message.lastError === NO_ANSWER ? 'UNCLEAR' : 'FAILED';
  }

  /** False if it is already waiting or was sent. */
  async queue(tx: Prisma.TransactionClient, issuanceId: string): Promise<boolean> {
    const { count } = await tx.giftMessage.updateMany({ where: { issuanceId, status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, lastError: null, nextAttemptAt: new Date(), queuedAt: new Date() } });
    if (count) return true;
    return (await tx.giftMessage.createMany({ data: [{ issuanceId }], skipDuplicates: true })).count > 0;
  }

  /** Sends what is waiting without keeping the caller waiting. What fails here is tried again by the regular run. */
  soon(): void {
    this.running = this.running.then(() => this.run()).catch(error => { this.logger.error({ event: 'run-failed', name: (error as Error).name }); });
  }
  async onApplicationShutdown(): Promise<void> { await this.running; }

  /** Safe to run several times at once: each message is claimed by one run. */
  async run({ messages = 200, seconds = 50 } = {}): Promise<{ sent: number; failed: number; later: number }> {
    const result = { sent: 0, failed: 0, later: 0 };
    const db = this.database.client;
    await retryDeadlock(() => db.giftMessage.updateMany({ where: { status: 'PROCESSING', lockedAt: { lt: new Date(Date.now() - ABANDONED) } }, data: { status: 'FAILED', lastError: NO_ANSWER, lockedAt: null, lockedBy: null } }));
    // Thanks that come days later, for example after sending was switched off for a while, would only confuse.
    await retryDeadlock(() => db.giftMessage.updateMany({ where: { status: { in: ['PENDING', 'RETRY_SCHEDULED'] }, queuedAt: { lt: new Date(Date.now() - TOO_LATE) } }, data: { status: 'FAILED', lastError: 'too late' } }));
    const until = Date.now() + seconds * 1000;
    for (let i = 0; i < messages && Date.now() < until; i++) {
      const sender = (await this.settings.current()).GIFT_MESSAGE ? await this.gateways.gifts() : null;
      if (!sender) break;
      const next = await db.giftMessage.findFirst({ where: { status: { in: ['PENDING', 'RETRY_SCHEDULED'] }, nextAttemptAt: { lte: new Date() } }, orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }] });
      if (!next) break;
      const attempts = next.attempts + 1, lockedBy = randomUUID();
      const { count } = await retryDeadlock(() => db.giftMessage.updateMany({ where: { id: next.id, status: next.status, attempts: next.attempts }, data: { status: 'PROCESSING', attempts, lockedAt: new Date(), lockedBy } }));
      if (!count) continue;
      const issuance = await db.giftIssuance.findUnique({ where: { id: next.issuanceId }, select: { spinResult: { select: { giftName: true, participation: { select: { lead: { select: { customerName: true } }, customer: { select: { name: true, mobileEncrypted: true } }, campaignDealer: { select: { campaign: { select: { name: true } } } } } } } } } });
      // The customer was deleted since.
      if (!issuance) continue;
      const { giftName, participation } = issuance.spinResult, { customer, campaignDealer } = participation;
      const done = (data: Prisma.GiftMessageUpdateManyMutationInput) => retryDeadlock(() => db.giftMessage.updateMany({ where: { id: next.id, lockedBy }, data: { ...data, lockedAt: null, lockedBy: null } }));
      let accepted: { providerMessageId?: string };
      try {
        accepted = await sender.send({ mobile: this.crypto.decrypt(customer.mobileEncrypted), name: enteredName(participation), gift: giftName, campaign: campaignDealer.campaign.name });
      } catch (error) {
        const refused = error instanceof SmsRefused;
        const notReached = NOT_REACHED.has(reasonOf(error));
        const again = (refused ? error.retry : notReached) && attempts < MAX_ATTEMPTS;
        this.logger.warn({ event: 'gift-message-failed', id: next.id, reason: smsFailure(error), again });
        await done({ status: again ? 'RETRY_SCHEDULED' : 'FAILED', lastError: ['TimeoutError', 'TypeError'].includes((error as Error).name) && !notReached ? NO_ANSWER : smsFailure(error), nextAttemptAt: new Date(Date.now() + MINUTE * 2 ** attempts) });
        result[again ? 'later' : 'failed']++;
        continue;
      }
      await done({ status: 'SUCCESS', lastError: null, sentAt: new Date(), providerMessageId: accepted.providerMessageId ?? null });
      result.sent++;
    }
    return result;
  }
}
