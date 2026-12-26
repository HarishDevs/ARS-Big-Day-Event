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
import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { codeSchema } from '@bigday/validation';
import { Customer, CustomerOnly, Public } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PlayService } from './play.service.js';
let PlayController = class PlayController {
    play;
    constructor(play) {
        this.play = play;
    }
    page(campaign, dealer) { return this.play.page(campaign, dealer); }
    state(session) { return this.play.state(session); }
    register(session, body) { return this.play.register(session, body); }
    spin(session) { return this.play.spin(session); }
};
__decorate([
    Public(),
    Get('campaigns/:campaign/:dealer'),
    __param(0, Param('campaign', new ZodPipe(codeSchema))),
    __param(1, Param('dealer', new ZodPipe(codeSchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], PlayController.prototype, "page", null);
__decorate([
    CustomerOnly(),
    Get('me'),
    __param(0, Customer()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlayController.prototype, "state", null);
__decorate([
    CustomerOnly(),
    Post('register'),
    HttpCode(200),
    __param(0, Customer()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], PlayController.prototype, "register", null);
__decorate([
    CustomerOnly(),
    Post('spin'),
    HttpCode(200),
    __param(0, Customer()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PlayController.prototype, "spin", null);
PlayController = __decorate([
    Controller('play'),
    __metadata("design:paramtypes", [PlayService])
], PlayController);
export { PlayController };
//# sourceMappingURL=play.controller.js.map