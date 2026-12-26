import { Injectable } from '@nestjs/common';
import type { Prisma } from '@bigday/database';
import type { Request } from 'express';
import { CryptoService } from '../common/crypto.service.js';

export interface AuditEntry {
  action: string; entityType: string; entityId?: string; actorUserId?: string; dealerId?: string; dealerName?: string;
  before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  constructor(private readonly crypto: CryptoService) {}

  /** Pass the transaction that makes the change, so neither is saved without the other. Never pass full mobile numbers. */
  async record(tx: Prisma.TransactionClient, req: Request, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: { ...entry, requestId: String(req.res?.locals.requestId), ipHash: this.crypto.lookupHash('ip', req.ip ?? '') } });
  }
}
