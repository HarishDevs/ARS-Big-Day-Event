var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { DatabaseService } from '../database/database.module.js';
/**
 * Starts scheduled campaigns and completes finished ones when their time comes.
 * Called before campaigns are read, so it does not depend on a scheduled job.
 */
let CampaignClock = class CampaignClock {
    database;
    constructor(database) {
        this.database = database;
    }
    /** The campaign must be running now, and this dealer must be part of it. */
    async requireOpen(where) {
        await this.sync();
        const now = new Date();
        const link = await this.database.client.campaignDealer.findFirst({
            where: { AND: [where, { status: 'ACTIVE', dealer: { status: 'ACTIVE' }, campaign: { status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gt: now } } }] }, include: { campaign: true },
        });
        if (!link)
            throw new AppError('NOT_FOUND', 404, 'This campaign is not open at this dealer right now.');
        return link;
    }
    async sync() {
        const db = this.database.client;
        const now = new Date();
        const due = await db.campaign.findMany({
            where: { OR: [{ status: { in: ['SCHEDULED', 'ACTIVE', 'PAUSED'] }, endsAt: { lte: now } }, { status: 'SCHEDULED', startsAt: { lte: now } }] },
            select: { id: true, status: true, endsAt: true },
        });
        for (const { id, status, endsAt } of due) {
            const next = endsAt <= now ? 'COMPLETED' : 'ACTIVE';
            await db.$transaction(async (tx) => {
                const { count } = await tx.campaign.updateMany({ where: { id, status, endsAt }, data: { status: next } });
                if (count)
                    await tx.auditLog.create({ data: { action: 'campaign.status', entityType: 'campaign', entityId: id, before: { status }, after: { status: next, by: 'date' } } });
            });
        }
    }
};
CampaignClock = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService])
], CampaignClock);
export { CampaignClock };
//# sourceMappingURL=campaign-clock.service.js.map