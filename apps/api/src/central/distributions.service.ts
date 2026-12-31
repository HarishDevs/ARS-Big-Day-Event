import { Inject, Injectable } from '@nestjs/common';
import type { Distribution, Page } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import { normalizeMobile, type distributionSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { dayOf } from '../common/days.js';
import { literal, pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { AttachmentsService } from './attachments.service.js';
import { referenceOf } from './central-stock.service.js';

export interface DistributionQuery { page: number; pageSize: number; search: string; campaignId?: string | undefined; dealerId?: string | undefined; giftId?: string | undefined; from?: string | undefined; to?: string | undefined; state?: 'GIVEN' | 'UNDONE' | undefined }
const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);
const named = { select: { id: true, code: true, name: true } } as const;
export const dayText = (d: Date) => d.toISOString().slice(0, 10);

/** Gifts given to people without a spin. They leave the campaign's stock; in-house stock is not touched a second time. */
@Injectable()
export class DistributionsService {
  constructor(private readonly database: DatabaseService, private readonly stock: StockService, private readonly inventory: InventoryService, private readonly audit: AuditService, private readonly crypto: CryptoService, private readonly attachments: AttachmentsService, @Inject(CONFIG) private readonly config: AppConfig) {}

  /** All or none. Each entry has its own request ID, so repeating a request, or a file, counts every entry once. */
  give(input: z.output<typeof distributionSchema>, admin: AdminAccess, req: Request): Promise<{ saved: number; already: number; ids: string[] }> {
    const { campaignId, dealerId, items } = input, actorUserId = admin.userId;
    requireDealer(admin, dealerId, 'central.view');
    const today = dayOf(new Date(), this.config.BUSINESS_TIMEZONE);
    const wrong: Record<string, string> = {};
    items.forEach((item, i) => { if (item.givenOn > today) wrong[`items.${i}.givenOn`] = 'This day is still to come.'; });
    if (Object.keys(wrong).length) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', wrong);
    return this.stock.transaction(async tx => {
      const wrong: Record<string, string> = {};
      const campaign = await this.inventory.lock(tx, campaignId);
      const done = new Map((await tx.giftDistribution.findMany({ where: { id: { in: items.map(i => i.requestId) } } })).map(d => [d.id, d]));
      const open = items.map((item, i) => ({ ...item, i })).filter(item => {
        const old = done.get(item.requestId);
        if (!old) return true;
        if (old.campaignId !== campaignId || old.dealerId !== dealerId || old.giftId !== item.giftId || old.quantity !== item.quantity || old.recipientName !== item.recipientName) wrong[`items.${item.i}.recipientName`] = 'This was already saved with other details.';
        else if (old.reversedAt) wrong[`items.${item.i}.recipientName`] = 'This was saved before and then undone. Enter it by hand if it is right after all.';
        return false;
      });
      if (Object.keys(wrong).length) throw conflict('Nothing was saved. Please check the highlighted fields.', wrong);
      const result = { saved: open.length, already: items.length - open.length, ids: items.map(i => i.requestId) };
      if (!open.length) return result;
      this.inventory.requireStockOpen(campaign);

      // The same order for everyone, so that nobody blocks another. A winner's reserved gift is not available here.
      const rows = new Map<string, { id: string; left: number }>();
      for (const giftId of [...new Set(open.map(i => i.giftId))].sort()) {
        const row = await this.inventory.row(tx, { campaignId, dealerId, giftId }, 'This campaign does not have this gift.');
        rows.set(giftId, { id: row.id, left: row.available });
      }
      for (const item of open) {
        const row = rows.get(item.giftId)!;
        if (item.quantity > row.left) wrong[`items.${item.i}.quantity`] = row.left ? `Only ${row.left} left.` : 'None left.';
        else row.left -= item.quantity;
      }
      if (Object.keys(wrong).length) throw conflict('The campaign does not have enough of this gift. Nothing was saved.', wrong);

      for (const { requestId: id, i: _, mobile, givenOn, ...item } of open) {
        await tx.giftDistribution.create({ data: {
          id, reference: referenceOf('GD', id), campaignId, dealerId, actorUserId, ...item, givenOn: new Date(givenOn),
          ...(mobile && { mobileLookupHash: this.crypto.lookupHash('mobile', mobile), mobileEncrypted: this.crypto.encrypt(mobile), mobileLast4: mobile.slice(-4) }),
        } });
        if (!await this.stock.move(tx, rows.get(item.giftId)!.id, { type: 'GIVE', quantity: item.quantity }, { key: `give:${id}`, distributionId: id, actorUserId })) throw conflict('The campaign does not have enough of this gift. Nothing was saved.');
      }
      // No names here: the audit log keeps nothing about the people who got a gift.
      await this.audit.record(tx, req, { action: 'distribution.give', entityType: 'distribution', entityId: open[0]!.requestId, dealerId, actorUserId, after: { campaign: campaign.code, entries: open.length, gifts: open.reduce((n, i) => n + i.quantity, 0), references: open.slice(0, 10).map(i => referenceOf('GD', i.requestId)) } });
      return result;
    });
  }

  /** The entry stays, with who undid it and why. The gifts go back to the campaign. */
  reverse(id: string, reason: string, admin: AdminAccess, req: Request): Promise<{ reversed: true }> {
    return this.stock.transaction(async tx => {
      const found = await tx.giftDistribution.findUniqueOrThrow({ where: { id } });
      requireDealer(admin, found.dealerId, 'central.view');
      const campaign = await this.inventory.lock(tx, found.campaignId);
      const { count } = await tx.giftDistribution.updateMany({ where: { id, reversedAt: null }, data: { reversedAt: new Date(), reversedById: admin.userId, reverseReason: reason } });
      // The same click twice is not a mistake.
      if (!count) return { reversed: true };
      this.inventory.requireStockOpen(campaign);
      const row = await this.inventory.row(tx, found);
      if (!await this.stock.move(tx, row.id, { type: 'GIVE', quantity: -found.quantity }, { key: `give:${id}:undo`, distributionId: id, actorUserId: admin.userId, reason })) throw new Error(`Distribution ${id} is not in the stock`);
      await this.audit.record(tx, req, { action: 'distribution.reverse', entityType: 'distribution', entityId: id, dealerId: found.dealerId, actorUserId: admin.userId, after: { reference: found.reference, quantity: found.quantity, reason } });
      return { reversed: true };
    });
  }

  async list(admin: AdminAccess, q: DistributionQuery): Promise<Page<Distribution>> {
    if (q.dealerId) requireDealer(admin, q.dealerId, 'central.view');
    const dealerId = q.dealerId ?? dealerFilter(admin, 'central.view'), mobile = normalizeMobile(q.search), text = { contains: literal(q.search) };
    const where: Prisma.GiftDistributionWhereInput = {
      ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }), ...(q.giftId && { giftId: q.giftId }), ...(q.state && { reversedAt: q.state === 'UNDONE' ? { not: null } : null }),
      ...((q.from || q.to) && { givenOn: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) } }),
      ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ recipientName: text }, { reference: text }, { recipientReference: text }, { gift: { name: text } }] })),
    };
    const { giftDistribution } = this.database.client;
    const rows = giftDistribution.findMany({
      where, ...slice(q), orderBy: [{ givenOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      include: { campaign: { select: { ...named.select, stockClosedAt: true } }, dealer: named, gift: named, actor: { select: { name: true } }, reversedBy: { select: { name: true } }, attachment: { select: { id: true } } },
    });
    return pageOf(q, rows.then(list => list.map(({ campaign: { stockClosedAt, ...campaign }, ...d }) => ({
      id: d.id, reference: d.reference, givenOn: dayText(d.givenOn), at: d.createdAt.toISOString(), campaign, dealer: d.dealer, gift: d.gift, quantity: d.quantity, recipientName: d.recipientName, recipientType: d.recipientType, recipientReference: d.recipientReference,
      mobile: d.mobileEncrypted && d.mobileLast4 ? this.crypto.showMobile({ mobileEncrypted: d.mobileEncrypted, mobileLast4: d.mobileLast4 }) : null, remarks: d.remarks, by: d.actor?.name ?? null, hasAttachment: !!d.attachment, closed: !!stockClosedAt,
      reversed: d.reversedAt && { at: d.reversedAt.toISOString(), by: d.reversedBy?.name ?? null, reason: d.reverseReason },
    }))), giftDistribution.count({ where }));
  }

  async attach(id: string, body: unknown, admin: AdminAccess, req: Request) {
    const found = await this.find(id, admin);
    return this.attachments.save({ distributionId: id }, found, 'distribution', body, admin, req);
  }
  async attachment(id: string, admin: AdminAccess) { return this.attachments.read({ distributionId: id }, (await this.find(id, admin)).reference); }
  private async find(id: string, admin: AdminAccess) {
    const found = await this.database.client.giftDistribution.findUniqueOrThrow({ where: { id }, select: { reference: true, dealerId: true } });
    requireDealer(admin, found.dealerId, 'central.view');
    return found;
  }
}
