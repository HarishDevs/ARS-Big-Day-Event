import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { reportExportSchema, reportQuerySchema } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, AnyAdmin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DashboardService } from './dashboard.service.js';
import { ReportsService } from './reports.service.js';

const scopeSchema = z.object({ campaignId: z.uuid().optional(), dealerId: z.uuid().optional() });

@Controller('admin')
export class ReportsController {
  constructor(private readonly dashboard: DashboardService, private readonly reports: ReportsService) {}

  /** Each part checks its own permission. */
  @AnyAdmin() @Get('dashboard')
  view(@Admin() admin: AdminAccess, @Query(new ZodPipe(scopeSchema)) q: z.output<typeof scopeSchema>) { return this.dashboard.view(admin, q); }
  /** The service also checks the permission of the report that is asked for. */
  @RequirePermission('reports.view', 'salesforce.view', 'audit.view', 'central.view') @Get('reports/:kind')
  page(@Param('kind') kind: string, @Query(new ZodPipe(reportQuerySchema)) q: z.output<typeof reportQuerySchema>, @Admin() admin: AdminAccess) { return this.reports.page(kind, q, admin); }
  @RequirePermission('reports.view', 'salesforce.view', 'audit.view', 'central.view') @Post('reports/:kind/export') @HttpCode(200)
  export(@Param('kind') kind: string, @Body(new ZodPipe(reportExportSchema)) q: z.output<typeof reportExportSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.reports.export(kind, q, admin, req); }
}
