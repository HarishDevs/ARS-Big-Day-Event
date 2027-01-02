import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type CampaignEntry, DEFAULT_CONSENT, DEFAULT_PRIVACY, OTHER_LANGUAGES, STANDARD_TEXTS, type Names, type PlayPage, type PlayState, type RegistrationField, type SpinReply, type Translations, type WheelSlice, type WinResult } from '@bigday/shared-types';
import type { CustomerSession, Prisma } from '@bigday/database';
import { registrationSchema } from '@bigday/validation';
import { BrandingService } from '../branding/branding.service.js';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { dayOf, startOfDay } from '../common/days.js';
import { enteredName } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { StockService } from '../inventory/stock.service.js';
import { sendAgain } from '../salesforce/queue.js';
import type { AppConfig } from '../common/config.js';
import { SettingsService } from '../settings/settings.service.js';
import { pickWinner } from './winner.js';

const conflict = (message: string) => new AppError('CONFLICT', 409, message);
// Without letters and numbers that look alike, because staff read references aloud.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newReference = () => `BD-${Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`;
const STATE = { SCHEDULED: 'UPCOMING', ACTIVE: 'OPEN', PAUSED: 'PAUSED', COMPLETED: 'ENDED', ARCHIVED: 'ENDED' } as const;

const include = {
  customer: { select: { name: true } }, lead: { select: { customerName: true } },
  campaignDealer: { select: { campaign: { select: { code: true, name: true } }, dealer: { select: { code: true, name: true } } } },
  spinResult: { include: { issuance: true, inventory: { select: { giftId: true, campaignGift: { select: { displayName: true, displayImageId: true, gift: { select: { name: true, imageId: true, translations: true } } } } } } } },
} satisfies Prisma.ParticipationInclude;
type Entry = Prisma.ParticipationGetPayload<{ include: typeof include }>;

/** A name given for one campaign is shown as it was typed: the translations belong to the gift's own name. */
function namesOf(gift: { name: string; translations: Prisma.JsonValue }, shown: string): Names {
  const all = (gift.translations ?? {}) as Translations;
  return gift.name === shown ? Object.fromEntries(OTHER_LANGUAGES.flatMap(l => (all[l]?.name ? [[l, all[l].name]] : []))) : {};
}
/** What someone agrees to must say the same in every language, so a changed English text is not joined by the standard translation. */
function textsOf(c: AppConfig): PlayPage['texts'] {
  return { consent: c.CONSENT_TEXT, privacy: c.PRIVACY_TEXT, translations: Object.fromEntries(OTHER_LANGUAGES.map(l => {
    const code = l.toUpperCase() as Uppercase<typeof l>;
    return [l, {
      consent: c[`CONSENT_TEXT_${code}`] ?? (c.CONSENT_TEXT === DEFAULT_CONSENT ? STANDARD_TEXTS[l].consent : c.CONSENT_TEXT),
      privacy: c[`PRIVACY_TEXT_${code}`] ?? (c.PRIVACY_TEXT === DEFAULT_PRIVACY ? STANDARD_TEXTS[l].privacy : c.PRIVACY_TEXT),
    }];
  })) as PlayPage['texts']['translations'] };
}

function resultOf({ reference, campaignDealer: { campaign, dealer }, spinResult }: Entry): WinResult | null {
  if (!spinResult?.issuance) return null;
  const { giftName, issuance, inventory: { campaignGift } } = spinResult;
  return {
    gift: giftName, names: namesOf(campaignGift.gift, giftName), image: imageRef(campaignGift.displayImageId ?? campaignGift.gift.imageId), reference, campaign: campaign.name, dealer: dealer.name,
    wonAt: issuance.reservedAt.toISOString(), collectBy: issuance.expiresAt?.toISOString() ?? null, status: issuance.status,
  };
}

/** Everything the customer does. The customer and dealer always come from the verified session, never from the request. */
@Injectable()
export class PlayService {
  constructor(
    private readonly database: DatabaseService, private readonly clock: CampaignClock, private readonly stock: StockService,
    private readonly branding: BrandingService, private readonly crypto: CryptoService, private readonly settings: SettingsService,
  ) {}

  /** Where a campaign code leads. Finished campaigns are found too: their page says that they have ended. */
  async find(campaignCode: string): Promise<CampaignEntry> {
    const c = await this.database.client.campaign.findFirst({
      where: { code: campaignCode, status: { not: 'DRAFT' } },
      include: { dealers: { where: { status: 'ACTIVE', dealer: { status: 'ACTIVE' } }, select: { dealer: { select: { code: true, name: true, city: true } } }, orderBy: { dealer: { name: 'asc' } } } },
    });
    if (!c?.dealers.length) {
      const message = 'No campaign has this code. Please check it and try again.';
      throw new AppError('NOT_FOUND', 404, message, { code: message });
    }
    return { code: c.code, name: c.name, translations: (c.translations ?? {}) as Translations, dealers: c.dealers.map(d => d.dealer) };
  }

  async page(campaignCode: string, dealerCode: string): Promise<PlayPage> {
    await Promise.all([this.clock.sync(), this.stock.expireDue()]);
    const db = this.database.client;
    const link = await db.campaignDealer.findFirst({ where: { status: 'ACTIVE', dealer: { code: dealerCode, status: 'ACTIVE' }, campaign: { code: campaignCode, status: { not: 'DRAFT' } } }, include: { campaign: true, dealer: true } });
    if (!link) throw new AppError('NOT_FOUND', 404, 'This page does not exist. Please check the QR code or address.');
    const { campaign: c, dealer } = link;
    const [branding, gifts, settings] = await Promise.all([this.branding.view(c.id), this.today().then(since => this.gifts(db, link, since)), this.settings.current()]);
    return {
      state: STATE[c.status as keyof typeof STATE],
      campaign: {
        code: c.code, name: c.name, description: c.description, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(),
        termsAndConditions: c.termsAndConditions, registrationFields: (c.registrationConfig ?? []) as unknown as RegistrationField[],
        translations: (c.translations ?? {}) as Translations,
      },
      dealer: { code: dealer.code, name: dealer.name, city: dealer.city }, branding: branding.effective, texts: textsOf(settings), wheel: gifts.map(g => g.slice),
    };
  }

  /**
   * A Super Admin may delete the campaign, dealer or customer during a request. Prisma reads linked records one after the other, so the work can then fail anywhere.
   * The customer's session is deleted with them, and that decides what to answer.
   */
  async guarded<T>(session: CustomerSession, work: () => Promise<T>): Promise<T> {
    try { return await work(); } catch (error) {
      if (await this.database.client.customerSession.count({ where: { id: session.id } })) throw error;
      throw new AppError('UNAUTHENTICATED', 401, 'Please verify your mobile number.');
    }
  }

  async state(session: CustomerSession): Promise<PlayState> {
    const entry = await this.entry(session);
    if (!entry) {
      const { campaign, dealer } = await this.database.client.campaignDealer.findUniqueOrThrow({
        where: { campaignId_dealerId: { campaignId: session.campaignId, dealerId: session.dealerId } }, select: { campaign: { select: { code: true } }, dealer: { select: { code: true } } },
      });
      return { campaignCode: campaign.code, dealerCode: dealer.code, step: 'REGISTER', name: null, result: null };
    }
    const result = resultOf(entry);
    return { campaignCode: entry.campaignDealer.campaign.code, dealerCode: entry.campaignDealer.dealer.code, step: result ? 'DONE' : 'SPIN', name: enteredName(entry), result };
  }

  /** Registering again changes nothing and returns where the customer has got to. */
  async register(session: CustomerSession, body: unknown): Promise<PlayState> {
    if (await this.entry(session)) return this.state(session);
    const { campaign } = await this.clock.requireOpen({ campaignId: session.campaignId, dealerId: session.dealerId });
    const fields = (campaign.registrationConfig ?? []) as unknown as RegistrationField[];
    const { name, consent: _, ...answers } = new ZodPipe(registrationSchema(fields)).transform(body) as { name: string; consent: true } & Record<string, string>;
    const { customerType, city, ...extra } = Object.fromEntries(Object.entries(answers).filter(([, answer]) => answer));
    const { campaignId, dealerId, mobileLookupHash, mobileEncrypted } = session;
    const { LEAD_WAIT_MINUTES } = await this.settings.current();
    for (let attempt = 1; ; attempt++) {
      try {
        await this.stock.transaction(async tx => {
          const customer = await tx.customer.upsert({
            where: { mobileLookupHash }, update: { name },
            create: { name, mobileLookupHash, mobileEncrypted, mobileLast4: this.crypto.decrypt(mobileEncrypted).slice(-4) },
          });
          const { id: participationId } = await tx.participation.create({ data: { reference: newReference(), campaignId, dealerId, customerId: customer.id, mobileLookupHash, consentAt: new Date() } });
          // The Salesforce queue row is saved here and sent later, so Salesforce can never hold up a customer.
          await tx.customerLead.create({ data: { participationId, customerName: name, customerType: customerType ?? null, city: city ?? null, extraFields: extra, outbox: { create: { nextAttemptAt: new Date(Date.now() + LEAD_WAIT_MINUTES * 60_000) } } } });
          await tx.customerSession.update({ where: { id: session.id }, data: { customerId: customer.id } });
        });
        break;
      } catch (error) {
        // The database allows one entry per number. Either this number has just registered, or a new value happened to clash.
        if ((error as { code?: string }).code !== 'P2002') throw error;
        if (await this.entry(session)) break;
        if (attempt === 3) throw error;
      }
    }
    return this.state(session);
  }

  /** Takes no input. Asking again returns the same gift, so a lost reply costs the customer nothing. */
  async spin(session: CustomerSession): Promise<SpinReply> {
    const entry = await this.entry(session);
    if (!entry) throw conflict('Please register first.');
    if (entry.spinResult) return this.reply(entry);
    await this.stock.expireDue();
    const link = await this.clock.requireOpen({ campaignId: session.campaignId, dealerId: session.dealerId });
    const { winningStrategy: strategy, reservationDays } = link.campaign;
    const since = await this.today();
    const wheel = await this.stock.transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM participations WHERE id = ${entry.id} FOR UPDATE`;
      if (await tx.spinResult.findUnique({ where: { participationId: entry.id }, select: { id: true } })) return undefined;
      const gifts = await this.gifts(tx, link, since);
      let left = gifts;
      for (let pick = pickWinner(left, strategy); pick; pick = pickWinner(left, strategy)) {
        const { inventoryId, slice, perDay } = pick;
        if (await this.stock.reserve(tx, { participationId: entry.id, inventoryId: inventoryId!, giftName: slice.name, strategy, reservationDays, perDay })) {
          await tx.participation.update({ where: { id: entry.id }, data: { status: 'SPUN' } });
          await sendAgain(tx, entry.id);
          return gifts;
        }
        // Someone else took the last one, or the last one for today, a moment ago.
        left = left.filter(g => g !== pick);
      }
      throw conflict('All gifts are currently out of stock. Please contact the campaign coordinator.');
    }, 'ReadCommitted');
    return this.reply((await this.entry(session))!, wheel);
  }

  /** The wheel is the one the winner was drawn from, so the winning part is shown as it was. */
  private async reply(entry: Entry, wheel?: Awaited<ReturnType<PlayService['gifts']>>): Promise<SpinReply> {
    const gifts = wheel ?? await this.gifts(this.database.client, entry, await this.today());
    const winner = gifts.findIndex(g => g.giftId === entry.spinResult!.inventory.giftId);
    return { wheel: gifts.map(({ slice }, i) => (i === winner ? { ...slice, inStock: true } : slice)), winner, result: resultOf(entry)! };
  }

  /** This customer's entry in this campaign, if any. An entry at another dealer counts as well. */
  private async entry({ campaignId, dealerId, mobileLookupHash }: CustomerSession): Promise<Entry | null> {
    const entry = await this.database.client.participation.findUnique({ where: { campaignId_mobileLookupHash: { campaignId, mobileLookupHash } }, include });
    if (entry && entry.dealerId !== dealerId) throw conflict('This mobile number has already registered at another dealer in this campaign.');
    return entry;
  }

  /** When today began. Ask before a transaction: reading the settings inside one would need a second connection. */
  private async today(): Promise<Date> {
    const { BUSINESS_TIMEZONE: zone } = await this.settings.current();
    return startOfDay(dayOf(new Date(), zone), zone);
  }

  /**
   * Every gift on the wheel in order, also those that cannot be won now: without stock, won often enough today, or switched off on the Gifts page.
   * The first two are greyed out. One that is switched off looks as before (D46), except when nothing else is left: then the page must not invite anyone to spin.
   */
  private async gifts(tx: Prisma.TransactionClient, { campaignId, dealerId }: { campaignId: string; dealerId: string }, since: Date) {
    const rows = await tx.campaignGift.findMany({ where: { campaignId, dealerId, status: 'ACTIVE' }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }], include: { gift: true, inventory: { select: { id: true, available: true } } } });
    const limited = rows.flatMap(r => (r.maxPerDay && r.inventory ? [r.inventory.id] : []));
    const wins = limited.length ? await tx.spinResult.groupBy({ by: ['inventoryId'], _count: true, where: { inventoryId: { in: limited }, createdAt: { gte: since } } }) : [];
    const gifts = rows.map(r => {
      const perDay = r.maxPerDay ? { max: r.maxPerDay, since } : null;
      const left = !perDay || (wins.find(w => w.inventoryId === r.inventory?.id)?._count ?? 0) < perDay.max ? r.inventory?.available ?? 0 : 0;
      return { ...r, perDay, left, available: r.gift.status === 'ACTIVE' ? left : 0 };
    });
    const open = gifts.some(g => g.available > 0);
    return gifts.map(({ gift, inventory, weight, displayName, displayImageId, perDay, left, available }) => {
      const name = displayName ?? gift.name;
      const slice: WheelSlice = { name, names: namesOf(gift, name), image: imageRef(displayImageId ?? gift.imageId), inStock: open && left > 0 };
      return { giftId: gift.id, inventoryId: inventory?.id ?? null, available, weight, perDay, slice };
    });
  }
}
