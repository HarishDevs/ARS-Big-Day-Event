import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { readImage } from '../files/image.js';

export interface StoredFile { name: string; type: string; bytes: Buffer }
/** A PDF or picture by what is in it, not by its name. */
export const documentType = (body: unknown): string | undefined => (Buffer.isBuffer(body) ? (body.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : readImage(body)?.type) : undefined);
export const fileName = (name: string, type: string) => `${name}.${type === 'application/pdf' ? 'pdf' : type.slice(6).replace('jpeg', 'jpg')}`;
/** Always a download: a file from outside is never opened as a page of this site. */
export function sendFile(res: Response, { name, type, bytes }: StoredFile): void {
  res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  res.send(bytes);
}
type Owner = { distributionId: string } | { returnId: string };

/** A photo or PDF for a gift that was given or for a return. Whoever calls this has checked that the person may see that record. */
@Injectable()
export class AttachmentsService {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService) {}

  async save(owner: Owner, { reference, dealerId }: { reference: string; dealerId: string }, kind: 'distribution' | 'return', body: unknown, admin: AdminAccess, req: Request): Promise<{ saved: true }> {
    const type = documentType(body);
    if (!type || !Buffer.isBuffer(body)) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', { file: 'Use a PDF, PNG, JPEG or WebP file of at most 1 MB.' });
    const file = { mimeType: type, bytes: new Uint8Array(body), createdAt: new Date() };
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      await tx.stockAttachment.upsert({ where: owner, create: { ...owner, ...file }, update: file });
      await this.audit.record(tx, req, { action: `${kind}.file`, entityType: kind, entityId: Object.values(owner)[0]!, dealerId, actorUserId: admin.userId, after: { reference, type, bytes: body.length } });
    }));
    return { saved: true };
  }
  async read(owner: Owner, reference: string): Promise<StoredFile> {
    const { mimeType, bytes } = await this.database.client.stockAttachment.findUniqueOrThrow({ where: owner });
    return { name: fileName(reference, mimeType), type: mimeType, bytes: Buffer.from(bytes) };
  }
}
