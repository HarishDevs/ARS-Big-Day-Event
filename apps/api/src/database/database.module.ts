import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDatabase, type PrismaClient } from '@bigday/database';
import { CONFIG, type AppConfig } from '../common/config.js';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly client: PrismaClient;
  constructor(@Inject(CONFIG) config: AppConfig) {
    this.client = createDatabase(config.DATABASE_URL, config.DATABASE_POOL_SIZE);
  }
  onApplicationShutdown(): Promise<void> {
    return this.client.$disconnect();
  }
}

@Global()
@Module({ providers: [DatabaseService], exports: [DatabaseService] })
export class DatabaseModule {}
