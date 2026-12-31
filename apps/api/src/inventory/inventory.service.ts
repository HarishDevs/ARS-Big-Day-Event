import { Injectable } from '@nestjs/common';
import type { LedgerRow, Page, StockCheck, StockMovement, StockRow } from '@bigday/shared-types';
import type { Campaign, DealerGiftInventory, Prisma } from '@bigday/database';
import type { stockCountSchema, stockTransferSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { literal, pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { StockService } from './stock.service.js';

type Tx = Prisma.TransactionClient;
interface Paging { page: number; pageSize: number; campaignId?: string | undefined; dealerId?: string | undefined; giftId?: string | undefined }
type Target = { requestId: string; campaignId: string; dealerId: string; giftId: string };
const ALREADY_SAVED = 'This was already saved with a different number. Close this and check the stock first.';
const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);

@Injectable()
export class InventoryService {
  constructor(private readonly database: DatabaseService, private readonly stock: StockService, private readonly audit: AuditService) {}

  /** Every gift on a dealer's wheel, also those that never had stock. */
  async list(admin: AdminAccess, q: Paging & { search: string; stock?: 'IN' | 'OUT' | undefined }): Promise<Page<StockRow>> {
    await this.stock.expireDue();
    const where: Prisma.CampaignGiftWhereInput = {
      ...this.scope(admin, q), ...(q.campaignId ? {} : { campaignDealer: { campaign: { status: { not: 'ARCHIVED' } } } }),
      ...(q.search && { gift: { OR: [{ name: { contains: literal(q.search) } }, { code: { contains: literal(q.search) } }] } }),
      ...(q.stock === 'IN' && { inventory: { is: { available: { gt: 0 } } } }),
      ...(q.stock === 'OUT' && { OR: [{ inventory: { is: null } }, { inventory: { is: { available: 0 } } }] }),
    };
    const { campaignGift } = this.database.client;
    const rows = campaignGift.findMany({
      where, ...slice(q), orderBy: [{ campaignDealer: { campaign: { startsAt: 'desc' } } }, { campaignId: 'asc' }, { campaignDealer: { dealer: { name: 'asc' } } }, { dealerId: 'asc' }, { displayOrder: 'asc' }, { id: 'asc' }],
      include: { inventory: true, gift: true, campaignDealer: { select: { status: true, campaign: { select: { id: true, code: true, name: true, status: true } }, dealer: { select: { id: true, code: true, name: true } } } } },
    });
    return pageOf(q, rows.then(list => list.map(({ gift, inventory, campaignDealer: { campaign, dealer, status: dealerStatus }, status, displayImageId }) => ({
      campaign, dealer, gift: { id: gift.id, code: gift.code, name: gift.name, image: imageRef(displayImageId ?? gift.imageId) }, onWheel: status === 'ACTIVE' && dealerStatus === 'ACTIVE',
      ...totals(inventory),
    }))), campaignGift.count({ where }));
  }

  async ledger(admin: AdminAccess, q: Paging & { type?: StockMovement | undefined }): Promise<Page<LedgerRow>> {
    await this.stock.expireDue();
    const where: Prisma.InventoryTransactionWhereInput = { inventory: this.scope(admin, q), ...(q.type && { type: q.type }) };
    const { inventoryTransaction } = this.database.client;
    const rows = inventoryTransaction.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        actor: { select: { name: true } }, transfer: { select: { reference: true } }, allocation: { select: { reference: true } }, distribution: { select: { reference: true } }, stockReturn: { select: { reference: true } }, spinResult: { select: { participation: { select: { reference: true } } } },
        inventory: { select: { campaignGift: { select: { gift: { select: { name: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } },
      },
    });
    return pageOf(q, rows.then(list => list.map(r => ({
      id: r.id, at: r.createdAt.toISOString(), type: r.type, quantity: r.quantity, availableAfter: r.availableAfter, reservedAfter: r.reservedAfter, issuedAfter: r.issuedAfter,
      campaign: r.inventory.campaignGift.campaignDealer.campaign.name, dealer: r.inventory.campaignGift.campaignDealer.dealer.name, gift: r.inventory.campaignGift.gift.name,
      by: r.actor?.name ?? null, reason: r.reason, reference: r.transfer?.reference ?? r.allocation?.reference ?? r.distribution?.reference ?? r.stockReturn?.reference ?? r.spinResult?.participation.reference ?? null,
    }))), inventoryTransaction.count({ where }));
  }

  /** Corrects the stock to what was counted at the dealer. Reserved gifts are still there, so they are part of the count. */
  count(input: z.output<typeof stockCountSchema>, admin: AdminAccess, req: Request) {
    return this.change(input, input.counted - input.expected, admin, async (tx, row) => {
      const present = row.available + row.reserved;
      if (present !== input.expected) throw conflict('The stock changed while you were counting. Close this and count again.');
      const difference = input.counted - present;
      // Finding more than was recorded can happen, but not where nothing was ever sent.
      if (difference > 0 && !row.allocated && !row.received && !row.transferIn) throw conflict('This dealer never got this gift, so there is nothing to count. Ask for stock instead.', { counted: 'Nothing was given to this dealer yet.' });
      if (row.available + difference < 0) throw conflict(`${row.reserved} are reserved for winners, so the count cannot be lower than that. Cancel reservations first.`, { counted: `Enter at least ${row.reserved}.` });
      const after = difference ? await this.stock.move(tx, row.id, { type: 'ADJUST', quantity: difference }, { key: `count:${input.requestId}`, actorUserId: admin.userId, reason: input.reason }) : row;
      await this.record(tx, req, admin, 'inventory.count', row, after!, { counted: input.counted, difference, reason: input.reason });
      return after!;
    });
  }

  transfer(input: z.output<typeof stockTransferSchema>, admin: AdminAccess, req: Request): Promise<{ reference: string }> {
    const { requestId: id, campaignId, fromDealerId, toDealerId, reason } = input;
    requireDealer(admin, fromDealerId);
    requireDealer(admin, toDealerId);
    return this.stock.transaction(async tx => {
      const campaign = await this.lock(tx, campaignId);
      const done = await tx.inventoryTransfer.findUnique({ where: { id } });
      if (done) {
        if (done.actorUserId !== admin.userId || done.campaignId !== campaignId || done.fromDealerId !== fromDealerId || done.toDealerId !== toDealerId) throw conflict('This request was already used.');
        const same = await tx.inventoryTransferItem.findMany({ where: { transferId: id }, select: { quantity: true, fromInventory: { select: { giftId: true } } } });
        if (same.length !== input.items.length || !input.items.every(i => same.some(s => s.fromInventory.giftId === i.giftId && s.quantity === i.quantity))) throw conflict(ALREADY_SAVED);
        return { reference: done.reference };
      }
      this.requireOpen(campaign);
      const reference = `TR-${id.replaceAll('-', '').slice(-12).toUpperCase()}`;
      await tx.inventoryTransfer.create({ data: { id, reference, campaignId, fromDealerId, toDealerId, actorUserId: admin.userId, reason } });
      for (const { giftId, quantity } of [...input.items].sort((a, b) => a.giftId.localeCompare(b.giftId))) {
        const from = await this.row(tx, { campaignId, dealerId: fromDealerId, giftId });
        const to = await this.row(tx, { campaignId, dealerId: toDealerId, giftId }, 'The other dealer does not have this gift on their wheel. Add it there first.');
        const why = { transferId: id, actorUserId: admin.userId, reason };
        if (!await this.stock.move(tx, from.id, { type: 'TRANSFER_OUT', quantity }, { ...why, key: `transfer:${id}:${from.id}` })) throw conflict('There is not enough available stock.', { quantity: `Only ${from.available} available.` });
        await this.stock.move(tx, to.id, { type: 'TRANSFER_IN', quantity }, { ...why, key: `transfer:${id}:${to.id}` });
        await tx.inventoryTransferItem.create({ data: { transferId: id, fromInventoryId: from.id, quantity } });
      }
      for (const dealerId of [fromDealerId, toDealerId]) await this.audit.record(tx, req, { action: 'inventory.transfer', entityType: 'transfer', entityId: id, dealerId, actorUserId: admin.userId, after: { reference, campaignId, fromDealerId, toDealerId, items: input.items, reason } });
      return { reference };
    });
  }

  /** For people who may see all in-house stock: every campaign, whatever dealers they have. */
  async differences(): Promise<StockCheck['wrong']> { return (await this.compare({})).wrong; }
  check(admin: AdminAccess): Promise<StockCheck> { return this.compare(this.scope(admin, {})); }
  /** Adds up the ledger again and compares it with the totals. */
  private async compare(where: Prisma.DealerGiftInventoryWhereInput): Promise<StockCheck> {
    const db = this.database.client;
    return db.$transaction(async tx => {
      const rows = await tx.dealerGiftInventory.findMany({ where, include: { campaignGift: { select: { gift: { select: { name: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } });
      const sums = await tx.inventoryTransaction.groupBy({ by: ['inventoryId', 'type'], where: { inventory: where }, _sum: { quantity: true } });
      const sum = new Map(sums.map(s => [`${s.inventoryId}:${s.type}`, s._sum.quantity ?? 0]));
      const wrong = rows.filter(r => {
        const of = (type: StockMovement) => sum.get(`${r.id}:${type}`) ?? 0;
        return r.allocated !== of('ALLOCATE') || r.received !== of('RECEIVE') || r.adjusted !== of('ADJUST') || r.transferIn !== of('TRANSFER_IN') || r.transferOut !== of('TRANSFER_OUT')
          || r.issued !== of('ISSUE') || r.distributed !== of('GIVE') || r.returned !== of('RETURN') || r.damaged !== of('DAMAGE') || r.missing !== of('MISSING') || r.reserved !== of('RESERVE') - of('ISSUE') - of('RELEASE');
      });
      return { checked: rows.length, wrong: wrong.map(({ campaignGift: { gift, campaignDealer } }) => ({ campaign: campaignDealer.campaign.name, dealer: campaignDealer.dealer.name, gift: gift.name })) };
    }, { isolationLevel: 'RepeatableRead', timeout: 20_000 });
  }

  private scope(admin: AdminAccess, q: { campaignId?: string | undefined; dealerId?: string | undefined; giftId?: string | undefined }) {
    if (q.dealerId) requireDealer(admin, q.dealerId);
    const dealerId = q.dealerId ?? dealerFilter(admin);
    return { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }), ...(q.giftId && { giftId: q.giftId }) };
  }

  /** Applies a change once per request ID, however often it is sent. */
  private async change(input: Target, quantity: number, admin: AdminAccess, work: (tx: Tx, row: DealerGiftInventory) => Promise<DealerGiftInventory>) {
    requireDealer(admin, input.dealerId);
    return totals(await this.stock.transaction(async tx => {
      const campaign = await this.lock(tx, input.campaignId);
      const row = await this.row(tx, input);
      const done = await tx.inventoryTransaction.findUnique({ where: { idempotencyKey: `count:${input.requestId}` } });
      if (!done) { this.requireStockOpen(campaign); return work(tx, row); }
      if (done.inventoryId !== row.id || done.actorUserId !== admin.userId) throw conflict('This request was already used.');
      if (done.quantity !== quantity) throw conflict(ALREADY_SAVED);
      return row;
    }));
  }

  /** Stock changes by people go one at a time per campaign. Winning and collecting do not wait for this. */
  async lock(tx: Tx, id: string): Promise<Campaign> {
    await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`;
    return tx.campaign.findUniqueOrThrow({ where: { id } });
  }
  requireOpen(campaign: Campaign): void {
    if (campaign.status === 'COMPLETED' || campaign.status === 'ARCHIVED') throw conflict('This campaign is finished, so stock can no longer be added or moved.');
  }
  /** After closing, every gift is accounted for and nothing may move. */
  requireStockOpen(campaign: Campaign): void {
    if (campaign.stockClosedAt) throw conflict('The stock of this campaign is closed. Branding can open it again.');
  }
  /** Locks and reads the latest totals, creating an empty row the first time. */
  async row(tx: Tx, { campaignId, dealerId, giftId }: Omit<Target, 'requestId'>, missing = 'This gift is not on this dealer\'s wheel.'): Promise<DealerGiftInventory> {
    if (!await tx.campaignGift.findUnique({ where: { dealerId_campaignId_giftId: { dealerId, campaignId, giftId } } })) throw conflict(missing);
    // A plain read could show totals from before the lock, so the values come from the locking read itself.
    const read = () => tx.$queryRaw<{ id: string; allocated: number; available: number; reserved: number }[]>`SELECT id, allocated, available, reserved FROM dealer_gift_inventory WHERE dealer_id = ${dealerId} AND campaign_id = ${campaignId} AND gift_id = ${giftId} FOR UPDATE`;
    let [now] = await read();
    // Only when it is missing: trying to insert a row that exists takes a shared lock, which a customer who spins right now could block.
    if (!now) { await tx.dealerGiftInventory.createMany({ data: { campaignId, dealerId, giftId }, skipDuplicates: true }); [now] = await read(); }
    const rest = await tx.dealerGiftInventory.findFirst({ where: { dealerId, campaignId, giftId } });
    return { ...rest!, ...now! };
  }
  private record(tx: Tx, req: Request, admin: AdminAccess, action: string, before: DealerGiftInventory, after: DealerGiftInventory, details: Prisma.InputJsonObject) {
    return this.audit.record(tx, req, { action, entityType: 'inventory', entityId: before.id, dealerId: before.dealerId, actorUserId: admin.userId, before: { available: before.available, reserved: before.reserved }, after: { available: after.available, reserved: after.reserved, ...details } });
  }
}

export function totals(i: DealerGiftInventory | null) {
  const { available = 0, reserved = 0, issued = 0, distributed = 0, returned = 0, damaged = 0, missing = 0 } = i ?? {};
  return { total: available + reserved + issued + distributed + returned + damaged + missing, available, reserved, issued, distributed, returned, damaged, missing };
}
