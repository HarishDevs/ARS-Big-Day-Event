import { Injectable } from '@nestjs/common';
import type { Prisma } from '@bigday/database';
import { DatabaseService } from '../database/database.module.js';
import { AppError } from './app-error.js';

/** Counts in MySQL, so the limit holds across API processes and restarts. */
@Injectable()
export class RateLimitService {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Counts one hit and refuses once there are more than `limit` in the current window.
   * Inside a transaction it also makes others using the same key wait their turn.
   */
  async hit(key: string, limit: number, windowSeconds: number, tx?: Prisma.TransactionClient): Promise<{ key: string; windowStart: Date }> {
    const now = Date.now();
    const start = Math.floor(now / 1000 / windowSeconds) * windowSeconds * 1000;
    const end = new Date(start + windowSeconds * 1000);
    const windowStart = new Date(start);
    // The insert locks the row until the transaction ends, so each request reads its own place in the count.
    const count = async (t: Prisma.TransactionClient) => {
      await t.$executeRaw`INSERT INTO rate_limit_buckets (bucket_key, window_start, hits, expires_at) VALUES (${key}, ${windowStart}, 1, ${end}) ON DUPLICATE KEY UPDATE hits = hits + 1`;
      return (await t.rateLimitBucket.findUniqueOrThrow({ where: { bucketKey_windowStart: { bucketKey: key, windowStart } } })).hits;
    };
    const { client } = this.database;
    const hits = await (tx ? count(tx) : retryDeadlock(() => client.$transaction(count, { maxWait: 10_000 })));
    if (!tx && Math.random() < 0.01) await retryDeadlock(() => client.$executeRaw`DELETE FROM rate_limit_buckets WHERE expires_at < ${new Date(now - 60_000)} LIMIT 500`);
    if (hits > limit) throw new AppError('RATE_LIMITED', 429, 'Too many attempts. Please wait and try again.', undefined, Math.ceil((end.getTime() - now) / 1000));
    return { key, windowStart };
  }

  /** Takes one hit back, in the window it was counted in. Only for something that certainly did not happen. */
  async giveBack({ key, windowStart }: { key: string; windowStart: Date }): Promise<void> {
    await retryDeadlock(() => this.database.client.$executeRaw`UPDATE rate_limit_buckets SET hits = hits - 1 WHERE bucket_key = ${key} AND window_start = ${windowStart} AND hits > 0`);
  }
}

/** Runs the work again if MySQL cancelled it because of a deadlock. */
export async function retryDeadlock<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      const e = error as { code?: string; message?: string };
      if (attempt >= 4 || !(e.code === 'P2034' || (e.code === 'P2010' && /deadlock|1213/i.test(e.message ?? '')))) throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * attempt + Math.random() * 40));
    }
  }
}
