var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var CommonModule_1, CustomerAuthModule_1, AdminAuthModule_1, AppModule_1;
import 'reflect-metadata';
import { ConsoleLogger, Global, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AccessGuard } from './access/access.guard.js';
import { AdminAuthController } from './admin-auth/admin-auth.controller.js';
import { FIREBASE_KEYS, FirebaseService, googleKeys } from './admin-auth/firebase.service.js';
import { AuditService } from './audit/audit.service.js';
import { BrandingController } from './branding/branding.controller.js';
import { BrandingService } from './branding/branding.service.js';
import { CampaignClock } from './campaigns/campaign-clock.service.js';
import { CampaignsController } from './campaigns/campaigns.controller.js';
import { CampaignsService } from './campaigns/campaigns.service.js';
import { CollectionsController } from './collections/collections.controller.js';
import { CollectionsService } from './collections/collections.service.js';
import { CONFIG } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import { EnvelopeInterceptor, ErrorFilter, requestContext } from './common/http.js';
import { RateLimitService } from './common/rate-limit.service.js';
import { requireOwnOrigin, warnIfAddressHidden } from './common/web.js';
import { CustomerAuthController } from './customer-auth/customer-auth.controller.js';
import { CustomerAuthService } from './customer-auth/customer-auth.service.js';
import { createSmsSender, SMS_SENDER } from './customer-auth/sms.js';
import { DatabaseModule } from './database/database.module.js';
import { DealersController } from './dealers/dealers.controller.js';
import { FilesController } from './files/files.controller.js';
import { IMAGE_TYPES } from './files/image.js';
import { GiftsController } from './gifts/gifts.controller.js';
import { HealthController } from './health/health.controller.js';
import { InventoryController } from './inventory/inventory.controller.js';
import { InventoryService } from './inventory/inventory.service.js';
import { StockService } from './inventory/stock.service.js';
import { PlayController } from './play/play.controller.js';
import { PlayService } from './play/play.service.js';
import { DashboardService } from './reports/dashboard.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { SalesforceClient } from './salesforce/client.js';
import { SalesforceController } from './salesforce/salesforce.controller.js';
import { SalesforceService } from './salesforce/salesforce.service.js';
import { SalesforceSync } from './salesforce/sync.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';
import { websiteOn } from './website.js';
let CommonModule = CommonModule_1 = class CommonModule {
    static with(config) {
        const providers = [{ provide: CONFIG, useValue: config }, CryptoService, RateLimitService, AuditService, CampaignClock, StockService];
        return { module: CommonModule_1, providers, exports: providers };
    }
};
CommonModule = CommonModule_1 = __decorate([
    Global(),
    Module({})
], CommonModule);
let CustomerAuthModule = CustomerAuthModule_1 = class CustomerAuthModule {
    static with(sms) {
        return { module: CustomerAuthModule_1, providers: [{ provide: SMS_SENDER, useValue: sms }] };
    }
};
CustomerAuthModule = CustomerAuthModule_1 = __decorate([
    Module({
        controllers: [CustomerAuthController],
        providers: [CustomerAuthService],
    })
], CustomerAuthModule);
let AdminAuthModule = AdminAuthModule_1 = class AdminAuthModule {
    static with(keys) {
        return { module: AdminAuthModule_1, providers: [{ provide: FIREBASE_KEYS, useValue: keys }] };
    }
};
AdminAuthModule = AdminAuthModule_1 = __decorate([
    Module({ controllers: [AdminAuthController], providers: [FirebaseService] })
], AdminAuthModule);
let MainModule = class MainModule {
};
MainModule = __decorate([
    Module({
        controllers: [UsersController, DealersController, FilesController, GiftsController, CampaignsController, BrandingController, InventoryController, CollectionsController, PlayController, SalesforceController, ReportsController],
        providers: [UsersService, CampaignsService, BrandingService, InventoryService, CollectionsService, PlayService, SalesforceClient, SalesforceService, SalesforceSync, DashboardService, ReportsService],
    })
], MainModule);
let AppModule = AppModule_1 = class AppModule {
    static with(config, extra, outside) {
        return {
            module: AppModule_1,
            imports: [
                CommonModule.with(config), DatabaseModule, MainModule,
                CustomerAuthModule.with(outside.sms ?? createSmsSender(config.SMS_PROVIDER)),
                AdminAuthModule.with(outside.firebaseKeys ?? googleKeys()),
                ...extra,
            ],
        };
    }
};
AppModule = AppModule_1 = __decorate([
    Module({ controllers: [HealthController], providers: [{ provide: APP_GUARD, useClass: AccessGuard }] })
], AppModule);
/** Builds the API without starting it. Tests pass extra modules. */
export async function createApp(config, extra = [], outside = {}) {
    const app = await NestFactory.create(AppModule.with(config, extra, outside), {
        bodyParser: false,
        logger: new ConsoleLogger({ json: config.NODE_ENV === 'production', logLevels: config.NODE_ENV === 'test' ? ['fatal'] : outside.quiet ? ['fatal', 'error'] : ['fatal', 'error', 'warn', 'log'] }),
    });
    app.set('trust proxy', config.TRUST_PROXY_HOPS);
    app.disable('x-powered-by');
    // First, because pages have security headers of their own and none of the API's rules apply to them.
    if (outside.websitePort)
        app.use(websiteOn(outside.websitePort));
    app.use(requestContext);
    if (config.NODE_ENV === 'production')
        app.use(warnIfAddressHidden());
    app.use(helmet());
    app.enableCors({ origin: [config.WEB_ORIGIN], credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 600 });
    app.use(requireOwnOrigin(config.WEB_ORIGIN));
    app.useBodyParser('json', { limit: '100kb' });
    app.useBodyParser('raw', { type: IMAGE_TYPES, limit: '1mb' });
    app.setGlobalPrefix('api/v1');
    app.useGlobalInterceptors(new EnvelopeInterceptor());
    app.useGlobalFilters(new ErrorFilter());
    app.enableShutdownHooks();
    return app;
}
//# sourceMappingURL=app.js.map