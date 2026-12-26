import { Prisma } from '@bigday/database';
/** Dates are stored in UTC. As text they cannot be shifted by the time zone of the database connection. */
export const utc = (at) => at.toISOString().slice(0, 23).replace('T', ' ');
/** The same dealer and campaign limits as a Prisma filter, for hand-written queries. No dealers means no rows. */
export function sqlScope({ dealerId, campaignId }, table) {
    const t = Prisma.raw(table);
    const ids = dealerId === undefined ? null : typeof dealerId === 'string' ? [dealerId] : dealerId.in;
    const dealers = !ids ? Prisma.sql `TRUE` : ids.length ? Prisma.sql `${t}.dealer_id IN (${Prisma.join(ids)})` : Prisma.sql `FALSE`;
    return Prisma.sql `${dealers} AND ${campaignId ? Prisma.sql `${t}.campaign_id = ${campaignId}` : Prisma.sql `TRUE`}`;
}
//# sourceMappingURL=sql.js.map