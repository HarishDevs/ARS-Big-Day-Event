import { setTimeout as delay } from 'node:timers/promises';
import { Controller, Get, Logger } from '@nestjs/common';
import { Public } from '../access/access.js';
import { AppError } from '../common/app-error.js';
import { DatabaseService } from '../database/database.module.js';

@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');
  constructor(private readonly database: DatabaseService) {}

  /** The process is running. */
  @Get()
  live() {
    return { status: 'ok' };
  }

  /** The process can reach the database. */
  @Get('ready')
  async ready() {
    try {
      await Promise.race([
        this.database.client.$queryRaw`SELECT 1`,
        delay(2_000, undefined, { ref: false }).then(() => { throw new Error('Timed out'); }),
      ]);
    } catch (error) {
      this.logger.error({ check: 'database', name: (error as Error).name });
      throw new AppError('NOT_READY', 503, 'The service is not ready.');
    }
    return { status: 'ready' };
  }
}
