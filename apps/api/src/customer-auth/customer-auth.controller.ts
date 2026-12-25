import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { CustomerSession } from '@bigday/database';
import { maskMobile, otpSendSchema, otpVerifySchema } from '@bigday/validation';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { Customer, CustomerOnly, Public } from '../access/access.js';
import { CONFIG, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { clearCookie, setCookie } from '../common/web.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DatabaseService } from '../database/database.module.js';
import { CustomerAuthService } from './customer-auth.service.js';

@Controller('auth')
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly crypto: CryptoService,
    private readonly database: DatabaseService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public() @Post('otp/send') @HttpCode(200)
  send(@Body(new ZodPipe(otpSendSchema)) body: z.output<typeof otpSendSchema>, @Req() req: Request) {
    return this.auth.send(body, req.ip ?? '');
  }

  @Public() @Post('otp/verify') @HttpCode(200)
  async verify(@Body(new ZodPipe(otpVerifySchema)) body: z.output<typeof otpVerifySchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, expiresAt } = await this.auth.verify(body, req.ip ?? '');
    setCookie(res, this.config, 'customer', token, expiresAt);
    return { verified: true };
  }

  @CustomerOnly() @Get('session')
  session(@Customer() session: CustomerSession) {
    return { mobile: maskMobile(this.crypto.decrypt(session.mobileEncrypted).slice(-4)), expiresAt: session.expiresAt };
  }

  @CustomerOnly() @Post('logout') @HttpCode(200)
  async logout(@Customer() session: CustomerSession, @Res({ passthrough: true }) res: Response) {
    await this.database.client.customerSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    clearCookie(res, this.config, 'customer');
    return { signedOut: true };
  }
}
