import { Inject, Injectable } from '@nestjs/common';
import type { Page, StockReturn } from '@bigday/shared-types';
import type { stockReturnSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { dayOf } from '../common/days.js';
import { pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { AttachmentsService } from './attachments.service.js';
import { CentralStockService, referenceOf } from './central-stock.service.js';

const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);
const invalid = (fields: Record<string, string>) => new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', fields);
const named = { select: { id: true, code: true, name: true } } as const;

/** Gifts that come back from a campaign to in-house stock, and closing the campaign's stock once all are accounted for. */
@Injectable()
export class ReturnsService {
  constructor(private readonly database: DatabaseService, private readonly central: CentralStockService, private readonly stock: StockService, private readonly inventory: InventoryService, private readonly audit: AuditService, private readonly attachments: AttachmentsService, @Inject(CONFIG) private readonly config: AppConfig) {}

  /** Good gifts become available in house, broken ones are kept apart there, missing ones are gone. Fewer than expected is a partial return: the rest stays with the campaign. */
  save(input: z.output<typeof stockReturnSchema>, admin: AdminAccess, req: Request): Promise<{ reference: string }> {
    const { requestId: id, campaignId, dealerId, returnedOn, returnedBy, remarks } = input, actorUserId = admin.userId;
    const items = input.items.map((item, i) => ({ ...item, i })).filter(i => i.returned + i.damaged + i.missing > 0).sort((a, b) => (a.giftId < b.giftId ? -1 : 1));
    if (returnedOn > dayOf(new Date(), this.config.BUSINESS_TIMEZONE)) throw invalid({ returnedOn: 'This day is still to come.' });
    const reference = referenceOf('RT', id);
    return this.stock.transaction(async tx => {
      const campaign = await this.inventory.lock(tx, campaignId);
      const done = await tx.stockReturn.findUnique({ where: { id }, include: { items: true } });
      if (done) {
        if (done.actorUserId !== actorUserId || done.campaignId !== campaignId || done.dealerId !== dealerId) throw conflict('This request was already used.');
        if (done.items.length !== items.length || !items.every(i => done.items.some(d => d.giftId === i.giftId && d.returned === i.returned && d.damaged === i.damaged && d.missing === i.missing))) throw conflict('This was already saved with a different number. Close this and check the stock first.');
        return { reference };
      }
      this.inventory.requireStockOpen(campaign);
      // First all rows of the campaign, then in-house stock, each in the order of the gifts, as everywhere.
      const rows = [], wrong: Record<string, string> = {};
      for (const item of items) {
        const row = await this.inventory.row(tx, { campaignId, dealerId, giftId: item.giftId }, 'This campaign does not have this gift.');
        if (row.available !== item.expected) wrong[`items.${item.i}.returned`] = `Now ${row.available} should be there, not ${item.expected}.`;
        rows.push({ item, row });
      }
      if (Object.keys(wrong).length) throw conflict('The stock changed while you were counting. Nothing was saved.', wrong);
      await tx.stockReturn.create({ data: { id, reference, campaignId, dealerId, returnedOn: new Date(returnedOn), returnedBy, remarks, actorUserId } });
      await tx.stockReturnItem.createMany({ data: items.map(({ i: _, ...item }) => ({ returnId: id, ...item })) });
      for (const { item: { giftId, returned, damaged, missing }, row } of rows) {
        const key = `return:${id}:${giftId}`;
        if (returned + damaged) await this.central.move(tx, { giftId, type: 'RETURN', available: returned, damaged, key, reference, actorUserId, reason: remarks, campaignName: campaign.name });
        await this.campaignSide(tx, row.id, { returned, damaged, missing }, 1, { key, returnId: id, actorUserId, reason: remarks });
      }
      await this.audit.record(tx, req, { action: 'return.save', entityType: 'return', entityId: id, dealerId, actorUserId, after: { reference, campaign: campaign.code, items: items.map(({ i: _, ...item }) => item), remarks } });
      return { reference };
    });
  }

  /** Only while the good and broken gifts are still in house. */
  reverse(id: string, reason: string, admin: AdminAccess, req: Request): Promise<{ reversed: true }> {
    return this.stock.transaction(async tx => {
      const found = await tx.stockReturn.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { giftId: 'asc' } } } });
      const campaign = await this.inventory.lock(tx, found.campaignId);
      const { count } = await tx.stockReturn.updateMany({ where: { id, reversedAt: null }, data: { reversedAt: new Date(), reversedById: admin.userId, reverseReason: reason } });
      if (!count) return { reversed: true };
      this.inventory.requireStockOpen(campaign);
      const rows = [];
      for (const item of found.items) rows.push({ item, row: await this.inventory.row(tx, { ...found, giftId: item.giftId }) });
      for (const { item: { giftId, returned, damaged, missing }, row } of rows) {
        const key = `return:${id}:${giftId}:undo`;
        if (returned + damaged && !await this.central.move(tx, { giftId, type: 'RETURN', available: 0 - returned, damaged: 0 - damaged, key, reference: found.reference, actorUserId: admin.userId, reason, campaignName: campaign.name })) throw conflict('Some of these gifts have already left in-house stock, so this cannot be undone. Correct the stock with a count instead.');
        await this.campaignSide(tx, row.id, { returned, damaged, missing }, -1, { key, returnId: id, actorUserId: admin.userId, reason });
      }
      await this.audit.record(tx, req, { action: 'return.reverse', entityType: 'return', entityId: id, dealerId: found.dealerId, actorUserId: admin.userId, after: { reference: found.reference, reason } });
      return { reversed: true };
    });
  }

  private async campaignSide(tx: Parameters<StockService['move']>[0], inventoryId: string, { returned, damaged, missing }: { returned: number; damaged: number; missing: number }, sign: 1 | -1, { key, ...why }: { key: string; returnId: string; actorUserId: string; reason: string | null }): Promise<void> {
    for (const [type, quantity] of [['RETURN', returned], ['DAMAGE', damaged], ['MISSING', missing]] as const)
      if (quantity && !await this.stock.move(tx, inventoryId, { type, quantity: sign * quantity }, { ...why, key: `${key}:${type}` })) throw conflict('The stock changed while you were counting. Nothing was saved.');
  }

  /** The last step: nothing is left at the dealers, and nothing can be changed afterwards unless it is opened again. */
  setClosed(campaignId: string, closed: boolean, reason: string | null, admin: AdminAccess, req: Request): Promise<{ closed: boolean }> {
    return this.stock.transaction(async tx => {
      const campaign = await this.inventory.lock(tx, campaignId);
      if (!!campaign.stockClosedAt === closed) return { closed };
      if (closed) {
        if (campaign.status !== 'COMPLETED' && campaign.status !== 'ARCHIVED') throw conflict('Complete the campaign first.');
        const [left] = await tx.$queryRaw<{ available: unknown; reserved: unknown }[]>`SELECT COALESCE(SUM(available), 0) AS available, COALESCE(SUM(reserved), 0) AS reserved FROM dealer_gift_inventory WHERE campaign_id = ${campaignId} FOR UPDATE`;
        if (Number(left!.reserved)) throw conflict(`${Number(left!.reserved)} won gifts are still waiting. They must be handed over, cancelled or run out of time first.`);
        if (Number(left!.available)) throw conflict(`${Number(left!.available)} gifts are not accounted for yet. Enter what came back, and what is damaged or missing.`);
      }
      await tx.campaign.update({ where: { id: campaignId }, data: { stockClosedAt: closed ? new Date() : null, stockClosedById: closed ? admin.userId : null } });
      await this.audit.record(tx, req, { action: closed ? 'return.close' : 'return.reopen', entityType: 'campaign', entityId: campaignId, actorUserId: admin.userId, before: { stockClosed: !closed }, after: { stockClosed: closed, ...(reason && { reason }) } });
      return { closed };
    });
  }

  async list(q: { page: number; pageSize: number; campaignId?: string | undefined }): Promise<Page<StockReturn>> {
    const { stockReturn } = this.database.client, where = { ...(q.campaignId && { campaignId: q.campaignId }) };
    const rows = stockReturn.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { campaign: named, dealer: named, actor: { select: { name: true } }, reversedBy: { select: { name: true } }, attachment: { select: { id: true } }, items: { include: { gift: named }, orderBy: { gift: { name: 'asc' } } } },
    });
    return pageOf(q, rows.then(list => list.map(r => ({
      id: r.id, reference: r.reference, returnedOn: r.returnedOn.toISOString().slice(0, 10), at: r.createdAt.toISOString(), campaign: r.campaign, dealer: r.dealer, returnedBy: r.returnedBy, remarks: r.remarks, by: r.actor?.name ?? null, hasAttachment: !!r.attachment,
      items: r.items.map(({ gift, expected, returned, damaged, missing }) => ({ gift, expected, returned, damaged, missing })),
      reversed: r.reversedAt && { at: r.reversedAt.toISOString(), by: r.reversedBy?.name ?? null, reason: r.reverseReason },
    }))), stockReturn.count({ where }));
  }

  async attach(id: string, body: unknown, admin: AdminAccess, req: Request) { return this.attachments.save({ returnId: id }, await this.find(id), 'return', body, admin, req); }
  async attachment(id: string) { return this.attachments.read({ returnId: id }, (await this.find(id)).reference); }
  private find(id: string) { return this.database.client.stockReturn.findUniqueOrThrow({ where: { id }, select: { reference: true, dealerId: true } }); }
}
