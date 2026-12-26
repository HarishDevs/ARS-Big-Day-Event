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
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG } from './config.js';
let CryptoService = class CryptoService {
    config;
    constructor(config) {
        this.config = config;
    }
    /** Finds the same value again without storing it. The purpose keeps hashes of different things apart. */
    lookupHash(purpose, value) {
        return createHmac('sha256', this.config.MOBILE_HASH_KEY).update(`${purpose}:${value}`).digest('hex');
    }
    encrypt(plain) {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this.config.MOBILE_ENCRYPTION_KEY, iv);
        const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
        return ['v1', iv, cipher.getAuthTag(), body].map(p => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
    }
    decrypt(stored) {
        const [version, iv, tag, body] = stored.split('.');
        if (version !== 'v1' || !iv || !tag || body === undefined)
            throw new Error('Unknown encrypted value format');
        const decipher = createDecipheriv('aes-256-gcm', this.config.MOBILE_ENCRYPTION_KEY, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return decipher.update(Buffer.from(body, 'base64url'), undefined, 'utf8') + decipher.final('utf8');
    }
};
CryptoService = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG)),
    __metadata("design:paramtypes", [Object])
], CryptoService);
export { CryptoService };
//# sourceMappingURL=crypto.service.js.map