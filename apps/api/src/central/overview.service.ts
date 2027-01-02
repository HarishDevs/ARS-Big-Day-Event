import { Inject, Injectable } from '@nestjs/common';
import type { StockAlert, StockAlerts, StockOverview } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { dealerFilter, type AdminAccess } from '../access/access.js';
import { CampaignClock } from '../campaigns/campaign-clock.service.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { dayOf } from '../common/days.js';
import { DatabaseService } from '../database/database.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { monthOf } from '../reports/sql.js';
import { CentralStockService } from './central-stock.service.js';

const MONTHS = 12, SHOWN = 10;
const n = (v: unknown) => Number(v ?? 0);
const { sql } = Prisma;

/** The stock at a glance, and what needs somebody's attention. */
@Injectable()
export class OverviewService {
  constructor(private readonly database: DatabaseService, private readonly clock: CampaignClock, private readonly stock: StockService, private readonly inventory: InventoryService, private readonly central: CentralStockService, @Inject(CONFIG) private readonly config: AppConfig) {}

  async view(): Promise<StockOverview> {
    await this.clock.sync();
    await this.stock.expireDue();
    const db = this.database.client, zone = this.config.BUSINESS_TIMEZONE;
    // One after the other, because the host allows few database connections.
    const [house] = await db.$queryRaw<Record<string, unknown>[]>`SELECT COALESCE(SUM(available), 0) AS available, COALESCE(SUM(damaged), 0) AS damaged, COALESCE(SUM(available <= minimum AND minimum > 0), 0) AS low FROM central_stock`;
    const [out] = await db.$queryRaw<Record<string, unknown>[]>`SELECT SUM(allocated + received) AS allocated, SUM(issued + distributed) AS given, SUM(returned) AS returned, SUM(damaged) AS damaged, SUM(missing) AS missing, SUM(available + reserved) AS remaining FROM dealer_gift_inventory`;
    const [gifts] = await db.$queryRaw<Record<string, unknown>[]>`SELECT COUNT(*) AS gifts, COUNT(DISTINCT NULLIF(category, '')) AS categories FROM gift_master WHERE status = 'ACTIVE'`;
    const most = await db.centralStock.findMany({ where: { available: { gt: 0 } }, orderBy: [{ available: 'desc' }, { giftId: 'asc' }], take: SHOWN, select: { giftId: true, available: true, gift: { select: { name: true } } } });
    const campaigns = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT c.id, c.name, c.status, c.stock_closed_at IS NOT NULL AS closed, SUM(i.allocated + i.received) AS allocated, SUM(i.issued + i.distributed) AS given, SUM(i.available + i.reserved) AS remaining, SUM(i.returned) AS returned, SUM(i.damaged + i.missing) AS lost
      FROM campaigns c JOIN dealer_gift_inventory i ON i.campaign_id = c.id GROUP BY c.id, c.name, c.status, c.stock_closed_at, c.starts_at HAVING allocated > 0 ORDER BY closed, c.starts_at DESC, c.id LIMIT ${SHOWN * 2}`;

    const [year, month] = dayOf(new Date(), zone).split('-').map(Number) as [number, number];
    const months = Array.from({ length: MONTHS }, (_, i) => new Date(Date.UTC(year, month - MONTHS + i, 1)).toISOString().slice(0, 7));
    const since = new Date(`${months[0]}-01T00:00:00Z`);
    // A day earlier than needed, so that no time zone cuts something off. Months outside the list are not shown.
    const from = new Date(since.getTime() - 86_400_000);
    const bought = await db.$queryRaw<Record<string, unknown>[]>`SELECT ${monthOf('created_at', zone)} AS month, SUM(available_change) AS n FROM central_stock_transactions WHERE type IN ('RECEIVE', 'RECEIVE_REVERSAL') AND created_at >= ${from} GROUP BY 1`;
    const given = await db.$queryRaw<Record<string, unknown>[]>`SELECT ${monthOf('created_at', zone)} AS month, SUM(quantity) AS n FROM inventory_transactions WHERE type IN ('ISSUE', 'GIVE') AND created_at >= ${from} GROUP BY 1`;
    const spent = await db.$queryRaw<Record<string, unknown>[]>`SELECT DATE_FORMAT(purchase_date, '%Y-%m') AS month, SUM(total) AS n FROM gift_purchases WHERE status <> 'CANCELLED' AND purchase_date >= ${since} GROUP BY 1`;
    const of = (rows: Record<string, unknown>[], m: string) => n(rows.find(r => r.month === m)?.n);
    const allocated = n(out!.allocated);
    return {
      totals: { categories: n(gifts!.categories), gifts: n(gifts!.gifts), inHouse: n(house!.available), allocated, given: n(out!.given), remaining: n(out!.remaining), returned: n(out!.returned), damaged: n(house!.damaged), missing: n(out!.missing), low: n(house!.low) },
      used: allocated ? Math.round((n(out!.given) / allocated) * 100) : 0,
      gifts: most.map(s => ({ id: s.giftId, name: s.gift.name, available: s.available })),
      campaigns: campaigns.map(c => ({ id: String(c.id), name: String(c.name), status: c.status as StockOverview['campaigns'][number]['status'], closed: !!n(c.closed), allocated: n(c.allocated), given: n(c.given), remaining: n(c.remaining), returned: n(c.returned), lost: n(c.lost) })),
      months: months.map(m => ({ month: m, bought: of(bought, m), given: of(given, m), spent: of(spent, m) })),
    };
  }

  /** Worked out anew each time, so an alert goes away by itself and nobody gets it twice. full also adds up both histories, which takes longer. */
  async alerts(admin: AdminAccess, full: boolean): Promise<StockAlerts> {
    await this.clock.sync();
    const db = this.database.client, all = admin.permissions.has('central.view'), mine = dealerFilter(admin, 'central.view');
    const items: StockAlert[] = [];
    const requests = await db.stockRequest.count({ where: { status: 'OPEN', ...(mine && { dealerId: mine }) } });
    if (all && requests) items.push({ kind: 'REQUESTS', name: 'Stock requests', text: `${requests} ${requests === 1 ? 'is' : 'are'} waiting for an answer.`, href: '/admin/stock-requests' });
    const where = !mine ? sql`TRUE` : mine.in.length ? sql`i.dealer_id IN (${Prisma.join(mine.in)})` : sql`FALSE`;
    // Low is a tenth of what the campaign got. The dealer needs time to ask, and Branding to send.
    const low = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT c.id, c.name, d.name AS dealer, GROUP_CONCAT(CONCAT(g.name, ' (', i.available, ')') ORDER BY i.available, g.name SEPARATOR ', ') AS gifts, COUNT(*) AS n
      FROM dealer_gift_inventory i JOIN campaigns c ON c.id = i.campaign_id JOIN dealers d ON d.id = i.dealer_id JOIN gift_master g ON g.id = i.gift_id JOIN campaign_gifts w ON w.campaign_id = i.campaign_id AND w.dealer_id = i.dealer_id AND w.gift_id = i.gift_id JOIN campaign_dealers cd ON cd.campaign_id = i.campaign_id AND cd.dealer_id = i.dealer_id
      WHERE c.status IN ('ACTIVE', 'PAUSED') AND w.status = 'ACTIVE' AND g.status = 'ACTIVE' AND cd.status = 'ACTIVE' AND i.allocated + i.received + i.transfer_in > 0 AND i.available * 10 <= i.allocated + i.received + i.transfer_in - i.transfer_out AND ${where}
      GROUP BY c.id, c.name, d.id, d.name ORDER BY c.name, c.id, d.name LIMIT 20`;
    for (const r of low) items.push({ kind: 'CAMPAIGN_LOW', name: String(r.name), text: `Few or none left at ${String(r.dealer)}: ${cut(String(r.gifts))}.`, href: all ? `/admin/campaigns/${String(r.id)}#stock` : `/admin/stock?campaignId=${String(r.id)}` });
    if (all) {
      const gifts = await db.centralStock.findMany({ where: { minimum: { gt: 0 }, available: { lte: db.centralStock.fields.minimum }, gift: { status: 'ACTIVE' } }, orderBy: [{ available: 'asc' }, { giftId: 'asc' }], take: 50, select: { available: true, gift: { select: { name: true } } } });
      if (gifts.length) items.push({ kind: 'IN_HOUSE_LOW', name: 'In-house stock is low', text: `${cut(gifts.map(g => `${g.gift.name} (${g.available})`).join(', '))}.`, href: '/admin/reports/stock-in-house?choice=LOW' });
      const due = await db.$queryRaw<Record<string, unknown>[]>`
        SELECT c.id, c.name, SUM(i.available) AS available, SUM(i.reserved) AS reserved FROM campaigns c JOIN dealer_gift_inventory i ON i.campaign_id = c.id
        WHERE c.status IN ('COMPLETED', 'ARCHIVED') AND c.stock_closed_at IS NULL GROUP BY c.id, c.name, c.ends_at HAVING SUM(i.allocated + i.received) > 0 ORDER BY c.ends_at, c.id LIMIT 20`;
      for (const r of due) items.push({ kind: 'NOT_RETURNED', name: String(r.name), text: n(r.available) ? `The campaign has ended and ${n(r.available)} gifts have not come back.` : n(r.reserved) ? `The campaign has ended and ${n(r.reserved)} won gifts are still waiting.` : 'All gifts are accounted for. The stock can be closed.', href: `/admin/campaigns/${String(r.id)}#stock` });
      if (full) {
        const wrong = [...(await this.central.check()).wrong, ...(await this.inventory.differences()).map(w => `${w.gift} at ${w.dealer} (${w.campaign})`)];
        if (wrong.length) items.push({ kind: 'WRONG', name: 'Stock and history do not match', text: `${cut(wrong.join('; '))}. Please report this to IT.`, href: '/admin/reports/stock-ledger' });
      }
    }
    return { requests: all ? requests : 0, items };
  }
}
const cut = (text: string) => (text.length > 200 ? `${text.slice(0, 199)}…` : text);
