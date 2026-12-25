import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { brandingSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { BrandingService } from './branding.service.js';

type Input = z.output<typeof brandingSchema>;

@RequirePermission('branding.manage')
@Controller('admin/branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Get('default') fallback() { return this.branding.view(); }
  @Put('default') saveFallback(@Body(new ZodPipe(brandingSchema)) body: Input, @Admin() admin: AdminAccess, @Req() req: Request) { return this.branding.save(undefined, body, admin, req); }
  @Get('campaigns/:id') campaign(@Param('id', ParseUUIDPipe) id: string) { return this.branding.view(id); }
  @Put('campaigns/:id') saveCampaign(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(brandingSchema)) body: Input, @Admin() admin: AdminAccess, @Req() req: Request) { return this.branding.save(id, body, admin, req); }
}
