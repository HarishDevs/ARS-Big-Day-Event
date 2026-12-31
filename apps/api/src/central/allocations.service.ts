import { Injectable } from '@nestjs/common';
import type { Allocation, CampaignStock, Page, StockRequest, StockRequestStatus } from '@bigday/shared-types';
import type { Campaign, Prisma } from '@bigday/database';
import { Prisma as Sql } from '@bigday/database';
import type { allocationSchema, stockRequestSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { InventoryService, totals } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { CentralStockService, referenceOf } from './central-stock.service.js';

type Tx = Prisma.TransactionClient;
type Paging = { page: number; pageSize: number };
const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);
const CHECK = 'Please check the highlighted fields.';
const named = { select: { id: true, code: true, name: true } } as const;

/** Gives gifts from in-house stock to campaigns, and keeps the requests of coordinators for more. */
@Injectable()
export class AllocationsService {
  constructor(private readonly database: DatabaseService, private readonly central: CentralStockService, private readonly stock: StockService, private readonly inventory: InventoryService, private readonly audit: AuditService) {}

  /** Out of the one stock and into the other in one transaction, so nothing is counted twice or lost in between. */
  allocate(input: z.output<typeof allocationSchema>, admin: AdminAccess, req: Request): Promise<{ reference: string }> {
    const { requestId: id, campaignId, dealerId, items, reason, requestIds } = input;
    const reference = referenceOf('AL', id), actorUserId = admin.userId;
    return this.stock.transaction(async tx => {
      const campaign = await this.inventory.lock(tx, campaignId);
      const done = await tx.stockAllocation.findUnique({ where: { id }, include: { items: true } });
      if (done) {
        if (done.actorUserId !== actorUserId || done.campaignId !== campaignId || done.dealerId !== dealerId) throw conflict('This request was already used.');
        if (done.items.length !== items.length || !items.every(i => done.items.some(d => d.giftId === i.giftId && d.quantity === i.quantity))) throw conflict('This was already saved with a different number. Close this and check the stock first.');
        return { reference };
      }
      this.inventory.requireOpen(campaign);
      await this.requireTakingPart(tx, campaign, dealerId);
      const answered = await tx.stockRequest.findMany({ where: { id: { in: requestIds }, status: 'OPEN', campaignId, dealerId } });
      if (answered.length !== requestIds.length) throw conflict('One of these requests was already answered. Reload the page to see what was given.');
      if (answered.some(r => !items.some(i => i.giftId === r.giftId))) throw new AppError('VALIDATION_FAILED', 422, 'Enter a quantity for every gift that was asked for.');

      // The same order for everyone, so that two people giving the same gifts wait for each other instead of blocking each other.
      const ids = Sql.join(items.map(i => i.giftId));
      const gifts = new Map((await tx.$queryRaw<{ id: string; name: string; status: string }[]>`SELECT id, name, status FROM gift_master WHERE id IN (${ids}) ORDER BY id FOR UPDATE`).map(g => [g.id, g]));
      const inHouse = new Map((await tx.$queryRaw<{ id: string; available: number }[]>`SELECT gift_id AS id, available FROM central_stock WHERE gift_id IN (${ids}) ORDER BY gift_id FOR UPDATE`).map(s => [s.id, s.available]));
      const wrong: Record<string, string> = {};
      for (const [i, { giftId, quantity }] of items.entries()) {
        const gift = gifts.get(giftId), left = inHouse.get(giftId) ?? 0;
        if (gift?.status !== 'ACTIVE') wrong[`items.${i}.quantity`] = 'This gift is inactive or no longer exists.';
        else if (left < quantity) wrong[`items.${i}.quantity`] = left ? `Only ${left} in house.` : 'None in house.';
      }
      if (Object.keys(wrong).length) throw conflict('There is not enough in-house stock for this. Nothing was given.', wrong);

      const kind = await tx.stockAllocation.count({ where: { campaignId } }) ? 'ADDITIONAL' : 'FIRST';
      await tx.stockAllocation.create({ data: { id, reference, campaignId, dealerId, kind, reason, actorUserId } });
      await tx.stockAllocationItem.createMany({ data: items.map(i => ({ allocationId: id, ...i })) });
      for (const { giftId, quantity } of [...items].sort((a, b) => (a.giftId < b.giftId ? -1 : 1))) {
        const row = await this.inventory.row(tx, { campaignId, dealerId, giftId });
        const key = `allocate:${id}:${giftId}`;
        if (!await this.central.move(tx, { giftId, type: 'ALLOCATE', available: -quantity, key, reference, actorUserId, reason, campaignName: campaign.name })) throw conflict('There is not enough in-house stock for this. Nothing was given.');
        await this.stock.move(tx, row.id, { type: row.allocated === 0 ? 'ALLOCATE' : 'RECEIVE', quantity }, { key, allocationId: id, actorUserId, reason });
      }
      await tx.stockRequest.updateMany({ where: { id: { in: requestIds } }, data: { status: 'GIVEN', allocationId: id, closedById: actorUserId, closedAt: new Date(), answer: reason } });
      await this.audit.record(tx, req, {
        action: 'central.allocate', entityType: 'allocation', entityId: id, dealerId, actorUserId,
        after: { reference, kind, campaign: campaign.code, gifts: items.map(i => ({ name: gifts.get(i.giftId)!.name, quantity: i.quantity })), reason, ...(answered.length && { requests: answered.map(r => r.reference) }) },
      });
      return { reference };
    });
  }

  async list(q: Paging & { campaignId?: string | undefined }): Promise<Page<Allocation>> {
    const { stockAllocation } = this.database.client;
    const where = { ...(q.campaignId && { campaignId: q.campaignId }) };
    const rows = stockAllocation.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { campaign: named, dealer: named, actor: { select: { name: true } }, items: { include: { gift: named }, orderBy: { gift: { name: 'asc' } } } },
    });
    return pageOf(q, rows.then(list => list.map(({ id, reference, createdAt, kind, campaign, dealer, items, reason, actor }) => ({
      id, reference, at: createdAt.toISOString(), kind, campaign, dealer, reason, by: actor?.name ?? null, items: items.map(({ gift, quantity }) => ({ gift, quantity })),
    }))), stockAllocation.count({ where }));
  }

  /** A dealer that left the campaign is shown only while it still has something of it. */
  async campaign(id: string): Promise<CampaignStock> {
    await this.stock.expireDue();
    const db = this.database.client;
    const { status: campaignStatus, stockClosedAt, stockClosedBy } = await db.campaign.findUniqueOrThrow({ where: { id }, select: { status: true, stockClosedAt: true, stockClosedBy: { select: { name: true } } } });
    const dealers = await db.campaignDealer.findMany({
      where: { campaignId: id }, orderBy: [{ dealer: { name: 'asc' } }, { dealerId: 'asc' }],
      include: { dealer: named, gifts: { orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }], include: { inventory: true, gift: { include: { centralStock: true } } } } },
    });
    return { status: campaignStatus, closed: stockClosedAt && { at: stockClosedAt.toISOString(), by: stockClosedBy?.name ?? null }, dealers: dealers.map(({ dealer, status, gifts }) => ({
      dealer, active: status === 'ACTIVE',
      gifts: gifts.map(({ gift, inventory, status, displayImageId }) => ({
        gift: { id: gift.id, code: gift.code, name: gift.name, status: gift.status, image: imageRef(displayImageId ?? gift.imageId) }, onWheel: status === 'ACTIVE',
        unit: gift.centralStock?.unit ?? 'Nos', inHouse: gift.centralStock?.available ?? 0, ...totals(inventory),
      })).filter(g => g.onWheel || g.total > 0),
    })).filter(d => d.active || d.gifts.some(g => g.total > 0)) };
  }

  async requests(admin: AdminAccess, q: Paging & { status?: StockRequestStatus | undefined; campaignId?: string | undefined }): Promise<Page<StockRequest>> {
    const mayGive = admin.permissions.has('central.view'), dealerId = dealerFilter(admin, 'central.view');
    const where: Prisma.StockRequestWhereInput = { ...(dealerId && { dealerId }), ...(q.status && { status: q.status }), ...(q.campaignId && { campaignId: q.campaignId }) };
    const { stockRequest } = this.database.client;
    const rows = stockRequest.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        campaign: { select: { ...named.select, status: true } }, dealer: named, gift: { select: { ...named.select, centralStock: { select: { available: true } } } },
        requestedBy: { select: { name: true } }, closedBy: { select: { name: true } }, allocation: { select: { items: { select: { giftId: true, quantity: true } } } },
      },
    });
    return pageOf(q, rows.then(list => list.map(({ gift: { centralStock, ...gift }, ...r }) => ({
      id: r.id, reference: r.reference, at: r.createdAt.toISOString(), status: r.status, campaign: r.campaign, dealer: r.dealer, gift, quantity: r.quantity, note: r.note, by: r.requestedBy?.name ?? null,
      inHouse: mayGive ? centralStock?.available ?? 0 : null, answer: r.answer, answeredBy: r.closedBy?.name ?? null, answeredAt: r.closedAt?.toISOString() ?? null,
      given: r.allocation?.items.find(i => i.giftId === r.giftId)?.quantity ?? null,
    }))), stockRequest.count({ where }));
  }

  ask(input: z.output<typeof stockRequestSchema>, admin: AdminAccess, req: Request): Promise<{ reference: string }> {
    const { requestId: id, campaignId, dealerId, giftId, quantity, note } = input;
    requireDealer(admin, dealerId);
    const reference = referenceOf('SR', id);
    return this.stock.transaction(async tx => {
      const campaign = await this.inventory.lock(tx, campaignId);
      const done = await tx.stockRequest.findUnique({ where: { id } });
      if (done) {
        if (done.requestedById !== admin.userId || done.campaignId !== campaignId || done.dealerId !== dealerId || done.giftId !== giftId || done.quantity !== quantity) throw conflict('This request was already used.');
        return { reference };
      }
      this.inventory.requireOpen(campaign);
      await this.requireTakingPart(tx, campaign, dealerId);
      if (!await tx.campaignGift.count({ where: { campaignId, dealerId, giftId } })) throw conflict('This gift is not on this dealer\'s wheel.');
      const open = await tx.stockRequest.findFirst({ where: { campaignId, dealerId, giftId, status: 'OPEN' } });
      if (open) throw conflict(`${open.quantity} were already asked for and are not answered yet. Withdraw that request first if you need another number.`);
      await tx.stockRequest.create({ data: { id, reference, campaignId, dealerId, giftId, quantity, note, requestedById: admin.userId } });
      await this.audit.record(tx, req, { action: 'stock.request', entityType: 'stock-request', entityId: id, dealerId, actorUserId: admin.userId, after: { reference, campaign: campaign.code, giftId, quantity, note } });
      return { reference };
    });
  }

  /** Branding declines with a reason; a coordinator withdraws a request of their dealers. */
  close(id: string, status: 'DECLINED' | 'WITHDRAWN', answer: string | null, admin: AdminAccess, req: Request): Promise<{ closed: true }> {
    return this.stock.transaction(async tx => {
      const found = await tx.stockRequest.findUniqueOrThrow({ where: { id } });
      if (status === 'WITHDRAWN') requireDealer(admin, found.dealerId);
      const { count } = await tx.stockRequest.updateMany({ where: { id, status: 'OPEN' }, data: { status, answer, closedAt: new Date(), closedById: admin.userId } });
      if (!count) {
        // The same click twice is not a mistake.
        const [now] = await tx.$queryRaw<{ status: string; by: string | null }[]>`SELECT status, closed_by_id AS \`by\` FROM stock_requests WHERE id = ${id} FOR UPDATE`;
        if (now?.status === status && now.by === admin.userId) return { closed: true };
        throw conflict('This request was already answered. Reload the page.');
      }
      await this.audit.record(tx, req, { action: `stock.request.${status.toLowerCase()}`, entityType: 'stock-request', entityId: id, dealerId: found.dealerId, actorUserId: admin.userId, before: { status: 'OPEN' }, after: { status, reference: found.reference, reason: answer } });
      return { closed: true };
    });
  }

  private async requireTakingPart(tx: Tx, campaign: Campaign, dealerId: string): Promise<void> {
    const link = await tx.campaignDealer.findUnique({ where: { campaignId_dealerId: { campaignId: campaign.id, dealerId } } });
    if (link?.status !== 'ACTIVE') throw new AppError('VALIDATION_FAILED', 422, CHECK, { dealerId: 'This dealer does not take part in this campaign.' });
  }
}
