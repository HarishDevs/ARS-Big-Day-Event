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
import { REPORTS, reportInfo, ROLES } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { maskMobile } from '@bigday/validation';
import { dealerFilter, requireDealer } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { dayOf, startOfDay } from '../common/days.js';
import { slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { SalesforceService } from '../salesforce/salesforce.service.js';
import { toCsv } from './csv.js';
import { sqlScope, utc } from './sql.js';
const text = (label) => ({ label, type: 'text' });
const num = (label) => ({ label, type: 'number' });
const date = (label) => ({ label, type: 'date' });
const iso = (d) => d?.toISOString() ?? null;
/** Keeps memory and file size within what shared hosting allows. */
export const MAX_EXPORT = 20_000;
const BATCH = 1000;
let ReportsService = class ReportsService {
    database;
    stock;
    inventory;
    salesforce;
    audit;
    crypto;
    config;
    constructor(database, stock, inventory, salesforce, audit, crypto, config) {
        this.database = database;
        this.stock = stock;
        this.inventory = inventory;
        this.salesforce = salesforce;
        this.audit = audit;
        this.crypto = crypto;
        this.config = config;
    }
    async page(kind, input, admin) {
        const { report, query } = this.prepare(kind, input, admin);
        const { page, pageSize } = input;
        await this.stock.expireDue();
        const { rows, total } = await this.find(report, admin, { ...query, page, pageSize });
        return { columns: this.columns(report, query), items: rows, total, page, pageSize };
    }
    async export(kind, input, admin, req) {
        const { report, query } = this.prepare(kind, input, admin);
        await this.stock.expireDue();
        const columns = this.columns(report, query);
        const mobiles = !!reportInfo(report).mobiles;
        const rows = [];
        for (let page = 1;; page++) {
            const found = await this.find(report, admin, { ...query, page, pageSize: BATCH });
            if (found.total > MAX_EXPORT)
                throw new AppError('VALIDATION_FAILED', 422, `This is ${found.total.toLocaleString('en-IN')} lines. A file can hold ${MAX_EXPORT.toLocaleString('en-IN')}. Choose a shorter period or one campaign.`);
            rows.push(...(mobiles ? await this.withFullMobiles(columns, found.rows) : found.rows));
            if (found.rows.length < BATCH)
                break;
        }
        // The search text is left out, because it can be a customer's name.
        const { search, ...filters } = input;
        await this.audit.record(this.database.client, req, { action: 'report.export', entityType: 'report', entityId: report, ...(input.dealerId && { dealerId: input.dealerId }), actorUserId: admin.userId, after: { rows: rows.length, searched: !!search, ...(mobiles && { fullMobiles: true }), ...filters } });
        return { fileName: `big-day-${report}-${dayOf(new Date(), this.config.BUSINESS_TIMEZONE)}.csv`, rows: rows.length, content: toCsv(columns, rows, this.config.BUSINESS_TIMEZONE) };
    }
    /** Only for downloads. Takes rows this person may already see. Ten digits, because Excel would read +91 as a formula. */
    async withFullMobiles(columns, rows) {
        const mobile = columns.findIndex(c => c.label === 'Mobile'), reference = columns.findIndex(c => c.label === 'Reference');
        const found = await this.database.client.participation.findMany({ where: { reference: { in: rows.map(r => String(r[reference])) } }, select: { reference: true, customer: { select: { mobileEncrypted: true } } } });
        const numbers = new Map(found.map(p => [p.reference, this.crypto.decrypt(p.customer.mobileEncrypted).slice(-10)]));
        return rows.map(r => r.with(mobile, numbers.get(String(r[reference])) ?? r[mobile]));
    }
    /** Checks that this person may see this report with these filters. */
    prepare(kind, input, admin) {
        if (!Object.hasOwn(REPORTS, kind))
            throw new AppError('NOT_FOUND', 404, 'Not found.');
        const report = kind;
        const info = reportInfo(report);
        if (!admin.permissions.has(info.permission))
            throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
        if (input.dealerId)
            requireDealer(admin, input.dealerId);
        const { from, to, search, campaignId, dealerId } = input;
        if (from && to && from > to)
            throw new AppError('VALIDATION_FAILED', 422, 'The first date must not be after the last date.');
        const options = Object.keys(info.choice?.options ?? {});
        const choice = input.choice || (info.choice && !info.choice.all ? options[0] : undefined);
        if (choice && !options.includes(choice))
            throw new AppError('VALIDATION_FAILED', 422, 'Please choose from the list.');
        const zone = this.config.BUSINESS_TIMEZONE;
        // Without a last date it ends now, so that new customers do not shift the pages of a download.
        return { report, query: { search, choice, campaignId, dealerId, created: { ...(from && { gte: startOfDay(from, zone) }), lt: to ? startOfDay(to, zone, 1) : new Date() } } };
    }
    find(kind, admin, q) {
        switch (kind) {
            case 'performance': return this.performance(admin, q);
            case 'customers': return this.customers(admin, q);
            case 'gifts': return this.gifts(admin, q);
            case 'salesforce': return this.leads(admin, q);
            case 'users': return this.users(q);
            case 'audit': return this.log(q);
        }
    }
    columns(kind, { choice }) {
        switch (kind) {
            case 'performance': return [...(choice === 'dealer' ? [] : [text('Campaign'), text('Campaign code')]), ...(choice === 'campaign' ? [] : [text('Dealer'), text('Dealer code')]), num('Customers'), num('Spins'), num('Waiting'), num('Given'), num('Cancelled'), num('Not collected in time')];
            case 'customers': return [text('Customer'), text('Mobile'), text('Reference'), text('Campaign'), text('Dealer'), date('Registered'), text('Customer type'), text('City'), text('Gift'), text('Gift status'), date('Won'), date('Closed'), text('Closed by'), text('Remarks')];
            case 'gifts': return [text('Gift'), text('Gift code'), text('Campaign'), text('Dealer'), num('Total'), num('Available'), num('Reserved'), num('Given'), num('Used %')];
            case 'salesforce': return [text('Customer'), text('Mobile'), text('Reference'), text('Campaign'), text('Dealer'), date('Registered'), text('Status'), num('Tries'), text('Salesforce Lead ID'), date('Sent'), text('Error')];
            case 'users': return [text('User'), text('Status'), text('Roles'), date('Last sign-in'), num('Sign-ins'), num('Changes')];
            case 'audit': return [date('When'), text('User'), text('Action'), text('Record'), text('Dealer'), text('Details')];
        }
    }
    scope(admin, q) {
        const dealerId = q.dealerId ?? dealerFilter(admin);
        return { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }) };
    }
    /** Dealers and campaigns without any customers are listed too. */
    async performance(admin, q) {
        const db = this.database.client;
        const like = `%${q.search.replace(/[\\%_]/g, '\\$&')}%`;
        const from = Prisma.sql `FROM campaign_dealers cd JOIN campaigns c ON c.id = cd.campaign_id JOIN dealers d ON d.id = cd.dealer_id
      LEFT JOIN participations p ON p.campaign_id = cd.campaign_id AND p.dealer_id = cd.dealer_id AND p.created_at < ${utc(q.created.lt)} ${q.created.gte ? Prisma.sql `AND p.created_at >= ${utc(q.created.gte)}` : Prisma.empty}
      LEFT JOIN spin_results s ON s.participation_id = p.id LEFT JOIN gift_issuances g ON g.spin_result_id = s.id
      WHERE ${sqlScope(this.scope(admin, q), 'cd')} AND (c.name LIKE ${like} OR c.code LIKE ${like} OR d.name LIKE ${like} OR d.code LIKE ${like})`;
        const by = q.choice === 'campaign' ? Prisma.sql `c.id` : q.choice === 'dealer' ? Prisma.sql `d.id` : Prisma.sql `c.id, d.id`;
        const { skip, take } = slice(q);
        const rows = await db.$queryRaw `
      SELECT MIN(c.name) AS campaign, MIN(c.code) AS campaignCode, MIN(d.name) AS dealer, MIN(d.code) AS dealerCode, COUNT(p.id) AS customers, COUNT(s.id) AS spins,
        COALESCE(SUM(g.status = 'RESERVED'), 0) AS waiting, COALESCE(SUM(g.status = 'ISSUED'), 0) AS given, COALESCE(SUM(g.status = 'CANCELLED'), 0) AS cancelled, COALESCE(SUM(g.status = 'EXPIRED'), 0) AS expired
      ${from} GROUP BY ${by} ORDER BY customers DESC, campaign, dealer, ${by} LIMIT ${take} OFFSET ${skip}`;
        const [count] = await db.$queryRaw `SELECT COUNT(DISTINCT ${by}) AS n ${from}`;
        return {
            total: Number(count.n),
            rows: rows.map(r => [...(q.choice === 'dealer' ? [] : [r.campaign, r.campaignCode]), ...(q.choice === 'campaign' ? [] : [r.dealer, r.dealerCode]), ...['customers', 'spins', 'waiting', 'given', 'cancelled', 'expired'].map(k => Number(r[k]))]),
        };
    }
    async customers(admin, q) {
        const { participation } = this.database.client;
        const where = {
            ...this.scope(admin, q), createdAt: q.created, ...(q.search && { OR: [{ reference: { contains: q.search } }, { lead: { customerName: { contains: q.search } } }] }),
            ...(q.choice === 'NONE' ? { spinResult: { is: null } } : q.choice && { spinResult: { is: { issuance: { is: { status: q.choice } } } } }),
        };
        const rows = await participation.findMany({
            where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            include: {
                lead: { select: { customerName: true, customerType: true, city: true } }, customer: { select: { name: true, mobileLast4: true } }, spinResult: { include: { issuance: { include: { closedBy: { select: { name: true } } } } } },
                campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } },
            },
        });
        const { options } = REPORTS.customers.choice;
        return {
            total: await participation.count({ where }),
            rows: rows.map(({ lead, customer, spinResult: s, campaignDealer: { campaign, dealer }, ...p }) => [
                lead?.customerName ?? customer.name, maskMobile(customer.mobileLast4), p.reference, campaign.name, dealer.name, iso(p.createdAt), lead?.customerType ?? null, lead?.city ?? null,
                s?.giftName ?? null, options[s?.issuance?.status ?? 'NONE'], iso(s?.createdAt), iso(s?.issuance?.closedAt), s?.issuance?.closedBy?.name ?? null, s?.issuance?.remarks ?? null,
            ]),
        };
    }
    async gifts(admin, { choice, created: _, ...q }) {
        const { items, total } = await this.inventory.list(admin, { ...q, stock: choice });
        return { total, rows: items.map(r => [r.gift.name, r.gift.code, r.campaign.name, r.dealer.name, r.total, r.available, r.reserved, r.issued, r.total ? Math.round(((r.reserved + r.issued) / r.total) * 100) : 0]) };
    }
    async leads(admin, { choice, ...q }) {
        const { items, total } = await this.salesforce.leads(admin, { ...q, status: choice });
        const { options } = REPORTS.salesforce.choice;
        return { total, rows: items.map(l => [l.customer, l.mobile, l.reference, l.campaign, l.dealer, l.registeredAt, options[l.status === 'SUCCESS' || l.status === 'FAILED' ? l.status : 'WAITING'], l.attempts, l.salesforceLeadId, l.syncedAt, l.status === 'SUCCESS' ? null : l.error]) };
    }
    async users(q) {
        const db = this.database.client;
        const where = q.search ? { name: { contains: q.search } } : {};
        const users = await db.user.findMany({ where, ...slice(q), orderBy: [{ name: 'asc' }, { id: 'asc' }], include: { roles: { select: { role: { select: { code: true } } } } } });
        const actions = await db.auditLog.groupBy({ by: ['actorUserId', 'action'], _count: true, where: { actorUserId: { in: users.map(u => u.id) }, createdAt: q.created } });
        const sum = (id, wanted) => actions.filter(a => a.actorUserId === id && wanted(a.action)).reduce((n, a) => n + a._count, 0);
        return {
            total: await db.user.count({ where }),
            rows: users.map(u => [u.name, u.status === 'ACTIVE' ? 'Active' : 'Inactive', u.roles.map(r => ROLES[r.role.code]).join(', '), iso(u.lastLoginAt), sum(u.id, a => a === 'auth.sign_in'), sum(u.id, a => !a.startsWith('auth.') && !a.startsWith('report.'))]),
        };
    }
    async log(q) {
        const { auditLog } = this.database.client;
        const where = { createdAt: q.created, ...(q.choice && { action: { startsWith: `${q.choice}.` } }), ...(q.search && { OR: [{ actor: { name: { contains: q.search } } }, { entityId: q.search }] }) };
        const rows = await auditLog.findMany({ where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: { name: true } }, dealer: { select: { name: true } } } });
        return { total: await auditLog.count({ where }), rows: rows.map(r => [iso(r.createdAt), r.actor?.name ?? 'System', r.action, r.entityId ? `${r.entityType} ${r.entityId}` : r.entityType, r.dealer?.name ?? null, changes(r.before, r.after)]) };
    }
};
ReportsService = __decorate([
    Injectable(),
    __param(6, Inject(CONFIG)),
    __metadata("design:paramtypes", [DatabaseService, StockService, InventoryService, SalesforceService,
        AuditService, CryptoService, Object])
], ReportsService);
export { ReportsService };
const show = (value) => { const s = value === undefined || value === null ? 'none' : typeof value === 'string' ? value : JSON.stringify(value); return s.length > 120 ? `${s.slice(0, 119)}…` : s; };
/** "status: ACTIVE → PAUSED". Values that stayed the same are left out. */
export function changes(before, after) {
    const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const a = object(before), b = object(after);
    const parts = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => (k in a && k in b ? `${k}: ${show(a[k])} → ${show(b[k])}` : k in a ? `${k} was ${show(a[k])}` : `${k}: ${show(b[k])}`));
    const all = parts.join('; ');
    return all.length > 900 ? `${all.slice(0, 899)}…` : all;
}
//# sourceMappingURL=reports.service.js.map