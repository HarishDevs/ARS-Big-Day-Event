import { Injectable } from '@nestjs/common';
import type { Page, SalesforceOverview, SalesforceSettings, SyncLead, SyncStatus } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import { normalizeMobile } from '@bigday/validation';
import type { Request } from 'express';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { literal, pageOf, slice } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { SalesforceClient, SalesforceError } from './client.js';
import { checkFields } from './lead.js';
import { readLastRun, readSettings, SETTINGS_KEY } from './settings.js';

const include = { lead: { include: { participation: { include: { customer: { select: { mobileEncrypted: true, mobileLast4: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } } } satisfies Prisma.SalesforceSyncOutboxInclude;
const view = (crypto: CryptoService) => ({ lead: { customerName, participation: p }, ...o }: Prisma.SalesforceSyncOutboxGetPayload<{ include: typeof include }>): SyncLead => ({
  id: o.id, status: o.status, customer: customerName, mobile: crypto.showMobile(p.customer), reference: p.reference, campaign: p.campaignDealer.campaign.name, dealer: p.campaignDealer.dealer.name,
  registeredAt: p.createdAt.toISOString(), salesforceLeadId: o.salesforceLeadId, attempts: o.attempts, error: o.lastError, syncedAt: o.syncedAt?.toISOString() ?? null,
  nextAttemptAt: o.status === 'PENDING' || o.status === 'RETRY_SCHEDULED' ? o.nextAttemptAt.toISOString() : null,
});
export interface LeadQuery { page: number; pageSize: number; search: string; status?: SyncStatus | 'WAITING' | undefined; campaignId?: string | undefined; dealerId?: string | undefined; created?: { gte?: Date; lt: Date } }

@Injectable()
export class SalesforceService {
  constructor(private readonly database: DatabaseService, private readonly client: SalesforceClient, private readonly audit: AuditService, private readonly crypto: CryptoService, private readonly app: SettingsService) {}

  async overview(admin: AdminAccess): Promise<SalesforceOverview> {
    const db = this.database.client;
    const dealerId = dealerFilter(admin);
    const where = dealerId ? { lead: { participation: { dealerId } } } : {};
    const [groups, last, lastRun, { settings }] = await Promise.all([
      db.salesforceSyncOutbox.groupBy({ by: ['status'], where, _count: true }), db.salesforceSyncOutbox.aggregate({ where, _max: { syncedAt: true } }), readLastRun(db), readSettings(db),
    ]);
    const counts: Record<SyncStatus, number> = { PENDING: 0, PROCESSING: 0, SUCCESS: 0, RETRY_SCHEDULED: 0, FAILED: 0 };
    for (const g of groups) counts[g.status] = g._count;
    const manage = admin.permissions.has('salesforce.manage');
    const { SALESFORCE_LOGIN_URL: address, SALESFORCE_API_VERSION: apiVersion } = await this.app.current();
    return {
      enabled: settings.enabled, counts, lastSyncedAt: last._max.syncedAt?.toISOString() ?? null, lastRun: manage ? lastRun : null, settings: manage ? settings : null,
      connection: manage ? { ready: !!address, address: address ?? null, apiVersion } : null,
    };
  }

  async leads(admin: AdminAccess, q: LeadQuery): Promise<Page<SyncLead>> {
    if (q.dealerId) requireDealer(admin, q.dealerId);
    const dealerId = q.dealerId ?? dealerFilter(admin);
    const mobile = normalizeMobile(q.search);
    const where: Prisma.SalesforceSyncOutboxWhereInput = {
      ...(q.status && { status: q.status === 'WAITING' ? { in: ['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'] } : q.status }),
      lead: { participation: { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }), ...(q.created && { createdAt: q.created }), ...(mobile && { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) }) }, ...(q.search && !mobile && { OR: [{ customerName: { contains: literal(q.search) } }, { participation: { reference: { contains: literal(q.search) } } }] }) },
    };
    const { salesforceSyncOutbox } = this.database.client;
    return pageOf(q, salesforceSyncOutbox.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...slice(q) }).then(rows => rows.map(view(this.crypto))), salesforceSyncOutbox.count({ where }));
  }

  /** Signs in and compares the settings with the real Lead fields. Sends no lead. */
  async check(settings: SalesforceSettings): Promise<ReturnType<typeof checkFields>> {
    try {
      return checkFields(settings, await (await this.client.connect()).leadFields());
    } catch (error) {
      if (error instanceof SalesforceError) return { problems: [error.message], lengths: {} };
      throw error;
    }
  }

  /** Sending can only be switched on when the check finds nothing wrong. */
  async save(settings: SalesforceSettings, admin: AdminAccess, req: Request): Promise<SalesforceSettings> {
    const { problems, lengths } = settings.enabled ? await this.check(settings) : { problems: [], lengths: {} };
    if (problems.length) throw new AppError('VALIDATION_FAILED', 422, `Nothing was saved. ${problems.join(' ')}`);
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      const before = (await readSettings(tx)).settings as unknown as Prisma.InputJsonValue;
      const value = { settings, lengths } as unknown as Prisma.InputJsonValue;
      await tx.systemSetting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value }, update: { value } });
      await this.audit.record(tx, req, { action: 'salesforce.settings', entityType: 'setting', entityId: SETTINGS_KEY, actorUserId: admin.userId, before, after: settings as unknown as Prisma.InputJsonValue });
    }));
    return settings;
  }

  /** Puts failed leads back in the queue: one, or all of them. */
  async retry(id: string | null, admin: AdminAccess, req: Request): Promise<{ queued: number }> {
    return retryDeadlock(() => this.database.client.$transaction(async tx => {
      const { count } = await tx.salesforceSyncOutbox.updateMany({ where: id ? { id, status: { in: ['FAILED', 'RETRY_SCHEDULED'] } } : { status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() } });
      if (id && !count) throw new AppError('CONFLICT', 409, 'This lead is not waiting for a retry any more.');
      if (count) await this.audit.record(tx, req, { action: 'salesforce.retry', entityType: 'salesforce_lead', ...(id && { entityId: id }), actorUserId: admin.userId, after: { queued: count } });
      return { queued: count };
    }));
  }
}
