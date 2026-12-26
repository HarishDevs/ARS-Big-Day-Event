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
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { maskMobile, otpSendSchema, otpVerifySchema } from '@bigday/validation';
import { Customer, CustomerOnly, Public } from '../access/access.js';
import { CONFIG } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { clearCookie, setCookie } from '../common/web.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { CustomerAuthService } from './customer-auth.service.js';
let CustomerAuthController = class CustomerAuthController {
    auth;
    crypto;
    database;
    config;
    constructor(auth, crypto, database, config) {
        this.auth = auth;
        this.crypto = crypto;
        this.database = database;
        this.config = config;
    }
    send(body, req) {
        return this.auth.send(body, req.ip ?? '');
    }
    async verify(body, req, res) {
        const { token, expiresAt } = await this.auth.verify(body, req.ip ?? '');
        setCookie(res, this.config, 'customer', token, expiresAt);
        return { verified: true };
    }
    session(session) {
        return { mobile: maskMobile(this.crypto.decrypt(session.mobileEncrypted).slice(-4)), expiresAt: session.expiresAt };
    }
    async logout(session, res) {
        await this.database.client.customerSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
        clearCookie(res, this.config, 'customer');
        return { signedOut: true };
    }
};
__decorate([
    Public(),
    Post('otp/send'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(otpSendSchema))),
    __param(1, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], CustomerAuthController.prototype, "send", null);
__decorate([
    Public(),
    Post('otp/verify'),
    HttpCode(200),
    __param(0, Body(new ZodPipe(otpVerifySchema))),
    __param(1, Req()),
    __param(2, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], CustomerAuthController.prototype, "verify", null);
__decorate([
    CustomerOnly(),
    Get('session'),
    __param(0, Customer()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], CustomerAuthController.prototype, "session", null);
__decorate([
    CustomerOnly(),
    Post('logout'),
    HttpCode(200),
    __param(0, Customer()),
    __param(1, Res({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], CustomerAuthController.prototype, "logout", null);
CustomerAuthController = __decorate([
    Controller('auth'),
    __param(3, Inject(CONFIG)),
    __metadata("design:paramtypes", [CustomerAuthService,
        CryptoService,
        DatabaseService, Object])
], CustomerAuthController);
export { CustomerAuthController };
//# sourceMappingURL=customer-auth.controller.js.map