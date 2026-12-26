import { Injectable } from '@nestjs/common';
import type { Prisma } from '@bigday/database';
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';

/**
 * Starts scheduled campaigns and completes finished ones when their time comes.
 * Called before campaigns are read, so it does not depend on a scheduled job.
 */
@Injectable()
export class CampaignClock {
  constructor(private readonly database: DatabaseService) {}

  /** The campaign must be running now, and this dealer must be part of it. */
  async requireOpen(where: Prisma.CampaignDealerWhereInput) {
    await this.sync();
    const now = new Date();
    const link = await this.database.client.campaignDealer.findFirst({
      where: { AND: [where, { status: 'ACTIVE', dealer: { status: 'ACTIVE' }, campaign: { status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gt: now } } }] }, include: { campaign: true },
    });
    if (!link) throw new AppError('NOT_FOUND', 404, 'This campaign is not open at this dealer right now.');
    return link;
  }

  async sync(): Promise<void> {
    const db = this.database.client;
    const now = new Date();
    const due = await db.campaign.findMany({
      where: { OR: [{ status: { in: ['SCHEDULED', 'ACTIVE', 'PAUSED'] }, endsAt: { lte: now } }, { status: 'SCHEDULED', startsAt: { lte: now } }] },
      select: { id: true, status: true, endsAt: true },
    });
    for (const { id, status, endsAt } of due) {
      const next = endsAt <= now ? 'COMPLETED' : 'ACTIVE';
      await retryDeadlock(() => db.$transaction(async tx => {
        const { count } = await tx.campaign.updateMany({ where: { id, status, endsAt }, data: { status: next } });
        if (count) await tx.auditLog.create({ data: { action: 'campaign.status', entityType: 'campaign', entityId: id, before: { status }, after: { status: next, by: 'date' } } });
      }));
    }
  }
}
