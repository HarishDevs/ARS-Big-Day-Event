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
import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { pageSchema, stockAddSchema, stockCountSchema, stockTransferSchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { InventoryService } from './inventory.service.js';
const paging = pageSchema.extend({ campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), giftId: z.uuid().optional() });
const listSchema = paging.extend({ search: z.string().trim().max(100).default(''), stock: z.enum(['IN', 'OUT']).optional() });
const ledgerSchema = paging.extend({ type: z.enum(['ALLOCATE', 'RECEIVE', 'ADJUST', 'TRANSFER_IN', 'TRANSFER_OUT', 'RESERVE', 'ISSUE', 'RELEASE']).optional() });
let InventoryController = class InventoryController {
    inventory;
    constructor(inventory) {
        this.inventory = inventory;
    }
    list(admin, q) { return this.inventory.list(admin, q); }
    ledger(admin, q) { return this.inventory.ledger(admin, q); }
    check(admin) { return this.inventory.check(admin); }
    add(body, admin, req) { return this.inventory.add(body, admin, req); }
    count(body, admin, req) { return this.inventory.count(body, admin, req); }
    transfer(body, admin, req) { return this.inventory.transfer(body, admin, req); }
};
__decorate([
    RequirePermission('inventory.view'),
    Get(),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(listSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "list", null);
__decorate([
    RequirePermission('inventory.view'),
    Get('ledger'),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(ledgerSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "ledger", null);
__decorate([
    RequirePermission('inventory.manage'),
    Get('check'),
    __param(0, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "check", null);
__decorate([
    RequirePermission('inventory.manage'),
    Post('add'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(stockAddSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "add", null);
__decorate([
    RequirePermission('inventory.manage'),
    Post('count'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(stockCountSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "count", null);
__decorate([
    RequirePermission('inventory.transfer'),
    Post('transfers'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(stockTransferSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], InventoryController.prototype, "transfer", null);
InventoryController = __decorate([
    Controller('admin/inventory'),
    __metadata("design:paramtypes", [InventoryService])
], InventoryController);
export { InventoryController };
//# sourceMappingURL=inventory.controller.js.map