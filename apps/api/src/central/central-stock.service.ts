import { Injectable } from '@nestjs/common';
import type { CentralCheck, CentralLedger, CentralMovement, CentralStockRow, Page, StockLevel } from '@bigday/shared-types';
import type { CentralStock, Prisma } from '@bigday/database';
import type { centralChangeSchema, giftStockSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { startOfDay } from '../common/days.js';
import { literal, pageOf, slice } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { SettingsService } from '../settings/settings.service.js';

type Tx = Prisma.TransactionClient;
type Paging = { page: number; pageSize: number };
interface Move { giftId: string; type: CentralMovement; available: number; damaged?: number; key: string; reference: string; actorUserId: string; receiptId?: string; campaignName?: string; reason?: string | null }

const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);
/** A short reference made from the ID of the request, so that repeating the request gives the same one. */
export const referenceOf = (prefix: string, id: string) => `${prefix}-${id.replaceAll('-', '').slice(-12).toUpperCase()}`;
const levelOf = (available: number, minimum: number): StockLevel => (available <= 0 ? 'OUT' : available <= minimum ? 'LOW' : 'OK');

/** In-house stock: gifts that belong to no campaign. The only code that changes its totals, always together with a line in the ledger. */
@Injectable()
export class CentralStockService {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService, private readonly settings: SettingsService) {}

  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return retryDeadlock(() => this.database.client.$transaction(work, { maxWait: 10_000, timeout: 20_000 }));
  }

  /** Returns the new totals, or null, having changed nothing, when there is not enough. */
  async move(tx: Tx, { giftId, type, available, damaged = 0, key, ...why }: Move): Promise<CentralStock | null> {
    // Checks and changes in a single statement, so two people cannot both take the last gifts.
    const change = () => tx.centralStock.updateMany({
      where: { giftId, ...(available < 0 && { available: { gte: -available } }), ...(damaged < 0 && { damaged: { gte: -damaged } }) },
      data: { available: { increment: available }, damaged: { increment: damaged } },
    });
    let { count } = await change();
    // Only when it is missing: trying to insert a row that exists takes a shared lock, and two people holding one block each other.
    if (!count && !await tx.centralStock.count({ where: { giftId } })) {
      await tx.centralStock.createMany({ data: { giftId }, skipDuplicates: true });
      ({ count } = await change());
    }
    if (!count) return null;
    const row = await tx.centralStock.findUniqueOrThrow({ where: { giftId } });
    await tx.centralStockTransaction.create({ data: { giftId, type, availableChange: available, damagedChange: damaged, availableAfter: row.available, damagedAfter: row.damaged, idempotencyKey: key, ...why } });
    return row;
  }

  async list(q: Paging & { search: string; level?: StockLevel | undefined; status?: 'ACTIVE' | 'INACTIVE' | undefined }): Promise<Page<CentralStockRow>> {
    const { giftMaster, centralStock, centralStockTransaction } = this.database.client;
    const { minimum } = centralStock.fields;
    const text = { contains: literal(q.search) };
    const where: Prisma.GiftMasterWhereInput = {
      ...(q.status && { status: q.status }),
      AND: [
        ...(q.search ? [{ OR: [{ name: text }, { code: text }, { category: text }, { sku: text }] }] : []),
        ...(q.level === 'OUT' ? [{ OR: [{ centralStock: { is: null } }, { centralStock: { is: { available: 0 } } }] }] : []),
        ...(q.level === 'LOW' ? [{ centralStock: { is: { available: { gt: 0, lte: minimum } } } }] : []),
        ...(q.level === 'OK' ? [{ centralStock: { is: { available: { gt: minimum }, NOT: { available: 0 } } } }] : []),
      ],
    };
    const rows = giftMaster.findMany({ where, ...slice(q), orderBy: [{ name: 'asc' }, { id: 'asc' }], include: { centralStock: { include: { supplier: { select: { id: true, name: true } } } } } }).then(async gifts => {
      const sums = await centralStockTransaction.groupBy({ by: ['giftId', 'type'], where: { giftId: { in: gifts.map(g => g.id) } }, _sum: { availableChange: true } });
      return gifts.map(({ centralStock: s, imageId, id, code, name, category, sku, status }): CentralStockRow => {
        const mine = sums.filter(x => x.giftId === id);
        return {
          gift: { id, code, name, category, sku, status, image: imageRef(imageId) }, available: s?.available ?? 0, damaged: s?.damaged ?? 0,
          received: mine.reduce((n, x) => n + (x.type === 'RECEIVE' || x.type === 'RECEIVE_REVERSAL' ? x._sum.availableChange ?? 0 : 0), 0),
          returned: mine.reduce((n, x) => n + (x.type === 'RETURN' ? x._sum.availableChange ?? 0 : 0), 0),
          allocated: -mine.reduce((n, x) => n + (x.type === 'ALLOCATE' ? x._sum.availableChange ?? 0 : 0), 0), minimum: s?.minimum ?? 0, level: levelOf(s?.available ?? 0, s?.minimum ?? 0), unit: s?.unit ?? 'Nos', unitCost: s?.unitCost?.toFixed(2) ?? null, supplier: s?.supplier ?? null, isNew: !mine.length,
        };
      });
    });
    return pageOf(q, rows, giftMaster.count({ where }));
  }

  async ledger(q: Paging & { search: string; giftId?: string | undefined; type?: CentralMovement | undefined; from?: string | undefined; to?: string | undefined }): Promise<CentralLedger> {
    const zone = (await this.settings.current()).BUSINESS_TIMEZONE;
    const where: Prisma.CentralStockTransactionWhereInput = {
      ...(q.giftId && { giftId: q.giftId }), ...(q.type && { type: q.type }), ...(q.search && { OR: [{ reference: { contains: literal(q.search) } }, { campaignName: { contains: literal(q.search) } }, { stock: { gift: { name: { contains: literal(q.search) } } } }] }),
      ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: startOfDay(q.from, zone) }), ...(q.to && { lt: startOfDay(q.to, zone, 1) }) } }),
    };
    const { centralStockTransaction } = this.database.client;
    const rows = centralStockTransaction.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { actor: { select: { name: true } }, stock: { select: { gift: { select: { name: true } } } }, receipt: { select: { purchaseId: true } } },
    });
    const page = await pageOf(q, rows, centralStockTransaction.count({ where }));
    // The same reference stands in the campaign's own record.
    const references = page.items.filter(r => r.type === 'ALLOCATE' || r.type === 'RETURN').map(r => r.reference), find = { where: { reference: { in: references } }, select: { reference: true, campaignId: true } };
    const campaigns = new Map(references.length ? [...await this.database.client.stockAllocation.findMany(find), ...await this.database.client.stockReturn.findMany(find)].map(r => [r.reference, r.campaignId]) : []);
    // Of the gift or of all gifts; a movement or a search does not change what was there.
    const sum = async (createdAt?: Prisma.DateTimeFilter) => (await centralStockTransaction.aggregate({ where: { ...(q.giftId && { giftId: q.giftId }), ...(createdAt && { createdAt }) }, _sum: { availableChange: true } }))._sum.availableChange ?? 0;
    const balance = q.from || q.to ? { opening: q.from ? await sum({ lt: startOfDay(q.from, zone) }) : 0, closing: await sum(q.to ? { lt: startOfDay(q.to, zone, 1) } : undefined) } : null;
    return { ...page, balance, items: page.items.map(({ createdAt, stock, receipt, actor, ...r }) => ({
      id: r.id, at: createdAt.toISOString(), gift: stock.gift.name, giftId: r.giftId, type: r.type, availableChange: r.availableChange, damagedChange: r.damagedChange, availableAfter: r.availableAfter, damagedAfter: r.damagedAfter,
      reference: r.reference, purchaseId: receipt?.purchaseId ?? null, campaignId: campaigns.get(r.reference) ?? null, campaign: r.campaignName, by: actor?.name ?? null, reason: r.reason,
    })) };
  }

  /** Opening stock, a count, damage, loss and disposal. */
  change(input: z.output<typeof centralChangeSchema>, admin: AdminAccess, req: Request): Promise<{ available: number; damaged: number }> {
    const { giftId, kind, quantity } = input, key = `change:${input.requestId}`;
    return this.transaction(async tx => {
      // Only locking reads until the row is ours: a plain read would fix what the rest of this transaction sees at a moment before the wait.
      const [gift] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM gift_master WHERE id = ${giftId} FOR UPDATE`;
      if (!gift) throw new AppError('NOT_FOUND', 404, 'Not found.');
      // One change by hand at a time per gift.
      const read = () => tx.$queryRaw<{ available: number; damaged: number }[]>`SELECT available, damaged FROM central_stock WHERE gift_id = ${giftId} FOR UPDATE`;
      let [now] = await read();
      if (!now) { await tx.centralStock.createMany({ data: { giftId }, skipDuplicates: true }); [now] = await read(); }
      const before = now!;
      const effect = { OPENING: [quantity, 0], ADJUST: [kind === 'ADJUST' ? quantity - input.expected : 0, 0], DAMAGE: [-quantity, quantity], WRITE_OFF: [-quantity, 0], DISPOSE: [0, -quantity] }[kind] as [number, number];
      const done = await tx.centralStockTransaction.findUnique({ where: { idempotencyKey: key } });
      if (done) {
        if (done.giftId !== giftId || done.actorUserId !== admin.userId || done.type !== kind) throw conflict('This request was already used.');
        if (done.availableChange !== effect[0] || done.damagedChange !== effect[1]) throw conflict('This was already saved with a different number. Close this and check the stock first.');
        return before;
      }
      if (kind === 'OPENING') {
        if (gift.status !== 'ACTIVE') throw conflict('This gift is inactive. Make it active first.');
        if (await tx.centralStockTransaction.count({ where: { giftId } })) throw conflict('This gift already has a stock history. Enter a count instead.');
      }
      if (kind === 'ADJUST') {
        if (before.available !== input.expected) throw conflict('The stock changed while you were counting. Close this and count again.');
        // The count agrees: there is nothing to put in the ledger, but it is worth knowing that somebody counted.
        if (!effect[0]) {
          await this.audit.record(tx, req, { action: 'central.adjust', entityType: 'gift', entityId: giftId, actorUserId: admin.userId, before, after: { ...before, counted: quantity, reason: input.reason } });
          return before;
        }
      }
      const after = await this.move(tx, { giftId, type: kind, available: effect[0], damaged: effect[1], key, reference: referenceOf('AD', input.requestId), actorUserId: admin.userId, reason: input.reason });
      if (!after) throw conflict('There is not that much in stock.', { quantity: kind === 'DISPOSE' ? `Only ${before.damaged} damaged.` : `Only ${before.available} available.` });
      await this.audit.record(tx, req, { action: `central.${kind.toLowerCase()}`, entityType: 'gift', entityId: giftId, actorUserId: admin.userId, before, after: { available: after.available, damaged: after.damaged, quantity, reason: input.reason } });
      return { available: after.available, damaged: after.damaged };
    });
  }

  /** Unit, cost, supplier and the level at which to warn. */
  details(giftId: string, input: z.output<typeof giftStockSchema>, admin: AdminAccess, req: Request): Promise<{ saved: true }> {
    return this.transaction(async tx => {
      await tx.giftMaster.findUniqueOrThrow({ where: { id: giftId } });
      if (input.supplierId && !await tx.giftSupplier.count({ where: { id: input.supplierId } })) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', { supplierId: 'Choose a supplier.' });
      const view = (s: CentralStock | null) => (s ? { unit: s.unit, unitCost: s.unitCost?.toFixed(2) ?? null, supplierId: s.supplierId, minimum: s.minimum } : {});
      const before = await tx.centralStock.findUnique({ where: { giftId } });
      const after = await tx.centralStock.upsert({ where: { giftId }, create: { giftId, ...input }, update: input });
      await this.audit.record(tx, req, { action: 'central.details', entityType: 'gift', entityId: giftId, actorUserId: admin.userId, before: view(before), after: view(after) });
      return { saved: true };
    });
  }

  /** Adds up the ledger again and compares it with the totals. */
  check(): Promise<CentralCheck> {
    return this.database.client.$transaction(async tx => {
      const rows = await tx.centralStock.findMany({ include: { gift: { select: { name: true } } } });
      const sums = new Map((await tx.centralStockTransaction.groupBy({ by: ['giftId'], _sum: { availableChange: true, damagedChange: true } })).map(s => [s.giftId, s._sum]));
      return { checked: rows.length, wrong: rows.filter(r => r.available !== (sums.get(r.giftId)?.availableChange ?? 0) || r.damaged !== (sums.get(r.giftId)?.damagedChange ?? 0)).map(r => r.gift.name) };
    }, { isolationLevel: 'RepeatableRead', timeout: 20_000 });
  }
}
