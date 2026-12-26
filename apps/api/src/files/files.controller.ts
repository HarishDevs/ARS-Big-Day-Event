import { createHash } from 'node:crypto';
import { Controller, Get, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { ImageRef } from '@bigday/shared-types';
import type { Request, Response } from 'express';
import { Admin, Public, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';
import { readImage } from './image.js';

const MAX_SIDE = 4000;
const KEEP = 24;
interface Picture { type: string; bytes: Buffer }
const invalid = (message: string) => new AppError('VALIDATION_FAILED', 422, message, { image: message });
export const imageRef = (id: string | null | undefined): ImageRef | null => (id ? { id, path: `/files/${id}` } : null);

@Controller()
export class FilesController {
  /** A wheel asks for the same few pictures again and again. Each is at most 1 MB. */
  private readonly recent = new Map<string, Picture>();
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService) {}

  /** The body is the image itself. app.ts limits its size. */
  @RequirePermission('gifts.manage', 'branding.manage') @Post('admin/files')
  async upload(@Req() req: Request, @Admin() admin: AdminAccess): Promise<ImageRef> {
    const bytes: unknown = req.body;
    const info = Buffer.isBuffer(bytes) ? readImage(bytes) : null;
    if (!info || !Buffer.isBuffer(bytes)) throw invalid('Use a PNG, JPEG or WebP image.');
    if (Math.min(info.width, info.height) < 16 || Math.max(info.width, info.height) > MAX_SIDE) throw invalid(`Each side must be between 16 and ${MAX_SIDE} pixels.`);
    const db = this.database.client;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const same = await db.fileAsset.findFirst({ where: { sha256 }, select: { id: true } });
    if (same) return imageRef(same.id)!;
    return retryDeadlock(() => db.$transaction(async tx => {
      const file = await tx.fileAsset.create({ data: { content: { create: { bytes: new Uint8Array(bytes) } }, mimeType: info.type, sizeBytes: bytes.length, width: info.width, height: info.height, sha256, uploadedById: admin.userId } });
      await this.audit.record(tx, req, { action: 'file.upload', entityType: 'file', entityId: file.id, actorUserId: admin.userId, after: { type: info.type, bytes: bytes.length } });
      return imageRef(file.id)!;
    }));
  }

  /** An image never changes once uploaded, so browsers may keep it. */
  @Public() @Get('files/:id')
  async serve(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const picture = this.recent.get(id) ?? await this.load(id);
    this.recent.delete(id);
    this.recent.set(id, picture);
    for (const oldest of this.recent.keys()) { if (this.recent.size <= KEEP) break; this.recent.delete(oldest); }
    res.set({ 'Content-Type': picture.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-site' });
    res.send(picture.bytes);
  }

  private async load(id: string): Promise<Picture> {
    const file = await this.database.client.fileContent.findUnique({ where: { fileId: id }, include: { file: { select: { mimeType: true } } } });
    if (!file) throw new AppError('NOT_FOUND', 404, 'Not found.');
    return { type: file.file.mimeType, bytes: Buffer.from(file.bytes) };
  }
}
