import { Injectable } from '@nestjs/common';
import type { Collection, CollectionStatus, Page } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import { normalizeMobile } from '@bigday/validation';
import type { Request } from 'express';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { enteredName, literal, nameContains, pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';
import { GiftMessages } from './gift-messages.service.js';

const include = {
  closedBy: { select: { name: true } }, message: { select: { status: true, lastError: true } },
  spinResult: { include: { participation: { include: { lead: { select: { customerName: true } }, customer: { select: { name: true, mobileEncrypted: true, mobileLast4: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } },
} satisfies Prisma.GiftIssuanceInclude;
type Row = Prisma.GiftIssuanceGetPayload<{ include: typeof include }>;
const view = (crypto: CryptoService, sending: boolean) => ({ spinResult: { giftName, participation: p }, ...i }: Row): Collection => ({
  id: i.id, status: i.status, reference: p.reference, gift: giftName, customer: enteredName(p), mobile: crypto.showMobile(p.customer),
  campaign: p.campaignDealer.campaign.name, dealer: p.campaignDealer.dealer.name,
  reservedAt: i.reservedAt.toISOString(), expiresAt: i.expiresAt?.toISOString() ?? null, closedAt: i.closedAt?.toISOString() ?? null, closedBy: i.closedBy?.name ?? null, remarks: i.remarks,
  message: GiftMessages.view(i.message), maySend: sending && i.status === 'ISSUED' && (!i.message || i.message.status === 'FAILED'),
});
const ENDED = { ISSUED: 'This gift has already been given.', CANCELLED: 'This reservation was cancelled.', EXPIRED: 'The time to collect this gift has passed.', RESERVED: 'The time to collect this gift has passed.' } satisfies Record<CollectionStatus, string>;

@Injectable()
export class CollectionsService {
  constructor(private readonly database: DatabaseService, private readonly stock: StockService, private readonly audit: AuditService, private readonly crypto: CryptoService, private readonly messages: GiftMessages) {}

  async list(admin: AdminAccess, q: { page: number; pageSize: number; search: string; status?: CollectionStatus | undefined; campaignId?: string | undefined; dealerId?: string | undefined }): Promise<Page<Collection>> {
    await this.stock.expireDue();
    if (q.dealerId) requireDealer(admin, q.dealerId);
    const dealerId = q.dealerId ?? dealerFilter(admin);
    const mobile = normalizeMobile(q.search);
    const participation: Prisma.ParticipationWhereInput = {
      ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }),
      ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ reference: { contains: literal(q.search) } }, ...nameContains(literal(q.search))] })),
    };
    const where: Prisma.GiftIssuanceWhereInput = { ...(q.status && { status: q.status }), spinResult: { participation } };
    const { giftIssuance } = this.database.client;
    const sending = await this.messages.on();
    return pageOf(q, giftIssuance.findMany({ where, include, orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }], ...slice(q) }).then(rows => rows.map(view(this.crypto, sending))), giftIssuance.count({ where }));
  }

  /** Asking twice for the same thing is not an error: the second request changes nothing and gets the same answer. */
  async close(id: string, status: 'ISSUED' | 'CANCELLED', remarks: string | null, admin: AdminAccess, req: Request): Promise<Collection> {
    const { dealerId, reference } = await this.find(id, admin);
    const thank = status === 'ISSUED' && await this.messages.on();
    const changed = await this.stock.transaction(async tx => {
      if (!await this.stock.close(tx, id, status, { actorUserId: admin.userId, remarks })) return false;
      await this.audit.record(tx, req, { action: status === 'ISSUED' ? 'gift.issue' : 'gift.cancel', entityType: 'collection', entityId: id, dealerId, actorUserId: admin.userId, before: { status: 'RESERVED' }, after: { status, reference, remarks } });
      if (thank) await this.messages.queue(tx, id);
      return true;
    });
    const now = await this.one(id);
    if (!changed && now.status !== status) throw new AppError('CONFLICT', 409, ENDED[now.status]);
    if (changed && thank) this.messages.soon();
    return now;
  }

  /** Sends the WhatsApp message for a gift that was given before it was switched on, or once more after it failed. */
  async thank(id: string, admin: AdminAccess, req: Request): Promise<Collection> {
    const { dealerId, reference } = await this.find(id, admin);
    if (!await this.messages.on()) throw new AppError('CONFLICT', 409, 'WhatsApp messages to customers are switched off.');
    if ((await this.one(id)).status !== 'ISSUED') throw new AppError('CONFLICT', 409, 'The gift has not been given yet.');
    const queued = await this.stock.transaction(async tx => {
      if (!await this.messages.queue(tx, id)) return false;
      await this.audit.record(tx, req, { action: 'gift.message', entityType: 'collection', entityId: id, dealerId, actorUserId: admin.userId, after: { reference } });
      return true;
    });
    const now = await this.one(id);
    if (queued) this.messages.soon();
    return now;
  }

  private async find(id: string, admin: AdminAccess): Promise<{ dealerId: string; reference: string }> {
    const found = await this.database.client.giftIssuance.findUnique({ where: { id }, select: { spinResult: { select: { participation: { select: { dealerId: true, reference: true } } } } } });
    if (!found) throw new AppError('NOT_FOUND', 404, 'Not found.');
    requireDealer(admin, found.spinResult.participation.dealerId);
    return found.spinResult.participation;
  }
  private async one(id: string): Promise<Collection> {
    return view(this.crypto, await this.messages.on())(await this.database.client.giftIssuance.findUniqueOrThrow({ where: { id }, include }));
  }
}
