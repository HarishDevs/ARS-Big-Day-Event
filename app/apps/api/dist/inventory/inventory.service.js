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
import { dealerFilter, requireDealer } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { StockService } from './stock.service.js';
const conflict = (message, fields) => new AppError('CONFLICT', 409, message, fields);
let InventoryService = class InventoryService {
    database;
    stock;
    audit;
    constructor(database, stock, audit) {
        this.database = database;
        this.stock = stock;
        this.audit = audit;
    }
    /** Every gift on a dealer's wheel, also those that never had stock. */
    async list(admin, q) {
        await this.stock.expireDue();
        const where = {
            ...this.scope(admin, q), ...(q.campaignId ? {} : { campaignDealer: { campaign: { status: { not: 'ARCHIVED' } } } }),
            ...(q.search && { gift: { OR: [{ name: { contains: q.search } }, { code: { contains: q.search } }] } }),
            ...(q.stock === 'IN' && { inventory: { is: { available: { gt: 0 } } } }),
            ...(q.stock === 'OUT' && { OR: [{ inventory: { is: null } }, { inventory: { is: { available: 0 } } }] }),
        };
        const { campaignGift } = this.database.client;
        const rows = campaignGift.findMany({
            where, ...slice(q), orderBy: [{ campaignDealer: { campaign: { startsAt: 'desc' } } }, { campaignId: 'asc' }, { campaignDealer: { dealer: { name: 'asc' } } }, { dealerId: 'asc' }, { displayOrder: 'asc' }, { id: 'asc' }],
            include: { inventory: true, gift: true, campaignDealer: { select: { status: true, campaign: { select: { id: true, code: true, name: true, status: true } }, dealer: { select: { id: true, code: true, name: true } } } } },
        });
        return pageOf(q, rows.then(list => list.map(({ gift, inventory, campaignDealer: { campaign, dealer, status: dealerStatus }, status, displayImageId }) => ({
            campaign, dealer, gift: { id: gift.id, code: gift.code, name: gift.name, image: imageRef(displayImageId ?? gift.imageId) }, onWheel: status === 'ACTIVE' && dealerStatus === 'ACTIVE',
            ...totals(inventory),
        }))), campaignGift.count({ where }));
    }
    async ledger(admin, q) {
        await this.stock.expireDue();
        const where = { inventory: this.scope(admin, q), ...(q.type && { type: q.type }) };
        const { inventoryTransaction } = this.database.client;
        const rows = inventoryTransaction.findMany({
            where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            include: {
                actor: { select: { name: true } }, transfer: { select: { reference: true } }, spinResult: { select: { participation: { select: { reference: true } } } },
                inventory: { select: { campaignGift: { select: { gift: { select: { name: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } },
            },
        });
        return pageOf(q, rows.then(list => list.map(r => ({
            id: r.id, at: r.createdAt.toISOString(), type: r.type, quantity: r.quantity, availableAfter: r.availableAfter, reservedAfter: r.reservedAfter, issuedAfter: r.issuedAfter,
            campaign: r.inventory.campaignGift.campaignDealer.campaign.name, dealer: r.inventory.campaignGift.campaignDealer.dealer.name, gift: r.inventory.campaignGift.gift.name,
            by: r.actor?.name ?? null, reason: r.reason, reference: r.transfer?.reference ?? r.spinResult?.participation.reference ?? null,
        }))), inventoryTransaction.count({ where }));
    }
    /** The first stock is the allocation; anything added later is a receipt. */
    add(input, admin, req) {
        return this.change('add', input, admin, async (tx, row, campaign) => {
            this.requireOpen(campaign);
            const type = row.allocated === 0 ? 'ALLOCATE' : 'RECEIVE';
            const after = await this.stock.move(tx, row.id, { type, quantity: input.quantity }, { key: `add:${input.requestId}`, actorUserId: admin.userId, reason: input.reason });
            await this.record(tx, req, admin, 'inventory.add', row, after, { type, quantity: input.quantity, reason: input.reason });
            return after;
        });
    }
    /** Corrects the stock to what was counted at the dealer. Reserved gifts are still there, so they are part of the count. */
    count(input, admin, req) {
        return this.change('count', input, admin, async (tx, row) => {
            const present = row.available + row.reserved;
            if (present !== input.expected)
                throw conflict('The stock changed while you were counting. Close this and count again.');
            const difference = input.counted - present;
            if (row.available + difference < 0)
                throw conflict(`${row.reserved} are reserved for winners, so the count cannot be lower than that. Cancel reservations first.`, { counted: `Enter at least ${row.reserved}.` });
            const after = difference ? await this.stock.move(tx, row.id, { type: 'ADJUST', quantity: difference }, { key: `count:${input.requestId}`, actorUserId: admin.userId, reason: input.reason }) : row;
            await this.record(tx, req, admin, 'inventory.count', row, after, { counted: input.counted, difference, reason: input.reason });
            return after;
        });
    }
    transfer(input, admin, req) {
        const { requestId: id, campaignId, fromDealerId, toDealerId, reason } = input;
        requireDealer(admin, fromDealerId);
        requireDealer(admin, toDealerId);
        return this.stock.transaction(async (tx) => {
            const campaign = await this.lock(tx, campaignId);
            const done = await tx.inventoryTransfer.findUnique({ where: { id } });
            if (done) {
                if (done.actorUserId !== admin.userId || done.campaignId !== campaignId || done.fromDealerId !== fromDealerId || done.toDealerId !== toDealerId)
                    throw conflict('This request was already used.');
                return { reference: done.reference };
            }
            this.requireOpen(campaign);
            const reference = `TR-${id.replaceAll('-', '').slice(-12).toUpperCase()}`;
            await tx.inventoryTransfer.create({ data: { id, reference, campaignId, fromDealerId, toDealerId, actorUserId: admin.userId, reason } });
            for (const { giftId, quantity } of [...input.items].sort((a, b) => a.giftId.localeCompare(b.giftId))) {
                const from = await this.row(tx, { campaignId, dealerId: fromDealerId, giftId });
                const to = await this.row(tx, { campaignId, dealerId: toDealerId, giftId }, 'The other dealer does not have this gift on their wheel. Add it there first.');
                const why = { transferId: id, actorUserId: admin.userId, reason };
                if (!await this.stock.move(tx, from.id, { type: 'TRANSFER_OUT', quantity }, { ...why, key: `transfer:${id}:${from.id}` }))
                    throw conflict('There is not enough available stock.', { quantity: `Only ${from.available} available.` });
                await this.stock.move(tx, to.id, { type: 'TRANSFER_IN', quantity }, { ...why, key: `transfer:${id}:${to.id}` });
                await tx.inventoryTransferItem.create({ data: { transferId: id, fromInventoryId: from.id, quantity } });
            }
            for (const dealerId of [fromDealerId, toDealerId])
                await this.audit.record(tx, req, { action: 'inventory.transfer', entityType: 'transfer', entityId: id, dealerId, actorUserId: admin.userId, after: { reference, campaignId, fromDealerId, toDealerId, items: input.items, reason } });
            return { reference };
        });
    }
    /** Adds up the ledger again and compares it with the totals. */
    async check(admin) {
        const db = this.database.client;
        return db.$transaction(async (tx) => {
            const where = this.scope(admin, {});
            const rows = await tx.dealerGiftInventory.findMany({ where, include: { campaignGift: { select: { gift: { select: { name: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } });
            const sums = await tx.inventoryTransaction.groupBy({ by: ['inventoryId', 'type'], where: { inventory: where }, _sum: { quantity: true } });
            const sum = new Map(sums.map(s => [`${s.inventoryId}:${s.type}`, s._sum.quantity ?? 0]));
            const wrong = rows.filter(r => {
                const of = (type) => sum.get(`${r.id}:${type}`) ?? 0;
                return r.allocated !== of('ALLOCATE') || r.received !== of('RECEIVE') || r.adjusted !== of('ADJUST') || r.transferIn !== of('TRANSFER_IN') || r.transferOut !== of('TRANSFER_OUT')
                    || r.issued !== of('ISSUE') || r.reserved !== of('RESERVE') - of('ISSUE') - of('RELEASE');
            });
            return { checked: rows.length, wrong: wrong.map(({ campaignGift: { gift, campaignDealer } }) => ({ campaign: campaignDealer.campaign.name, dealer: campaignDealer.dealer.name, gift: gift.name })) };
        }, { isolationLevel: 'RepeatableRead', timeout: 20_000 });
    }
    scope(admin, q) {
        if (q.dealerId)
            requireDealer(admin, q.dealerId);
        const dealerId = q.dealerId ?? dealerFilter(admin);
        return { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }), ...(q.giftId && { giftId: q.giftId }) };
    }
    /** Applies a change once per request ID, however often it is sent. */
    async change(kind, input, admin, work) {
        requireDealer(admin, input.dealerId);
        return totals(await this.stock.transaction(async (tx) => {
            const campaign = await this.lock(tx, input.campaignId);
            const row = await this.row(tx, input);
            const done = await tx.inventoryTransaction.findUnique({ where: { idempotencyKey: `${kind}:${input.requestId}` } });
            if (!done)
                return work(tx, row, campaign);
            if (done.inventoryId !== row.id || done.actorUserId !== admin.userId)
                throw conflict('This request was already used.');
            return row;
        }));
    }
    /** Stock changes by people go one at a time per campaign. Winning and collecting do not wait for this. */
    async lock(tx, id) {
        await tx.$queryRaw `SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`;
        return tx.campaign.findUniqueOrThrow({ where: { id } });
    }
    requireOpen(campaign) {
        if (campaign.status === 'COMPLETED' || campaign.status === 'ARCHIVED')
            throw conflict('This campaign is finished, so stock can no longer be added or moved.');
    }
    /** Locks and reads the latest totals, creating an empty row the first time. */
    async row(tx, { campaignId, dealerId, giftId }, missing = 'This gift is not on this dealer\'s wheel.') {
        if (!await tx.campaignGift.findUnique({ where: { dealerId_campaignId_giftId: { dealerId, campaignId, giftId } } }))
            throw conflict(missing);
        await tx.dealerGiftInventory.createMany({ data: { campaignId, dealerId, giftId }, skipDuplicates: true });
        // A plain read could show totals from before the lock, so the values come from the locking read itself.
        const [now] = await tx.$queryRaw `SELECT id, allocated, available, reserved FROM dealer_gift_inventory WHERE dealer_id = ${dealerId} AND campaign_id = ${campaignId} AND gift_id = ${giftId} FOR UPDATE`;
        const rest = await tx.dealerGiftInventory.findFirst({ where: { dealerId, campaignId, giftId } });
        return { ...rest, ...now };
    }
    record(tx, req, admin, action, before, after, details) {
        return this.audit.record(tx, req, { action, entityType: 'inventory', entityId: before.id, dealerId: before.dealerId, actorUserId: admin.userId, before: { available: before.available, reserved: before.reserved }, after: { available: after.available, reserved: after.reserved, ...details } });
    }
};
InventoryService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, StockService, AuditService])
], InventoryService);
export { InventoryService };
const totals = (i) => ({ total: i ? i.available + i.reserved + i.issued : 0, available: i?.available ?? 0, reserved: i?.reserved ?? 0, issued: i?.issued ?? 0 });
//# sourceMappingURL=inventory.service.js.map