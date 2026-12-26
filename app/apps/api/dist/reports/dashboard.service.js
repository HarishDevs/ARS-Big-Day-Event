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
import { Prisma } from '@bigday/database';
import { dealerFilter, requireDealer } from '../access/access.js';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { CONFIG } from '../common/config.js';
import { dayOf, startOfDay } from '../common/days.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';
import { readSettings } from '../salesforce/settings.js';
import { sqlScope, utc } from './sql.js';
const DAYS = 14;
let DashboardService = class DashboardService {
    database;
    clock;
    stock;
    config;
    constructor(database, clock, stock, config) {
        this.database = database;
        this.clock = clock;
        this.stock = stock;
        this.config = config;
    }
    async view(admin, q) {
        if (q.dealerId)
            requireDealer(admin, q.dealerId, 'campaigns.manage');
        await this.clock.sync();
        await this.stock.expireDue();
        const may = (p) => admin.permissions.has(p);
        // One after the other, because the host allows few database connections.
        return {
            campaigns: await this.campaigns(admin, q),
            activity: may('reports.view') ? await this.activity(admin, q) : null,
            stock: may('inventory.view') ? await this.stockNow(admin, q) : null,
            salesforce: may('salesforce.view') ? await this.salesforce(admin, q) : null,
            setup: may('campaigns.manage') ? await this.setup() : null,
            system: may('users.manage') ? await this.system() : null,
        };
    }
    scope(admin, { campaignId, dealerId }) {
        // Someone who is both a Branding Admin and a coordinator may name any dealer for campaigns, but not for customers and stock.
        const mine = dealerFilter(admin);
        return { ...(dealerId ? { dealerId: !mine || mine.in.includes(dealerId) ? dealerId : { in: [] } } : mine && { dealerId: mine }), ...(campaignId && { campaignId }) };
    }
    async campaigns(admin, { campaignId, dealerId }) {
        const mine = dealerId ?? dealerFilter(admin, 'campaigns.manage');
        const rows = await this.database.client.campaign.groupBy({ by: ['status'], _count: true, where: { ...(campaignId && { id: campaignId }), ...(mine && { dealers: { some: { dealerId: mine, status: 'ACTIVE' } } }) } });
        return { total: rows.reduce((sum, r) => sum + r._count, 0), active: rows.find(r => r.status === 'ACTIVE')?._count ?? 0 };
    }
    async activity(admin, q) {
        const db = this.database.client;
        const scope = this.scope(admin, q);
        const statuses = await db.giftIssuance.groupBy({ by: ['status'], _count: true, where: { spinResult: { participation: scope } } });
        const of = (...wanted) => statuses.filter(s => wanted.includes(s.status)).reduce((sum, s) => sum + s._count, 0);
        const zone = this.config.BUSINESS_TIMEZONE;
        const today = dayOf(new Date(), zone);
        const starts = Array.from({ length: DAYS }, (_, i) => startOfDay(today, zone, i - DAYS + 1));
        const slot = Prisma.join(starts.map(s => Prisma.sql `(p.created_at >= ${utc(s)})`), ' + ');
        const rows = await db.$queryRaw `SELECT ${slot} AS slot, COUNT(*) AS n FROM participations p WHERE p.created_at >= ${utc(starts[0])} AND ${sqlScope(scope, 'p')} GROUP BY 1`;
        const count = new Map(rows.map(r => [Number(r.slot), Number(r.n)]));
        return {
            customers: await db.participation.count({ where: scope }), spins: of('RESERVED', 'ISSUED', 'CANCELLED', 'EXPIRED'), waiting: of('RESERVED'), given: of('ISSUED'), returned: of('CANCELLED', 'EXPIRED'),
            daily: starts.map((s, i) => ({ day: dayOf(s, zone), customers: count.get(i + 1) ?? 0 })),
        };
    }
    /** Counts the same gifts as the Stock page, so the numbers match its list. */
    async stockNow(admin, q) {
        const db = this.database.client;
        const where = { ...this.scope(admin, q), ...(!q.campaignId && { campaignDealer: { campaign: { status: { not: 'ARCHIVED' } } } }) };
        const { _sum } = await db.dealerGiftInventory.aggregate({ where: { campaignGift: where }, _sum: { available: true, reserved: true } });
        const outOfStock = await db.campaignGift.count({ where: { ...where, OR: [{ inventory: { is: null } }, { inventory: { is: { available: 0 } } }] } });
        return { available: _sum.available ?? 0, reserved: _sum.reserved ?? 0, outOfStock };
    }
    async salesforce(admin, q) {
        const rows = await this.database.client.salesforceSyncOutbox.groupBy({ by: ['status'], _count: true, where: { lead: { participation: this.scope(admin, q) } } });
        const of = (...wanted) => rows.filter(r => wanted.includes(r.status)).reduce((sum, r) => sum + r._count, 0);
        return { waiting: of('PENDING', 'PROCESSING', 'RETRY_SCHEDULED'), failed: of('FAILED') };
    }
    /** What still has to be done before each coming or running campaign is ready. */
    async setup() {
        const db = this.database.client;
        const campaigns = await db.campaign.findMany({
            where: { status: { in: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED'] } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 100,
            select: { id: true, name: true, termsAndConditions: true, dealers: { where: { status: 'ACTIVE' }, select: { dealer: { select: { name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE' } } } } } } },
        });
        const attention = campaigns.map(({ id, name, termsAndConditions, dealers }) => {
            const bare = dealers.filter(d => !d._count.gifts).map(d => d.dealer.name);
            return { id, name, problems: [...(termsAndConditions ? [] : ['No terms and conditions.']), ...(dealers.length ? [] : ['No dealers.']), ...(bare.length ? [`No gifts for ${bare.slice(0, 3).join(', ')}${bare.length > 3 ? ` and ${bare.length - 3} more` : ''}.`] : [])] };
        }).filter(c => c.problems.length);
        return {
            dealers: await db.dealer.count({ where: { status: 'ACTIVE' } }), gifts: await db.giftMaster.count({ where: { status: 'ACTIVE' } }),
            giftsWithoutPicture: await db.giftMaster.count({ where: { status: 'ACTIVE', imageId: null } }), attention,
        };
    }
    async system() {
        const db = this.database.client;
        return {
            users: await db.user.count({ where: { status: 'ACTIVE' } }), adminSignIn: !!this.config.FIREBASE_PROJECT_ID,
            customerCodes: { none: 'OFF', file: 'TEST' }[this.config.SMS_PROVIDER], salesforce: (await readSettings(db)).settings.enabled,
        };
    }
};
DashboardService = __decorate([
    Injectable(),
    __param(3, Inject(CONFIG)),
    __metadata("design:paramtypes", [DatabaseService, CampaignClock, StockService, Object])
], DashboardService);
export { DashboardService };
//# sourceMappingURL=dashboard.service.js.map