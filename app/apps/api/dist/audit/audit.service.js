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
import { CryptoService } from '../common/crypto.service.js';
let AuditService = class AuditService {
    crypto;
    constructor(crypto) {
        this.crypto = crypto;
    }
    /** Pass the transaction that makes the change, so neither is saved without the other. Never pass full mobile numbers. */
    async record(tx, req, entry) {
        await tx.auditLog.create({ data: { ...entry, requestId: String(req.res?.locals.requestId), ipHash: this.crypto.lookupHash('ip', req.ip ?? '') } });
    }
};
AuditService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [CryptoService])
], AuditService);
export { AuditService };
//# sourceMappingURL=audit.service.js.map