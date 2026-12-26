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
import { campaignCreateSchema, campaignDealersSchema, campaignStatusSchema, campaignUpdateSchema, pageSchema, wheelSchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CampaignsService } from './campaigns.service.js';
const querySchema = pageSchema.extend({ search: z.string().trim().max(100).default(''), status: campaignStatusSchema.shape.status.optional() });
const Id = () => Param('id', ParseUUIDPipe);
const DealerId = () => Param('dealerId', ParseUUIDPipe);
let CampaignsController = class CampaignsController {
    campaigns;
    constructor(campaigns) {
        this.campaigns = campaigns;
    }
    list(admin, q) { return this.campaigns.list(admin, q); }
    one(id, admin) { return this.campaigns.one(id, admin); }
    create(body, admin, req) { return this.campaigns.create(body, admin, req); }
    update(id, body, admin, req) { return this.campaigns.update(id, body, admin, req); }
    status(id, body, admin, req) { return this.campaigns.setStatus(id, body.status, admin, req); }
    dealers(id, body, admin, req) { return this.campaigns.setDealers(id, body.dealerIds, admin, req); }
    wheel(id, dealerId, admin) { return this.campaigns.wheel(id, dealerId, admin); }
    setWheel(id, dealerId, body, admin, req) { return this.campaigns.setWheel(id, dealerId, body, admin, req); }
};
__decorate([
    RequirePermission('campaigns.view'),
    Get(),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(querySchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "list", null);
__decorate([
    RequirePermission('campaigns.view'),
    Get(':id'),
    __param(0, Id()),
    __param(1, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "one", null);
__decorate([
    RequirePermission('campaigns.manage'),
    Post(),
    __param(0, Body(new ZodPipe(campaignCreateSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "create", null);
__decorate([
    RequirePermission('campaigns.manage'),
    Put(':id'),
    __param(0, Id()),
    __param(1, Body(new ZodPipe(campaignUpdateSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "update", null);
__decorate([
    RequirePermission('campaigns.manage'),
    Put(':id/status'),
    __param(0, Id()),
    __param(1, Body(new ZodPipe(campaignStatusSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "status", null);
__decorate([
    RequirePermission('campaigns.manage'),
    Put(':id/dealers'),
    __param(0, Id()),
    __param(1, Body(new ZodPipe(campaignDealersSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "dealers", null);
__decorate([
    RequirePermission('campaigns.view'),
    Get(':id/dealers/:dealerId/gifts'),
    __param(0, Id()),
    __param(1, DealerId()),
    __param(2, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "wheel", null);
__decorate([
    RequirePermission('campaigns.manage'),
    Put(':id/dealers/:dealerId/gifts'),
    __param(0, Id()),
    __param(1, DealerId()),
    __param(2, Body(new ZodPipe(wheelSchema))),
    __param(3, Admin()),
    __param(4, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "setWheel", null);
CampaignsController = __decorate([
    Controller('admin/campaigns'),
    __metadata("design:paramtypes", [CampaignsService])
], CampaignsController);
export { CampaignsController };
//# sourceMappingURL=campaigns.controller.js.map