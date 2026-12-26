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
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { pageSchema, salesforceSettingsSchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SalesforceService } from './salesforce.service.js';
import { SalesforceSync } from './sync.service.js';
const listSchema = pageSchema.extend({ search: z.string().trim().max(100).default(''), campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), status: z.enum(['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'FAILED']).optional() });
let SalesforceController = class SalesforceController {
    salesforce;
    sync;
    constructor(salesforce, sync) {
        this.salesforce = salesforce;
        this.sync = sync;
    }
    overview(admin) { return this.salesforce.overview(admin); }
    leads(admin, q) { return this.salesforce.leads(admin, q); }
    save(body, admin, req) { return this.salesforce.save(body, admin, req); }
    async check(body) { return { problems: (await this.salesforce.check(body)).problems }; }
    /** A short run, so the browser is not kept waiting. */
    run() { return this.sync.run({ leads: 25, seconds: 25 }); }
    retryAll(admin, req) { return this.salesforce.retry(null, admin, req); }
    retry(id, admin, req) { return this.salesforce.retry(id, admin, req); }
};
__decorate([
    RequirePermission('salesforce.view'),
    Get(),
    __param(0, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "overview", null);
__decorate([
    RequirePermission('salesforce.view'),
    Get('leads'),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(listSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "leads", null);
__decorate([
    RequirePermission('salesforce.manage'),
    Put('settings'),
    __param(0, Body(new ZodPipe(salesforceSettingsSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "save", null);
__decorate([
    RequirePermission('salesforce.manage'),
    Post('check'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(salesforceSettingsSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], SalesforceController.prototype, "check", null);
__decorate([
    RequirePermission('salesforce.manage'),
    Post('run'),
    HttpCode(200),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "run", null);
__decorate([
    RequirePermission('salesforce.manage'),
    Post('retry-failed'),
    HttpCode(200),
    __param(0, Admin()),
    __param(1, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "retryAll", null);
__decorate([
    RequirePermission('salesforce.manage'),
    Post('leads/:id/retry'),
    HttpCode(200),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], SalesforceController.prototype, "retry", null);
SalesforceController = __decorate([
    Controller('admin/salesforce'),
    __metadata("design:paramtypes", [SalesforceService, SalesforceSync])
], SalesforceController);
export { SalesforceController };
//# sourceMappingURL=salesforce.controller.js.map