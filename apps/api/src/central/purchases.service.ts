import { Injectable } from '@nestjs/common';
import type { Page, PurchaseDetail, PurchaseStatus, PurchaseSummary, Supplier } from '@bigday/shared-types';
import { Prisma, type GiftSupplier } from '@bigday/database';
import { lineTotal, paise, rupees, type purchaseCreateSchema, type purchaseUpdateSchema, type receiptSchema, type supplierSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { dayOf } from '../common/days.js';
import { literal, pageOf, slice, type ListQuery } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { readImage } from '../files/image.js';
import { SettingsService } from '../settings/settings.service.js';
import { CentralStockService, referenceOf } from './central-stock.service.js';

type Tx = Prisma.TransactionClient;
type Update = z.output<typeof purchaseUpdateSchema>;
const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);
const invalid = (fields: Record<string, string>) => new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', fields);
const day = (d: Date | null) => d && d.toISOString().slice(0, 10);
const asDate = (text: string | null) => text && new Date(`${text}T00:00:00Z`);

const counted = { receipts: { where: { receipt: { reversedAt: null } }, select: { received: true, damaged: true } } } satisfies Prisma.GiftPurchaseItemInclude;
const sumOf = (item: { receipts: { received: number; damaged: number }[] }) => {
  const received = item.receipts.reduce((n, r) => n + r.received, 0), damaged = item.receipts.reduce((n, r) => n + r.damaged, 0);
  return { received, damaged, accepted: received - damaged };
};

/** Brings the total and the status in line with the gifts and deliveries of a purchase. */
export async function settlePurchase(tx: Tx, id: string): Promise<void> {
  const purchase = await tx.giftPurchase.findUnique({ where: { id }, include: { items: { include: counted } } });
  if (!purchase) return;
  const sums = purchase.items.map(i => ({ quantity: i.quantity, received: sumOf(i).received }));
  const status: PurchaseStatus = purchase.status === 'CANCELLED' ? 'CANCELLED' : sums.every(s => s.received >= s.quantity) ? 'RECEIVED' : sums.some(s => s.received) ? 'PARTLY_RECEIVED' : 'ORDERED';
  await tx.giftPurchase.update({ where: { id }, data: { status, total: rupees(purchase.items.reduce((n, i) => n + paise(i.total.toFixed(2)), 0n)) } });
}

@Injectable()
export class PurchasesService {
  constructor(private readonly database: DatabaseService, private readonly stock: CentralStockService, private readonly audit: AuditService, private readonly crypto: CryptoService, private readonly settings: SettingsService) {}

  // ---------- Suppliers ----------

  suppliers(q: ListQuery): Promise<Page<Supplier>> {
    const { giftSupplier } = this.database.client;
    const where = { ...(q.status && { status: q.status }), ...(q.search && { OR: [{ name: { contains: literal(q.search) } }, { contactPerson: { contains: literal(q.search) } }] }) };
    return pageOf(q, giftSupplier.findMany({ where, ...slice(q), orderBy: [{ name: 'asc' }, { id: 'asc' }] }).then(rows => rows.map(s => this.supplierView(s))), giftSupplier.count({ where }));
  }

  async saveSupplier(id: string | null, { phone, ...data }: z.output<typeof supplierSchema>, admin: AdminAccess, req: Request): Promise<Supplier> {
    // The phone number stays out of the audit log, like every number of a person.
    const view = ({ name, contactPerson, email, address, status }: GiftSupplier) => ({ name, contactPerson, email, address, status });
    try {
      return await this.stock.transaction(async tx => {
        const values = { ...data, phoneEncrypted: phone && this.crypto.encrypt(phone) };
        const before = id ? await tx.giftSupplier.findUniqueOrThrow({ where: { id } }) : null;
        const after = id ? await tx.giftSupplier.update({ where: { id }, data: values }) : await tx.giftSupplier.create({ data: values });
        await this.audit.record(tx, req, { action: id ? 'supplier.update' : 'supplier.create', entityType: 'supplier', entityId: after.id, actorUserId: admin.userId, ...(before && { before: view(before) }), after: view(after) });
        return this.supplierView(after);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw conflict('This supplier already exists.', { name: 'This supplier already exists.' });
      throw error;
    }
  }

  // ---------- Purchases ----------

  list(q: { page: number; pageSize: number; search: string; status?: PurchaseStatus | undefined; supplierId?: string | undefined }): Promise<Page<PurchaseSummary>> {
    const text = { contains: literal(q.search) };
    const where: Prisma.GiftPurchaseWhereInput = {
      ...(q.status && { status: q.status }), ...(q.supplierId && { supplierId: q.supplierId }),
      ...(q.search && { OR: [{ number: text }, { invoiceNumber: text }, { reference: text }, { supplier: { name: text } }, { items: { some: { gift: { name: text } } } }] }),
    };
    const { giftPurchase } = this.database.client;
    return pageOf(q, giftPurchase.findMany({ where, ...slice(q), orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], include: { supplier: true, items: { include: counted } } }).then(rows => rows.map(summary)), giftPurchase.count({ where }));
  }

  async one(id: string): Promise<PurchaseDetail> {
    const person = { select: { name: true } };
    const p = await this.database.client.giftPurchase.findUniqueOrThrow({
      where: { id }, include: {
        supplier: true, createdBy: person, invoice: { select: { purchaseId: true } }, items: { orderBy: { id: 'asc' }, include: { gift: { select: { id: true, code: true, name: true } }, ...counted } },
        receipts: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { receivedBy: person, reversedBy: person, items: { include: { purchaseItem: { select: { gift: { select: { name: true } } } } } } } },
      },
    });
    return {
      ...summary(p), invoiceDate: day(p.invoiceDate), reference: p.reference, remarks: p.remarks, cancelReason: p.cancelReason, by: p.createdBy?.name ?? null, hasInvoice: !!p.invoice,
      items: p.items.map(i => ({ id: i.id, gift: i.gift, quantity: i.quantity, unitPrice: i.unitPrice.toFixed(2), tax: i.tax.toFixed(2), total: i.total.toFixed(2), ...sumOf(i) })),
      receipts: p.receipts.map(r => ({
        id: r.id, reference: r.reference, receivedOn: day(r.receivedOn)!, remarks: r.remarks, by: r.receivedBy?.name ?? null, createdAt: r.createdAt.toISOString(),
        items: r.items.map(i => ({ gift: i.purchaseItem.gift.name, received: i.received, damaged: i.damaged })),
        reversed: r.reversedAt && { at: r.reversedAt.toISOString(), by: r.reversedBy?.name ?? null, reason: r.reverseReason },
      })),
    };
  }

  async create({ requestId: id, ...input }: z.output<typeof purchaseCreateSchema>, admin: AdminAccess, req: Request): Promise<PurchaseDetail> {
    await this.stock.transaction(async tx => {
      const supplier = await this.lockSupplier(tx, input.supplierId);
      const done = await tx.giftPurchase.findUnique({ where: { id }, include: { items: true } });
      if (done) {
        if (done.createdById !== admin.userId || !sameGoods(done, input)) throw conflict('This purchase was already saved with other details. Look it up in the list.');
        return;
      }
      if (supplier.status !== 'ACTIVE') throw invalid({ supplierId: 'This supplier is inactive.' });
      await this.requireFree(tx, input);
      await this.requireGifts(tx, input);
      const number = referenceOf('PU', id);
      await tx.giftPurchase.create({ data: { id, number, ...header(input), total: totalOf(input), createdById: admin.userId, items: { create: lines(input) } } });
      await this.audit.record(tx, req, { action: 'purchase.create', entityType: 'purchase', entityId: id, actorUserId: admin.userId, after: { number, ...auditOf(input) } });
    });
    return this.one(id);
  }

  /** Once something has arrived, only the invoice and remarks can still change. */
  async update(id: string, input: Update, admin: AdminAccess, req: Request): Promise<PurchaseDetail> {
    await this.stock.transaction(async tx => {
      // Both locks before anything is read, or the reads could show what was there before the wait.
      await tx.$queryRaw`SELECT id FROM gift_suppliers WHERE id = ${input.supplierId} FOR UPDATE`;
      const before = await this.lock(tx, id);
      const supplier = await this.lockSupplier(tx, input.supplierId);
      if (before.status === 'CANCELLED') throw conflict('This purchase is cancelled and can no longer be changed.');
      if (input.supplierId !== before.supplierId && supplier.status !== 'ACTIVE') throw invalid({ supplierId: 'This supplier is inactive.' });
      await this.requireFree(tx, input, id);
      if (!sameGoods(before, input)) {
        if (await tx.giftReceipt.count({ where: { purchaseId: id } })) throw conflict('Something was already delivered, so the supplier, date, gifts and prices can no longer be changed. Reverse the delivery and cancel the purchase instead.');
        await this.requireGifts(tx, input, before.items.map(i => i.giftId));
        await tx.giftPurchaseItem.deleteMany({ where: { purchaseId: id } });
        await tx.giftPurchaseItem.createMany({ data: lines(input).map(l => ({ ...l, purchaseId: id })) });
      }
      await tx.giftPurchase.update({ where: { id }, data: { ...header(input), total: totalOf(input) } });
      await this.audit.record(tx, req, { action: 'purchase.update', entityType: 'purchase', entityId: id, actorUserId: admin.userId, before: auditOf(asInput(before)), after: auditOf(input) });
    });
    return this.one(id);
  }

  async cancel(id: string, reason: string, admin: AdminAccess, req: Request): Promise<PurchaseDetail> {
    await this.stock.transaction(async tx => {
      const before = await this.lock(tx, id);
      if (before.status === 'CANCELLED') return;
      if (await tx.giftReceipt.count({ where: { purchaseId: id, reversedAt: null } })) throw conflict('Gifts from this purchase are in stock. Reverse the deliveries first.');
      await tx.giftPurchase.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
      await this.audit.record(tx, req, { action: 'purchase.cancel', entityType: 'purchase', entityId: id, actorUserId: admin.userId, before: { status: before.status }, after: { status: 'CANCELLED', number: before.number, reason } });
    });
    return this.one(id);
  }

  /** A delivery. Good gifts are available at once, damaged ones are kept apart. */
  async receive(id: string, input: z.output<typeof receiptSchema>, admin: AdminAccess, req: Request): Promise<PurchaseDetail> {
    const today = dayOf(new Date(), (await this.settings.current()).BUSINESS_TIMEZONE);
    await this.stock.transaction(async tx => {
      const purchase = await this.lock(tx, id);
      const arrived = input.items.filter(i => i.received);
      const done = await tx.giftReceipt.findUnique({ where: { id: input.requestId }, include: { items: true } });
      if (done) {
        const same = done.purchaseId === id && done.receivedById === admin.userId && done.items.length === arrived.length && arrived.every(a => done.items.some(i => i.purchaseItemId === a.itemId && i.received === a.received && i.damaged === a.damaged));
        if (!same) throw conflict('This delivery was already saved with other numbers. Close this and look at the purchase first.');
        return;
      }
      if (purchase.status === 'CANCELLED') throw conflict('This purchase is cancelled.');
      if (input.receivedOn > today) throw invalid({ receivedOn: 'This day is still to come.' });
      const items = arrived.map(a => ({ ...a, item: purchase.items.find(i => i.id === a.itemId) }));
      const wrong: Record<string, string> = {};
      items.forEach(({ item, itemId, received, damaged }) => {
        const at = input.items.findIndex(i => i.itemId === itemId);
        if (!item) throw conflict('This purchase was changed meanwhile. Close this and open it again.');
        // Broken gifts may be replaced by the supplier, so they still count as open.
        const open = item.quantity - sumOf(item).accepted;
        if (received - damaged > open) wrong[`items.${at}.received`] = open ? `Only ${open} still to come.` : 'All of these have arrived.';
      });
      if (Object.keys(wrong).length) throw invalid(wrong);
      const reference = referenceOf('RC', input.requestId);
      await tx.giftReceipt.create({ data: {
        id: input.requestId, purchaseId: id, reference, receivedOn: asDate(input.receivedOn)!, remarks: input.remarks, receivedById: admin.userId,
        items: { create: items.map(i => ({ purchaseItemId: i.itemId, received: i.received, damaged: i.damaged })) },
      } });
      // Always in the same order, so that two deliveries do not wait for each other.
      for (const { item, received, damaged } of [...items].sort((a, b) => a.item!.giftId.localeCompare(b.item!.giftId)))
        await this.stock.move(tx, { giftId: item!.giftId, type: 'RECEIVE', available: received - damaged, damaged, key: `receive:${input.requestId}:${item!.giftId}`, reference, receiptId: input.requestId, actorUserId: admin.userId, reason: input.remarks });
      await settlePurchase(tx, id);
      await this.audit.record(tx, req, { action: 'purchase.receive', entityType: 'purchase', entityId: id, actorUserId: admin.userId, after: { number: purchase.number, reference, receivedOn: input.receivedOn, items: items.map(i => ({ giftId: i.item!.giftId, received: i.received, damaged: i.damaged })) } });
    });
    return this.one(id);
  }

  /** Takes a delivery out of stock again. It stays in the history, together with its opposite. */
  async reverse(id: string, receiptId: string, reason: string, admin: AdminAccess, req: Request): Promise<PurchaseDetail> {
    await this.stock.transaction(async tx => {
      const purchase = await this.lock(tx, id);
      const receipt = await tx.giftReceipt.findFirstOrThrow({ where: { id: receiptId, purchaseId: id }, include: { transactions: { where: { type: 'RECEIVE' }, orderBy: { giftId: 'asc' }, include: { stock: { select: { gift: { select: { name: true } } } } } } } });
      if (receipt.reversedAt) return;
      for (const t of receipt.transactions) {
        const after = await this.stock.move(tx, { giftId: t.giftId, type: 'RECEIVE_REVERSAL', available: -t.availableChange, damaged: -t.damagedChange, key: `reverse:${receiptId}:${t.giftId}`, reference: receipt.reference, receiptId, actorUserId: admin.userId, reason });
        if (!after) throw conflict(`${t.stock.gift.name}: some gifts of this delivery are no longer in stock, so it cannot be reversed. Correct the stock with a count instead.`);
      }
      await tx.giftReceipt.update({ where: { id: receiptId }, data: { reversedAt: new Date(), reversedById: admin.userId, reverseReason: reason } });
      await settlePurchase(tx, id);
      await this.audit.record(tx, req, { action: 'purchase.reverse', entityType: 'purchase', entityId: id, actorUserId: admin.userId, after: { number: purchase.number, reference: receipt.reference, reason } });
    });
    return this.one(id);
  }

  // ---------- Invoice ----------

  async saveInvoice(id: string, body: unknown, admin: AdminAccess, req: Request): Promise<{ saved: true }> {
    const type = Buffer.isBuffer(body) ? (body.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : readImage(body)?.type) : undefined;
    if (!type || !Buffer.isBuffer(body)) throw invalid({ invoice: 'Use a PDF, PNG, JPEG or WebP file of at most 1 MB.' });
    const file = { mimeType: type, bytes: new Uint8Array(body), createdAt: new Date() };
    await this.stock.transaction(async tx => {
      const purchase = await this.lock(tx, id);
      await tx.giftInvoice.upsert({ where: { purchaseId: id }, create: { purchaseId: id, ...file }, update: file });
      await this.audit.record(tx, req, { action: 'purchase.invoice', entityType: 'purchase', entityId: id, actorUserId: admin.userId, after: { number: purchase.number, type, bytes: body.length } });
    });
    return { saved: true };
  }

  async invoice(id: string): Promise<{ name: string; type: string; bytes: Buffer }> {
    const { purchase, mimeType, bytes } = await this.database.client.giftInvoice.findUniqueOrThrow({ where: { purchaseId: id }, include: { purchase: { select: { number: true } } } });
    return { name: `${purchase.number}.${mimeType === 'application/pdf' ? 'pdf' : mimeType.slice(6).replace('jpeg', 'jpg')}`, type: mimeType, bytes: Buffer.from(bytes) };
  }

  // ---------- Parts ----------

  private supplierView({ id, name, contactPerson, phoneEncrypted, email, address, status }: GiftSupplier): Supplier {
    return { id, name, contactPerson, phone: phoneEncrypted && this.crypto.decrypt(phoneEncrypted), email, address, status };
  }
  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM gift_purchases WHERE id = ${id} FOR UPDATE`;
    return tx.giftPurchase.findUniqueOrThrow({ where: { id }, include: { items: { include: counted } } });
  }
  /** Purchases of one supplier are saved one after the other, so the same invoice cannot be entered twice at once. */
  private async lockSupplier(tx: Tx, id: string): Promise<GiftSupplier> {
    await tx.$queryRaw`SELECT id FROM gift_suppliers WHERE id = ${id} FOR UPDATE`;
    const supplier = await tx.giftSupplier.findUnique({ where: { id } });
    if (!supplier) throw invalid({ supplierId: 'Choose a supplier.' });
    return supplier;
  }
  private async requireFree(tx: Tx, { supplierId, invoiceNumber }: Update, id?: string): Promise<void> {
    if (!invoiceNumber) return;
    const other = await tx.giftPurchase.findFirst({ where: { supplierId, invoiceNumber, status: { not: 'CANCELLED' }, ...(id && { id: { not: id } }) }, select: { number: true } });
    if (other) throw conflict('This invoice was already entered.', { invoiceNumber: `Already entered as ${other.number}.` });
  }
  /** Gifts that were already in the purchase may have become inactive since. */
  private async requireGifts(tx: Tx, { items }: Update, already: string[] = []): Promise<void> {
    const found = new Set((await tx.giftMaster.findMany({ where: { id: { in: items.map(i => i.giftId) }, OR: [{ status: 'ACTIVE' }, { id: { in: already } }] }, select: { id: true } })).map(g => g.id));
    const wrong = Object.fromEntries(items.flatMap((item, i) => (found.has(item.giftId) ? [] : [[`items.${i}.giftId`, 'Choose an active gift.']])));
    if (Object.keys(wrong).length) throw invalid(wrong);
  }
}

type Full = Prisma.GiftPurchaseGetPayload<{ include: { supplier: true; items: { include: typeof counted } } }>;
const summary = (p: Full): PurchaseSummary => ({
  id: p.id, number: p.number, date: day(p.purchaseDate)!, supplier: { id: p.supplier.id, name: p.supplier.name }, invoiceNumber: p.invoiceNumber, status: p.status, total: p.total.toFixed(2),
  ordered: p.items.reduce((n, i) => n + i.quantity, 0), accepted: p.items.reduce((n, i) => n + sumOf(i).accepted, 0),
});
const header = ({ supplierId, purchaseDate, invoiceNumber, invoiceDate, reference, remarks }: Update) => ({ supplierId, purchaseDate: asDate(purchaseDate)!, invoiceNumber, invoiceDate: asDate(invoiceDate) || null, reference, remarks });
const lines = ({ items }: Update) => items.map(i => ({ ...i, total: rupees(lineTotal(i)) }));
const totalOf = ({ items }: Update) => rupees(items.reduce((n, i) => n + lineTotal(i), 0n));
const auditOf = ({ items, ...rest }: Update): Prisma.InputJsonObject => ({ ...rest, total: totalOf({ items } as Update), items: items.map(i => ({ ...i })) });
type Stored = Prisma.GiftPurchaseGetPayload<{ include: { items: true } }>;
const asInput = (p: Stored): Update => ({
  supplierId: p.supplierId, purchaseDate: day(p.purchaseDate)!, invoiceNumber: p.invoiceNumber, invoiceDate: day(p.invoiceDate), reference: p.reference, remarks: p.remarks,
  items: p.items.map(i => ({ giftId: i.giftId, quantity: i.quantity, unitPrice: i.unitPrice.toFixed(2), tax: i.tax.toFixed(2) })),
});
/** Whether the supplier, date, gifts and prices are the same. */
function sameGoods(stored: Stored, input: Update): boolean {
  const line = (i: Update['items'][number]) => `${i.giftId}:${i.quantity}:${paise(i.unitPrice)}:${paise(i.tax)}`;
  const was = asInput(stored);
  return was.supplierId === input.supplierId && was.purchaseDate === input.purchaseDate && was.items.map(line).sort().join() === input.items.map(line).sort().join();
}
