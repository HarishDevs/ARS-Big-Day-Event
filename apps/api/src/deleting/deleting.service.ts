import { Injectable } from '@nestjs/common';
import { Prisma } from '@bigday/database';
import type { DeleteKind, DeletePreview } from '@bigday/shared-types';
import type { Request } from 'express';
import type { AdminAccess } from '../access/access.js';
import { settlePurchase } from '../central/purchases.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';

type Tx = Prisma.TransactionClient;
type Sql = Prisma.Sql;
const { sql } = Prisma;
/** Extra spaces and capitals do not matter when a name is typed again. */
const plain = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const CHUNK = 1000;

/**
 * Deletes for good, for Super Admins only. The database refuses to delete anything that something else points to, so each kind removes its parts first.
 * Only the audit log is kept. Where it named a deleted user or dealer by ID, it gets the name instead.
 */
@Injectable()
export class DeletingService {
  constructor(private readonly database: DatabaseService, private readonly stock: StockService, private readonly audit: AuditService) {}

  async preview(kind: DeleteKind, id: string): Promise<DeletePreview> {
    const db = this.database.client;
    const name = await this.name(db, kind, id);
    if (kind === 'users') return { kind, id, name, counts: [], notes: ['Changes this user made stay, and the audit log keeps the name.', 'To stop someone from signing in without deleting them, set the user to inactive instead.'] };
    const entries = this.entries(kind, id);
    const stock = this.stockOf(kind, id);
    const [row] = await db.$queryRaw<Record<string, bigint | null>[]>`
      SELECT COUNT(p.id) AS entries, COUNT(s.id) AS spins, SUM(g.status = 'ISSUED') AS given, SUM(g.status = 'RESERVED') AS waiting, COUNT(o.salesforce_lead_id) AS sent
      FROM participations p LEFT JOIN spin_results s ON s.participation_id = p.id LEFT JOIN gift_issuances g ON g.spin_result_id = s.id
        LEFT JOIN customer_leads l ON l.participation_id = p.id LEFT JOIN salesforce_sync_outbox o ON o.lead_id = l.id
      WHERE ${entries}`;
    const n = (key: string) => Number(row![key] ?? 0);
    const counts = [{ label: 'Customer entries', count: n('entries') }, { label: 'Gifts won', count: n('spins') }, { label: 'Won gifts still waiting to be collected', count: n('waiting') }, { label: 'Won gifts already given', count: n('given') }];
    const notes: string[] = [];
    if (stock) {
      const [units] = await db.$queryRaw<{ available: bigint | null }[]>`SELECT SUM(i.available) AS available FROM dealer_gift_inventory i WHERE ${stock}`;
      counts.push({ label: 'Gifts in stock, with their history', count: Number(units!.available ?? 0) });
    }
    if (kind !== 'customers') {
      const live = await db.campaign.findMany({
        where: { status: { in: ['ACTIVE', 'PAUSED', 'SCHEDULED'] }, ...(kind === 'campaigns' ? { id } : { dealers: { some: kind === 'dealers' ? { dealerId: id } : { gifts: { some: { giftId: id } } } } }) }, select: { name: true, status: true }, take: 4,
      });
      const running = live.filter(c => c.status === 'ACTIVE').map(c => c.name);
      if (running.length) notes.push(kind === 'campaigns' ? 'This campaign is running now. Customers will see that the page does not exist.' : `It is used by a campaign that is running now: ${running.join(', ')}.`);
    }
    if (kind === 'campaigns' || kind === 'dealers') notes.push('Printed QR codes for it stop working.');
    if (kind === 'dealers') {
      const users = await db.dealerUser.count({ where: { dealerId: id } });
      if (users) counts.push({ label: 'Users who lose this dealer', count: users });
    }
    if (kind === 'gifts') {
      const own = await db.centralStock.findUnique({ where: { giftId: id } });
      if (own) counts.push({ label: 'In-house stock, with its history', count: own.available + own.damaged });
      const purchases = await db.giftPurchaseItem.count({ where: { giftId: id } });
      if (purchases) counts.push({ label: 'Purchases it is taken out of', count: purchases });
    } else if (kind !== 'customers' && await db.stockAllocation.count({ where: kind === 'campaigns' ? { campaignId: id } : { dealerId: id } })) notes.push('Gifts that came from in-house stock are not put back there. The in-house history keeps showing where they went.');
    if (kind === 'gifts') notes.push('It is taken off every campaign’s wheel, and the entries of customers who won it are deleted too. To only stop using it, set the gift to inactive instead: it then stays on wheels, but nobody can win it.');
    if (kind === 'customers') notes.push('Waiting gifts go back to stock. Gifts already given stay counted as given.', 'Afterwards this mobile number can take part again.');
    if (n('sent')) notes.push(`${n('sent')} ${n('sent') === 1 ? 'lead was' : 'leads were'} already sent to Salesforce and must be deleted there.`);
    return { kind, id, name, counts: counts.filter(c => c.count), notes };
  }

  async remove(kind: DeleteKind, id: string, confirm: string, admin: AdminAccess, req: Request): Promise<{ deleted: true }> {
    if (kind === 'users' && id === admin.userId) throw new AppError('CONFLICT', 409, 'You cannot delete yourself.');
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      const entityType = kind.slice(0, -1);
      // Everyone who adds something to this record waits here until it is gone.
      await this.lock(tx, kind, id);
      const name = await this.name(tx, kind, id);
      if (plain(confirm) !== plain(name)) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', { confirm: `Type the name exactly: ${name}` });
      const done = kind === 'users' ? await this.user(tx, id, name) : kind === 'customers' ? await this.customer(tx, id, admin) : await this.record(tx, kind, id, name);
      await this.audit.record(tx, req, {
        action: `${entityType}.delete`, entityType, entityId: id, actorUserId: admin.userId, ...(kind === 'dealers' && { dealerName: name }),
        // Nothing about a customer is kept.
        after: { ...(kind !== 'customers' && { name }), ...done },
      });
    // Read committed: without it, MySQL also locks the gaps between rows and holds up campaigns that have nothing to do with this.
    }, { isolationLevel: 'ReadCommitted', maxWait: 10_000, timeout: 110_000 }));
    return { deleted: true };
  }

  private async name(db: Pick<Tx, 'campaign' | 'dealer' | 'giftMaster' | 'user' | 'customer'>, kind: DeleteKind, id: string): Promise<string> {
    const find = { where: { id }, select: { name: true } } as const;
    switch (kind) {
      case 'campaigns': return (await db.campaign.findUniqueOrThrow(find)).name;
      case 'dealers': return (await db.dealer.findUniqueOrThrow(find)).name;
      case 'gifts': return (await db.giftMaster.findUniqueOrThrow(find)).name;
      case 'users': return (await db.user.findUniqueOrThrow(find)).name;
      case 'customers': return (await db.customer.findUniqueOrThrow(find)).name;
    }
  }
  /** Which entries go with it. */
  private entries(kind: DeleteKind, id: string): Sql {
    if (kind === 'campaigns') return sql`p.campaign_id = ${id}`;
    if (kind === 'dealers') return sql`p.dealer_id = ${id}`;
    if (kind === 'customers') return sql`p.customer_id = ${id}`;
    return sql`p.id IN (SELECT w.participation_id FROM spin_results w JOIN dealer_gift_inventory i ON i.id = w.inventory_id WHERE i.gift_id = ${id})`;
  }
  /** Which stock goes with it. */
  private stockOf(kind: DeleteKind, id: string): Sql | null {
    return kind === 'campaigns' ? sql`i.campaign_id = ${id}` : kind === 'dealers' ? sql`i.dealer_id = ${id}` : kind === 'gifts' ? sql`i.gift_id = ${id}` : null;
  }
  private async lock(tx: Tx, kind: DeleteKind, id: string): Promise<void> {
    switch (kind) {
      case 'campaigns': await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`; break;
      case 'dealers': await tx.$queryRaw`SELECT id FROM dealers WHERE id = ${id} FOR UPDATE`; break;
      case 'gifts': await tx.$queryRaw`SELECT id FROM gift_master WHERE id = ${id} FOR UPDATE`; break;
      case 'customers': await tx.$queryRaw`SELECT id FROM customers WHERE id = ${id} FOR UPDATE`; break;
      // One change at a time, so two Super Admins cannot remove each other.
      case 'users': await tx.$queryRaw`SELECT id FROM roles WHERE code = 'SUPER_ADMIN' FOR UPDATE`; await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
    }
  }

  /** A campaign, dealer or gift with everything below it. */
  private async record(tx: Tx, kind: 'campaigns' | 'dealers' | 'gifts', id: string, name: string) {
    const stock = this.stockOf(kind, id)!;
    const place = kind === 'campaigns' ? sql`campaign_id = ${id}` : sql`dealer_id = ${id}`;
    if (kind !== 'gifts') await tx.$queryRaw`SELECT campaign_id FROM campaign_dealers WHERE ${place} FOR UPDATE`;
    await tx.$queryRaw`SELECT i.id FROM campaign_gifts i WHERE ${stock} FOR UPDATE`;
    const inventory = (await tx.$queryRaw<{ id: string }[]>`SELECT i.id FROM dealer_gift_inventory i WHERE ${stock} FOR UPDATE`).map(r => r.id);
    const found = await tx.$queryRaw<{ id: string; customer: string }[]>`SELECT p.id, p.customer_id AS customer FROM participations p WHERE ${this.entries(kind, id)} FOR UPDATE`;
    const pictures = await this.pictures(tx, kind, id);

    await each(inventory, ids => tx.$executeRaw`DELETE FROM inventory_transactions WHERE inventory_id IN (${ids})`);
    await this.entriesGone(tx, found.map(p => p.id));
    if (kind !== 'gifts') {
      await tx.$executeRaw`DELETE m FROM sms_delivery_logs m JOIN otp_verifications v ON v.id = m.otp_verification_id WHERE v.${place}`;
      await tx.$executeRaw`DELETE FROM otp_verifications WHERE ${place}`;
      await tx.$executeRaw`DELETE FROM customer_sessions WHERE ${place}`;
    }
    const customers = await this.customersWithoutEntries(tx, [...new Set(found.map(p => p.customer))]);

    if (kind === 'gifts') {
      const transfers = (await tx.$queryRaw<{ id: string }[]>`SELECT DISTINCT t.transfer_id AS id FROM inventory_transfer_items t JOIN dealer_gift_inventory i ON i.id = t.from_inventory_id WHERE ${stock}`).map(r => r.id);
      await each(inventory, ids => tx.$executeRaw`DELETE FROM inventory_transfer_items WHERE from_inventory_id IN (${ids})`);
      await each(transfers, ids => tx.$executeRaw`DELETE t FROM inventory_transfers t LEFT JOIN inventory_transfer_items x ON x.transfer_id = t.id WHERE t.id IN (${ids}) AND x.transfer_id IS NULL`);
    } else {
      const mine = kind === 'campaigns' ? sql`t.campaign_id = ${id}` : sql`(t.from_dealer_id = ${id} OR t.to_dealer_id = ${id})`;
      // The other dealer's stock came or went all the same, so its history stays.
      await tx.$executeRaw`UPDATE inventory_transactions x JOIN inventory_transfers t ON t.id = x.transfer_id SET x.transfer_id = NULL, x.reason = COALESCE(x.reason, ${`Moved from or to ${name}, since deleted`.slice(0, 500)}) WHERE ${mine}`;
      await tx.$executeRaw`DELETE x FROM inventory_transfer_items x JOIN inventory_transfers t ON t.id = x.transfer_id WHERE ${mine}`;
      await tx.$executeRaw`DELETE t FROM inventory_transfers t WHERE ${mine}`;
    }
    await tx.$executeRaw`DELETE i FROM dealer_gift_inventory i WHERE ${stock}`;
    // Gifts given without a spin, and returns. Their lines in the stock history went above.
    const own = kind === 'gifts' ? sql`gift_id = ${id}` : place;
    const wanted = kind === 'gifts' ? sql`r.id IN (SELECT return_id FROM stock_return_items WHERE gift_id = ${id}) AND NOT EXISTS (SELECT 1 FROM stock_return_items o WHERE o.return_id = r.id AND o.gift_id <> ${id})` : sql`r.${place}`;
    await tx.$executeRaw`DELETE a FROM stock_attachments a JOIN gift_distributions d ON d.id = a.distribution_id WHERE d.${own}`;
    await tx.$executeRaw`DELETE FROM gift_distributions WHERE ${own}`;
    const returns = (await tx.$queryRaw<{ id: string }[]>`SELECT r.id FROM stock_returns r WHERE ${wanted}`).map(r => r.id);
    if (kind === 'gifts') await tx.stockReturnItem.deleteMany({ where: { giftId: id } });
    await each(returns, async ids => {
      await tx.$executeRaw`DELETE FROM stock_attachments WHERE return_id IN (${ids})`;
      await tx.$executeRaw`DELETE FROM stock_return_items WHERE return_id IN (${ids})`;
      await tx.$executeRaw`DELETE FROM stock_returns WHERE id IN (${ids})`;
    });
    // What was given out stays out, so the lines of in-house stock stay too. They name the campaign as text.
    if (kind === 'gifts') {
      await tx.stockRequest.deleteMany({ where: { giftId: id } });
      const given = (await tx.stockAllocationItem.findMany({ where: { giftId: id }, select: { allocationId: true } })).map(a => a.allocationId);
      await tx.stockAllocationItem.deleteMany({ where: { giftId: id } });
      await each(given, ids => tx.$executeRaw`DELETE a FROM stock_allocations a LEFT JOIN stock_allocation_items i ON i.allocation_id = a.id WHERE a.id IN (${ids}) AND i.allocation_id IS NULL`);
    } else {
      await tx.$executeRaw`DELETE FROM stock_requests WHERE ${place}`;
      await tx.$executeRaw`DELETE i FROM stock_allocation_items i JOIN stock_allocations a ON a.id = i.allocation_id WHERE a.${place}`;
      await tx.$executeRaw`DELETE FROM stock_allocations WHERE ${place}`;
    }
    await tx.$executeRaw`DELETE i FROM campaign_gifts i WHERE ${stock}`;
    if (kind === 'gifts') {
      await this.purchasesOf(tx, id);
      await tx.giftMaster.delete({ where: { id } });
    } else {
      await tx.$executeRaw`DELETE FROM qr_codes WHERE ${place}`;
      await tx.$executeRaw`DELETE FROM campaign_dealers WHERE ${place}`;
      if (kind === 'campaigns') {
        await tx.brandingSetting.deleteMany({ where: { campaignId: id } });
        await tx.campaign.delete({ where: { id } });
      } else {
        await tx.dealerUser.deleteMany({ where: { dealerId: id } });
        await tx.boothDevice.deleteMany({ where: { dealerId: id } });
        await tx.auditLog.updateMany({ where: { dealerId: id }, data: { dealerId: null, dealerName: name } });
        await tx.dealer.delete({ where: { id } });
      }
    }
    await this.picturesGone(tx, pictures);
    return { entries: found.length, customers, stockLines: inventory.length };
  }

  /** Takes a gift out of in-house stock and its purchases. A purchase of nothing else goes too. */
  private async purchasesOf(tx: Tx, giftId: string): Promise<void> {
    const purchases = (await tx.giftPurchaseItem.findMany({ where: { giftId }, select: { purchaseId: true } })).map(p => p.purchaseId);
    // Whoever receives a delivery locks the purchase first, so it is first here too.
    if (purchases.length) await tx.$queryRaw`SELECT id FROM gift_purchases WHERE id IN (${Prisma.join(purchases)}) ORDER BY id FOR UPDATE`;
    await tx.$executeRaw`DELETE FROM central_stock_transactions WHERE gift_id = ${giftId}`;
    await tx.$executeRaw`DELETE FROM central_stock WHERE gift_id = ${giftId}`;
    await tx.$executeRaw`DELETE r FROM gift_receipt_items r JOIN gift_purchase_items i ON i.id = r.purchase_item_id WHERE i.gift_id = ${giftId}`;
    await tx.$executeRaw`DELETE FROM gift_purchase_items WHERE gift_id = ${giftId}`;
    await each(purchases, async ids => {
      await tx.$executeRaw`DELETE r FROM gift_receipts r LEFT JOIN gift_receipt_items i ON i.receipt_id = r.id WHERE r.purchase_id IN (${ids}) AND i.receipt_id IS NULL`;
      await tx.$executeRaw`DELETE v FROM gift_invoices v LEFT JOIN gift_purchase_items i ON i.purchase_id = v.purchase_id WHERE v.purchase_id IN (${ids}) AND i.id IS NULL`;
      await tx.$executeRaw`DELETE p FROM gift_purchases p LEFT JOIN gift_purchase_items i ON i.purchase_id = p.id WHERE p.id IN (${ids}) AND i.id IS NULL`;
    });
    for (const id of purchases) await settlePurchase(tx, id);
  }

  private async customer(tx: Tx, id: string, admin: AdminAccess) {
    const found = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM participations p WHERE p.customer_id = ${id} FOR UPDATE`;
    const spins = await tx.spinResult.findMany({ where: { participation: { customerId: id } }, select: { id: true, issuance: { select: { id: true, status: true } } } });
    let returned = 0;
    for (const { issuance } of spins) if (issuance?.status === 'RESERVED' && await this.stock.close(tx, issuance.id, 'CANCELLED', { actorUserId: admin.userId })) returned++;
    // The stock history has to add up, so its lines stay without the customer. A reason typed by staff could name them.
    await tx.inventoryTransaction.updateMany({ where: { spinResultId: { in: spins.map(s => s.id) } }, data: { spinResultId: null, reason: 'Customer deleted' } });
    // Gifts given to the same number without a spin stay counted, but no longer say to whom.
    const { mobileLookupHash } = await tx.customer.findUniqueOrThrow({ where: { id }, select: { mobileLookupHash: true } });
    const given = (await tx.giftDistribution.findMany({ where: { mobileLookupHash }, select: { id: true } })).map(d => d.id);
    await tx.stockAttachment.deleteMany({ where: { distributionId: { in: given } } });
    await tx.inventoryTransaction.updateMany({ where: { distributionId: { in: given } }, data: { reason: null } });
    await tx.giftDistribution.updateMany({ where: { id: { in: given } }, data: { recipientName: 'Customer deleted', recipientReference: null, mobileLookupHash: null, mobileEncrypted: null, mobileLast4: null, remarks: null, reverseReason: null } });
    await this.entriesGone(tx, found.map(p => p.id));
    await this.customersWithoutEntries(tx, [id]);
    return { entries: found.length, giftsReturned: returned };
  }

  private async user(tx: Tx, id: string, name: string) {
    await tx.adminCode.deleteMany({ where: { userId: id } });
    await tx.inventoryTransaction.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.inventoryTransfer.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.giftIssuance.updateMany({ where: { closedById: id }, data: { closedById: null } });
    await tx.centralStockTransaction.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.stockAllocation.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.stockRequest.updateMany({ where: { requestedById: id }, data: { requestedById: null } });
    await tx.stockRequest.updateMany({ where: { closedById: id }, data: { closedById: null } });
    await tx.giftDistribution.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.giftDistribution.updateMany({ where: { reversedById: id }, data: { reversedById: null } });
    await tx.stockReturn.updateMany({ where: { actorUserId: id }, data: { actorUserId: null } });
    await tx.stockReturn.updateMany({ where: { reversedById: id }, data: { reversedById: null } });
    await tx.campaign.updateMany({ where: { stockClosedById: id }, data: { stockClosedById: null } });
    await tx.giftPurchase.updateMany({ where: { createdById: id }, data: { createdById: null } });
    await tx.giftReceipt.updateMany({ where: { receivedById: id }, data: { receivedById: null } });
    await tx.giftReceipt.updateMany({ where: { reversedById: id }, data: { reversedById: null } });
    await tx.fileAsset.updateMany({ where: { uploadedById: id }, data: { uploadedById: null } });
    await tx.auditLog.updateMany({ where: { actorUserId: id }, data: { actorUserId: null, actorName: name } });
    // Roles, dealers and sessions go with it.
    await tx.user.delete({ where: { id } });
    if (!(await tx.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPER_ADMIN' } } } } }))) throw new AppError('CONFLICT', 409, 'At least one active Super Admin is needed.');
    return {};
  }

  /** Entries with their answers, Salesforce queue and gifts. The stock history must no longer point to them. */
  private async entriesGone(tx: Tx, entries: string[]): Promise<void> {
    await each(entries, async ids => {
      // Makes a lead that is being sent right now wait, or finish first.
      await tx.$queryRaw`SELECT o.id FROM salesforce_sync_outbox o JOIN customer_leads l ON l.id = o.lead_id WHERE l.participation_id IN (${ids}) FOR UPDATE`;
      await tx.$executeRaw`DELETE x FROM salesforce_sync_logs x JOIN salesforce_sync_outbox o ON o.id = x.outbox_id JOIN customer_leads l ON l.id = o.lead_id WHERE l.participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE o FROM salesforce_sync_outbox o JOIN customer_leads l ON l.id = o.lead_id WHERE l.participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE FROM customer_leads WHERE participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE m FROM gift_messages m JOIN gift_issuances g ON g.id = m.issuance_id JOIN spin_results s ON s.id = g.spin_result_id WHERE s.participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE g FROM gift_issuances g JOIN spin_results s ON s.id = g.spin_result_id WHERE s.participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE FROM spin_results WHERE participation_id IN (${ids})`;
      await tx.$executeRaw`DELETE FROM participations WHERE id IN (${ids})`;
    });
  }

  /** Removes those who have no entry left in any campaign, with their codes and sessions. */
  private async customersWithoutEntries(tx: Tx, customers: string[]): Promise<number> {
    let count = 0;
    await each(customers, async ids => {
      // First wait for anyone who is registering elsewhere at this moment, then look.
      await tx.$queryRaw`SELECT id FROM customers WHERE id IN (${ids}) FOR UPDATE`;
      const rows = await tx.$queryRaw<{ id: string; hash: string }[]>`SELECT c.id, c.mobile_lookup_hash AS hash FROM customers c WHERE c.id IN (${ids}) AND NOT EXISTS (SELECT 1 FROM participations p WHERE p.customer_id = c.id)`;
      if (!rows.length) return;
      const gone = Prisma.join(rows.map(r => r.id)), hashes = Prisma.join(rows.map(r => r.hash));
      await tx.$executeRaw`DELETE m FROM sms_delivery_logs m JOIN otp_verifications v ON v.id = m.otp_verification_id WHERE v.mobile_lookup_hash IN (${hashes})`;
      await tx.$executeRaw`DELETE FROM otp_verifications WHERE mobile_lookup_hash IN (${hashes})`;
      await tx.$executeRaw`DELETE FROM customer_sessions WHERE customer_id IN (${gone}) OR mobile_lookup_hash IN (${hashes})`;
      count += await tx.$executeRaw`DELETE FROM customers WHERE id IN (${gone})`;
    });
    return count;
  }

  private async pictures(tx: Tx, kind: 'campaigns' | 'dealers' | 'gifts', id: string): Promise<string[]> {
    const where = kind === 'campaigns' ? { campaignId: id } : kind === 'dealers' ? { dealerId: id } : { giftId: id };
    const wheel = await tx.campaignGift.findMany({ where: { ...where, displayImageId: { not: null } }, select: { displayImageId: true }, distinct: ['displayImageId'] });
    const gift = kind === 'gifts' ? await tx.giftMaster.findUnique({ where: { id }, select: { imageId: true } }) : null;
    const look = kind === 'campaigns' ? await tx.brandingSetting.findUnique({ where: { campaignId: id } }) : null;
    return [...new Set([...wheel.map(w => w.displayImageId), gift?.imageId, look?.companyLogoId, look?.campaignLogoId, look?.bannerId].filter(x => x != null))];
  }
  /** Only those that nothing else shows. */
  private async picturesGone(tx: Tx, files: string[]): Promise<void> {
    const unused = await tx.fileAsset.findMany({ where: { id: { in: files }, gifts: { none: {} }, campaignGifts: { none: {} }, companyLogoFor: { none: {} }, campaignLogoFor: { none: {} }, campaignBannerFor: { none: {} } }, select: { id: true } });
    const ids = unused.map(f => f.id);
    await tx.fileContent.deleteMany({ where: { fileId: { in: ids } } });
    await tx.fileAsset.deleteMany({ where: { id: { in: ids } } });
  }
}

/** A statement can only hold so many values. */
async function each(all: string[], work: (ids: Sql) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < all.length; i += CHUNK) await work(Prisma.join(all.slice(i, i + CHUNK)));
}
