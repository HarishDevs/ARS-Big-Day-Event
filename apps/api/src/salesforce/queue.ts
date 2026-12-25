import type { Prisma } from '@bigday/database';

/** Call in the transaction that changes an entry. A lead that is being sent at this moment is sent once more afterwards. */
export async function sendAgain(tx: Prisma.TransactionClient, participationId: string): Promise<void> {
  const lead = { participationId };
  // The first statement locks the row, so its status cannot change before the second.
  await tx.salesforceSyncOutbox.updateMany({ where: { lead }, data: { resend: true } });
  await tx.salesforceSyncOutbox.updateMany({ where: { lead, status: { in: ['PENDING', 'SUCCESS'] } }, data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() } });
}
