import { Injectable } from '@nestjs/common';
import { DEFAULT_THEME, OTHER_LANGUAGES, type BrandingValues, type BrandingView, type Theme, type Translations } from '@bigday/shared-types';
import type { BrandingSetting } from '@bigday/database';
import type { brandingSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { requireImages } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';

const DEFAULT = 'default';
const values = (b: BrandingSetting | undefined): BrandingValues => ({
  companyLogo: imageRef(b?.companyLogoId), campaignLogo: imageRef(b?.campaignLogoId), banner: imageRef(b?.bannerId),
  theme: (b?.theme ?? {}) as Partial<Theme>, welcomeMessage: b?.welcomeMessage ?? null, instructions: b?.instructions ?? null,
  translations: (b?.translations ?? {}) as Translations,
});
/** A translation always comes from the same place as the English text it belongs to. */
function textsOf(own: BrandingValues, fallback: BrandingValues): Pick<BrandingValues, 'welcomeMessage' | 'instructions' | 'translations'> {
  const from = { welcomeMessage: own.welcomeMessage ? own : fallback, instructions: own.instructions ? own : fallback };
  const translations = Object.fromEntries(OTHER_LANGUAGES.map(l => [l, Object.fromEntries(Object.entries(from).flatMap(([field, b]) => { const text = b.translations[l]?.[field]; return text ? [[field, text]] : []; }))]));
  return { welcomeMessage: from.welcomeMessage.welcomeMessage, instructions: from.instructions.instructions, translations };
}
const auditView = (b: BrandingSetting) => ({ companyLogoId: b.companyLogoId, campaignLogoId: b.campaignLogoId, bannerId: b.bannerId, theme: b.theme, welcomeMessage: b.welcomeMessage, instructions: b.instructions, translations: b.translations });

@Injectable()
export class BrandingService {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService) {}

  /** Leave campaignId out for the default branding. */
  async view(campaignId?: string): Promise<BrandingView> {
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
        ...textsOf(own, fallback),
      },
    };
  }

  async save(campaignId: string | undefined, input: z.output<typeof brandingSchema>, admin: AdminAccess, req: Request): Promise<BrandingView> {
    const { termsAndConditions, theme, ...rest } = input;
    const scopeKey = campaignId ?? DEFAULT;
    // Removes unset colours, which then follow the default branding.
    const data = { ...rest, theme: JSON.parse(JSON.stringify(theme)) as Record<string, string> };
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      await requireImages(tx, { companyLogoId: data.companyLogoId, campaignLogoId: data.campaignLogoId, bannerId: data.bannerId });
      let terms: { before: string | null; after: string | null } | undefined;
      if (campaignId) {
        await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${campaignId} FOR UPDATE`;
        const campaign = await tx.campaign.findUniqueOrThrow({ where: { id: campaignId } });
        if (['COMPLETED', 'ARCHIVED'].includes(campaign.status)) throw new AppError('CONFLICT', 409, 'This campaign is finished and can no longer be changed.');
        if (termsAndConditions !== undefined && termsAndConditions !== campaign.termsAndConditions) {
          if (!termsAndConditions && campaign.status !== 'DRAFT') throw new AppError('CONFLICT', 409, 'Terms and conditions are needed.', { termsAndConditions: 'These are needed while the campaign is scheduled or running.' });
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
    }));
    return this.view(campaignId);
  }
}
