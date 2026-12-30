import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { collectionCancelSchema, collectionIssueSchema, pageSchema } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CollectionsService } from './collections.service.js';

const listSchema = pageSchema.extend({
  search: z.string().trim().max(100).default(''), campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), status: z.enum(['RESERVED', 'ISSUED', 'CANCELLED', 'EXPIRED']).optional(),
});

@Controller('admin/collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @RequirePermission('collections.issue') @Get()
  list(@Admin() admin: AdminAccess, @Query(new ZodPipe(listSchema)) q: z.output<typeof listSchema>) { return this.collections.list(admin, q); }
  @RequirePermission('collections.issue') @Post(':id/issue') @HttpCode(200)
  issue(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(collectionIssueSchema)) body: z.output<typeof collectionIssueSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.collections.close(id, 'ISSUED', body.remarks, admin, req); }
  @RequirePermission('collections.issue') @Post(':id/message') @HttpCode(200)
  thank(@Param('id', ParseUUIDPipe) id: string, @Admin() admin: AdminAccess, @Req() req: Request) { return this.collections.thank(id, admin, req); }
  @RequirePermission('collections.cancel') @Post(':id/cancel') @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(collectionCancelSchema)) body: z.output<typeof collectionCancelSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.collections.close(id, 'CANCELLED', body.remarks, admin, req); }
}
