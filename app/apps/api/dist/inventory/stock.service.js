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
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
const inc = (increment) => ({ increment });
/** What each movement does to the totals. The database refuses any other combination. */
function effect({ type, quantity: q }) {
    switch (type) {
        case 'ALLOCATE': return { allocated: inc(q), available: inc(q) };
        case 'RECEIVE': return { received: inc(q), available: inc(q) };
        case 'ADJUST': return { adjusted: inc(q), available: inc(q) };
        case 'TRANSFER_IN': return { transferIn: inc(q), available: inc(q) };
        case 'TRANSFER_OUT': return { transferOut: inc(q), available: inc(-q) };
        case 'RESERVE': return { reserved: inc(q), available: inc(-q) };
        // The unit left "available" when it was reserved, so collection does not touch it.
        case 'ISSUE': return { reserved: inc(-q), issued: inc(q) };
        case 'RELEASE': return { reserved: inc(-q), available: inc(q) };
    }
}
/** The stock that must be there for the movement to be possible. */
function needs({ type, quantity: q }) {
    if (type === 'RESERVE' || type === 'TRANSFER_OUT')
        return { available: { gte: q } };
    if (type === 'ISSUE' || type === 'RELEASE')
        return { reserved: { gte: q } };
    return type === 'ADJUST' && q < 0 ? { available: { gte: -q } } : {};
}
/** The only code that changes stock totals. Every change writes a ledger row in the same transaction. */
let StockService = class StockService {
    database;
    constructor(database) {
        this.database = database;
    }
    /** Runs the work in one transaction, again if MySQL breaks a deadlock. */
    transaction(work) {
        return retryDeadlock(() => this.database.client.$transaction(work, { maxWait: 10_000, timeout: 20_000 }));
    }
    /** Returns the new totals, or null when there is not enough stock. */
    async move(tx, inventoryId, change, why) {
        const row = await this.apply(tx, inventoryId, change);
        if (row)
            await this.log(tx, row, change, why);
        return row;
    }
    /**
     * Reserves one unit for a participation and records the win. Returns null, having changed nothing, if the gift has just run out:
     * the caller then draws again from the other gifts.
     */
    async reserve(tx, win) {
        const change = { type: 'RESERVE', quantity: 1 };
        const row = await this.apply(tx, win.inventoryId, change);
        if (!row)
            return null;
        const { reservationDays, ...spin } = win;
        const { id: spinResultId } = await tx.spinResult.create({ data: spin });
        const now = new Date();
        const issuance = await tx.giftIssuance.create({ data: { spinResultId, reservedAt: now, expiresAt: reservationDays ? new Date(now.getTime() + reservationDays * 86_400_000) : null } });
        await this.log(tx, row, change, { key: `reserve:${issuance.id}`, spinResultId });
        return { spinResultId, issuanceId: issuance.id };
    }
    /** Ends a reservation. False if someone else has already ended it, in which case nothing changes. */
    async close(tx, issuanceId, status, by = {}) {
        const now = new Date();
        // Taking the row this way means that only one of several simultaneous requests can succeed.
        const { count } = await tx.giftIssuance.updateMany({
            where: { id: issuanceId, status: 'RESERVED', ...(status === 'EXPIRED' && { expiresAt: { lte: now } }), ...(status === 'ISSUED' && { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }) },
            data: { status, closedAt: now, closedById: by.actorUserId ?? null, remarks: by.remarks ?? null },
        });
        if (!count)
            return false;
        const { spinResult } = await tx.giftIssuance.findUniqueOrThrow({ where: { id: issuanceId }, select: { spinResult: { select: { id: true, inventoryId: true } } } });
        const moved = await this.move(tx, spinResult.inventoryId, { type: status === 'ISSUED' ? 'ISSUE' : 'RELEASE', quantity: 1 }, {
            key: `${status === 'ISSUED' ? 'issue' : 'release'}:${issuanceId}`, spinResultId: spinResult.id, reason: by.remarks ?? (status === 'EXPIRED' ? 'Not collected in time' : null), ...(by.actorUserId && { actorUserId: by.actorUserId }),
        });
        if (!moved)
            throw new Error(`Reservation ${issuanceId} has no reserved stock`);
        return true;
    }
    /** Returns uncollected gifts to stock once their time is up. Called before stock is read or won, so it needs no scheduled job. */
    async expireDue() {
        const due = await this.database.client.giftIssuance.findMany({
            where: { status: 'RESERVED', expiresAt: { lte: new Date() } }, orderBy: { expiresAt: 'asc' }, take: 50,
            select: { id: true, spinResult: { select: { participation: { select: { dealerId: true, reference: true } } } } },
        });
        for (const { id, spinResult: { participation } } of due) {
            await this.transaction(async (tx) => {
                if (await this.close(tx, id, 'EXPIRED'))
                    await tx.auditLog.create({ data: { action: 'gift.expire', entityType: 'collection', entityId: id, dealerId: participation.dealerId, before: { status: 'RESERVED' }, after: { status: 'EXPIRED', reference: participation.reference, by: 'date' } } });
            });
        }
    }
    async apply(tx, id, change) {
        if (!Number.isSafeInteger(change.quantity) || change.quantity === 0 || (change.quantity < 0 && change.type !== 'ADJUST'))
            throw new AppError('VALIDATION_FAILED', 422, 'Enter a whole number.');
        // Checks and changes in a single statement, so two requests cannot both take the last unit.
        const { count } = await tx.dealerGiftInventory.updateMany({ where: { id, ...needs(change) }, data: effect(change) });
        return count ? tx.dealerGiftInventory.findUniqueOrThrow({ where: { id } }) : null;
    }
    async log(tx, row, { type, quantity }, { key, ...why }) {
        await tx.inventoryTransaction.create({ data: { inventoryId: row.id, type, quantity, availableAfter: row.available, reservedAfter: row.reserved, issuedAfter: row.issued, idempotencyKey: key, ...why } });
    }
};
StockService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService])
], StockService);
export { StockService };
//# sourceMappingURL=stock.service.js.map