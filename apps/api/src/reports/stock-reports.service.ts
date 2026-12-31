import { Inject, Injectable } from '@nestjs/common';
import { RECIPIENT_TYPES, REPORTS, type ReportCell, type StockReportKind } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { normalizeMobile } from '@bigday/validation';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { literal } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import type { Found, Query } from './reports.service.js';
import { monthOf, utc } from './sql.js';

const { sql, empty } = Prisma;
type Sql = Prisma.Sql;
type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => (v == null ? null : String(v));
/** Prices are shown with two decimals, as text would not add up in Excel. */
const money = (v: unknown) => Math.round(n(v) * 100) / 100;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : null);
/** A day without a time, such as 2026-12-30. */
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : null);
const LEDGER = REPORTS['stock-ledger'].choice.options;

/** The reports for the people who buy gifts. They see all dealers, and prices. */
@Injectable()
export class StockReportsService {
  constructor(private readonly database: DatabaseService, private readonly crypto: CryptoService, @Inject(CONFIG) private readonly config: AppConfig) {}

  find(kind: StockReportKind, q: Query): Promise<Found> {
    switch (kind) {
      case 'stock-in-house': return this.inHouse(q);
      case 'stock-ledger': return this.ledger(q);
      case 'stock-allocations': return this.allocations(q);
      case 'stock-given': return this.given(q);
      case 'stock-returns': return this.returns(q);
      case 'stock-purchases': return this.purchases(q);
      case 'stock-suppliers': return this.suppliers(q);
      case 'stock-months': return this.months(q);
      case 'stock-reconciliation': return this.reconciliation(q);
      case 'stock-use': return this.use(q);
    }
  }

  /** One page of rows and the number of all. */
  private async run(select: Sql, from: Sql, order: Sql, q: Query, cells: (row: Row) => ReportCell[]): Promise<Found> {
    const db = this.database.client;
    const rows = await db.$queryRaw<Row[]>`SELECT ${select} ${from} ORDER BY ${order} LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;
    const [count] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM (SELECT 1 ${from}) t`;
    return { total: n(count!.n), rows: rows.map(cells) };
  }
  private like(q: Query, ...columns: string[]): Sql {
    if (!q.search) return sql`TRUE`;
    const text = `%${literal(q.search)}%`;
    return sql`(${Prisma.join(columns.map(c => sql`${Prisma.raw(c)} LIKE ${text}`), ' OR ')})`;
  }
  private place(q: Query, table: string): Sql {
    const t = Prisma.raw(table);
    return sql`${q.campaignId ? sql`${t}.campaign_id = ${q.campaignId}` : sql`TRUE`} AND ${q.dealerId ? sql`${t}.dealer_id = ${q.dealerId}` : sql`TRUE`}`;
  }
  private created(q: Query, column: string): Sql {
    const c = Prisma.raw(column);
    return sql`${c} < ${utc(q.created.lt)} ${q.created.gte ? sql`AND ${c} >= ${utc(q.created.gte)}` : empty}`;
  }
  /** For columns that hold a day. */
  private days(q: Query, column: string): Sql {
    const c = Prisma.raw(column);
    return sql`${q.from ? sql`${c} >= ${q.from}` : sql`TRUE`} AND ${q.to ? sql`${c} <= ${q.to}` : sql`TRUE`}`;
  }

  private inHouse(q: Query) {
    const available = sql`COALESCE(c.available, 0)`, low = sql`COALESCE(c.minimum, 0)`;
    const level = q.choice === 'OUT' ? sql`${available} = 0` : q.choice === 'LOW' ? sql`${available} <= ${low}` : q.choice === 'OK' ? sql`${available} > ${low}` : sql`TRUE`;
    return this.run(sql`g.name, g.code, g.category, c.unit, ${available} AS available, COALESCE(c.damaged, 0) AS damaged, ${low} AS minimum, c.unit_cost AS cost, ${available} * c.unit_cost AS value, s.name AS supplier`,
      sql`FROM gift_master g LEFT JOIN central_stock c ON c.gift_id = g.id LEFT JOIN gift_suppliers s ON s.id = c.supplier_id WHERE ${this.like(q, 'g.name', 'g.code', 'g.category')} AND ${level}`,
      sql`g.name, g.id`, q, r => [s(r.name), s(r.code), s(r.category), s(r.unit) ?? 'Nos', n(r.available), n(r.damaged), n(r.minimum), n(r.available) === 0 ? 'Out of stock' : n(r.available) <= n(r.minimum) ? 'Low' : 'Enough', r.cost == null ? null : money(r.cost), r.value == null ? null : money(r.value), s(r.supplier)]);
  }

  /**
   * In-house stock and campaigns in one list, each movement once: what goes from one to the other is taken from the in-house history.
   * Winning and releasing are left out, because the gift does not leave the dealer.
   */
  private ledger(q: Query) {
    const wanted = q.choice ? sql`x.kind = ${q.choice}` : sql`TRUE`;
    const inHouse = q.dealerId || q.campaignId ? sql`EXISTS (SELECT 1 FROM stock_allocations a WHERE a.reference = t.reference AND ${this.place(q, 'a')} UNION ALL SELECT 1 FROM stock_returns r WHERE r.reference = t.reference AND ${this.place(q, 'r')})` : sql`TRUE`;
    const all = sql`FROM (
        SELECT t.id, t.created_at AS at, t.gift_id, t.reference, t.campaign_name AS campaign, CASE t.type WHEN 'RECEIVE' THEN 'BOUGHT' WHEN 'RECEIVE_REVERSAL' THEN 'BOUGHT' WHEN 'ALLOCATE' THEN 'ALLOCATED' WHEN 'RETURN' THEN 'RETURNED' WHEN 'OPENING' THEN 'OPENING' WHEN 'ADJUST' THEN 'CORRECTED' ELSE 'LOST' END AS kind,
          t.available_change AS changed, t.damaged_change AS damaged, t.available_after AS in_house, NULL AS at_dealer, t.actor_user_id, t.reason
        FROM central_stock_transactions t WHERE ${this.created(q, 't.created_at')} AND ${inHouse}
        UNION ALL
        SELECT t.id, t.created_at, i.gift_id, COALESCE(d.reference, r.reference, m.reference, p.reference, '') COLLATE utf8mb4_unicode_ci, c.name, CASE t.type WHEN 'GIVE' THEN 'GIVEN' WHEN 'ISSUE' THEN 'GIVEN' WHEN 'ADJUST' THEN 'CORRECTED' WHEN 'MISSING' THEN 'LOST' ELSE 'MOVED' END,
          CASE WHEN t.type IN ('ADJUST', 'TRANSFER_IN') THEN t.quantity ELSE -t.quantity END, 0, NULL, t.available_after, t.actor_user_id, t.reason
        FROM inventory_transactions t JOIN dealer_gift_inventory i ON i.id = t.inventory_id JOIN campaigns c ON c.id = i.campaign_id LEFT JOIN gift_distributions d ON d.id = t.distribution_id LEFT JOIN stock_returns r ON r.id = t.return_id
          LEFT JOIN inventory_transfers m ON m.id = t.transfer_id LEFT JOIN spin_results w ON w.id = t.spin_result_id LEFT JOIN participations p ON p.id = w.participation_id
        WHERE t.type IN ('GIVE', 'ISSUE', 'ADJUST', 'MISSING', 'TRANSFER_IN', 'TRANSFER_OUT') AND ${this.created(q, 't.created_at')} AND ${this.place(q, 'i')}
      ) x JOIN gift_master g ON g.id = x.gift_id LEFT JOIN users u ON u.id = x.actor_user_id WHERE ${wanted} AND ${this.like(q, 'g.name', 'g.code', 'g.category', 'x.reference', 'x.campaign', 'u.name')}`;
    return this.run(sql`x.*, g.name AS gift, g.code, u.name AS actor`, all, sql`x.at DESC, x.id DESC`, q, r => [
      iso(r.at), s(r.gift), s(r.code), LEDGER[r.kind as keyof typeof LEDGER], s(r.reference) || null, s(r.campaign), n(r.changed) > 0 ? n(r.changed) : null, n(r.changed) < 0 ? -n(r.changed) : null, n(r.damaged) || null,
      r.in_house == null ? null : n(r.in_house), r.at_dealer == null ? null : n(r.at_dealer), s(r.actor), s(r.reason),
    ]);
  }

  private allocations(q: Query) {
    const kind = q.choice ? sql`a.kind = ${q.choice}` : sql`TRUE`;
    return this.run(sql`a.created_at AS at, a.reference, a.kind, c.name AS campaign, d.name AS dealer, g.name AS gift, g.code, i.quantity, u.name AS actor, a.reason`,
      sql`FROM stock_allocation_items i JOIN stock_allocations a ON a.id = i.allocation_id JOIN campaigns c ON c.id = a.campaign_id JOIN dealers d ON d.id = a.dealer_id JOIN gift_master g ON g.id = i.gift_id LEFT JOIN users u ON u.id = a.actor_user_id
        WHERE ${this.created(q, 'a.created_at')} AND ${this.place(q, 'a')} AND ${kind} AND ${this.like(q, 'g.name', 'g.code', 'g.category', 'a.reference')}`,
      sql`a.created_at DESC, a.id DESC, g.id`, q, r => [iso(r.at), s(r.reference), r.kind === 'FIRST' ? 'First' : 'Additional', s(r.campaign), s(r.dealer), s(r.gift), s(r.code), n(r.quantity), s(r.actor), s(r.reason)]);
  }

  /** Gifts given without a spin. Won gifts are in the customer report, which this role may not see. */
  private given(q: Query) {
    const mobile = normalizeMobile(q.search);
    const who = mobile ? sql`x.mobile_lookup_hash = ${this.crypto.lookupHash('mobile', mobile)}` : this.like(q, 'x.recipient_name', 'x.reference', 'x.recipient_reference', 'g.name', 'g.code', 'g.category');
    const state = q.choice ? (q.choice === 'UNDONE' ? sql`x.reversed_at IS NOT NULL` : sql`x.reversed_at IS NULL`) : sql`TRUE`;
    return this.run(sql`x.*, c.name AS campaign, d.name AS dealer, g.name AS gift, g.code, u.name AS actor`,
      sql`FROM gift_distributions x JOIN campaigns c ON c.id = x.campaign_id JOIN dealers d ON d.id = x.dealer_id JOIN gift_master g ON g.id = x.gift_id LEFT JOIN users u ON u.id = x.actor_user_id
        WHERE ${this.days(q, 'x.given_on')} AND ${this.place(q, 'x')} AND ${state} AND ${who}`,
      sql`x.given_on DESC, x.created_at DESC, x.id DESC`, q, r => [
        day(r.given_on), s(r.reference), s(r.recipient_name), RECIPIENT_TYPES[r.recipient_type as keyof typeof RECIPIENT_TYPES], s(r.recipient_reference), r.mobile_encrypted ? this.crypto.showMobile({ mobileEncrypted: String(r.mobile_encrypted), mobileLast4: String(r.mobile_last4) }) : null,
        s(r.campaign), s(r.dealer), s(r.gift), n(r.quantity), r.reversed_at ? 'Undone' : 'Given', s(r.actor), s(r.reverse_reason) ?? s(r.remarks),
      ]);
  }

  private returns(q: Query) {
    const loss = q.choice === 'LOSS' ? sql`(i.damaged > 0 OR i.missing > 0) AND r.reversed_at IS NULL` : sql`TRUE`;
    return this.run(sql`r.returned_on, r.reference, c.name AS campaign, d.name AS dealer, g.name AS gift, g.code, i.expected, i.returned, i.damaged, i.missing, r.returned_by, u.name AS actor, r.remarks, r.reversed_at`,
      sql`FROM stock_return_items i JOIN stock_returns r ON r.id = i.return_id JOIN campaigns c ON c.id = r.campaign_id JOIN dealers d ON d.id = r.dealer_id JOIN gift_master g ON g.id = i.gift_id LEFT JOIN users u ON u.id = r.actor_user_id
        WHERE ${this.days(q, 'r.returned_on')} AND ${this.place(q, 'r')} AND ${loss} AND ${this.like(q, 'g.name', 'g.code', 'g.category', 'r.reference')}`,
      sql`r.returned_on DESC, r.created_at DESC, r.id DESC, g.id`, q, r => [day(r.returned_on), s(r.reference), s(r.campaign), s(r.dealer), s(r.gift), s(r.code), n(r.expected), n(r.returned), n(r.damaged), n(r.missing), r.reversed_at ? 'Undone' : 'Saved', s(r.returned_by), s(r.actor), s(r.remarks)]);
  }

  private purchases(q: Query) {
    const status = q.choice ? sql`p.status = ${q.choice}` : sql`TRUE`;
    const { options } = REPORTS['stock-purchases'].choice;
    return this.run(sql`p.purchase_date, p.number, p.invoice_number, p.status, s.name AS supplier, g.name AS gift, g.code, g.category, i.quantity, i.unit_price, i.tax, i.total,
        (SELECT COALESCE(SUM(x.received - x.damaged), 0) FROM gift_receipt_items x JOIN gift_receipts r ON r.id = x.receipt_id WHERE x.purchase_item_id = i.id AND r.reversed_at IS NULL) AS accepted,
        (SELECT COALESCE(SUM(x.damaged), 0) FROM gift_receipt_items x JOIN gift_receipts r ON r.id = x.receipt_id WHERE x.purchase_item_id = i.id AND r.reversed_at IS NULL) AS damaged`,
      sql`FROM gift_purchase_items i JOIN gift_purchases p ON p.id = i.purchase_id JOIN gift_suppliers s ON s.id = p.supplier_id JOIN gift_master g ON g.id = i.gift_id
        WHERE ${this.days(q, 'p.purchase_date')} AND ${status} AND ${this.like(q, 'g.name', 'g.code', 'g.category', 's.name', 'p.number', 'p.invoice_number')}`,
      sql`p.purchase_date DESC, p.id DESC, g.id`, q, r => [day(r.purchase_date), s(r.number), s(r.supplier), s(r.invoice_number), s(r.gift), s(r.code), s(r.category), n(r.quantity), n(r.accepted), n(r.damaged), money(r.unit_price), money(r.tax), money(r.total), options[r.status as keyof typeof options]]);
  }

  /** Cancelled purchases are not counted. */
  private suppliers(q: Query) {
    return this.run(sql`s.name, s.status, COUNT(p.id) AS purchases, COALESCE(SUM(p.total), 0) AS spent, MAX(p.purchase_date) AS latest,
        COALESCE(SUM((SELECT SUM(i.quantity) FROM gift_purchase_items i WHERE i.purchase_id = p.id)), 0) AS ordered,
        COALESCE(SUM((SELECT SUM(x.received - x.damaged) FROM gift_receipt_items x JOIN gift_receipts r ON r.id = x.receipt_id WHERE r.purchase_id = p.id AND r.reversed_at IS NULL)), 0) AS accepted,
        COALESCE(SUM((SELECT SUM(x.damaged) FROM gift_receipt_items x JOIN gift_receipts r ON r.id = x.receipt_id WHERE r.purchase_id = p.id AND r.reversed_at IS NULL)), 0) AS damaged`,
      sql`FROM gift_suppliers s LEFT JOIN gift_purchases p ON p.supplier_id = s.id AND p.status <> 'CANCELLED' AND ${this.days(q, 'p.purchase_date')} WHERE ${this.like(q, 's.name')} GROUP BY s.id, s.name, s.status`,
      sql`COALESCE(SUM(p.total), 0) DESC, s.name, s.id`, q, r => [s(r.name), r.status === 'ACTIVE' ? 'Active' : 'Inactive', n(r.purchases), n(r.ordered), n(r.accepted), n(r.damaged), money(r.spent), day(r.latest)]);
  }

  /** In-house stock of each gift month by month. Months in which nothing moved are left out. */
  private async months(q: Query): Promise<Found> {
    const zone = this.config.BUSINESS_TIMEZONE;
    const rows = await this.database.client.$queryRaw<Row[]>`
      SELECT ${monthOf('t.created_at', zone)} AS month, g.id, g.name, g.code, SUM(t.available_change) AS net, SUM(IF(t.type IN ('OPENING', 'RECEIVE', 'RECEIVE_REVERSAL'), t.available_change, 0)) AS bought,
        -SUM(IF(t.type = 'ALLOCATE', t.available_change, 0)) AS given, SUM(IF(t.type = 'RETURN', t.available_change, 0)) AS returned, SUM(IF(t.type IN ('ADJUST', 'DAMAGE', 'WRITE_OFF', 'DISPOSE'), t.available_change, 0)) AS other
      FROM central_stock_transactions t JOIN gift_master g ON g.id = t.gift_id WHERE ${this.like(q, 'g.name', 'g.code', 'g.category')} GROUP BY 1, g.id, g.name, g.code ORDER BY 1, g.name, g.id`;
    const balance = new Map<string, number>();
    const first = q.from?.slice(0, 7) ?? '', last = q.to?.slice(0, 7) ?? '9999';
    const lines = rows.map((r): { month: string; cells: ReportCell[] } => {
      const month = String(r.month), id = String(r.id), before = balance.get(id) ?? 0, after = before + n(r.net);
      balance.set(id, after);
      return { month, cells: [month, s(r.name), s(r.code), before, n(r.bought), n(r.given), n(r.returned), n(r.other), after] };
    }).filter(l => l.month >= first && l.month <= last);
    // The latest month first, and within it by name, as sorted above.
    lines.sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
    return { total: lines.length, rows: lines.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map(l => l.cells) };
  }

  private reconciliation(q: Query) {
    const left = sql`(i.available + i.reserved)`;
    const state = q.choice === 'OPEN' ? sql`c.stock_closed_at IS NULL` : q.choice === 'DUE' ? sql`c.stock_closed_at IS NULL AND c.status IN ('COMPLETED', 'ARCHIVED')` : q.choice === 'CLOSED' ? sql`c.stock_closed_at IS NOT NULL` : sql`TRUE`;
    return this.run(sql`c.name AS campaign, c.status, c.stock_closed_at, d.name AS dealer, g.name AS gift, g.code, i.allocated, i.received, i.transfer_in - i.transfer_out AS moved, i.adjusted, i.issued, i.distributed, i.returned, i.damaged, i.missing, ${left} AS remaining`,
      sql`FROM dealer_gift_inventory i JOIN campaigns c ON c.id = i.campaign_id JOIN dealers d ON d.id = i.dealer_id JOIN gift_master g ON g.id = i.gift_id WHERE ${this.place(q, 'i')} AND ${state} AND ${this.like(q, 'g.name', 'g.code', 'g.category')}`,
      sql`c.starts_at DESC, c.id, d.name, d.id, g.name, g.id`, q, r => [s(r.campaign), s(r.dealer), s(r.gift), s(r.code), n(r.allocated), n(r.received), n(r.moved), n(r.adjusted), n(r.issued), n(r.distributed), n(r.returned), n(r.damaged), n(r.missing), n(r.remaining),
        r.stock_closed_at ? 'Closed' : r.status === 'COMPLETED' || r.status === 'ARCHIVED' ? (n(r.remaining) ? 'Not returned yet' : 'Ready to close') : 'Running']);
  }

  /** How much of what was bought reached people. */
  private use(q: Query) {
    return this.run(sql`g.name, g.code, g.category, COALESCE(b.bought, 0) AS bought, COALESCE(b.available, 0) AS in_house, COALESCE(i.got, 0) AS got, COALESCE(i.given, 0) AS given, COALESCE(i.remaining, 0) AS remaining, COALESCE(i.lost, 0) + COALESCE(b.lost, 0) AS lost`,
      sql`FROM gift_master g
        LEFT JOIN (SELECT gift_id, SUM(IF(type IN ('OPENING', 'RECEIVE', 'RECEIVE_REVERSAL'), available_change, 0)) AS bought, SUM(available_change) AS available, -SUM(IF(type IN ('DAMAGE', 'WRITE_OFF'), available_change, 0)) AS lost FROM central_stock_transactions GROUP BY gift_id) b ON b.gift_id = g.id
        LEFT JOIN (SELECT gift_id, SUM(allocated + received) AS got, SUM(issued + distributed) AS given, SUM(available + reserved) AS remaining, SUM(damaged + missing) AS lost FROM dealer_gift_inventory GROUP BY gift_id) i ON i.gift_id = g.id
        WHERE ${this.like(q, 'g.name', 'g.code', 'g.category')} AND (b.gift_id IS NOT NULL OR i.gift_id IS NOT NULL)`,
      sql`COALESCE(i.given, 0) DESC, g.name, g.id`, q, r => [s(r.name), s(r.code), s(r.category), n(r.bought), n(r.in_house), n(r.got), n(r.given), n(r.remaining), n(r.lost), n(r.got) ? Math.round((n(r.given) / n(r.got)) * 100) : 0]);
  }
}
