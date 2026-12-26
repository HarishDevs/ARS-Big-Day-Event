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
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ROLES } from '@bigday/shared-types';
import { pageSchema, userCreateSchema, userUpdateSchema } from '@bigday/validation';
import { z } from 'zod';
import { Admin, RequirePermission } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { UsersService } from './users.service.js';
const querySchema = pageSchema.extend({
    search: z.string().trim().max(100).default(''),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    role: z.enum(Object.keys(ROLES)).optional(),
});
let UsersController = class UsersController {
    users;
    constructor(users) {
        this.users = users;
    }
    list(query) { return this.users.list(query); }
    one(id) { return this.users.one(id); }
    create(body, admin, req) { return this.users.create(body, admin, req); }
    update(id, body, admin, req) {
        return this.users.update(id, body, admin, req);
    }
    revoke(id, admin, req) {
        return this.users.revokeSessions(id, admin, req);
    }
};
__decorate([
    Get(),
    __param(0, Query(new ZodPipe(querySchema))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "list", null);
__decorate([
    Get(':id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "one", null);
__decorate([
    Post(),
    __param(0, Body(new ZodPipe(userCreateSchema))),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "create", null);
__decorate([
    Put(':id'),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Body(new ZodPipe(userUpdateSchema))),
    __param(2, Admin()),
    __param(3, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "update", null);
__decorate([
    Post(':id/revoke-sessions'),
    HttpCode(200),
    __param(0, Param('id', ParseUUIDPipe)),
    __param(1, Admin()),
    __param(2, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "revoke", null);
UsersController = __decorate([
    RequirePermission('users.manage'),
    Controller('admin/users'),
    __metadata("design:paramtypes", [UsersService])
], UsersController);
export { UsersController };
//# sourceMappingURL=users.controller.js.map