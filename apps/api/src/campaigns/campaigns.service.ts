import { createHash, randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { CAMPAIGN_NEXT, type CampaignDetail, type CampaignStatus, type CampaignsTogether, type CampaignSummary, type CopyReply, type CopyTarget, type Page, type RegistrationField, type Translations, type WheelGift } from '@bigday/shared-types';
import { Prisma, type Campaign } from '@bigday/database';
import type { campaignCopySchema, campaignCreateSchema, campaignUpdateSchema, wheelSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { literal, pageOf, requireImages, slice, uniqueCode } from '../common/list.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { totals } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { CampaignClock } from './campaign-clock.service.js';

type Update = z.output<typeof campaignUpdateSchema>;
type Wheel = z.output<typeof wheelSchema>;
/** Customers type it from a poster: without letters and digits that look alike, and without vowels, so that no word appears. */
const CODE_SIGNS = '23456789BCDFGHJKMNPQRTVWXYZ';
const newCode = () => Array.from({ length: 6 }, () => CODE_SIGNS[randomInt(CODE_SIGNS.length)]).join('');
const CLOSED: CampaignStatus[] = ['COMPLETED', 'ARCHIVED'];
const conflict = (message: string, fields?: Record<string, string>) => new AppError('CONFLICT', 409, message, fields);

const auditView = (c: Campaign) => ({
  code: c.code, name: c.name, description: c.description, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(), status: c.status,
  winningStrategy: c.winningStrategy, reservationDays: c.reservationDays, registrationFields: c.registrationConfig ?? [], termsAndConditions: c.termsAndConditions, translations: c.translations ?? {},
});
/**
 * Changes when the details change, but not with the status, so that a campaign that starts by itself does not disturb the person editing it.
 * The start is separate: it cannot be edited any more once the campaign has started.
 */
const versionOf = (c: Campaign) => {
  const { code: _, status, startsAt, ...details } = auditView(c);
  return `${createHash('sha256').update(JSON.stringify(details)).digest('hex').slice(0, 24)}.${Date.parse(startsAt)}`;
};
const CHANGED = 'Someone else changed this while you were working on it. Nothing was saved, and what you typed is still here.';
/** The part of a request that says what the person saw is not saved. */
const toData = ({ registrationFields, seenVersion: _, ...rest }: Update) => ({ ...rest, registrationConfig: registrationFields });

@Injectable()
export class CampaignsService {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService, private readonly clock: CampaignClock, private readonly stock: StockService) {}

  async list(admin: AdminAccess, q: { page: number; pageSize: number; search: string; status?: CampaignStatus | undefined }): Promise<Page<CampaignSummary>> {
    await this.clock.sync();
    const { campaign } = this.database.client;
    const dealerId = dealerFilter(admin, 'campaigns.manage'), text = { contains: literal(q.search) };
    const where: Prisma.CampaignWhereInput = {
      ...this.visible(admin), ...(q.status && { status: q.status }),
      ...(q.search && { OR: [{ name: text }, { code: text }, { dealers: { some: { status: 'ACTIVE', ...(dealerId && { dealerId }), dealer: { OR: [{ name: text }, { code: text }] } } } }] }),
    };
    const rows = campaign.findMany({
      where, orderBy: [{ startsAt: 'desc' }, { id: 'asc' }], ...slice(q),
      include: { dealers: { where: { status: 'ACTIVE', ...(dealerId && { dealerId }) }, select: { dealer: { select: { name: true } } } } },
    });
    return pageOf(q, rows.then(list => list.map(c => ({
      id: c.id, code: c.code, name: c.name, status: c.status, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(), dealerCount: c.dealers.length,
      dealerName: c.dealers.length === 1 ? c.dealers[0]!.dealer.name : null,
    }))), campaign.count({ where }));
  }

  async one(id: string, admin: AdminAccess): Promise<CampaignDetail> {
    await this.clock.sync();
    const dealerId = dealerFilter(admin, 'campaigns.manage');
    const c = await this.database.client.campaign.findFirst({
      where: { id, ...this.visible(admin) },
      include: { dealers: {
        ...(dealerId && { where: { dealerId } }), orderBy: { dealer: { name: 'asc' } },
        include: { dealer: { select: { id: true, code: true, name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE' } } } } },
      } },
    });
    if (!c) throw new AppError('NOT_FOUND', 404, 'Not found.');
    const stocked = new Set((await this.database.client.dealerGiftInventory.findMany({ where: { campaignId: id, available: { gt: 0 }, campaignGift: { status: 'ACTIVE', gift: { status: 'ACTIVE' } } }, select: { dealerId: true }, distinct: ['dealerId'] })).map(s => s.dealerId));
    return {
      id: c.id, code: c.code, name: c.name, status: c.status, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(),
      description: c.description, termsAndConditions: c.termsAndConditions, registrationFields: (c.registrationConfig ?? []) as unknown as RegistrationField[],
      reservationDays: c.reservationDays, winningStrategy: c.winningStrategy, translations: (c.translations ?? {}) as Translations,
      version: versionOf(c),
      dealers: c.dealers.map(d => ({ ...d.dealer, status: d.status, giftCount: d._count.gifts, inStock: stocked.has(d.dealerId) })),
    };
  }

  async create(input: z.output<typeof campaignCreateSchema>, admin: AdminAccess, req: Request): Promise<CampaignDetail> {
    const { code: chosen, ...rest } = input;
    const make = (code: string) => uniqueCode(retryDeadlock(() => this.database.client.$transaction(async tx => {
      const c = await tx.campaign.create({ data: { code, ...toData(rest) } });
      await this.audit.record(tx, req, { action: 'campaign.create', entityType: 'campaign', entityId: c.id, actorUserId: admin.userId, after: auditView(c) });
      return c.id;
    })));
    return this.one(await (chosen ? make(chosen) : this.withNewCode(make)), admin);
  }

  private async withNewCode<T>(make: (code: string) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try { return await make(newCode()); } catch (error) {
        // Somebody already has this code: make another one.
        if (attempt >= 5 || !(error instanceof AppError && error.fields?.code)) throw error;
      }
    }
  }

  /** What is needed to give stock to many campaigns and start them, in one reply. */
  async together(): Promise<CampaignsTogether> {
    await this.clock.sync();
    await this.stock.expireDue();
    const db = this.database.client;
    const rows = await db.campaign.findMany({
      where: { status: { in: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED'] } }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true, code: true, name: true, status: true, startsAt: true, endsAt: true, termsAndConditions: true,
        dealers: { where: { status: 'ACTIVE' }, select: {
          dealer: { select: { id: true, code: true, name: true } },
          gifts: { where: { status: 'ACTIVE', gift: { status: 'ACTIVE' } }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }], select: { giftId: true, inventory: true } },
        } },
      },
    });
    const campaigns = rows.map(({ dealers, termsAndConditions, startsAt, endsAt, ...c }) => {
      const only = dealers.length === 1 ? dealers[0]! : null;
      return {
        ...c, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), hasTerms: !!termsAndConditions, dealer: only?.dealer ?? null,
        gifts: (only?.gifts ?? []).map(({ giftId, inventory }) => { const t = totals(inventory); return { giftId, has: t.total - t.returned - t.damaged - t.missing, available: t.available }; }),
      };
    }).sort((a, b) => a.name.localeCompare(b.name) || (a.dealer?.name ?? '').localeCompare(b.dealer?.name ?? ''));
    const ids = [...new Set(campaigns.flatMap(c => c.gifts.map(g => g.giftId)))];
    const gifts = await db.giftMaster.findMany({ where: { id: { in: ids } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, code: true, name: true, centralStock: { select: { available: true } } } });
    return { campaigns, gifts: gifts.map(({ centralStock, ...g }) => ({ ...g, inHouse: centralStock?.available ?? 0 })) };
  }

  /** Every active dealer, and whether it already has a campaign with this name. */
  async copyTargets(id: string): Promise<CopyTarget[]> {
    const db = this.database.client;
    const { name } = await db.campaign.findUniqueOrThrow({ where: { id }, select: { name: true } });
    const [dealers, taken] = await Promise.all([
      db.dealer.findMany({ where: { status: 'ACTIVE' }, select: { id: true, code: true, name: true, city: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }),
      db.campaignDealer.findMany({ where: { status: 'ACTIVE', campaign: { name, status: { not: 'ARCHIVED' } } }, select: { dealerId: true }, distinct: ['dealerId'] }),
    ]);
    const has = new Set(taken.map(t => t.dealerId));
    return dealers.map(d => ({ ...d, taken: has.has(d.id) }));
  }

  /**
   * One draft per dealer with the details, look and wheel of this campaign. Stock, customers and results are not copied.
   * Each copy is saved on its own. Those already made by the same request are left as they are.
   */
  async copy(id: string, { name, startsAt, endsAt, copies }: z.output<typeof campaignCopySchema>, admin: AdminAccess, req: Request): Promise<CopyReply> {
    const db = this.database.client;
    const source = await db.campaign.findUniqueOrThrow({ where: { id }, include: { branding: true, dealers: { where: { status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, select: { dealerId: true } } } });
    // A campaign from before D39 can have several wheels: the first dealer's is used.
    const wheels = await db.campaignGift.findMany({ where: { campaignId: id, dealerId: { in: source.dealers.map(d => d.dealerId) }, status: 'ACTIVE' }, include: { gift: { select: { code: true, name: true, status: true } } }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }] });
    const from = source.dealers.find(d => wheels.some(w => w.dealerId === d.dealerId))?.dealerId;
    const wheel = wheels.filter(w => w.dealerId === from), gifts = wheel.filter(w => w.gift.status === 'ACTIVE');
    const json = (value: Prisma.JsonValue) => value ?? Prisma.DbNull;
    const done: CopyReply['copies'] = [];
    for (const target of copies) {
      const code = await this.withNewCode(code => uniqueCode(retryDeadlock(() => db.$transaction(async tx => {
        const before = await tx.campaign.findUnique({ where: { id: target.id }, include: { dealers: { select: { dealerId: true } } } });
        if (before) {
          if (before.dealers.some(d => d.dealerId === target.dealerId)) return before.code;
          throw conflict('This request was already used for another dealer. Please load the page again.');
        }
        const dealer = await tx.dealer.findFirst({ where: { id: target.dealerId, status: 'ACTIVE' }, select: { code: true } });
        if (!dealer) throw new AppError('VALIDATION_FAILED', 422, 'One of these dealers is inactive or no longer exists.', { copies: 'One of these dealers is inactive or no longer exists.' });
        // The translated name belongs to the name it was made for.
        const translations = name === source.name ? source.translations : Object.fromEntries(Object.entries((source.translations ?? {}) as Translations).map(([l, { name: _, ...texts }]) => [l, texts]));
        const c = await tx.campaign.create({ data: {
          id: target.id, code, name, startsAt, endsAt, description: source.description, termsAndConditions: source.termsAndConditions, winningStrategy: source.winningStrategy,
          reservationDays: source.reservationDays, registrationConfig: json(source.registrationConfig), translations: json(translations as Prisma.JsonValue), dealers: { create: { dealerId: target.dealerId } },
        } });
        if (source.branding) {
          const { companyLogoId, campaignLogoId, bannerId, theme, welcomeMessage, instructions, translations: texts } = source.branding;
          await tx.brandingSetting.create({ data: { scopeKey: c.id, campaignId: c.id, companyLogoId, campaignLogoId, bannerId, theme: json(theme), welcomeMessage, instructions, translations: json(texts) } });
        }
        await tx.campaignGift.createMany({ data: gifts.map(({ giftId, displayName, displayImageId, weight, maxPerDay }, displayOrder) => ({ campaignId: c.id, dealerId: target.dealerId, giftId, displayName, displayImageId, weight, maxPerDay, displayOrder })) });
        await this.audit.record(tx, req, {
          action: 'campaign.copy', entityType: 'campaign', entityId: c.id, dealerId: target.dealerId, actorUserId: admin.userId,
          after: { ...auditView(c), copiedFrom: source.code, dealers: [dealer.code], gifts: gifts.map(g => ({ code: g.gift.code, weight: g.weight, ...(g.maxPerDay && { maxPerDay: g.maxPerDay }) })) },
        });
        return code;
      }, { timeout: 30_000 }))));
      done.push({ ...target, code });
    }
    return { copies: done, leftOut: wheel.filter(w => w.gift.status !== 'ACTIVE').map(w => w.gift.name) };
  }

  async update(id: string, input: Update, admin: AdminAccess, req: Request): Promise<CampaignDetail> {
    await this.locked(id, async (tx, before) => {
      const started = before.status === 'ACTIVE' || before.status === 'PAUSED';
      if (started && input.startsAt.getTime() !== before.startsAt.getTime()) throw conflict('The campaign has already started.', { startsAt: 'The start cannot be changed once the campaign has started.' });
      if (input.seenVersion) {
        const [seen, now] = [input.seenVersion, versionOf(before)].map(v => (started ? v.split('.')[0] : v));
        if (seen !== now) throw conflict(CHANGED, { seenVersion: CHANGED });
      }
      if (before.status !== 'DRAFT') {
        if (input.endsAt <= new Date()) throw conflict('The end must be in the future.', { endsAt: 'Choose a time in the future, or complete the campaign.' });
        if (!input.termsAndConditions) throw conflict('Terms and conditions are needed.', { termsAndConditions: 'These are needed while the campaign is scheduled or running.' });
      }
      const after = await tx.campaign.update({ where: { id }, data: toData(input) });
      await this.audit.record(tx, req, { action: 'campaign.update', entityType: 'campaign', entityId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(after) });
    });
    return this.one(id, admin);
  }

  async setStatus(id: string, status: CampaignStatus, admin: AdminAccess, req: Request): Promise<CampaignDetail> {
    await this.clock.sync();
    await this.locked(id, async (tx, before) => {
      if (!admin.permissions.has('campaigns.manage')) await this.requireMayPause(tx, before, status, admin);
      if (!CAMPAIGN_NEXT[before.status].includes(status)) throw conflict(`A ${before.status.toLowerCase()} campaign cannot be changed to ${status.toLowerCase()}.`);
      if (status === 'SCHEDULED' || status === 'ACTIVE') await this.requireReady(tx, before, status);
      // Starting before the planned time moves the start, or customers would still be told to wait.
      const startsAt = before.status === 'SCHEDULED' && status === 'ACTIVE' && before.startsAt > new Date() ? new Date() : undefined;
      await tx.campaign.update({ where: { id }, data: { status, ...(startsAt && { startsAt }) } });
      await this.audit.record(tx, req, {
        action: 'campaign.status', entityType: 'campaign', entityId: id, actorUserId: admin.userId,
        before: { status: before.status, ...(startsAt && { startsAt: before.startsAt.toISOString() }) }, after: { status, ...(startsAt && { startsAt: startsAt.toISOString() }) },
      });
    }, true);
    return this.one(id, admin);
  }

  /** One dealer per campaign. Campaigns from before that rule keep the dealers they have, but get no others. Dealers left out are removed, or switched off if gifts or visitors are already linked to them. */
  async setDealers(id: string, { dealerIds, seenIds }: { dealerIds: string[]; seenIds?: string[] | undefined }, admin: AdminAccess, req: Request): Promise<CampaignDetail> {
    await this.locked(id, async (tx, campaign) => {
      const now = await tx.campaignDealer.findMany({ where: { campaignId: id }, include: { dealer: { select: { code: true } }, _count: { select: { gifts: true, participations: true, qrCodes: true } } } });
      const current = new Map(now.map(d => [d.dealerId, d]));
      if (seenIds && [...seenIds].sort().join() !== now.filter(d => d.status === 'ACTIVE').map(d => d.dealerId).sort().join()) throw conflict(CHANGED, { seenIds: CHANGED });
      const wanted = new Set(dealerIds);
      if (dealerIds.length > 1 && !dealerIds.every(d => current.get(d)?.status === 'ACTIVE')) throw new AppError('VALIDATION_FAILED', 422, 'A campaign has one dealer. Make another campaign for the other dealer.', { dealerIds: 'Choose one dealer.' });
      const on = dealerIds.filter(d => current.get(d)?.status !== 'ACTIVE');
      if (await tx.dealer.count({ where: { id: { in: on }, status: 'ACTIVE' } }) !== on.length)
        throw new AppError('VALIDATION_FAILED', 422, 'One of these dealers is inactive or no longer exists.', { dealerIds: 'One of these dealers is inactive or no longer exists.' });
      if (campaign.status !== 'DRAFT' && !dealerIds.length) throw conflict('Keep at least one dealer in this campaign.');
      const off = now.filter(d => !wanted.has(d.dealerId));
      const used = off.filter(d => d._count.gifts + d._count.participations + d._count.qrCodes > 0).map(d => d.dealerId);
      const unused = off.map(d => d.dealerId).filter(d => !used.includes(d));
      await tx.campaignDealer.deleteMany({ where: { campaignId: id, dealerId: { in: unused } } });
      await tx.campaignDealer.updateMany({ where: { campaignId: id, dealerId: { in: used } }, data: { status: 'INACTIVE' } });
      await tx.campaignDealer.updateMany({ where: { campaignId: id, dealerId: { in: on } }, data: { status: 'ACTIVE' } });
      await tx.campaignDealer.createMany({ data: on.filter(d => !current.has(d)).map(dealerId => ({ campaignId: id, dealerId })) });
      const codes = await tx.dealer.findMany({ where: { id: { in: dealerIds } }, select: { code: true }, orderBy: { code: 'asc' } });
      await this.audit.record(tx, req, {
        action: 'campaign.dealers', entityType: 'campaign', entityId: id, actorUserId: admin.userId,
        before: { dealers: now.filter(d => d.status === 'ACTIVE').map(d => d.dealer.code).sort() }, after: { dealers: codes.map(d => d.code) },
      });
    });
    return this.one(id, admin);
  }

  async wheel(campaignId: string, dealerId: string, admin: AdminAccess): Promise<WheelGift[]> {
    requireDealer(admin, dealerId, 'campaigns.manage');
    await this.database.client.campaignDealer.findUniqueOrThrow({ where: { campaignId_dealerId: { campaignId, dealerId } } });
    const rows = await this.database.client.campaignGift.findMany({ where: { campaignId, dealerId }, include: { gift: true }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }] });
    return rows.map(r => ({
      giftId: r.giftId, code: r.gift.code, name: r.gift.name, image: imageRef(r.gift.imageId),
      displayName: r.displayName, displayImage: imageRef(r.displayImageId), weight: r.weight, status: r.status, maxPerDay: r.maxPerDay, giftStatus: r.gift.status,
    }));
  }

  /** Gifts left out are removed, or switched off if they already have stock records. */
  async setWheel(campaignId: string, dealerId: string, input: Wheel, admin: AdminAccess, req: Request): Promise<WheelGift[]> {
    await this.locked(campaignId, async (tx, campaign) => {
      const links = await tx.campaignDealer.findMany({ where: { campaignId, OR: [{ dealerId }, ...(input.copyToAll ? [{ status: 'ACTIVE' as const }] : [])] }, include: { dealer: { select: { code: true } } } });
      if (!links.some(l => l.dealerId === dealerId)) throw new AppError('NOT_FOUND', 404, 'Not found.');
      if (campaign.status !== 'DRAFT' && !input.gifts.some(g => g.status === 'ACTIVE')) throw conflict('Keep at least one active gift while the campaign is scheduled or running.');
      await requireImages(tx, Object.fromEntries(input.gifts.map((g, i) => [`gifts.${i}.displayImageId`, g.displayImageId])));
      const dealerIds = links.map(l => l.dealerId);
      const rows = await tx.campaignGift.findMany({ where: { campaignId, dealerId: { in: dealerIds } }, include: { gift: { select: { code: true } }, inventory: { select: { id: true } } } });
      if (input.seen) {
        const line = (g: { giftId: string; displayName: string | null; displayImageId: string | null; weight: number; status: string; maxPerDay?: number | null | undefined }) => [g.giftId, g.displayName, g.displayImageId, g.weight, g.status, ...(input.seen!.every(s => s.maxPerDay !== undefined) ? [g.maxPerDay] : [])];
        const now = rows.filter(r => r.dealerId === dealerId).sort((a, b) => a.displayOrder - b.displayOrder || (a.id < b.id ? -1 : 1));
        if (JSON.stringify(input.seen.map(line)) !== JSON.stringify(now.map(line))) throw conflict(CHANGED, { seen: CHANGED });
      }
      const gifts = new Map((await tx.giftMaster.findMany({ where: { id: { in: input.gifts.map(g => g.giftId) } } })).map(g => [g.id, g]));
      const create: Prisma.CampaignGiftCreateManyInput[] = [];
      const remove: string[] = [];
      const switchOff: string[] = [];
      for (const target of dealerIds) {
        const own = new Map(rows.filter(r => r.dealerId === target).map(r => [r.giftId, r]));
        for (const [displayOrder, g] of input.gifts.entries()) {
          const row = own.get(g.giftId);
          own.delete(g.giftId);
          const data = { displayName: g.displayName, displayImageId: g.displayImageId, weight: g.weight, status: g.status, displayOrder, ...(g.maxPerDay !== undefined && { maxPerDay: g.maxPerDay }) };
          if (!row) {
            if (gifts.get(g.giftId)?.status !== 'ACTIVE') throw new AppError('VALIDATION_FAILED', 422, 'One of these gifts is inactive or no longer exists.', { gifts: 'One of these gifts is inactive or no longer exists.' });
            create.push({ campaignId, dealerId: target, giftId: g.giftId, ...data });
          } else if (Object.entries(data).some(([k, v]) => row[k as keyof typeof data] !== v)) await tx.campaignGift.update({ where: { id: row.id }, data });
        }
        for (const row of own.values()) (row.inventory ? switchOff : remove).push(row.id);
      }
      await tx.campaignGift.deleteMany({ where: { id: { in: remove } } });
      await tx.campaignGift.updateMany({ where: { id: { in: switchOff } }, data: { status: 'INACTIVE', displayOrder: 1000 } });
      await tx.campaignGift.createMany({ data: create });
      const giftsOf = (target: string) => rows.filter(r => r.dealerId === target).map(r => ({ code: r.gift.code, weight: r.weight, status: r.status, ...(r.maxPerDay && { maxPerDay: r.maxPerDay }) }));
      await this.audit.record(tx, req, {
        action: 'campaign.wheel', entityType: 'campaign', entityId: campaignId, dealerId, actorUserId: admin.userId,
        // With copyToAll the other dealers' wheels are replaced as well.
        before: { gifts: giftsOf(dealerId), ...(links.length > 1 && { others: Object.fromEntries(links.filter(l => l.dealerId !== dealerId).map(l => [l.dealer.code, giftsOf(l.dealerId)])) }) },
        after: { dealers: links.map(l => l.dealer.code), gifts: input.gifts.map(g => ({ code: gifts.get(g.giftId)!.code, weight: g.weight, status: g.status, ...(g.maxPerDay && { maxPerDay: g.maxPerDay }) })) },
      });
    });
    return this.wheel(campaignId, dealerId, admin);
  }

  /** Coordinators see the campaigns of their dealers. */
  private visible(admin: AdminAccess): Prisma.CampaignWhereInput {
    const dealerId = dealerFilter(admin, 'campaigns.manage');
    return dealerId ? { dealers: { some: { dealerId } } } : {};
  }

  /** Coordinators may stop a campaign of their own dealers and start it again. */
  private async requireMayPause(tx: Prisma.TransactionClient, { id, status: now }: Campaign, next: CampaignStatus, admin: AdminAccess): Promise<void> {
    const mine = dealerFilter(admin);
    const dealers = (await tx.campaignDealer.findMany({ where: { campaignId: id, status: 'ACTIVE' }, select: { dealerId: true } })).filter(d => !mine?.in.includes(d.dealerId)).length;
    if (mine && !await tx.campaignDealer.count({ where: { campaignId: id, dealerId: mine } })) throw new AppError('NOT_FOUND', 404, 'Not found.');
    if (!((now === 'ACTIVE' && next === 'PAUSED') || (now === 'PAUSED' && next === 'ACTIVE'))) throw new AppError('FORBIDDEN', 403, 'You can only pause a running campaign and resume it.');
    // Campaigns from before D39 can have several dealers.
    if (mine && dealers) throw new AppError('FORBIDDEN', 403, 'This campaign also runs at dealers that are not yours. Please ask a Branding Admin or Super Admin.');
  }

  private async requireReady(tx: Prisma.TransactionClient, c: Campaign, status: 'SCHEDULED' | 'ACTIVE'): Promise<void> {
    const now = new Date();
    if (c.endsAt <= now) throw conflict('The end date has passed. Change it first.');
    // A scheduled campaign may be started before its time. A draft may not: its start may just as well be a mistake.
    if (status === 'ACTIVE' && c.status !== 'SCHEDULED' && c.startsAt > now) throw conflict('The start is still in the future. Schedule the campaign, or change the start.');
    if (!c.termsAndConditions) throw conflict('Add the terms and conditions first.');
    const dealers = await tx.campaignDealer.findMany({ where: { campaignId: c.id, status: 'ACTIVE' }, select: { dealer: { select: { name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE', gift: { status: 'ACTIVE' } } } } } } });
    if (!dealers.length) throw conflict('Add at least one dealer first.');
    const empty = dealers.filter(d => !d._count.gifts).map(d => d.dealer.name);
    if (empty.length) throw conflict(`Add gifts first for: ${empty.slice(0, 5).join(', ')}${empty.length > 5 ? ` and ${empty.length - 5} more` : ''}.`);
  }

  /** One change to a campaign at a time. */
  private locked(id: string, work: (tx: Prisma.TransactionClient, campaign: Campaign) => Promise<void>, evenIfClosed = false): Promise<void> {
    return retryDeadlock(() => this.database.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${id} FOR UPDATE`;
      const campaign = await tx.campaign.findUniqueOrThrow({ where: { id } });
      if (!evenIfClosed && CLOSED.includes(campaign.status)) throw conflict('This campaign is finished and can no longer be changed.');
      await work(tx, campaign);
    }, { timeout: 30_000 }));
  }
}
