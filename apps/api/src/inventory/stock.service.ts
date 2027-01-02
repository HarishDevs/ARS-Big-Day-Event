import { Injectable } from '@nestjs/common';
import type { DealerGiftInventory, InventoryTransactionType, Prisma, WinningStrategy } from '@bigday/database';
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';

type Tx = Prisma.TransactionClient;
type Change = { type: InventoryTransactionType; quantity: number };
interface Why { key: string; actorUserId?: string; reason?: string | null; spinResultId?: string; transferId?: string; allocationId?: string; distributionId?: string; returnId?: string }
/** These may be negative: a count can be lower, and the others can be undone. */
const SIGNED = new Set<InventoryTransactionType>(['ADJUST', 'GIVE', 'RETURN', 'DAMAGE', 'MISSING']);

const inc = (increment: number) => ({ increment });
/** What each movement does to the totals. The database refuses any other combination. */
function effect({ type, quantity: q }: Change): Prisma.DealerGiftInventoryUpdateManyMutationInput {
  switch (type) {
    case 'ALLOCATE': return { allocated: inc(q), available: inc(q) };
    case 'RECEIVE': return { received: inc(q), available: inc(q) };
    case 'ADJUST': return { adjusted: inc(q), available: inc(q) };
    case 'TRANSFER_IN': return { transferIn: inc(q), available: inc(q) };
    case 'TRANSFER_OUT': return { transferOut: inc(q), available: inc(-q) };
    case 'RESERVE': return { reserved: inc(q), available: inc(-q) };
    // The unit left "available" when it was reserved, so collection does not touch it.
    case 'ISSUE': return { reserved: inc(-q), issued: inc(q) };
    case 'RELEASE': return { reserved: inc(-q), available: inc(q) };
    case 'GIVE': return { distributed: inc(q), available: inc(-q) };
    case 'RETURN': return { returned: inc(q), available: inc(-q) };
    case 'DAMAGE': return { damaged: inc(q), available: inc(-q) };
    case 'MISSING': return { missing: inc(q), available: inc(-q) };
  }
}
/** The stock that must be there for the movement to be possible. */
function needs({ type, quantity: q }: Change): Prisma.DealerGiftInventoryWhereInput {
  if (type === 'RESERVE' || type === 'TRANSFER_OUT') return { available: { gte: q } };
  if (type === 'ISSUE' || type === 'RELEASE') return { reserved: { gte: q } };
  const left = { GIVE: 'distributed', RETURN: 'returned', DAMAGE: 'damaged', MISSING: 'missing' } as const;
  if (type in left) return q > 0 ? { available: { gte: q } } : { [left[type as keyof typeof left]]: { gte: -q } };
  return type === 'ADJUST' && q < 0 ? { available: { gte: -q } } : {};
}

/** The only code that changes stock totals. Every change writes a ledger row in the same transaction. */
@Injectable()
export class StockService {
  constructor(private readonly database: DatabaseService) {}

  /** Runs the work in one transaction, again if MySQL breaks a deadlock. */
  transaction<T>(work: (tx: Tx) => Promise<T>, isolationLevel?: 'ReadCommitted'): Promise<T> {
    return retryDeadlock(() => this.database.client.$transaction(work, { maxWait: 10_000, timeout: 20_000, ...(isolationLevel && { isolationLevel }) }));
  }

  /** Returns the new totals, or null when there is not enough stock. */
  async move(tx: Tx, inventoryId: string, change: Change, why: Why): Promise<DealerGiftInventory | null> {
    const row = await this.apply(tx, inventoryId, change);
    if (row) await this.log(tx, row, change, why);
    return row;
  }

  /**
   * Reserves one unit for a participation and records the win. Returns null, having changed nothing, if the gift has just run out
   * or has been won as often as it may be today: the caller then draws again from the other gifts. With perDay the transaction must be ReadCommitted.
   */
  async reserve(tx: Tx, win: { participationId: string; inventoryId: string; giftName: string; strategy: WinningStrategy; reservationDays: number | null; perDay?: { max: number; since: Date } | null }): Promise<{ spinResultId: string; issuanceId: string } | null> {
    const change: Change = { type: 'RESERVE', quantity: 1 };
    const { reservationDays, perDay, ...spin } = win;
    if (perDay) {
      // One at a time per gift. ReadCommitted, so that wins saved while this one waited are counted too, without locking the gaps where others add theirs.
      await tx.$queryRaw`SELECT id FROM dealer_gift_inventory WHERE id = ${win.inventoryId} FOR UPDATE`;
      if (await tx.spinResult.count({ where: { inventoryId: win.inventoryId, createdAt: { gte: perDay.since } } }) >= perDay.max) return null;
    }
    const row = await this.apply(tx, win.inventoryId, change);
    if (!row) return null;
    const { id: spinResultId } = await tx.spinResult.create({ data: spin });
    const now = new Date();
    const issuance = await tx.giftIssuance.create({ data: { spinResultId, reservedAt: now, expiresAt: reservationDays ? new Date(now.getTime() + reservationDays * 86_400_000) : null } });
    await this.log(tx, row, change, { key: `reserve:${issuance.id}`, spinResultId });
    return { spinResultId, issuanceId: issuance.id };
  }

  /** Ends a reservation. False if someone else has already ended it, in which case nothing changes. */
  async close(tx: Tx, issuanceId: string, status: 'ISSUED' | 'CANCELLED' | 'EXPIRED', by: { actorUserId?: string; remarks?: string | null } = {}): Promise<boolean> {
    const now = new Date();
    // Taking the row this way means that only one of several simultaneous requests can succeed.
    const { count } = await tx.giftIssuance.updateMany({
      where: { id: issuanceId, status: 'RESERVED', ...(status === 'EXPIRED' && { expiresAt: { lte: now } }), ...(status === 'ISSUED' && { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }) },
      data: { status, closedAt: now, closedById: by.actorUserId ?? null, remarks: by.remarks ?? null },
    });
    if (!count) return false;
    const { spinResult } = await tx.giftIssuance.findUniqueOrThrow({ where: { id: issuanceId }, select: { spinResult: { select: { id: true, inventoryId: true } } } });
    const moved = await this.move(tx, spinResult.inventoryId, { type: status === 'ISSUED' ? 'ISSUE' : 'RELEASE', quantity: 1 }, {
      key: `${status === 'ISSUED' ? 'issue' : 'release'}:${issuanceId}`, spinResultId: spinResult.id, reason: by.remarks ?? (status === 'EXPIRED' ? 'Not collected in time' : null), ...(by.actorUserId && { actorUserId: by.actorUserId }),
    });
    if (!moved) throw new Error(`Reservation ${issuanceId} has no reserved stock`);
    return true;
  }

  /** Returns uncollected gifts to stock once their time is up. Called before stock is read or won, so it needs no scheduled job. */
  async expireDue(): Promise<number> {
    const due = await this.database.client.giftIssuance.findMany({
      where: { status: 'RESERVED', expiresAt: { lte: new Date() } }, orderBy: { expiresAt: 'asc' }, take: 50,
      select: { id: true, spinResult: { select: { participation: { select: { dealerId: true, reference: true } } } } },
    });
    for (const { id, spinResult: { participation } } of due) {
      await this.transaction(async tx => {
        if (await this.close(tx, id, 'EXPIRED'))
          await tx.auditLog.create({ data: { action: 'gift.expire', entityType: 'collection', entityId: id, dealerId: participation.dealerId, before: { status: 'RESERVED' }, after: { status: 'EXPIRED', reference: participation.reference, by: 'date' } } });
      });
    }
    return due.length;
  }

  private async apply(tx: Tx, id: string, change: Change): Promise<DealerGiftInventory | null> {
    if (!Number.isSafeInteger(change.quantity) || change.quantity === 0 || (change.quantity < 0 && !SIGNED.has(change.type))) throw new AppError('VALIDATION_FAILED', 422, 'Enter a whole number.');
    // Checks and changes in a single statement, so two requests cannot both take the last unit.
    const { count } = await tx.dealerGiftInventory.updateMany({ where: { id, ...needs(change) }, data: effect(change) });
    return count ? tx.dealerGiftInventory.findUniqueOrThrow({ where: { id } }) : null;
  }
  private async log(tx: Tx, row: DealerGiftInventory, { type, quantity }: Change, { key, ...why }: Why): Promise<void> {
    await tx.inventoryTransaction.create({ data: { inventoryId: row.id, type, quantity, availableAfter: row.available, reservedAfter: row.reserved, issuedAfter: row.issued, idempotencyKey: key, ...why } });
  }
}
