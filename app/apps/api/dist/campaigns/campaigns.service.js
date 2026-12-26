var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { CAMPAIGN_NEXT } from '@bigday/shared-types';
import { dealerFilter, requireDealer } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { pageOf, requireImages, slice, uniqueCode } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { CampaignClock } from './campaign-clock.service.js';
const CLOSED = ['COMPLETED', 'ARCHIVED'];
const conflict = (message, fields) => new AppError('CONFLICT', 409, message, fields);
const auditView = (c) => ({
    code: c.code, name: c.name, description: c.description, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(), status: c.status,
    winningStrategy: c.winningStrategy, reservationDays: c.reservationDays, registrationFields: c.registrationConfig ?? [], termsAndConditions: c.termsAndConditions,
});
const toData = ({ registrationFields, ...rest }) => ({ ...rest, registrationConfig: registrationFields });
let CampaignsService = class CampaignsService {
    database;
    audit;
    clock;
    constructor(database, audit, clock) {
        this.database = database;
        this.audit = audit;
        this.clock = clock;
    }
    async list(admin, q) {
        await this.clock.sync();
        const { campaign } = this.database.client;
        const where = {
            ...this.visible(admin), ...(q.status && { status: q.status }), ...(q.search && { OR: [{ name: { contains: q.search } }, { code: { contains: q.search } }] }),
        };
        const dealerId = dealerFilter(admin, 'campaigns.manage');
        const rows = campaign.findMany({
            where, orderBy: [{ startsAt: 'desc' }, { id: 'asc' }], ...slice(q),
            include: { _count: { select: { dealers: { where: { status: 'ACTIVE', ...(dealerId && { dealerId }) } } } } },
        });
        return pageOf(q, rows.then(list => list.map(c => ({
            id: c.id, code: c.code, name: c.name, status: c.status, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(), dealerCount: c._count.dealers,
        }))), campaign.count({ where }));
    }
    async one(id, admin) {
        await this.clock.sync();
        const dealerId = dealerFilter(admin, 'campaigns.manage');
        const c = await this.database.client.campaign.findFirst({
            where: { id, ...this.visible(admin) },
            include: { dealers: {
                    ...(dealerId && { where: { dealerId } }), orderBy: { dealer: { name: 'asc' } },
                    include: { dealer: { select: { id: true, code: true, name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE' } } } } },
                } },
        });
        if (!c)
            throw new AppError('NOT_FOUND', 404, 'Not found.');
        return {
            id: c.id, code: c.code, name: c.name, status: c.status, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(),
            description: c.description, termsAndConditions: c.termsAndConditions, registrationFields: (c.registrationConfig ?? []),
            reservationDays: c.reservationDays, winningStrategy: c.winningStrategy,
            dealers: c.dealers.map(d => ({ ...d.dealer, status: d.status, giftCount: d._count.gifts })),
        };
    }
    async create(input, admin, req) {
        const { code, ...rest } = input;
        const id = await uniqueCode(this.database.client.$transaction(async (tx) => {
            const c = await tx.campaign.create({ data: { code, ...toData(rest) } });
            await this.audit.record(tx, req, { action: 'campaign.create', entityType: 'campaign', entityId: c.id, actorUserId: admin.userId, after: auditView(c) });
            return c.id;
        }));
        return this.one(id, admin);
    }
    async update(id, input, admin, req) {
        await this.locked(id, async (tx, before) => {
            const started = before.status === 'ACTIVE' || before.status === 'PAUSED';
            if (started && input.startsAt.getTime() !== before.startsAt.getTime())
                throw conflict('The campaign has already started.', { startsAt: 'The start cannot be changed once the campaign has started.' });
            if (before.status !== 'DRAFT') {
                if (input.endsAt <= new Date())
                    throw conflict('The end must be in the future.', { endsAt: 'Choose a time in the future, or complete the campaign.' });
                if (!input.termsAndConditions)
                    throw conflict('Terms and conditions are needed.', { termsAndConditions: 'These are needed while the campaign is scheduled or running.' });
            }
            const after = await tx.campaign.update({ where: { id }, data: toData(input) });
            await this.audit.record(tx, req, { action: 'campaign.update', entityType: 'campaign', entityId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(after) });
        });
        return this.one(id, admin);
    }
    async setStatus(id, status, admin, req) {
        await this.clock.sync();
        await this.locked(id, async (tx, before) => {
            if (!CAMPAIGN_NEXT[before.status].includes(status))
                throw conflict(`A ${before.status.toLowerCase()} campaign cannot be changed to ${status.toLowerCase()}.`);
            if (status === 'SCHEDULED' || status === 'ACTIVE')
                await this.requireReady(tx, before, status);
            await tx.campaign.update({ where: { id }, data: { status } });
            await this.audit.record(tx, req, { action: 'campaign.status', entityType: 'campaign', entityId: id, actorUserId: admin.userId, before: { status: before.status }, after: { status } });
        }, true);
        return this.one(id, admin);
    }
    /** Dealers left out are removed, or switched off if gifts or visitors are already linked to them. */
    async setDealers(id, dealerIds, admin, req) {
        await this.locked(id, async (tx, campaign) => {
            const now = await tx.campaignDealer.findMany({ where: { campaignId: id }, include: { dealer: { select: { code: true } }, _count: { select: { gifts: true, participations: true, qrCodes: true } } } });
            const current = new Map(now.map(d => [d.dealerId, d]));
            const wanted = new Set(dealerIds);
            const on = dealerIds.filter(d => current.get(d)?.status !== 'ACTIVE');
            if (await tx.dealer.count({ where: { id: { in: on }, status: 'ACTIVE' } }) !== on.length)
                throw new AppError('VALIDATION_FAILED', 422, 'One of these dealers is inactive or no longer exists.', { dealerIds: 'One of these dealers is inactive or no longer exists.' });
            if (campaign.status !== 'DRAFT' && !dealerIds.length)
                throw conflict('Keep at least one dealer in this campaign.');
            const off = now.filter(d => !wanted.has(d.dealerId));
            const used = off.filter(d => d._count.gifts + d._count.participations + d._count.qrCodes > 0).map(d => d.dealerId);
            const unused = off.map(d => d.dealerId).filter(d => !used.includes(d));
            await tx.campaignDealer.deleteMany({ where: { campaignId: id, dealerId: { in: unused } } });
            await tx.campaignDealer.updateMany({ where: { campaignId: id, dealerId: { in: used } }, data: { status: 'INACTIVE' } });
            await tx.campaignDealer.updateMany({ where: { campaignId: id, dealerId: { in: on } }, data: { status: 'ACTIVE' } });
            await tx.campaignDealer.createMany({ data: on.filter(d => !current.has(d)).map(dealerId => ({ campaignId: id, dealerId })) });
            const codes = await tx.dealer.findMany({ where: { id: { in: dealerIds } }, select: { code: true }, orderBy: { code: 'asc' } });
            await this.audit.record(tx, req, {
                action: 'campaign.dealers', entityType: 'campaign', entityId: id, actorUserId: admin.userId,
                before: { dealers: now.filter(d => d.status === 'ACTIVE').map(d => d.dealer.code).sort() }, after: { dealers: codes.map(d => d.code) },
            });
        });
        return this.one(id, admin);
    }
    async wheel(campaignId, dealerId, admin) {
        requireDealer(admin, dealerId, 'campaigns.manage');
        await this.database.client.campaignDealer.findUniqueOrThrow({ where: { campaignId_dealerId: { campaignId, dealerId } } });
        const rows = await this.database.client.campaignGift.findMany({ where: { campaignId, dealerId }, include: { gift: true }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }] });
        return rows.map(r => ({
            giftId: r.giftId, code: r.gift.code, name: r.gift.name, image: imageRef(r.gift.imageId),
            displayName: r.displayName, displayImage: imageRef(r.displayImageId), weight: r.weight, status: r.status,
        }));
    }
    /** Gifts left out are removed, or switched off if they already have stock records. */
    async setWheel(campaignId, dealerId, input, admin, req) {
        await this.locked(campaignId, async (tx, campaign) => {
            const links = await tx.campaignDealer.findMany({ where: { campaignId, OR: [{ dealerId }, ...(input.copyToAll ? [{ status: 'ACTIVE' }] : [])] }, include: { dealer: { select: { code: true } } } });
            if (!links.some(l => l.dealerId === dealerId))
                throw new AppError('NOT_FOUND', 404, 'Not found.');
            if (campaign.status !== 'DRAFT' && !input.gifts.some(g => g.status === 'ACTIVE'))
                throw conflict('Keep at least one active gift while the campaign is scheduled or running.');
            await requireImages(tx, Object.fromEntries(input.gifts.map((g, i) => [`gifts.${i}.displayImageId`, g.displayImageId])));
            const dealerIds = links.map(l => l.dealerId);
            const rows = await tx.campaignGift.findMany({ where: { campaignId, dealerId: { in: dealerIds } }, include: { gift: { select: { code: true } }, inventory: { select: { id: true } } } });
            const gifts = new Map((await tx.giftMaster.findMany({ where: { id: { in: input.gifts.map(g => g.giftId) } } })).map(g => [g.id, g]));
            const create = [];
            const remove = [];
            const switchOff = [];
            for (const target of dealerIds) {
                const own = new Map(rows.filter(r => r.dealerId === target).map(r => [r.giftId, r]));
                for (const [displayOrder, g] of input.gifts.entries()) {
                    const row = own.get(g.giftId);
                    own.delete(g.giftId);
                    const data = { displayName: g.displayName, displayImageId: g.displayImageId, weight: g.weight, status: g.status, displayOrder };
                    if (!row) {
                        if (gifts.get(g.giftId)?.status !== 'ACTIVE')
                            throw new AppError('VALIDATION_FAILED', 422, 'One of these gifts is inactive or no longer exists.', { gifts: 'One of these gifts is inactive or no longer exists.' });
                        create.push({ campaignId, dealerId: target, giftId: g.giftId, ...data });
                    }
                    else if (Object.entries(data).some(([k, v]) => row[k] !== v))
                        await tx.campaignGift.update({ where: { id: row.id }, data });
                }
                for (const row of own.values())
                    (row.inventory ? switchOff : remove).push(row.id);
            }
            await tx.campaignGift.deleteMany({ where: { id: { in: remove } } });
            await tx.campaignGift.updateMany({ where: { id: { in: switchOff } }, data: { status: 'INACTIVE', displayOrder: 1000 } });
            await tx.campaignGift.createMany({ data: create });
            await this.audit.record(tx, req, {
                action: 'campaign.wheel', entityType: 'campaign', entityId: campaignId, dealerId, actorUserId: admin.userId,
                before: { gifts: rows.filter(r => r.dealerId === dealerId).map(r => ({ code: r.gift.code, weight: r.weight, status: r.status })) },
                after: { dealers: links.map(l => l.dealer.code), gifts: input.gifts.map(g => ({ code: gifts.get(g.giftId).code, weight: g.weight, status: g.status })) },
            });
        });
        return this.wheel(campaignId, dealerId, admin);
    }
    /** Coordinators see the campaigns of their dealers. */
    visible(admin) {
        const dealerId = dealerFilter(admin, 'campaigns.manage');
        return dealerId ? { dealers: { some: { dealerId } } } : {};
    }
    async requireReady(tx, c, status) {
        const now = new Date();
        if (c.endsAt <= now)
            throw conflict('The end date has passed. Change it first.');
        if (status === 'ACTIVE' && c.startsAt > now)
            throw conflict('The start is still in the future. Schedule the campaign, or change the start.');
        if (!c.termsAndConditions)
            throw conflict('Add the terms and conditions first.');
        const dealers = await tx.campaignDealer.findMany({ where: { campaignId: c.id, status: 'ACTIVE' }, select: { dealer: { select: { name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE' } } } } } });
        if (!dealers.length)
            throw conflict('Add at least one dealer first.');
        const empty = dealers.filter(d => !d._count.gifts).map(d => d.dealer.name);
        if (empty.length)
            throw conflict(`Add gifts first for: ${empty.slice(0, 5).join(', ')}${empty.length > 5 ? ` and ${empty.length - 5} more` : ''}.`);
    }
    /** One change to a campaign at a time. */
    locked(id, work, evenIfClosed = false) {
        return retryDeadlock(() => this.database.client.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`;
            const campaign = await tx.campaign.findUniqueOrThrow({ where: { id } });
            if (!evenIfClosed && CLOSED.includes(campaign.status))
                throw conflict('This campaign is finished and can no longer be changed.');
            await work(tx, campaign);
        }, { timeout: 30_000 }));
    }
};
CampaignsService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, AuditService, CampaignClock])
], CampaignsService);
export { CampaignsService };
//# sourceMappingURL=campaigns.service.js.map