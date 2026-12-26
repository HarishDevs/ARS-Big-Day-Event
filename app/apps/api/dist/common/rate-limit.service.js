var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.module.js';
import { AppError } from './app-error.js';
/** Counts in MySQL, so the limit holds across API processes and restarts. */
let RateLimitService = class RateLimitService {
    database;
    constructor(database) {
        this.database = database;
    }
    /**
     * Counts one hit and refuses once there are more than `limit` in the current window.
     * Inside a transaction it also makes others using the same key wait their turn.
     */
    async hit(key, limit, windowSeconds, tx) {
        const now = Date.now();
        const start = Math.floor(now / 1000 / windowSeconds) * windowSeconds * 1000;
        const end = new Date(start + windowSeconds * 1000);
        const windowStart = new Date(start);
        // The insert locks the row until the transaction ends, so each request reads its own place in the count.
        const count = async (t) => {
            await t.$executeRaw `INSERT INTO rate_limit_buckets (bucket_key, window_start, hits, expires_at) VALUES (${key}, ${windowStart}, 1, ${end}) ON DUPLICATE KEY UPDATE hits = hits + 1`;
            return (await t.rateLimitBucket.findUniqueOrThrow({ where: { bucketKey_windowStart: { bucketKey: key, windowStart } } })).hits;
        };
        const { client } = this.database;
        const hits = await (tx ? count(tx) : retryDeadlock(() => client.$transaction(count, { maxWait: 10_000 })));
        if (!tx && Math.random() < 0.01)
            await client.$executeRaw `DELETE FROM rate_limit_buckets WHERE expires_at < ${new Date(now - 60_000)} LIMIT 500`;
        if (hits > limit)
            throw new AppError('RATE_LIMITED', 429, 'Too many attempts. Please wait and try again.', undefined, Math.ceil((end.getTime() - now) / 1000));
    }
};
RateLimitService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [DatabaseService])
], RateLimitService);
export { RateLimitService };
/** Runs the work again if MySQL cancelled it because of a deadlock. */
export async function retryDeadlock(work) {
    for (let attempt = 1;; attempt++) {
        try {
            return await work();
        }
        catch (error) {
            const e = error;
            if (attempt >= 4 || !(e.code === 'P2034' || (e.code === 'P2010' && /deadlock|1213/i.test(e.message ?? ''))))
                throw error;
            await new Promise(resolve => setTimeout(resolve, 20 * attempt + Math.random() * 40));
        }
    }
}
//# sourceMappingURL=rate-limit.service.js.map