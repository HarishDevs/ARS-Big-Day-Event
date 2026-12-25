import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { SalesforceSettings } from '@bigday/shared-types';
import { pageSchema, salesforceSettingsSchema } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SalesforceService } from './salesforce.service.js';
import { SalesforceSync } from './sync.service.js';

const listSchema = pageSchema.extend({ search: z.string().trim().max(100).default(''), campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), status: z.enum(['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'FAILED']).optional() });

@Controller('admin/salesforce')
export class SalesforceController {
  constructor(private readonly salesforce: SalesforceService, private readonly sync: SalesforceSync) {}

  @RequirePermission('salesforce.view') @Get()
  overview(@Admin() admin: AdminAccess) { return this.salesforce.overview(admin); }
  @RequirePermission('salesforce.view') @Get('leads')
  leads(@Admin() admin: AdminAccess, @Query(new ZodPipe(listSchema)) q: z.output<typeof listSchema>) { return this.salesforce.leads(admin, q); }
  @RequirePermission('salesforce.manage') @Put('settings')
  save(@Body(new ZodPipe(salesforceSettingsSchema)) body: SalesforceSettings, @Admin() admin: AdminAccess, @Req() req: Request) { return this.salesforce.save(body, admin, req); }
  @RequirePermission('salesforce.manage') @Post('check') @HttpCode(200)
  async check(@Body(new ZodPipe(salesforceSettingsSchema)) body: SalesforceSettings) { return { problems: (await this.salesforce.check(body)).problems }; }
  /** A short run, so the browser is not kept waiting. */
  @RequirePermission('salesforce.manage') @Post('run') @HttpCode(200)
  run() { return this.sync.run({ leads: 25, seconds: 25 }); }
  @RequirePermission('salesforce.manage') @Post('retry-failed') @HttpCode(200)
  retryAll(@Admin() admin: AdminAccess, @Req() req: Request) { return this.salesforce.retry(null, admin, req); }
  @RequirePermission('salesforce.manage') @Post('leads/:id/retry') @HttpCode(200)
  retry(@Param('id', ParseUUIDPipe) id: string, @Admin() admin: AdminAccess, @Req() req: Request) { return this.salesforce.retry(id, admin, req); }
}
