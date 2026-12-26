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
import { normalizeMobile } from '@bigday/validation';
import { dealerFilter, requireDealer } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';
const include = {
    closedBy: { select: { name: true } },
    spinResult: { include: { participation: { include: { customer: { select: { name: true, mobileLast4: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } },
};
const view = ({ spinResult: { giftName, participation: p }, ...i }) => ({
    id: i.id, status: i.status, reference: p.reference, gift: giftName, customer: p.customer.name, mobile: `••••••${p.customer.mobileLast4}`,
    campaign: p.campaignDealer.campaign.name, dealer: p.campaignDealer.dealer.name,
    reservedAt: i.reservedAt.toISOString(), expiresAt: i.expiresAt?.toISOString() ?? null, closedAt: i.closedAt?.toISOString() ?? null, closedBy: i.closedBy?.name ?? null, remarks: i.remarks,
});
const ENDED = { ISSUED: 'This gift has already been given.', CANCELLED: 'This reservation was cancelled.', EXPIRED: 'The time to collect this gift has passed.', RESERVED: 'The time to collect this gift has passed.' };
let CollectionsService = class CollectionsService {
    database;
    stock;
    audit;
    crypto;
    constructor(database, stock, audit, crypto) {
        this.database = database;
        this.stock = stock;
        this.audit = audit;
        this.crypto = crypto;
    }
    async list(admin, q) {
        await this.stock.expireDue();
        if (q.dealerId)
            requireDealer(admin, q.dealerId);
        const dealerId = q.dealerId ?? dealerFilter(admin);
        const mobile = normalizeMobile(q.search);
        const participation = {
            ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }),
            ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ reference: { contains: q.search } }, { customer: { name: { contains: q.search } } }] })),
        };
        const where = { ...(q.status && { status: q.status }), spinResult: { participation } };
        const { giftIssuance } = this.database.client;
        return pageOf(q, giftIssuance.findMany({ where, include, orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }], ...slice(q) }).then(rows => rows.map(view)), giftIssuance.count({ where }));
    }
    /** Asking twice for the same thing is not an error: the second request changes nothing and gets the same answer. */
    async close(id, status, remarks, admin, req) {
        const found = await this.database.client.giftIssuance.findUnique({ where: { id }, select: { spinResult: { select: { participation: { select: { dealerId: true, reference: true } } } } } });
        if (!found)
            throw new AppError('NOT_FOUND', 404, 'Not found.');
        const { dealerId, reference } = found.spinResult.participation;
        requireDealer(admin, dealerId);
        const changed = await this.stock.transaction(async (tx) => {
            if (!await this.stock.close(tx, id, status, { actorUserId: admin.userId, remarks }))
                return false;
            await this.audit.record(tx, req, { action: status === 'ISSUED' ? 'gift.issue' : 'gift.cancel', entityType: 'collection', entityId: id, dealerId, actorUserId: admin.userId, before: { status: 'RESERVED' }, after: { status, reference, remarks } });
            return true;
        });
        const now = view(await this.database.client.giftIssuance.findUniqueOrThrow({ where: { id }, include }));
        if (!changed && now.status !== status)
            throw new AppError('CONFLICT', 409, ENDED[now.status]);
        return now;
    }
};
CollectionsService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, StockService, AuditService, CryptoService])
], CollectionsService);
export { CollectionsService };
//# sourceMappingURL=collections.service.js.map