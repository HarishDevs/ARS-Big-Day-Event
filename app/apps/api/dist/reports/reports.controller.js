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
import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { reportExportSchema, reportQuerySchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, AnyAdmin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DashboardService } from './dashboard.service.js';
import { ReportsService } from './reports.service.js';
const scopeSchema = z.object({ campaignId: z.uuid().optional(), dealerId: z.uuid().optional() });
let ReportsController = class ReportsController {
    dashboard;
    reports;
    constructor(dashboard, reports) {
        this.dashboard = dashboard;
        this.reports = reports;
    }
    /** Each part checks its own permission. */
    view(admin, q) { return this.dashboard.view(admin, q); }
    /** The service also checks the permission of the report that is asked for. */
    page(kind, q, admin) { return this.reports.page(kind, q, admin); }
    export(kind, q, admin, req) { return this.reports.export(kind, q, admin, req); }
};
__decorate([
    AnyAdmin(),
    Get('dashboard'),
    __param(0, Admin()),
    __param(1, Query(new ZodPipe(scopeSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], ReportsController.prototype, "view", null);
__decorate([
    RequirePermission('reports.view', 'salesforce.view', 'audit.view'),
    Get('reports/:kind'),
    __param(0, Param('kind')),
    __param(1, Query(new ZodPipe(reportQuerySchema))),
    __param(2, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], ReportsController.prototype, "page", null);
__decorate([
    RequirePermission('reports.view', 'salesforce.view', 'audit.view'),
    Post('reports/:kind/export'),
    HttpCode(200),
    __param(0, Param('kind')),
    __param(1, Body(new ZodPipe(reportExportSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], ReportsController.prototype, "export", null);
ReportsController = __decorate([
    Controller('admin'),
    __metadata("design:paramtypes", [DashboardService, ReportsService])
], ReportsController);
export { ReportsController };
//# sourceMappingURL=reports.controller.js.map