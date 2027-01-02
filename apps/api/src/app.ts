import 'reflect-metadata';
import type { IncomingMessage } from 'node:http';
import { ConsoleLogger, Global, Module, type DynamicModule, type Type } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { JWTVerifyGetKey } from 'jose';
import { AccessGuard } from './access/access.guard.js';
import { AdminAuthController } from './admin-auth/admin-auth.controller.js';
import { AdminCodeService } from './admin-auth/admin-code.service.js';
import { FIREBASE_KEYS, FirebaseService, googleKeys } from './admin-auth/firebase.service.js';
import { AuditService } from './audit/audit.service.js';
import { BrandingController } from './branding/branding.controller.js';
import { BrandingService } from './branding/branding.service.js';
import { AllocationsService } from './central/allocations.service.js';
import { AttachmentsService } from './central/attachments.service.js';
import { DistributionsService } from './central/distributions.service.js';
import { OverviewService } from './central/overview.service.js';
import { StockReportsService } from './reports/stock-reports.service.js';
import { ReturnsService } from './central/returns.service.js';
import { CentralController } from './central/central.controller.js';
import { CentralStockService } from './central/central-stock.service.js';
import { PurchasesService } from './central/purchases.service.js';
import { CampaignClock } from './campaigns/campaign-clock.service.js';
import { CampaignsController } from './campaigns/campaigns.controller.js';
import { CampaignsService } from './campaigns/campaigns.service.js';
import { CollectionsController } from './collections/collections.controller.js';
import { CollectionsService } from './collections/collections.service.js';
import { GiftMessages } from './collections/gift-messages.service.js';
import { CONFIG, type AppConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import { EnvelopeInterceptor, ErrorFilter, requestContext } from './common/http.js';
import { RateLimitService } from './common/rate-limit.service.js';
import { requireOwnOrigin, warnIfAddressHidden } from './common/web.js';
import { CustomerAuthController } from './customer-auth/customer-auth.controller.js';
import { CustomerAuthService } from './customer-auth/customer-auth.service.js';
import { Gateways, TEST_SENDERS, type GiftSender, type SmsSender } from './customer-auth/sms.js';
import { DatabaseModule } from './database/database.module.js';
import { DeletingController } from './deleting/deleting.controller.js';
import { DeletingService } from './deleting/deleting.service.js';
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
import { SettingsController } from './settings/settings.controller.js';
import { SettingsService } from './settings/settings.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';
import { websiteOn, type Pages } from './website.js';

/** Tests replace the outside services with these. quiet leaves out start-up messages, for commands. */
export interface Outside { quiet?: boolean; pages?: Pages | undefined; firebaseKeys?: JWTVerifyGetKey; sms?: SmsSender; whatsapp?: SmsSender; gifts?: GiftSender }

@Global()
@Module({})
class CommonModule {
  static with(config: AppConfig, { sms, whatsapp, gifts }: Outside): DynamicModule {
    const providers = [{ provide: CONFIG, useValue: config }, { provide: TEST_SENDERS, useValue: { sms, whatsapp, gifts } }, CryptoService, SettingsService, Gateways, RateLimitService, AuditService, CampaignClock, StockService];
    return { module: CommonModule, providers, exports: providers };
  }
}

@Module({
  controllers: [CustomerAuthController],
  providers: [CustomerAuthService],
})
class CustomerAuthModule {}

@Module({ controllers: [AdminAuthController], providers: [FirebaseService, AdminCodeService] })
class AdminAuthModule {
  static with(keys: JWTVerifyGetKey): DynamicModule {
    return { module: AdminAuthModule, providers: [{ provide: FIREBASE_KEYS, useValue: keys }] };
  }
}

@Module({
  controllers: [UsersController, DealersController, FilesController, GiftsController, CampaignsController, BrandingController, InventoryController, CollectionsController, PlayController, SalesforceController, ReportsController, SettingsController, DeletingController, CentralController],
  providers: [UsersService, CampaignsService, BrandingService, InventoryService, CollectionsService, GiftMessages, PlayService, SalesforceClient, SalesforceService, SalesforceSync, DashboardService, ReportsService, DeletingService, CentralStockService, PurchasesService, AllocationsService, AttachmentsService, DistributionsService, ReturnsService, OverviewService, StockReportsService],
})
class MainModule {}

@Module({ controllers: [HealthController], providers: [{ provide: APP_GUARD, useClass: AccessGuard }] })
class AppModule {
  static with(config: AppConfig, extra: Type[], outside: Outside): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CommonModule.with(config, outside), DatabaseModule, MainModule,
        CustomerAuthModule,
        AdminAuthModule.with(outside.firebaseKeys ?? googleKeys()),
        ...extra,
      ],
    };
  }
}

/** Builds the API without starting it. Tests pass extra modules. */
export async function createApp(config: AppConfig, extra: Type[] = [], outside: Outside = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config, extra, outside), {
    bodyParser: false,
    logger: new ConsoleLogger({ json: config.NODE_ENV === 'production', logLevels: config.NODE_ENV === 'test' ? ['fatal'] : outside.quiet ? ['fatal', 'error'] : ['fatal', 'error', 'warn', 'log'] }),
  });
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  // First, because pages have security headers of their own and none of the API's rules apply to them.
  if (outside.pages) app.use(websiteOn(outside.pages));
  app.use(requestContext);
  if (config.NODE_ENV === 'production') app.use(warnIfAddressHidden());
  app.use(helmet());
  app.enableCors({ origin: [config.WEB_ORIGIN], credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 600 });
  app.use(requireOwnOrigin(config.WEB_ORIGIN));
  // Texts in five languages, with three bytes for an Indian letter: at most about 800 kB for a campaign and 150 kB for its look. A file of gifts that were given comes in parts of 100 lines, one of dealers or users in parts of 50. Everything else is small.
  for (const [route, limit] of [['campaigns', '1mb'], ['branding', '250kb'], ['distributions', '500kb'], ['dealers/import', '500kb'], ['users/import', '500kb']] as const)
    app.useBodyParser('json', { limit, type: (req: IncomingMessage) => !!req.url?.startsWith(`/api/v1/admin/${route}`) && /^application\/json\b/i.test(req.headers['content-type'] ?? '') });
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('raw', { type: [...IMAGE_TYPES, 'application/pdf'], limit: '1mb' });
  app.setGlobalPrefix('api/v1');
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  return app;
}
