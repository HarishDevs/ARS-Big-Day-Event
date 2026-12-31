import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { Gift, Page, Translations } from '@bigday/shared-types';
import type { GiftMaster, Prisma } from '@bigday/database';
import { giftCreateSchema, giftUpdateSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { literal, listSchema, pageOf, requireImages, slice, uniqueCode, type ListQuery } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';

const view = ({ id, code, name, description, category, sku, externalReference, status, imageId, translations }: GiftMaster): Gift =>
  ({ id, code, name, description, category, sku, externalReference, status, image: imageRef(imageId), translations: (translations ?? {}) as Translations });
/** Checked here and not by the database, because gifts from before this rule may share one. */
async function ownSku(tx: Prisma.TransactionClient, sku: string | null, id?: string): Promise<void> {
  if (!sku) return;
  // Locks the place of this SKU too, so two people cannot take it at the same moment.
  const taken = await tx.$queryRaw<{ id: string; name: string }[]>`SELECT id, name FROM gift_master WHERE sku = ${sku} FOR UPDATE`;
  const other = taken.find(g => g.id !== id);
  if (other) throw new AppError('CONFLICT', 409, 'This SKU is already used.', { sku: `Already used by ${other.name}.` });
}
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
      await ownSku(tx, data.sku);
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
      if (data.sku !== before.sku) await ownSku(tx, data.sku, id);
      const gift = await tx.giftMaster.update({ where: { id }, data });
      await this.audit.record(tx, req, { action: 'gift.update', entityType: 'gift', entityId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(gift) });
      return view(gift);
    }));
  }
}
