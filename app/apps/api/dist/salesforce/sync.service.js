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
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { DatabaseService } from '../database/database.module.js';
import { SalesforceClient, SalesforceError } from './client.js';
import { buildLead, leadInclude } from './lead.js';
import { readSettings, RUN_KEY } from './settings.js';
const MINUTE = 60_000;
/** A run that was cut off leaves its lead locked. After this time another run takes it over. */
const ABANDONED = 10 * MINUTE;
/** 5 minutes, then 10, 20, 40 and so on, up to 12 hours. */
export const waitAfter = (attempt) => Math.min(5 * MINUTE * 2 ** (attempt - 1), 12 * 60 * MINUTE);
/** Sends waiting leads. Safe to run several times at once: each lead is claimed by one run. */
let SalesforceSync = class SalesforceSync {
    database;
    client;
    crypto;
    config;
    logger = new Logger('Salesforce');
    constructor(database, client, crypto, config) {
        this.database = database;
        this.client = client;
        this.crypto = crypto;
        this.config = config;
    }
    /** Stops at whichever limit comes first. */
    async run({ leads, seconds }) {
        const result = { at: new Date().toISOString(), sent: 0, failed: 0, later: 0, error: null };
        const stored = await readSettings(this.database.client);
        if (!stored.settings.enabled)
            return { ...result, error: 'Sending to Salesforce is switched off.' };
        const until = Date.now() + seconds * 1000;
        const runId = randomUUID();
        let connection;
        try {
            while (result.sent + result.failed + result.later < leads && Date.now() < until) {
                if (!await this.next())
                    break;
                // Signing in comes before claiming, so a wrong password does not use up a lead's attempts.
                connection ??= await this.client.connect();
                const job = await this.claim(runId);
                if (!job)
                    continue;
                const error = await this.send(connection, job, stored);
                if (!error)
                    result.sent++;
                else if (error.effect === 'final' || job.attempts >= stored.settings.maxAttempts)
                    result.failed++;
                else
                    result.later++;
                if (error?.effect === 'stop')
                    throw error;
            }
        }
        catch (error) {
            if (!(error instanceof SalesforceError))
                throw error;
            result.error = `${error.code}: ${error.message}`.slice(0, 500);
            this.logger.warn(`Sending stopped: ${error.code}`);
        }
        const value = { ...result };
        await this.database.client.systemSetting.upsert({ where: { key: RUN_KEY }, create: { key: RUN_KEY, value }, update: { value } });
        return result;
    }
    next() {
        const now = Date.now();
        return this.database.client.salesforceSyncOutbox.findFirst({
            where: { OR: [{ status: { in: ['PENDING', 'RETRY_SCHEDULED'] }, nextAttemptAt: { lte: new Date(now) } }, { status: 'PROCESSING', lockedAt: { lt: new Date(now - ABANDONED) } }] },
            orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
        });
    }
    /** Null when another run was quicker. */
    async claim(runId) {
        const job = await this.next();
        if (!job)
            return null;
        const { id, leadId, status, attempts, lockedAt } = job;
        // New for every attempt, so a run that was given up cannot overwrite the result of the one that replaced it.
        const lock = `${runId.slice(0, 8)}-${randomUUID()}`;
        const { count } = await this.database.client.salesforceSyncOutbox.updateMany({ where: { id, status, attempts, lockedAt }, data: { status: 'PROCESSING', attempts: attempts + 1, lockedAt: new Date(), lockedBy: lock, resend: false } });
        return count ? { id, leadId, attempts: attempts + 1, lock } : null;
    }
    async send(connection, job, { settings, lengths }) {
        const db = this.database.client;
        const mine = { id: job.id, lockedBy: job.lock };
        const lead = await db.customerLead.findUniqueOrThrow({ where: { id: job.leadId }, include: leadInclude });
        const mobile = this.crypto.decrypt(lead.participation.customer.mobileEncrypted);
        const free = { lockedAt: null, lockedBy: null };
        try {
            const salesforceLeadId = await connection.upsertLead(settings.externalIdField, lead.participation.reference, buildLead(lead, mobile, settings, lengths, this.config.BUSINESS_TIMEZONE));
            await db.salesforceSyncLog.create({ data: { outboxId: job.id, attempt: job.attempts, status: 'SUCCESS' } });
            const done = { ...free, salesforceLeadId, lastError: null, syncedAt: new Date() };
            const { count } = await db.salesforceSyncOutbox.updateMany({ where: { ...mine, resend: false }, data: { ...done, status: 'SUCCESS' } });
            // The customer spun while the lead was on its way.
            if (!count)
                await db.salesforceSyncOutbox.updateMany({ where: mine, data: { ...done, status: 'PENDING', attempts: 0, nextAttemptAt: new Date() } });
            return null;
        }
        catch (error) {
            if (!(error instanceof SalesforceError))
                throw error;
            const status = error.effect === 'final' || job.attempts >= settings.maxAttempts ? 'FAILED' : 'RETRY_SCHEDULED';
            const personal = [mobile, mobile.slice(-10), lead.customerName, lead.city, ...Object.values((lead.extraFields ?? {}))];
            const message = withoutPersonal(error.message, personal);
            await db.salesforceSyncLog.create({ data: { outboxId: job.id, attempt: job.attempts, status, httpStatus: error.http, errorCode: error.code, errorMessage: message } });
            await db.salesforceSyncOutbox.updateMany({ where: mine, data: { ...free, status, lastError: `${error.code}: ${message}`, nextAttemptAt: new Date(Date.now() + waitAfter(job.attempts)) } });
            return new SalesforceError(error.code, message, error.effect, error.http);
        }
    }
};
SalesforceSync = __decorate([
    Injectable(),
    __param(3, Inject(CONFIG)),
    __metadata("design:paramtypes", [DatabaseService, SalesforceClient, CryptoService, Object])
], SalesforceSync);
export { SalesforceSync };
/** Salesforce can repeat what was sent in its messages. */
function withoutPersonal(message, personal) {
    let text = message;
    for (const value of personal)
        if (value && value.length > 1)
            text = text.replaceAll(value, '…');
    return text.replace(/\d{6,}/g, '…').slice(0, 500);
}
//# sourceMappingURL=sync.service.js.map