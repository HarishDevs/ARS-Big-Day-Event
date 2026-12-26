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
import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { brandingSchema } from '@bigday/validation';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { BrandingService } from './branding.service.js';
let BrandingController = class BrandingController {
    branding;
    constructor(branding) {
        this.branding = branding;
    }
    fallback() { return this.branding.view(); }
    saveFallback(body, admin, req) { return this.branding.save(undefined, body, admin, req); }
    campaign(id) { return this.branding.view(id); }
    saveCampaign(id, body, admin, req) { return this.branding.save(id, body, admin, req); }
};
__decorate([
    Get('default'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], BrandingController.prototype, "fallback", null);
__decorate([
    Put('default'),
    __param(0, Body(new ZodPipe(brandingSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], BrandingController.prototype, "saveFallback", null);
__decorate([
    Get('campaigns/:id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], BrandingController.prototype, "campaign", null);
__decorate([
    Put('campaigns/:id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(brandingSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], BrandingController.prototype, "saveCampaign", null);
BrandingController = __decorate([
    RequirePermission('branding.manage'),
    Controller('admin/branding'),
    __metadata("design:paramtypes", [BrandingService])
], BrandingController);
export { BrandingController };
//# sourceMappingURL=branding.controller.js.map