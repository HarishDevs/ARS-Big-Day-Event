var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { registrationSchema } from '@bigday/validation';
import { BrandingService } from '../branding/branding.service.js';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { AppError } from '../common/app-error.js';
import { CryptoService } from '../common/crypto.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { imageRef } from '../files/files.controller.js';
import { StockService } from '../inventory/stock.service.js';
import { sendAgain } from '../salesforce/queue.js';
import { pickWinner } from './winner.js';
const conflict = (message) => new AppError('CONFLICT', 409, message);
// Without letters and numbers that look alike, because staff read references aloud.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newReference = () => `BD-${Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`;
/** Usually long enough for the spin, so that Salesforce gets the gift with the lead. */
const SEND_AFTER = 10 * 60_000;
const STATE = { SCHEDULED: 'UPCOMING', ACTIVE: 'OPEN', PAUSED: 'PAUSED', COMPLETED: 'ENDED', ARCHIVED: 'ENDED' };
const include = {
    customer: { select: { name: true } },
    campaignDealer: { select: { campaign: { select: { code: true, name: true } }, dealer: { select: { code: true, name: true } } } },
    spinResult: { include: { issuance: true, inventory: { select: { giftId: true, campaignGift: { select: { displayImageId: true, gift: { select: { imageId: true } } } } } } } },
};
function resultOf({ reference, campaignDealer: { campaign, dealer }, spinResult }) {
    if (!spinResult?.issuance)
        return null;
    const { giftName, issuance, inventory: { campaignGift } } = spinResult;
    return {
        gift: giftName, image: imageRef(campaignGift.displayImageId ?? campaignGift.gift.imageId), reference, campaign: campaign.name, dealer: dealer.name,
        wonAt: issuance.reservedAt.toISOString(), collectBy: issuance.expiresAt?.toISOString() ?? null, status: issuance.status,
    };
}
/** Everything the customer does. The customer and dealer always come from the verified session, never from the request. */
let PlayService = class PlayService {
    database;
    clock;
    stock;
    branding;
    crypto;
    constructor(database, clock, stock, branding, crypto) {
        this.database = database;
        this.clock = clock;
        this.stock = stock;
        this.branding = branding;
        this.crypto = crypto;
    }
    async page(campaignCode, dealerCode) {
        await Promise.all([this.clock.sync(), this.stock.expireDue()]);
        const db = this.database.client;
        const link = await db.campaignDealer.findFirst({ where: { status: 'ACTIVE', dealer: { code: dealerCode, status: 'ACTIVE' }, campaign: { code: campaignCode, status: { not: 'DRAFT' } } }, include: { campaign: true, dealer: true } });
        if (!link)
            throw new AppError('NOT_FOUND', 404, 'This page does not exist. Please check the QR code or address.');
        const { campaign: c, dealer } = link;
        const [branding, gifts] = await Promise.all([this.branding.view(c.id), this.gifts(db, link)]);
        return {
            state: STATE[c.status],
            campaign: {
                code: c.code, name: c.name, description: c.description, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt.toISOString(),
                termsAndConditions: c.termsAndConditions, registrationFields: (c.registrationConfig ?? []),
            },
            dealer: { code: dealer.code, name: dealer.name, city: dealer.city }, branding: branding.effective, wheel: gifts.map(g => g.slice),
        };
    }
    async state(session) {
        const entry = await this.entry(session);
        if (!entry) {
            const { campaign, dealer } = await this.database.client.campaignDealer.findUniqueOrThrow({
                where: { campaignId_dealerId: { campaignId: session.campaignId, dealerId: session.dealerId } }, select: { campaign: { select: { code: true } }, dealer: { select: { code: true } } },
            });
            return { campaignCode: campaign.code, dealerCode: dealer.code, step: 'REGISTER', name: null, result: null };
        }
        const result = resultOf(entry);
        return { campaignCode: entry.campaignDealer.campaign.code, dealerCode: entry.campaignDealer.dealer.code, step: result ? 'DONE' : 'SPIN', name: entry.customer.name, result };
    }
    /** Registering again changes nothing and returns where the customer has got to. */
    async register(session, body) {
        if (await this.entry(session))
            return this.state(session);
        const { campaign } = await this.clock.requireOpen({ campaignId: session.campaignId, dealerId: session.dealerId });
        const fields = (campaign.registrationConfig ?? []);
        const { name, consent: _, ...answers } = new ZodPipe(registrationSchema(fields)).transform(body);
        const { customerType, city, ...extra } = Object.fromEntries(Object.entries(answers).filter(([, answer]) => answer));
        const { campaignId, dealerId, mobileLookupHash, mobileEncrypted } = session;
        for (let attempt = 1;; attempt++) {
            try {
                await this.stock.transaction(async (tx) => {
                    const customer = await tx.customer.upsert({
                        where: { mobileLookupHash }, update: { name },
                        create: { name, mobileLookupHash, mobileEncrypted, mobileLast4: this.crypto.decrypt(mobileEncrypted).slice(-4) },
                    });
                    const { id: participationId } = await tx.participation.create({ data: { reference: newReference(), campaignId, dealerId, customerId: customer.id, mobileLookupHash, consentAt: new Date() } });
                    // The Salesforce queue row is saved here and sent later, so Salesforce can never hold up a customer.
                    await tx.customerLead.create({ data: { participationId, customerName: name, customerType: customerType ?? null, city: city ?? null, extraFields: extra, outbox: { create: { nextAttemptAt: new Date(Date.now() + SEND_AFTER) } } } });
                    await tx.customerSession.update({ where: { id: session.id }, data: { customerId: customer.id } });
                });
                break;
            }
            catch (error) {
                // The database allows one entry per number. Either this number has just registered, or a new value happened to clash.
                if (error.code !== 'P2002')
                    throw error;
                if (await this.entry(session))
                    break;
                if (attempt === 3)
                    throw error;
            }
        }
        return this.state(session);
    }
    /** Takes no input. Asking again returns the same gift, so a lost reply costs the customer nothing. */
    async spin(session) {
        const entry = await this.entry(session);
        if (!entry)
            throw conflict('Please register first.');
        if (entry.spinResult)
            return this.reply(entry);
        await this.stock.expireDue();
        const link = await this.clock.requireOpen({ campaignId: session.campaignId, dealerId: session.dealerId });
        const { winningStrategy: strategy, reservationDays } = link.campaign;
        const wheel = await this.stock.transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM participations WHERE id = ${entry.id} FOR UPDATE`;
            if (await tx.spinResult.findUnique({ where: { participationId: entry.id }, select: { id: true } }))
                return undefined;
            const gifts = await this.gifts(tx, link);
            let left = gifts;
            for (let pick = pickWinner(left, strategy); pick; pick = pickWinner(left, strategy)) {
                const { inventoryId, slice } = pick;
                if (await this.stock.reserve(tx, { participationId: entry.id, inventoryId: inventoryId, giftName: slice.name, strategy, reservationDays })) {
                    await tx.participation.update({ where: { id: entry.id }, data: { status: 'SPUN' } });
                    await sendAgain(tx, entry.id);
                    return gifts;
                }
                // Someone else took the last one a moment ago.
                left = left.filter(g => g !== pick);
            }
            throw conflict('All gifts are currently out of stock. Please contact the campaign coordinator.');
        });
        return this.reply((await this.entry(session)), wheel);
    }
    /** The wheel is the one the winner was drawn from, so the winning part is shown as it was. */
    async reply(entry, wheel) {
        const gifts = wheel ?? await this.gifts(this.database.client, entry);
        const winner = gifts.findIndex(g => g.giftId === entry.spinResult.inventory.giftId);
        return { wheel: gifts.map(({ slice }, i) => (i === winner ? { ...slice, inStock: true } : slice)), winner, result: resultOf(entry) };
    }
    /** This customer's entry in this campaign, if any. An entry at another dealer counts as well. */
    async entry({ campaignId, dealerId, mobileLookupHash }) {
        const entry = await this.database.client.participation.findUnique({ where: { campaignId_mobileLookupHash: { campaignId, mobileLookupHash } }, include });
        if (entry && entry.dealerId !== dealerId)
            throw conflict('This mobile number has already registered at another dealer in this campaign.');
        return entry;
    }
    /** Every gift on the wheel in order, also those without stock. */
    async gifts(tx, { campaignId, dealerId }) {
        const rows = await tx.campaignGift.findMany({ where: { campaignId, dealerId, status: 'ACTIVE' }, orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }], include: { gift: true, inventory: { select: { id: true, available: true } } } });
        return rows.map(({ gift, inventory, weight, displayName, displayImageId }) => {
            const available = inventory?.available ?? 0;
            const slice = { name: displayName ?? gift.name, image: imageRef(displayImageId ?? gift.imageId), inStock: available > 0 };
            return { giftId: gift.id, inventoryId: inventory?.id ?? null, available, weight, slice };
        });
    }
};
PlayService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService, CampaignClock, StockService,
        BrandingService, CryptoService])
], PlayService);
export { PlayService };
//# sourceMappingURL=play.service.js.map