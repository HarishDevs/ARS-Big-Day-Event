import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { SyncRun } from '@bigday/shared-types';
import type { Prisma, SalesforceSyncOutbox } from '@bigday/database';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { DatabaseService } from '../database/database.module.js';
import { SalesforceClient, SalesforceError, type SalesforceConnection } from './client.js';
import { buildLead, leadInclude } from './lead.js';
import { readSettings, RUN_KEY, type StoredSettings } from './settings.js';

const MINUTE = 60_000;
/** A run that was cut off leaves its lead locked. After this time another run takes it over. */
const ABANDONED = 10 * MINUTE;
/** 5 minutes, then 10, 20, 40 and so on, up to 12 hours. */
export const waitAfter = (attempt: number) => Math.min(5 * MINUTE * 2 ** (attempt - 1), 12 * 60 * MINUTE);

/** Sends waiting leads. Safe to run several times at once: each lead is claimed by one run. */
@Injectable()
export class SalesforceSync {
  private readonly logger = new Logger('Salesforce');
  constructor(private readonly database: DatabaseService, private readonly client: SalesforceClient, private readonly crypto: CryptoService, @Inject(CONFIG) private readonly config: AppConfig) {}

  /** Stops at whichever limit comes first. */
  async run({ leads, seconds }: { leads: number; seconds: number }): Promise<SyncRun> {
    const result: SyncRun = { at: new Date().toISOString(), sent: 0, failed: 0, later: 0, error: null };
    const stored = await readSettings(this.database.client);
    if (!stored.settings.enabled) return { ...result, error: 'Sending to Salesforce is switched off.' };
    const until = Date.now() + seconds * 1000;
    const runId = randomUUID();
    let connection: SalesforceConnection | undefined;
    try {
      while (result.sent + result.failed + result.later < leads && Date.now() < until) {
        if (!await this.next()) break;
        // Signing in comes before claiming, so a wrong password does not use up a lead's attempts.
        connection ??= await this.client.connect();
        const job = await this.claim(runId);
        if (!job) continue;
        const error = await this.send(connection, job, stored);
        if (!error) result.sent++;
        else if (error.effect === 'final' || job.attempts >= stored.settings.maxAttempts) result.failed++;
        else result.later++;
        if (error?.effect === 'stop') throw error;
      }
    } catch (error) {
      if (!(error instanceof SalesforceError)) throw error;
      result.error = `${error.code}: ${error.message}`.slice(0, 500);
      this.logger.warn(`Sending stopped: ${error.code}`);
    }
    const value = { ...result };
    await this.database.client.systemSetting.upsert({ where: { key: RUN_KEY }, create: { key: RUN_KEY, value }, update: { value } });
    return result;
  }

  private next(): Promise<SalesforceSyncOutbox | null> {
    const now = Date.now();
    return this.database.client.salesforceSyncOutbox.findFirst({
      where: { OR: [{ status: { in: ['PENDING', 'RETRY_SCHEDULED'] }, nextAttemptAt: { lte: new Date(now) } }, { status: 'PROCESSING', lockedAt: { lt: new Date(now - ABANDONED) } }] },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** Null when another run was quicker. */
  private async claim(runId: string): Promise<{ id: string; leadId: string; attempts: number; lock: string } | null> {
    const job = await this.next();
    if (!job) return null;
    const { id, leadId, status, attempts, lockedAt } = job;
    // New for every attempt, so a run that was given up cannot overwrite the result of the one that replaced it.
    const lock = `${runId.slice(0, 8)}-${randomUUID()}`;
    const { count } = await this.database.client.salesforceSyncOutbox.updateMany({ where: { id, status, attempts, lockedAt }, data: { status: 'PROCESSING', attempts: attempts + 1, lockedAt: new Date(), lockedBy: lock, resend: false } });
    return count ? { id, leadId, attempts: attempts + 1, lock } : null;
  }

  private async send(connection: SalesforceConnection, job: { id: string; leadId: string; attempts: number; lock: string }, { settings, lengths }: StoredSettings): Promise<SalesforceError | null> {
    const db = this.database.client;
    const mine = { id: job.id, lockedBy: job.lock };
    const lead = await db.customerLead.findUnique({ where: { id: job.leadId }, include: leadInclude });
    // Deleted since it was claimed.
    if (!lead) return null;
    const mobile = this.crypto.decrypt(lead.participation.customer.mobileEncrypted);
    const free = { lockedAt: null, lockedBy: null };
    try {
      const salesforceLeadId = await connection.upsertLead(settings.externalIdField!, lead.participation.reference, buildLead(lead, mobile, settings, lengths, this.config.BUSINESS_TIMEZONE));
      await this.log({ outboxId: job.id, attempt: job.attempts, status: 'SUCCESS' });
      const done = { ...free, salesforceLeadId, lastError: null, syncedAt: new Date() };
      const { count } = await db.salesforceSyncOutbox.updateMany({ where: { ...mine, resend: false }, data: { ...done, status: 'SUCCESS' } });
      // The customer spun while the lead was on its way.
      if (!count) await db.salesforceSyncOutbox.updateMany({ where: mine, data: { ...done, status: 'PENDING', attempts: 0, nextAttemptAt: new Date() } });
      return null;
    } catch (error) {
      if (!(error instanceof SalesforceError)) throw error;
      const status = error.effect === 'final' || job.attempts >= settings.maxAttempts ? 'FAILED' : 'RETRY_SCHEDULED';
      const personal = [mobile, mobile.slice(-10), lead.customerName, lead.city, ...Object.values((lead.extraFields ?? {}) as Record<string, string>)];
      const message = withoutPersonal(error.message, personal);
      await this.log({ outboxId: job.id, attempt: job.attempts, status, httpStatus: error.http, errorCode: error.code, errorMessage: message });
      await db.salesforceSyncOutbox.updateMany({ where: mine, data: { ...free, status, lastError: `${error.code}: ${message}`, nextAttemptAt: new Date(Date.now() + waitAfter(job.attempts)) } });
      return new SalesforceError(error.code, message, error.effect, error.http);
    }
  }

  /** The customer may have been deleted while the lead was on its way. There is nothing left to write to then. */
  private async log(data: Prisma.SalesforceSyncLogUncheckedCreateInput): Promise<void> {
    try { await this.database.client.salesforceSyncLog.create({ data }); } catch (error) { if ((error as { code?: string }).code !== 'P2003') throw error; }
  }
}

/** Salesforce can repeat what was sent in its messages. */
function withoutPersonal(message: string, personal: (string | null)[]): string {
  let text = message;
  for (const value of personal) if (value && value.length > 1) text = text.replaceAll(value, '…');
  return text.replace(/\d{6,}/g, '…').slice(0, 500);
}
