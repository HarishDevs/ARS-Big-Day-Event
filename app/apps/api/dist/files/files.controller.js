var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { createHash } from 'node:crypto';
import { Controller, Get, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { Admin, Public, RequirePermission } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { DatabaseService } from '../database/database.module.js';
import { readImage } from './image.js';
const MAX_SIDE = 4000;
const KEEP = 24;
const invalid = (message) => new AppError('VALIDATION_FAILED', 422, message, { image: message });
export const imageRef = (id) => (id ? { id, path: `/files/${id}` } : null);
let FilesController = class FilesController {
    database;
    audit;
    /** A wheel asks for the same few pictures again and again. Each is at most 1 MB. */
    recent = new Map();
    constructor(database, audit) {
        this.database = database;
        this.audit = audit;
    }
    /** The body is the image itself. app.ts limits its size. */
    async upload(req, admin) {
        const bytes = req.body;
        const info = Buffer.isBuffer(bytes) ? readImage(bytes) : null;
        if (!info || !Buffer.isBuffer(bytes))
            throw invalid('Use a PNG, JPEG or WebP image.');
        if (Math.min(info.width, info.height) < 16 || Math.max(info.width, info.height) > MAX_SIDE)
            throw invalid(`Each side must be between 16 and ${MAX_SIDE} pixels.`);
        const db = this.database.client;
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const same = await db.fileAsset.findFirst({ where: { sha256 }, select: { id: true } });
        if (same)
            return imageRef(same.id);
        return db.$transaction(async (tx) => {
            const file = await tx.fileAsset.create({ data: { content: { create: { bytes: new Uint8Array(bytes) } }, mimeType: info.type, sizeBytes: bytes.length, width: info.width, height: info.height, sha256, uploadedById: admin.userId } });
            await this.audit.record(tx, req, { action: 'file.upload', entityType: 'file', entityId: file.id, actorUserId: admin.userId, after: { type: info.type, bytes: bytes.length } });
            return imageRef(file.id);
        });
    }
    /** An image never changes once uploaded, so browsers may keep it. */
    async serve(id, res) {
        const picture = this.recent.get(id) ?? await this.load(id);
        this.recent.delete(id);
        this.recent.set(id, picture);
        for (const oldest of this.recent.keys()) {
            if (this.recent.size <= KEEP)
                break;
            this.recent.delete(oldest);
        }
        res.set({ 'Content-Type': picture.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-site' });
        res.send(picture.bytes);
    }
    async load(id) {
        const file = await this.database.client.fileContent.findUnique({ where: { fileId: id }, include: { file: { select: { mimeType: true } } } });
        if (!file)
            throw new AppError('NOT_FOUND', 404, 'Not found.');
        return { type: file.file.mimeType, bytes: Buffer.from(file.bytes) };
    }
};
__decorate([
    RequirePermission('gifts.manage', 'branding.manage'),
    Post('admin/files'),
    __param(0, Req()),
    __param(1, Admin()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], FilesController.prototype, "upload", null);
__decorate([
    Public(),
    Get('files/:id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], FilesController.prototype, "serve", null);
FilesController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [DatabaseService, AuditService])
], FilesController);
export { FilesController };
//# sourceMappingURL=files.controller.js.map