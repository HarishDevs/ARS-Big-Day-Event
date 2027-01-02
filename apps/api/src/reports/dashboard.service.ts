import { Inject, Injectable } from '@nestjs/common';
import type { Dashboard } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { dayOf, startOfDay } from '../common/days.js';
import { addressHidden } from '../common/web.js';
import { DatabaseService } from '../database/database.module.js';
import { StockService } from '../inventory/stock.service.js';
import { readSettings } from '../salesforce/settings.js';
import { SettingsService } from '../settings/settings.service.js';
import { sqlScope, utc } from './sql.js';

const DAYS = 14;
type Filter = { campaignId?: string | undefined; dealerId?: string | undefined };

@Injectable()
export class DashboardService {
  constructor(private readonly database: DatabaseService, private readonly clock: CampaignClock, private readonly stock: StockService, private readonly settings: SettingsService, @Inject(CONFIG) private readonly config: AppConfig) {}

  async view(admin: AdminAccess, q: Filter): Promise<Dashboard> {
    if (q.dealerId) requireDealer(admin, q.dealerId, 'campaigns.manage');
    await this.clock.sync();
    await this.stock.expireDue();
    const may = (p: Parameters<typeof admin.permissions.has>[0]) => admin.permissions.has(p);
    // One after the other, because the host allows few database connections.
    return {
      campaigns: await this.campaigns(admin, q),
      activity: may('reports.view') ? await this.activity(admin, q) : null,
      stock: may('inventory.view') ? await this.stockNow(admin, q) : null,
      salesforce: may('salesforce.view') ? await this.salesforce(admin, q) : null,
      setup: may('campaigns.manage') ? await this.setup() : null,
      system: may('users.manage') ? await this.system() : null,
    };
  }

  private scope(admin: AdminAccess, { campaignId, dealerId }: Filter) {
    // Someone who is both a Branding Admin and a coordinator may name any dealer for campaigns, but not for customers and stock.
    const mine = dealerFilter(admin);
    return { ...(dealerId ? { dealerId: !mine || mine.in.includes(dealerId) ? dealerId : { in: [] } } : mine && { dealerId: mine }), ...(campaignId && { campaignId }) };
  }

  private async campaigns(admin: AdminAccess, { campaignId, dealerId }: Filter) {
    const mine = dealerId ?? dealerFilter(admin, 'campaigns.manage');
    const rows = await this.database.client.campaign.groupBy({ by: ['status'], _count: true, where: { ...(campaignId && { id: campaignId }), ...(mine && { dealers: { some: { dealerId: mine, status: 'ACTIVE' } } }) } });
    return { total: rows.reduce((sum, r) => sum + r._count, 0), active: rows.find(r => r.status === 'ACTIVE')?._count ?? 0 };
  }

  private async activity(admin: AdminAccess, q: Filter): Promise<Dashboard['activity']> {
    const db = this.database.client;
    const scope = this.scope(admin, q);
    const statuses = await db.giftIssuance.groupBy({ by: ['status'], _count: true, where: { spinResult: { participation: scope } } });
    const of = (...wanted: string[]) => statuses.filter(s => wanted.includes(s.status)).reduce((sum, s) => sum + s._count, 0);
    const zone = this.config.BUSINESS_TIMEZONE;
    const today = dayOf(new Date(), zone);
    const starts = Array.from({ length: DAYS }, (_, i) => startOfDay(today, zone, i - DAYS + 1));
    const slot = Prisma.join(starts.map(s => Prisma.sql`(p.created_at >= ${utc(s)})`), ' + ');
    const rows = await db.$queryRaw<{ slot: bigint | number; n: bigint }[]>`SELECT ${slot} AS slot, COUNT(*) AS n FROM participations p WHERE p.created_at >= ${utc(starts[0]!)} AND ${sqlScope(scope, 'p')} GROUP BY 1`;
    const count = new Map(rows.map(r => [Number(r.slot), Number(r.n)]));
    return {
      customers: await db.participation.count({ where: scope }), spins: of('RESERVED', 'ISSUED', 'CANCELLED', 'EXPIRED'), waiting: of('RESERVED'), given: of('ISSUED'), returned: of('CANCELLED', 'EXPIRED'),
      daily: starts.map((s, i) => ({ day: dayOf(s, zone), customers: count.get(i + 1) ?? 0 })),
    };
  }

  /** Counts the same gifts as the Stock page, so the numbers match its list. */
  private async stockNow(admin: AdminAccess, q: Filter): Promise<Dashboard['stock']> {
    const db = this.database.client;
    const where: Prisma.CampaignGiftWhereInput = { ...this.scope(admin, q), ...(!q.campaignId && { campaignDealer: { campaign: { status: { not: 'ARCHIVED' } } } }) };
    const { _sum } = await db.dealerGiftInventory.aggregate({ where: { campaignGift: where }, _sum: { available: true, reserved: true } });
    const outOfStock = await db.campaignGift.count({ where: { ...where, OR: [{ inventory: { is: null } }, { inventory: { is: { available: 0 } } }] } });
    return { available: _sum.available ?? 0, reserved: _sum.reserved ?? 0, outOfStock };
  }

  private async salesforce(admin: AdminAccess, q: Filter): Promise<Dashboard['salesforce']> {
    const rows = await this.database.client.salesforceSyncOutbox.groupBy({ by: ['status'], _count: true, where: { lead: { participation: this.scope(admin, q) } } });
    const of = (...wanted: string[]) => rows.filter(r => wanted.includes(r.status)).reduce((sum, r) => sum + r._count, 0);
    return { waiting: of('PENDING', 'PROCESSING', 'RETRY_SCHEDULED'), failed: of('FAILED') };
  }

  /** What still has to be done before each coming or running campaign is ready. */
  private async setup(): Promise<Dashboard['setup']> {
    const db = this.database.client;
    const campaigns = await db.campaign.findMany({
      where: { status: { in: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED'] } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 100,
      select: { id: true, name: true, status: true, termsAndConditions: true, dealers: { where: { status: 'ACTIVE' }, select: { dealer: { select: { name: true } }, _count: { select: { gifts: { where: { status: 'ACTIVE', gift: { status: 'ACTIVE' } } } } }, gifts: { where: { status: 'ACTIVE', gift: { status: 'ACTIVE' }, inventory: { is: { available: { gt: 0 } } } }, select: { id: true }, take: 1 } } } },
    });
    // Customers get their code by SMS only.
    const noCodes = (await this.settings.current()).SMS_PROVIDER === 'none';
    const attention = campaigns.map(({ id, name, status, termsAndConditions, dealers }) => {
      const bare = dealers.filter(d => !d._count.gifts).map(d => d.dealer.name);
      // Without gifts nobody can spin. A draft is still being prepared.
      const empty = status === 'DRAFT' ? [] : dealers.filter(d => d._count.gifts && !d.gifts.length).map(d => d.dealer.name);
      return { id, name, problems: [...(termsAndConditions ? [] : ['No terms and conditions.']), ...(dealers.length ? [] : ['No dealers.']), ...(bare.length ? [`No gifts for ${bare.slice(0, 3).join(', ')}${bare.length > 3 ? ` and ${bare.length - 3} more` : ''}.`] : []), ...(empty.length ? [`No gifts in stock at ${empty.slice(0, 3).join(', ')}${empty.length > 3 ? ` and ${empty.length - 3} more` : ''}.`] : []), ...(noCodes && status !== 'DRAFT' ? ['Codes by SMS are off, so nobody can take part. A Super Admin can set this up under Settings.'] : [])] };
    }).filter(c => c.problems.length);
    return {
      dealers: await db.dealer.count({ where: { status: 'ACTIVE' } }), gifts: await db.giftMaster.count({ where: { status: 'ACTIVE' } }),
      giftsWithoutPicture: await db.giftMaster.count({ where: { status: 'ACTIVE', imageId: null } }), attention,
    };
  }

  private async system(): Promise<Dashboard['system']> {
    const db = this.database.client;
    const c = await this.settings.current();
    const sms = await db.smsDeliveryLog.groupBy({ by: ['status'], _count: true, where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    const count = (status: string) => sms.find(x => x.status === status)?._count ?? 0;
    return {
      sms: { sent: count('SENT') + count('DELIVERED'), failed: count('FAILED') }, hidden: addressHidden(),
      users: await db.user.count({ where: { status: 'ACTIVE' } }), adminSignIn: !!c.FIREBASE_PROJECT_ID && (c.ADMIN_GOOGLE || c.ADMIN_FIREBASE_PHONE), whatsapp: !!c.CEOITBOX_API_KEY && c.ADMIN_WHATSAPP,
      customerCodes: ({ none: 'OFF', file: 'TEST', smartping: 'ON', relay: 'ON' } as const)[c.SMS_PROVIDER], salesforce: (await readSettings(db)).settings.enabled,
    };
  }
}
