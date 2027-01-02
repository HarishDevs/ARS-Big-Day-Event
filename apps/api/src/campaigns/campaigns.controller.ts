import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { campaignCopySchema, campaignCreateSchema, campaignDealersSchema, campaignStatusSchema, campaignUpdateSchema, pageSchema, wheelSchema } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CampaignsService } from './campaigns.service.js';

const querySchema = pageSchema.extend({ search: z.string().trim().max(100).default(''), status: campaignStatusSchema.shape.status.optional() });
const Id = () => Param('id', ParseUUIDPipe);
const DealerId = () => Param('dealerId', ParseUUIDPipe);

@Controller('admin/campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @RequirePermission('campaigns.view') @Get()
  list(@Admin() admin: AdminAccess, @Query(new ZodPipe(querySchema)) q: z.output<typeof querySchema>) { return this.campaigns.list(admin, q); }

  /** In-house numbers are in it, so managing campaigns is not enough. Before ':id', or that would answer. */
  @RequirePermission('central.manage') @Get('together')
  together() { return this.campaigns.together(); }

  @RequirePermission('campaigns.view') @Get(':id')
  one(@Id() id: string, @Admin() admin: AdminAccess) { return this.campaigns.one(id, admin); }

  @RequirePermission('campaigns.manage') @Post()
  create(@Body(new ZodPipe(campaignCreateSchema)) body: z.output<typeof campaignCreateSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.create(body, admin, req); }

  @RequirePermission('campaigns.manage') @Put(':id')
  update(@Id() id: string, @Body(new ZodPipe(campaignUpdateSchema)) body: z.output<typeof campaignUpdateSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.update(id, body, admin, req); }

  /** The service refuses everything but pausing and resuming to those who only have campaigns.pause. */
  @RequirePermission('campaigns.manage', 'campaigns.pause') @Put(':id/status')
  status(@Id() id: string, @Body(new ZodPipe(campaignStatusSchema)) body: z.output<typeof campaignStatusSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.setStatus(id, body.status, admin, req); }

  @RequirePermission('campaigns.manage') @Get(':id/copies')
  copyTargets(@Id() id: string) { return this.campaigns.copyTargets(id); }

  @RequirePermission('campaigns.manage') @Post(':id/copies') @HttpCode(200)
  copy(@Id() id: string, @Body(new ZodPipe(campaignCopySchema)) body: z.output<typeof campaignCopySchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.copy(id, body, admin, req); }

  @RequirePermission('campaigns.manage') @Put(':id/dealers')
  dealers(@Id() id: string, @Body(new ZodPipe(campaignDealersSchema)) body: z.output<typeof campaignDealersSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.setDealers(id, body, admin, req); }

  @RequirePermission('campaigns.view') @Get(':id/dealers/:dealerId/gifts')
  wheel(@Id() id: string, @DealerId() dealerId: string, @Admin() admin: AdminAccess) { return this.campaigns.wheel(id, dealerId, admin); }

  @RequirePermission('campaigns.manage') @Put(':id/dealers/:dealerId/gifts')
  setWheel(@Id() id: string, @DealerId() dealerId: string, @Body(new ZodPipe(wheelSchema)) body: z.output<typeof wheelSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.campaigns.setWheel(id, dealerId, body, admin, req); }
}
