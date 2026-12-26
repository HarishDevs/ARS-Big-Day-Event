import { Injectable } from '@nestjs/common';
import type { Collection, CollectionStatus, Page } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import { normalizeMobile } from '@bigday/validation';
import type { Request } from 'express';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { literal, pageOf, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';

const include = {
  closedBy: { select: { name: true } },
  spinResult: { include: { participation: { include: { customer: { select: { name: true, mobileEncrypted: true, mobileLast4: true } }, campaignDealer: { select: { campaign: { select: { name: true } }, dealer: { select: { name: true } } } } } } } },
} satisfies Prisma.GiftIssuanceInclude;
type Row = Prisma.GiftIssuanceGetPayload<{ include: typeof include }>;
const view = (crypto: CryptoService) => ({ spinResult: { giftName, participation: p }, ...i }: Row): Collection => ({
  id: i.id, status: i.status, reference: p.reference, gift: giftName, customer: p.customer.name, mobile: crypto.showMobile(p.customer),
  campaign: p.campaignDealer.campaign.name, dealer: p.campaignDealer.dealer.name,
  reservedAt: i.reservedAt.toISOString(), expiresAt: i.expiresAt?.toISOString() ?? null, closedAt: i.closedAt?.toISOString() ?? null, closedBy: i.closedBy?.name ?? null, remarks: i.remarks,
});
const ENDED = { ISSUED: 'This gift has already been given.', CANCELLED: 'This reservation was cancelled.', EXPIRED: 'The time to collect this gift has passed.', RESERVED: 'The time to collect this gift has passed.' } satisfies Record<CollectionStatus, string>;

@Injectable()
export class CollectionsService {
  constructor(private readonly database: DatabaseService, private readonly stock: StockService, private readonly audit: AuditService, private readonly crypto: CryptoService) {}

  async list(admin: AdminAccess, q: { page: number; pageSize: number; search: string; status?: CollectionStatus | undefined; campaignId?: string | undefined; dealerId?: string | undefined }): Promise<Page<Collection>> {
    await this.stock.expireDue();
    if (q.dealerId) requireDealer(admin, q.dealerId);
    const dealerId = q.dealerId ?? dealerFilter(admin);
    const mobile = normalizeMobile(q.search);
    const participation: Prisma.ParticipationWhereInput = {
      ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }),
      ...(q.search && (mobile ? { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } : { OR: [{ reference: { contains: literal(q.search) } }, { customer: { name: { contains: literal(q.search) } } }] })),
    };
    const where: Prisma.GiftIssuanceWhereInput = { ...(q.status && { status: q.status }), spinResult: { participation } };
    const { giftIssuance } = this.database.client;
    return pageOf(q, giftIssuance.findMany({ where, include, orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }], ...slice(q) }).then(rows => rows.map(view(this.crypto))), giftIssuance.count({ where }));
  }

  /** Asking twice for the same thing is not an error: the second request changes nothing and gets the same answer. */
  async close(id: string, status: 'ISSUED' | 'CANCELLED', remarks: string | null, admin: AdminAccess, req: Request): Promise<Collection> {
    const found = await this.database.client.giftIssuance.findUnique({ where: { id }, select: { spinResult: { select: { participation: { select: { dealerId: true, reference: true } } } } } });
    if (!found) throw new AppError('NOT_FOUND', 404, 'Not found.');
    const { dealerId, reference } = found.spinResult.participation;
    requireDealer(admin, dealerId);
    const changed = await this.stock.transaction(async tx => {
      if (!await this.stock.close(tx, id, status, { actorUserId: admin.userId, remarks })) return false;
      await this.audit.record(tx, req, { action: status === 'ISSUED' ? 'gift.issue' : 'gift.cancel', entityType: 'collection', entityId: id, dealerId, actorUserId: admin.userId, before: { status: 'RESERVED' }, after: { status, reference, remarks } });
      return true;
    });
    const now = view(this.crypto)(await this.database.client.giftIssuance.findUniqueOrThrow({ where: { id }, include }));
    if (!changed && now.status !== status) throw new AppError('CONFLICT', 409, ENDED[now.status]);
    return now;
  }
}
