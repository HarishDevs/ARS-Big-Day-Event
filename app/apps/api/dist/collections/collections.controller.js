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
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { collectionCancelSchema, collectionIssueSchema, pageSchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CollectionsService } from './collections.service.js';
const listSchema = pageSchema.extend({
    search: z.string().trim().max(100).default(''), campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), status: z.enum(['RESERVED', 'ISSUED', 'CANCELLED', 'EXPIRED']).optional(),
});
let CollectionsController = class CollectionsController {
    collections;
    constructor(collections) {
        this.collections = collections;
    }
    list(admin, q) { return this.collections.list(admin, q); }
    issue(id, body, admin, req) { return this.collections.close(id, 'ISSUED', body.remarks, admin, req); }
    cancel(id, body, admin, req) { return this.collections.close(id, 'CANCELLED', body.remarks, admin, req); }
};
__decorate([
    RequirePermission('collections.issue'),
    Get(),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(listSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], CollectionsController.prototype, "list", null);
__decorate([
    RequirePermission('collections.issue'),
    Post(':id/issue'),
    HttpCode(200),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(collectionIssueSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CollectionsController.prototype, "issue", null);
__decorate([
    RequirePermission('collections.cancel'),
    Post(':id/cancel'),
    HttpCode(200),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(collectionCancelSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CollectionsController.prototype, "cancel", null);
CollectionsController = __decorate([
    Controller('admin/collections'),
    __metadata("design:paramtypes", [CollectionsService])
], CollectionsController);
export { CollectionsController };
//# sourceMappingURL=collections.controller.js.map