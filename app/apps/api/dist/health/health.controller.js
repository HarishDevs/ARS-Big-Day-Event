var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { setTimeout as delay } from 'node:timers/promises';
import { Controller, Get, Logger } from '@nestjs/common';
import { Public } from '../access/access.js';
import { AppError } from '../common/app-error.js';
import { DatabaseService } from '../database/database.module.js';
let HealthController = class HealthController {
    database;
    logger = new Logger('Health');
    constructor(database) {
        this.database = database;
    }
    /** The process is running. */
    live() {
        return { status: 'ok' };
    }
    /** The process can reach the database. */
    async ready() {
        try {
            await Promise.race([
                this.database.client.$queryRaw `SELECT 1`,
                delay(2_000, undefined, { ref: false }).then(() => { throw new Error('Timed out'); }),
            ]);
        }
        catch (error) {
            this.logger.error({ check: 'database', name: error.name });
            throw new AppError('NOT_READY', 503, 'The service is not ready.');
        }
        return { status: 'ready' };
    }
};
__decorate([
    Get(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], HealthController.prototype, "live", null);
__decorate([
    Get('ready'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], HealthController.prototype, "ready", null);
HealthController = __decorate([
    Public(),
    Controller('health'),
    __metadata("design:paramtypes", [DatabaseService])
], HealthController);
export { HealthController };
//# sourceMappingURL=health.controller.js.map