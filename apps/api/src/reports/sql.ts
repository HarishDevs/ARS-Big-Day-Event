import { Prisma } from '@bigday/database';

/** The month a stored moment falls in, such as 2026-12. The server may not know time zones by name, so the difference is passed in minutes; India has no summer time. */
export function monthOf(column: string, timeZone: string): Prisma.Sql {
  const now = new Date(), minutes = Math.round((Date.parse(`${now.toLocaleString('sv-SE', { timeZone })}Z`.replace(' ', 'T')) - now.getTime()) / 60_000);
  return Prisma.raw(`DATE_FORMAT(DATE_ADD(${column}, INTERVAL ${minutes} MINUTE), '%Y-%m')`);
}
/** Dates are stored in UTC. As text they cannot be shifted by the time zone of the database connection. */
export const utc = (at: Date) => at.toISOString().slice(0, 23).replace('T', ' ');
/** The same dealer and campaign limits as a Prisma filter, for hand-written queries. No dealers means no rows. */
export function sqlScope({ dealerId, campaignId }: { dealerId?: string | { in: string[] }; campaignId?: string }, table: 'p' | 'cd'): Prisma.Sql {
  const t = Prisma.raw(table);
  const ids = dealerId === undefined ? null : typeof dealerId === 'string' ? [dealerId] : dealerId.in;
  const dealers = !ids ? Prisma.sql`TRUE` : ids.length ? Prisma.sql`${t}.dealer_id IN (${Prisma.join(ids)})` : Prisma.sql`FALSE`;
  return Prisma.sql`${dealers} AND ${campaignId ? Prisma.sql`${t}.campaign_id = ${campaignId}` : Prisma.sql`TRUE`}`;
}
