import { Inject, Injectable } from '@nestjs/common';
import { REPORTS, reportInfo, ROLES, type ReportCell, type ReportColumn, type ReportFile, type ReportKind, type ReportPage, type RegistrationField, type RoleCode, type SyncStatus } from '@bigday/shared-types';
import { Prisma } from '@bigday/database';
import { normalizeMobile, type reportExportSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { dealerFilter, requireDealer, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { dayOf, startOfDay } from '../common/days.js';
import { literal, slice } from '../common/list.js';
import { DatabaseService } from '../database/database.module.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { StockService } from '../inventory/stock.service.js';
import { SalesforceService } from '../salesforce/salesforce.service.js';
import { StockReportsService } from './stock-reports.service.js';
import { toCsv } from './csv.js';
import { sqlScope, utc } from './sql.js';

type Input = z.output<typeof reportExportSchema>;
export interface Query { page: number; pageSize: number; search: string; choice: string | undefined; campaignId?: string | undefined; dealerId?: string | undefined; created: { gte?: Date; lt: Date }; from?: string | undefined; to?: string | undefined; questions?: Question[] }
/** An extra question of the chosen campaign, which gets a column of its own. */
type Question = { key: string; label: string };
export interface Found { rows: ReportCell[][]; total: number; customers?: string[] }
const text = (label: string): ReportColumn => ({ label, type: 'text' });
const num = (label: string): ReportColumn => ({ label, type: 'number' });
const date = (label: string): ReportColumn => ({ label, type: 'date' });
const day = (label: string): ReportColumn => ({ label, type: 'day' });
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
/** Customer type and city have columns of their own. */
const questionsOf = (config: Prisma.JsonValue): Question[] => ((config ?? []) as unknown as RegistrationField[]).filter(f => f.key !== 'customerType' && f.key !== 'city').map(({ key, label }) => ({ key, label }));
/** One cell per question of the chosen campaign, or all in one cell. */
const answersOf = (answers: Record<string, string>, asked: Question[], columns?: Question[]): ReportCell[] => (columns
  ? columns.map(c => answers[c.key] ?? null)
  : [Object.entries(answers).map(([key, answer]) => `${asked.find(a => a.key === key)?.label ?? key}: ${answer}`).join('; ') || null]);

/** Keeps memory and file size within what shared hosting allows. */
export const MAX_EXPORT = 20_000;
const BATCH = 1000;

@Injectable()
export class ReportsService {
  constructor(
    private readonly database: DatabaseService, private readonly stock: StockService, private readonly inventory: InventoryService, private readonly salesforce: SalesforceService,
    private readonly audit: AuditService, private readonly crypto: CryptoService, private readonly stockReports: StockReportsService, @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async page(kind: string, input: Input & { page: number; pageSize: number }, admin: AdminAccess): Promise<ReportPage> {
    const { report, query } = await this.prepare(kind, input, admin);
    const { page, pageSize } = input;
    await this.stock.expireDue();
    const { rows, total, customers } = await this.find(report, admin, { ...query, page, pageSize });
    return { columns: this.columns(report, query), items: rows, total, page, pageSize, ...(customers && admin.permissions.has('data.delete') && { customers }) };
  }

  async export(kind: string, input: Input, admin: AdminAccess, req: Request): Promise<ReportFile> {
    const { report, query } = await this.prepare(kind, input, admin);
    await this.stock.expireDue();
    const columns = this.columns(report, query);
    const mobiles = !!reportInfo(report).mobiles;
    const rows: ReportCell[][] = [];
    for (let page = 1; ; page++) {
      const found = await this.find(report, admin, { ...query, page, pageSize: BATCH });
      if (found.total > MAX_EXPORT) throw new AppError('VALIDATION_FAILED', 422, `This is ${found.total.toLocaleString('en-IN')} lines. A file can hold ${MAX_EXPORT.toLocaleString('en-IN')}. Choose a shorter period or one campaign.`);
      rows.push(...found.rows);
      if (found.rows.length < BATCH) break;
    }
    // The search text is left out, because it can be a customer's name.
    const { search, ...filters } = input;
    await this.audit.record(this.database.client, req, { action: 'report.export', entityType: 'report', entityId: report, ...(input.dealerId && { dealerId: input.dealerId }), actorUserId: admin.userId, after: { rows: rows.length, searched: !!search, ...(mobiles && { fullMobiles: true }), ...filters } as Prisma.InputJsonObject });
    return { fileName: `big-day-${report}-${dayOf(new Date(), this.config.BUSINESS_TIMEZONE)}.csv`, rows: rows.length, content: toCsv(columns, rows, this.config.BUSINESS_TIMEZONE) };
  }

  /** Checks that this person may see this report with these filters. */
  private async prepare(kind: string, input: Input, admin: AdminAccess): Promise<{ report: ReportKind; query: Omit<Query, 'page' | 'pageSize'> }> {
    if (!Object.hasOwn(REPORTS, kind)) throw new AppError('NOT_FOUND', 404, 'Not found.');
    const report = kind as ReportKind;
    const info = reportInfo(report);
    if (!admin.permissions.has(info.permission)) throw new AppError('FORBIDDEN', 403, 'You do not have access to this.');
    if (input.dealerId) requireDealer(admin, input.dealerId, info.permission === 'central.view' ? 'central.view' : undefined);
    const { from, to, search, campaignId, dealerId } = input;
    if (from && to && from > to) throw new AppError('VALIDATION_FAILED', 422, 'The first date must not be after the last date.');
    const options = Object.keys(info.choice?.options ?? {});
    const choice = input.choice || (info.choice && !info.choice.all ? options[0] : undefined);
    if (choice && !options.includes(choice)) throw new AppError('VALIDATION_FAILED', 422, 'Please choose from the list.');
    const zone = this.config.BUSINESS_TIMEZONE;
    const questions = report === 'customers' && campaignId ? await this.questions(admin, campaignId) : undefined;
    // Without a last date it ends now, so that new customers do not shift the pages of a download.
    return { report, query: { search, choice, campaignId, dealerId, from, to, ...(questions && { questions }), created: { ...(from && { gte: startOfDay(from, zone) }), lt: to ? startOfDay(to, zone, 1) : new Date() } } };
  }

  private find(kind: ReportKind, admin: AdminAccess, q: Query): Promise<Found> {
    switch (kind) {
      case 'performance': return this.performance(admin, q);
      case 'customers': return this.customers(admin, q);
      case 'gifts': return this.gifts(admin, q);
      case 'salesforce': return this.leads(admin, q);
      case 'users': return this.users(q);
      case 'audit': return this.log(q);
      default: return this.stockReports.find(kind, q);
    }
  }

  private columns(kind: ReportKind, { choice, questions }: Pick<Query, 'choice' | 'questions'>): ReportColumn[] {
    switch (kind) {
      case 'performance': return [...(choice === 'dealer' ? [] : [text('Campaign'), text('Campaign code')]), ...(choice === 'campaign' ? [] : [text('Dealer'), text('Dealer code')]), num('Customers'), num('Spins'), num('Waiting'), num('Given'), num('Cancelled'), num('Not collected in time')];
      case 'customers': return [text('Customer'), text('Mobile'), text('Reference'), text('Campaign'), text('Dealer'), date('Registered'), text('Customer type'), text('City'), text('Gift'), text('Gift status'), date('Won'), date('Closed'), text('Closed by'), text('Remarks'), ...(questions ?? [{ label: 'Other answers' }]).map(q => text(q.label))];
      case 'gifts': return [text('Gift'), text('Gift code'), text('Campaign'), text('Dealer'), num('Total'), num('Available'), num('Reserved'), num('Won and given'), num('Given without a spin'), num('Returned, damaged or missing'), num('Used %')];
      case 'salesforce': return [text('Customer'), text('Mobile'), text('Reference'), text('Campaign'), text('Dealer'), date('Registered'), text('Status'), num('Tries'), text('Salesforce Lead ID'), date('Sent'), text('Error')];
      case 'users': return [text('User'), text('Status'), text('Roles'), date('Last sign-in'), num('Sign-ins'), num('Changes')];
      case 'audit': return [date('When'), text('User'), text('Action'), text('Record'), text('Dealer'), text('Details')];
      case 'stock-in-house': return [text('Gift'), text('Gift code'), text('Category'), text('Unit'), num('Available'), num('Damaged'), num('Warn at'), text('Stock'), num('Price each'), num('Value'), text('Supplier')];
      case 'stock-ledger': return [date('When'), text('Gift'), text('Gift code'), text('Movement'), text('Reference'), text('Campaign'), num('In'), num('Out'), num('Damaged'), num('In house after'), num('At the dealer after'), text('By'), text('Reason')];
      case 'stock-allocations': return [date('When'), text('Reference'), text('Kind'), text('Campaign'), text('Dealer'), text('Gift'), text('Gift code'), num('Quantity'), text('Given by'), text('Note')];
      case 'stock-given': return [day('Given on'), text('Reference'), text('Person'), text('Type'), text('Their reference'), text('Mobile'), text('Campaign'), text('Dealer'), text('Gift'), num('Quantity'), text('Status'), text('Entered by'), text('Remarks')];
      case 'stock-returns': return [day('Returned on'), text('Reference'), text('Campaign'), text('Dealer'), text('Gift'), text('Gift code'), num('Expected'), num('Good'), num('Damaged'), num('Missing'), text('Status'), text('Brought by'), text('Entered by'), text('Remarks')];
      case 'stock-purchases': return [day('Purchased on'), text('Purchase'), text('Supplier'), text('Invoice'), text('Gift'), text('Gift code'), text('Category'), num('Ordered'), num('Good'), num('Damaged'), num('Price each'), num('Tax'), num('Total'), text('Status')];
      case 'stock-suppliers': return [text('Supplier'), text('Status'), num('Purchases'), num('Gifts ordered'), num('Good'), num('Damaged'), num('Spent'), day('Latest purchase')];
      case 'stock-months': return [text('Month'), text('Gift'), text('Gift code'), num('At the start'), num('Bought or opening'), num('To campaigns'), num('Returned'), num('Counts and losses'), num('At the end')];
      case 'stock-reconciliation': return [text('Campaign'), text('Dealer'), text('Gift'), text('Gift code'), num('First gifts'), num('Additional'), num('Moved between dealers'), num('Counts'), num('Won and given'), num('Given without a spin'), num('Returned'), num('Damaged'), num('Missing'), num('Remaining'), text('State')];
      case 'stock-use': return [text('Gift'), text('Gift code'), text('Category'), num('Bought or opening'), num('In house'), num('To campaigns'), num('Given to people'), num('At campaigns'), num('Damaged or missing'), num('Used %')];
    }
  }

  private scope(admin: AdminAccess, q: Query): { dealerId?: string | { in: string[] }; campaignId?: string } {
    const dealerId = q.dealerId ?? dealerFilter(admin);
    return { ...(dealerId && { dealerId }), ...(q.campaignId && { campaignId: q.campaignId }) };
  }

  /** Dealers and campaigns without any customers are listed too. */
  private async performance(admin: AdminAccess, q: Query): Promise<Found> {
    const db = this.database.client;
    const like = `%${literal(q.search)}%`;
    const from = Prisma.sql`FROM campaign_dealers cd JOIN campaigns c ON c.id = cd.campaign_id JOIN dealers d ON d.id = cd.dealer_id
      LEFT JOIN participations p ON p.campaign_id = cd.campaign_id AND p.dealer_id = cd.dealer_id AND p.created_at < ${utc(q.created.lt)} ${q.created.gte ? Prisma.sql`AND p.created_at >= ${utc(q.created.gte)}` : Prisma.empty}
      LEFT JOIN spin_results s ON s.participation_id = p.id LEFT JOIN gift_issuances g ON g.spin_result_id = s.id
      WHERE ${sqlScope(this.scope(admin, q), 'cd')} AND (c.name LIKE ${like} OR c.code LIKE ${like} OR d.name LIKE ${like} OR d.code LIKE ${like})`;
    const by = q.choice === 'campaign' ? Prisma.sql`c.id` : q.choice === 'dealer' ? Prisma.sql`d.id` : Prisma.sql`c.id, d.id`;
    const { skip, take } = slice(q);
    const rows = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT MIN(c.name) AS campaign, MIN(c.code) AS campaignCode, MIN(d.name) AS dealer, MIN(d.code) AS dealerCode, COUNT(p.id) AS customers, COUNT(s.id) AS spins,
        COALESCE(SUM(g.status = 'RESERVED'), 0) AS waiting, COALESCE(SUM(g.status = 'ISSUED'), 0) AS given, COALESCE(SUM(g.status = 'CANCELLED'), 0) AS cancelled, COALESCE(SUM(g.status = 'EXPIRED'), 0) AS expired
      ${from} GROUP BY ${by} ORDER BY customers DESC, campaign, dealer, ${by} LIMIT ${take} OFFSET ${skip}`;
    const [count] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT ${by}) AS n ${from}`;
    return {
      total: Number(count!.n),
      rows: rows.map(r => [...(q.choice === 'dealer' ? [] : [r.campaign as string, r.campaignCode as string]), ...(q.choice === 'campaign' ? [] : [r.dealer as string, r.dealerCode as string]), ...['customers', 'spins', 'waiting', 'given', 'cancelled', 'expired'].map(k => Number(r[k]))]),
    };
  }

  /** The campaign's extra questions, then those that were answered but have been taken out since. None of a campaign that this person may not see. */
  private async questions(admin: AdminAccess, campaignId: string): Promise<Question[]> {
    const db = this.database.client, scope = this.scope(admin, { campaignId } as Query);
    const campaign = await db.campaign.findFirst({ where: { id: campaignId, ...(scope.dealerId && { dealers: { some: { dealerId: scope.dealerId } } }) }, select: { registrationConfig: true } });
    if (!campaign) return [];
    const asked = questionsOf(campaign.registrationConfig);
    const rows = await db.$queryRaw<{ k: unknown }[]>`SELECT DISTINCT JSON_KEYS(l.extra_fields) AS k FROM customer_leads l JOIN participations p ON p.id = l.participation_id WHERE ${sqlScope(scope, 'p')}`;
    const answered = new Set(rows.flatMap(({ k }) => (typeof k === 'string' ? JSON.parse(k) : k ?? []) as string[]));
    return [...asked, ...[...answered].filter(key => !asked.some(q => q.key === key)).sort().map(key => ({ key, label: key }))];
  }

  private async customers(admin: AdminAccess, q: Query): Promise<Found> {
    const { participation } = this.database.client;
    const mobile = normalizeMobile(q.search);
    const where: Prisma.ParticipationWhereInput = {
      ...this.scope(admin, q), createdAt: q.created, ...(mobile ? { customer: { mobileLookupHash: this.crypto.lookupHash('mobile', mobile) } } : q.search && { OR: [{ reference: { contains: literal(q.search) } }, { lead: { customerName: { contains: literal(q.search) } } }] }),
      ...(q.choice === 'NONE' ? { spinResult: { is: null } } : q.choice && { spinResult: { is: { issuance: { is: { status: q.choice as 'RESERVED' } } } } }),
    };
    const rows = await participation.findMany({
      where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        lead: { select: { customerName: true, customerType: true, city: true, extraFields: true } }, customer: { select: { name: true, mobileEncrypted: true, mobileLast4: true } }, spinResult: { include: { issuance: { include: { closedBy: { select: { name: true } } } } } },
        campaignDealer: { select: { campaign: { select: { name: true, registrationConfig: true } }, dealer: { select: { name: true } } } },
      },
    });
    const { options } = REPORTS.customers.choice;
    return {
      total: await participation.count({ where }), customers: rows.map(r => r.customerId),
      rows: rows.map(({ lead, customer, spinResult: s, campaignDealer: { campaign, dealer }, ...p }) => [
        lead?.customerName ?? customer.name, this.crypto.showMobile(customer), p.reference, campaign.name, dealer.name, iso(p.createdAt), lead?.customerType ?? null, lead?.city ?? null,
        s?.giftName ?? null, options[s?.issuance?.status ?? 'NONE'], iso(s?.createdAt), iso(s?.issuance?.closedAt), s?.issuance?.closedBy?.name ?? null, s?.issuance?.remarks ?? null,
        ...answersOf((lead?.extraFields ?? {}) as Record<string, string>, questionsOf(campaign.registrationConfig), q.questions),
      ]),
    };
  }

  private async gifts(admin: AdminAccess, { choice, created: _, ...q }: Query): Promise<Found> {
    const { items, total } = await this.inventory.list(admin, { ...q, stock: choice as 'IN' | 'OUT' | undefined });
    return { total, rows: items.map(r => [r.gift.name, r.gift.code, r.campaign.name, r.dealer.name, r.total, r.available, r.reserved, r.issued, r.distributed, r.returned + r.damaged + r.missing, r.total ? Math.round(((r.reserved + r.issued + r.distributed) / r.total) * 100) : 0]) };
  }

  private async leads(admin: AdminAccess, { choice, ...q }: Query): Promise<Found> {
    const { items, total } = await this.salesforce.leads(admin, { ...q, status: choice as SyncStatus | 'WAITING' | undefined });
    const { options } = REPORTS.salesforce.choice;
    return { total, rows: items.map(l => [l.customer, l.mobile, l.reference, l.campaign, l.dealer, l.registeredAt, options[l.status === 'SUCCESS' || l.status === 'FAILED' ? l.status : 'WAITING'], l.attempts, l.salesforceLeadId, l.syncedAt, l.status === 'SUCCESS' ? null : l.error]) };
  }

  private async users(q: Query): Promise<Found> {
    const db = this.database.client;
    const where: Prisma.UserWhereInput = q.search ? { name: { contains: literal(q.search) } } : {};
    const users = await db.user.findMany({ where, ...slice(q), orderBy: [{ name: 'asc' }, { id: 'asc' }], include: { roles: { select: { role: { select: { code: true } } } } } });
    const actions = await db.auditLog.groupBy({ by: ['actorUserId', 'action'], _count: true, where: { actorUserId: { in: users.map(u => u.id) }, createdAt: q.created } });
    const sum = (id: string, wanted: (action: string) => boolean) => actions.filter(a => a.actorUserId === id && wanted(a.action)).reduce((n, a) => n + a._count, 0);
    return {
      total: await db.user.count({ where }),
      rows: users.map(u => [u.name, u.status === 'ACTIVE' ? 'Active' : 'Inactive', u.roles.map(r => ROLES[r.role.code as RoleCode]).join(', '), iso(u.lastLoginAt), sum(u.id, a => a === 'auth.sign_in'), sum(u.id, a => !a.startsWith('auth.') && !a.startsWith('report.'))]),
    };
  }

  private async log(q: Query): Promise<Found> {
    const { auditLog } = this.database.client;
    const where: Prisma.AuditLogWhereInput = { createdAt: q.created, ...(q.choice && { action: { startsWith: `${q.choice}.` } }), ...(q.search && { OR: [{ actor: { name: { contains: literal(q.search) } } }, { actorName: { contains: literal(q.search) } }, { entityId: q.search }] }) };
    const rows = await auditLog.findMany({ where, ...slice(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: { name: true } }, dealer: { select: { name: true } } } });
    return { total: await auditLog.count({ where }), rows: rows.map(r => [iso(r.createdAt), r.actor?.name ?? r.actorName ?? 'System', r.action, r.entityId ? `${r.entityType} ${r.entityId}` : r.entityType, r.dealer?.name ?? r.dealerName ?? null, changes(r.before, r.after)]) };
  }
}

const show = (value: unknown) => { const s = value === undefined || value === null ? 'none' : typeof value === 'string' ? value : JSON.stringify(value); return s.length > 120 ? `${s.slice(0, 119)}…` : s; };
/** "status: ACTIVE → PAUSED". Values that stayed the same are left out. */
export function changes(before: unknown, after: unknown): string {
  const object = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const a = object(before), b = object(after);
  const parts = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => (k in a && k in b ? `${k}: ${show(a[k])} → ${show(b[k])}` : k in a ? `${k} was ${show(a[k])}` : `${k}: ${show(b[k])}`));
  const all = parts.join('; ');
  return all.length > 900 ? `${all.slice(0, 899)}…` : all;
}
