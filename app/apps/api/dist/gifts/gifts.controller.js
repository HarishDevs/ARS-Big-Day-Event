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
import { giftCreateSchema, giftUpdateSchema } from '@bigday/validation';
import { Admin, RequirePermission } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { listSchema, pageOf, requireImages, slice, uniqueCode } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
const view = ({ id, code, name, description, category, sku, externalReference, status, imageId }) => ({ id, code, name, description, category, sku, externalReference, status, image: imageRef(imageId) });
const auditView = ({ code, name, description, category, sku, externalReference, status, imageId }) => ({ code, name, description, category, sku, externalReference, status, imageId });
let GiftsController = class GiftsController {
    database;
    audit;
    constructor(database, audit) {
        this.database = database;
        this.audit = audit;
    }
    list(q) {
        const where = { ...(q.status && { status: q.status }), ...(q.search && { OR: [{ name: { contains: q.search } }, { code: { contains: q.search } }, { category: { contains: q.search } }] }) };
        const { giftMaster } = this.database.client;
        return pageOf(q, giftMaster.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...slice(q) }).then(rows => rows.map(view)), giftMaster.count({ where }));
    }
    create(data, admin, req) {
        return uniqueCode(this.database.client.$transaction(async (tx) => {
            await requireImages(tx, { imageId: data.imageId });
            const gift = await tx.giftMaster.create({ data });
            await this.audit.record(tx, req, { action: 'gift.create', entityType: 'gift', entityId: gift.id, actorUserId: admin.userId, after: auditView(gift) });
            return view(gift);
        }));
    }
    update(id, data, admin, req) {
        return this.database.client.$transaction(async (tx) => {
            const before = await tx.giftMaster.findUniqueOrThrow({ where: { id } });
            await requireImages(tx, { imageId: data.imageId });
            const gift = await tx.giftMaster.update({ where: { id }, data });
            await this.audit.record(tx, req, { action: 'gift.update', entityType: 'gift', entityId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(gift) });
            return view(gift);
        });
    }
};
__decorate([
    RequirePermission('gifts.view'),
    Get(),
    __param(0, Query(new ZodPipe(listSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], GiftsController.prototype, "list", null);
__decorate([
    RequirePermission('gifts.manage'),
    Post(),
    __param(0, Body(new ZodPipe(giftCreateSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], GiftsController.prototype, "create", null);
__decorate([
    RequirePermission('gifts.manage'),
    Put(':id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(giftUpdateSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", Promise)
], GiftsController.prototype, "update", null);
GiftsController = __decorate([
    Controller('admin/gifts'),
    __metadata("design:paramtypes", [DatabaseService, AuditService])
], GiftsController);
export { GiftsController };
//# sourceMappingURL=gifts.controller.js.map