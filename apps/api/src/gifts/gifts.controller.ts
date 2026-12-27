import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Gift, Page, Translations } from '@bigday/shared-types';
import type { GiftMaster } from '@bigday/database';
import { giftCreateSchema, giftUpdateSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { literal, listSchema, pageOf, requireImages, slice, uniqueCode, type ListQuery } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';

const view = ({ id, code, name, description, category, sku, externalReference, status, imageId, translations }: GiftMaster): Gift =>
  ({ id, code, name, description, category, sku, externalReference, status, image: imageRef(imageId), translations: (translations ?? {}) as Translations });
const auditView = ({ code, name, description, category, sku, externalReference, status, imageId, translations }: GiftMaster) =>
  ({ code, name, description, category, sku, externalReference, status, imageId, translations });

@Controller('admin/gifts')
export class GiftsController {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService) {}

  @RequirePermission('gifts.view') @Get()
  list(@Query(new ZodPipe(listSchema)) q: ListQuery): Promise<Page<Gift>> {
    const where = { ...(q.status && { status: q.status }), ...(q.search && { OR: [{ name: { contains: literal(q.search) } }, { code: { contains: literal(q.search) } }, { category: { contains: literal(q.search) } }] }) };
    const { giftMaster } = this.database.client;
    return pageOf(q, giftMaster.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...slice(q) }).then(rows => rows.map(view)), giftMaster.count({ where }));
  }

  @RequirePermission('gifts.manage') @Post()
  create(@Body(new ZodPipe(giftCreateSchema)) data: z.output<typeof giftCreateSchema>, @Admin() admin: AdminAccess, @Req() req: Request): Promise<Gift> {
    return uniqueCode(retryDeadlock(() => this.database.client.$transaction(async tx => {
      await requireImages(tx, { imageId: data.imageId });
      const gift = await tx.giftMaster.create({ data });
      await this.audit.record(tx, req, { action: 'gift.create', entityType: 'gift', entityId: gift.id, actorUserId: admin.userId, after: auditView(gift) });
      return view(gift);
    })));
  }

  @RequirePermission('gifts.manage') @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(giftUpdateSchema)) data: z.output<typeof giftUpdateSchema>, @Admin() admin: AdminAccess, @Req() req: Request): Promise<Gift> {
    return retryDeadlock(() => this.database.client.$transaction(async tx => {
      const before = await tx.giftMaster.findUniqueOrThrow({ where: { id } });
      await requireImages(tx, { imageId: data.imageId });
      const gift = await tx.giftMaster.update({ where: { id }, data });
      await this.audit.record(tx, req, { action: 'gift.update', entityType: 'gift', entityId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(gift) });
      return view(gift);
    }));
  }
}
