import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { ImageRef } from '@bigday/shared-types';
import type { Request, Response } from 'express';
import { Admin, Public, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { DatabaseService } from '../database/database.module.js';
import { EXTENSION, readImage } from './image.js';

const MAX_SIDE = 4000;
const invalid = (message: string) => new AppError('VALIDATION_FAILED', 422, message, { image: message });
export const imageRef = (id: string | null | undefined): ImageRef | null => (id ? { id, path: `/files/${id}` } : null);

@Controller()
export class FilesController {
  constructor(private readonly database: DatabaseService, private readonly audit: AuditService, @Inject(CONFIG) private readonly config: AppConfig) {}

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
    const storageKey = `${sha256.slice(0, 2)}/${randomUUID()}.${EXTENSION[info.type]}`;
    const target = path.join(this.config.UPLOAD_DIR, storageKey);
    await mkdir(path.dirname(target), { recursive: true });
    // Written under another name first, so a half-written file is never served.
    await writeFile(`${target}.part`, bytes, { flag: 'wx' });
    await rename(`${target}.part`, target);
    return db.$transaction(async tx => {
      const file = await tx.fileAsset.create({ data: { storageKey, mimeType: info.type, sizeBytes: bytes.length, width: info.width, height: info.height, sha256, uploadedById: admin.userId } });
      await this.audit.record(tx, req, { action: 'file.upload', entityType: 'file', entityId: file.id, actorUserId: admin.userId, after: { type: info.type, bytes: bytes.length } });
      return imageRef(file.id)!;
    });
  }

  /** An image never changes once uploaded, so browsers may keep it. */
  @Public() @Get('files/:id')
  async serve(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const file = await this.database.client.fileAsset.findUniqueOrThrow({ where: { id } });
    await new Promise<void>((resolve, reject) => res.sendFile(file.storageKey, {
      root: this.config.UPLOAD_DIR, dotfiles: 'deny', immutable: true, maxAge: '365d',
      headers: { 'Content-Type': file.mimeType, 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-site' },
    }, error => {
      if (!error || res.headersSent) resolve();
      else reject(new AppError('NOT_FOUND', 404, 'Not found.'));
    }));
  }
}
