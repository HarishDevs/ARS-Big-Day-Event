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
import { DEFAULT_THEME } from '@bigday/shared-types';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { requireImages } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
const DEFAULT = 'default';
const values = (b) => ({
    companyLogo: imageRef(b?.companyLogoId), campaignLogo: imageRef(b?.campaignLogoId), banner: imageRef(b?.bannerId),
    theme: (b?.theme ?? {}), welcomeMessage: b?.welcomeMessage ?? null, instructions: b?.instructions ?? null,
});
const auditView = (b) => ({ companyLogoId: b.companyLogoId, campaignLogoId: b.campaignLogoId, bannerId: b.bannerId, theme: b.theme, welcomeMessage: b.welcomeMessage, instructions: b.instructions });
let BrandingService = class BrandingService {
    database;
    audit;
    constructor(database, audit) {
        this.database = database;
        this.audit = audit;
    }
    /** Leave campaignId out for the default branding. */
    async view(campaignId) {
        const db = this.database.client;
        const campaign = campaignId ? await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { termsAndConditions: true } }) : null;
        const rows = await db.brandingSetting.findMany({ where: { scopeKey: { in: [DEFAULT, campaignId ?? DEFAULT] } } });
        const standard = values(rows.find(r => r.scopeKey === DEFAULT));
        const own = campaignId ? values(rows.find(r => r.scopeKey === campaignId)) : standard;
        const base = campaignId ? standard : values(undefined);
        const fallback = { ...base, theme: { ...DEFAULT_THEME, ...base.theme } };
        return {
            own, fallback, termsAndConditions: campaign?.termsAndConditions ?? null,
            effective: {
                companyLogo: own.companyLogo ?? fallback.companyLogo, campaignLogo: own.campaignLogo ?? fallback.campaignLogo, banner: own.banner ?? fallback.banner,
                theme: { ...fallback.theme, ...own.theme },
                welcomeMessage: own.welcomeMessage ?? fallback.welcomeMessage, instructions: own.instructions ?? fallback.instructions,
            },
        };
    }
    async save(campaignId, input, admin, req) {
        const { termsAndConditions, theme, ...rest } = input;
        const scopeKey = campaignId ?? DEFAULT;
        // Removes unset colours, which then follow the default branding.
        const data = { ...rest, theme: JSON.parse(JSON.stringify(theme)) };
        await this.database.client.$transaction(async (tx) => {
            await requireImages(tx, { companyLogoId: data.companyLogoId, campaignLogoId: data.campaignLogoId, bannerId: data.bannerId });
            let terms;
            if (campaignId) {
                await tx.$queryRaw `SELECT id FROM campaigns WHERE id = ${campaignId} FOR UPDATE`;
                const campaign = await tx.campaign.findUniqueOrThrow({ where: { id: campaignId } });
                if (['COMPLETED', 'ARCHIVED'].includes(campaign.status))
                    throw new AppError('CONFLICT', 409, 'This campaign is finished and can no longer be changed.');
                if (termsAndConditions !== undefined && termsAndConditions !== campaign.termsAndConditions) {
                    if (!termsAndConditions && campaign.status !== 'DRAFT')
                        throw new AppError('CONFLICT', 409, 'Terms and conditions are needed.', { termsAndConditions: 'These are needed while the campaign is scheduled or running.' });
                    await tx.campaign.update({ where: { id: campaignId }, data: { termsAndConditions } });
                    terms = { before: campaign.termsAndConditions, after: termsAndConditions };
                }
            }
            const before = await tx.brandingSetting.findUnique({ where: { scopeKey } });
            const after = await tx.brandingSetting.upsert({ where: { scopeKey }, create: { scopeKey, campaignId: campaignId ?? null, ...data }, update: data });
            await this.audit.record(tx, req, {
                action: 'branding.update', entityType: 'branding', entityId: scopeKey, actorUserId: admin.userId,
                ...(before && { before: { ...auditView(before), ...(terms && { termsAndConditions: terms.before }) } }), after: { ...auditView(after), ...(terms && { termsAndConditions: terms.after }) },
            });
        });
        return this.view(campaignId);
    }
};
BrandingService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, AuditService])
], BrandingService);
export { BrandingService };
//# sourceMappingURL=branding.service.js.map