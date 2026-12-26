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
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { dealerCreateSchema, dealerUpdateSchema } from '@bigday/validation';
import { Admin, dealerFilter, requireDealer, RequirePermission } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { listSchema, pageOf, slice, uniqueCode } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
const select = { id: true, code: true, name: true, city: true, status: true };
const auditView = ({ code, name, address, city, state, contactPerson, email, status }) => ({ code, name, address, city, state, contactPerson, email, status });
let DealersController = class DealersController {
    database;
    crypto;
    audit;
    constructor(database, crypto, audit) {
        this.database = database;
        this.crypto = crypto;
        this.audit = audit;
    }
    list(admin, q) {
        const id = dealerFilter(admin, 'dealers.manage');
        const where = {
            ...(id && { id }), ...(q.status && { status: q.status }),
            ...(q.search && { OR: [{ name: { contains: q.search } }, { code: { contains: q.search } }, { city: { contains: q.search } }] }),
        };
        const { dealer } = this.database.client;
        return pageOf(q, dealer.findMany({ where, select, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...slice(q) }), dealer.count({ where }));
    }
    async one(admin, id) {
        requireDealer(admin, id, 'dealers.manage');
        return this.view(await this.database.client.dealer.findUniqueOrThrow({ where: { id } }), admin);
    }
    create({ mobile, ...data }, admin, req) {
        return uniqueCode(this.database.client.$transaction(async (tx) => {
            const dealer = await tx.dealer.create({ data: { ...data, mobileEncrypted: mobile && this.crypto.encrypt(mobile) } });
            await this.audit.record(tx, req, { action: 'dealer.create', entityType: 'dealer', entityId: dealer.id, dealerId: dealer.id, actorUserId: admin.userId, after: auditView(dealer) });
            return this.view(dealer, admin);
        }));
    }
    update(id, { mobile, ...data }, admin, req) {
        return this.database.client.$transaction(async (tx) => {
            const before = await tx.dealer.findUniqueOrThrow({ where: { id } });
            const dealer = await tx.dealer.update({ where: { id }, data: { ...data, mobileEncrypted: mobile && this.crypto.encrypt(mobile) } });
            await this.audit.record(tx, req, { action: 'dealer.update', entityType: 'dealer', entityId: id, dealerId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(dealer) });
            return this.view(dealer, admin);
        });
    }
    view(d, admin) {
        return { id: d.id, ...auditView(d), mobile: d.mobileEncrypted && admin.permissions.has('dealers.manage') ? this.crypto.decrypt(d.mobileEncrypted) : null };
    }
};
__decorate([
    RequirePermission('dealers.view'),
    Get(),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(listSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], DealersController.prototype, "list", null);
__decorate([
    RequirePermission('dealers.view'),
    Get(':id'),
    __param(0, Admin()),
    __param(1, Param('id', ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], DealersController.prototype, "one", null);
__decorate([
    RequirePermission('dealers.manage'),
    Post(),
    __param(0, Body(new ZodPipe(dealerCreateSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], DealersController.prototype, "create", null);
__decorate([
    RequirePermission('dealers.manage'),
    Put(':id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(dealerUpdateSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", Promise)
], DealersController.prototype, "update", null);
DealersController = __decorate([
    Controller('admin/dealers'),
    __metadata("design:paramtypes", [DatabaseService, CryptoService, AuditService])
], DealersController);
export { DealersController };
//# sourceMappingURL=dealers.controller.js.map