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
import { Inject, Injectable } from '@nestjs/common';
import { maskMobile } from '@bigday/validation';
import { dealerFilter, requireDealer } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
import { pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { SalesforceClient, SalesforceError } from './client.js';
import { checkFields } from './lead.js';
import { readLastRun, readSettings, SETTINGS_KEY } from './settings.js';
const include = { lead: { include: { participation: { include: { customer: { select: { mobileLast4: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } } };
const view = ({ lead: { customerName, participation: p }, ...o }) => ({
    id: o.id, status: o.status, customer: customerName, mobile: maskMobile(p.customer.mobileLast4), reference: p.reference, campaign: p.campaignDealer.campaign.name, dealer: p.campaignDealer.dealer.name,
    registeredAt: p.createdAt.toISOString(), salesforceLeadId: o.salesforceLeadId, attempts: o.attempts, error: o.lastError, syncedAt: o.syncedAt?.toISOString() ?? null,
    nextAttemptAt: o.status === 'PENDING' || o.status === 'RETRY_SCHEDULED' ? o.nextAttemptAt.toISOString() : null,
});
let SalesforceService = class SalesforceService {
    database;
    client;
    audit;
    config;
    constructor(database, client, audit, config) {
        this.database = database;
        this.client = client;
        this.audit = audit;
        this.config = config;
    }
    async overview(admin) {
        const db = this.database.client;
        const dealerId = dealerFilter(admin);
        const where = dealerId ? { lead: { participation: { dealerId } } } : {};
        const [groups, last, lastRun, { settings }] = await Promise.all([
            db.salesforceSyncOutbox.groupBy({ by: ['status'], where, _count: true }), db.salesforceSyncOutbox.aggregate({ where, _max: { syncedAt: true } }), readLastRun(db), readSettings(db),
        ]);
        const counts = { PENDING: 0, PROCESSING: 0, SUCCESS: 0, RETRY_SCHEDULED: 0, FAILED: 0 };
        for (const g of groups)
            counts[g.status] = g._count;
        const manage = admin.permissions.has('salesforce.manage');
        return {
            enabled: settings.enabled, counts, lastSyncedAt: last._max.syncedAt?.toISOString() ?? null, lastRun: manage ? lastRun : null, settings: manage ? settings : null,
            connection: manage ? { ready: this.client.ready, address: this.config.SALESFORCE_LOGIN_URL ?? null, apiVersion: this.config.SALESFORCE_API_VERSION } : null,
        };
    }
    async leads(admin, q) {
        if (q.dealerId)
            requireDealer(admin, q.dealerId);
        const dealerId = q.dealerId ?? dealerFilter(admin);
        const where = {
            ...(q.status && { status: q.status === 'WAITING' ? { in: ['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'] } : q.status }),
            lead: { participation: { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }), ...(q.created && { createdAt: q.created }) }, ...(q.search && { OR: [{ customerName: { contains: q.search } }, { participation: { reference: { contains: q.search } } }] }) },
        };
        const { salesforceSyncOutbox } = this.database.client;
        return pageOf(q, salesforceSyncOutbox.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...slice(q) }).then(rows => rows.map(view)), salesforceSyncOutbox.count({ where }));
    }
    /** Signs in and compares the settings with the real Lead fields. Sends no lead. */
    async check(settings) {
        try {
            return checkFields(settings, await (await this.client.connect()).leadFields());
        }
        catch (error) {
            if (error instanceof SalesforceError)
                return { problems: [error.message], lengths: {} };
            throw error;
        }
    }
    /** Sending can only be switched on when the check finds nothing wrong. */
    async save(settings, admin, req) {
        const { problems, lengths } = settings.enabled ? await this.check(settings) : { problems: [], lengths: {} };
        if (problems.length)
            throw new AppError('VALIDATION_FAILED', 422, `Nothing was saved. ${problems.join(' ')}`);
        await this.database.client.$transaction(async (tx) => {
            const before = (await readSettings(tx)).settings;
            const value = { settings, lengths };
            await tx.systemSetting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value }, update: { value } });
            await this.audit.record(tx, req, { action: 'salesforce.settings', entityType: 'setting', entityId: SETTINGS_KEY, actorUserId: admin.userId, before, after: settings });
        });
        return settings;
    }
    /** Puts failed leads back in the queue: one, or all of them. */
    async retry(id, admin, req) {
        return this.database.client.$transaction(async (tx) => {
            const { count } = await tx.salesforceSyncOutbox.updateMany({ where: id ? { id, status: { in: ['FAILED', 'RETRY_SCHEDULED'] } } : { status: 'FAILED' }, data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() } });
            if (id && !count)
                throw new AppError('CONFLICT', 409, 'This lead is not waiting for a retry any more.');
            if (count)
                await this.audit.record(tx, req, { action: 'salesforce.retry', entityType: 'salesforce_lead', ...(id && { entityId: id }), actorUserId: admin.userId, after: { queued: count } });
            return { queued: count };
        });
    }
};
SalesforceService = __decorate([
    Injectable(),
    __param(3, Inject(CONFIG)),
    __metadata("design:paramtypes", [DatabaseService, SalesforceClient, AuditService, Object])
], SalesforceService);
export { SalesforceService };
//# sourceMappingURL=salesforce.service.js.map