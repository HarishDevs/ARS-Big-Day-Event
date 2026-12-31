import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { CustomerSession } from '@bigday/database';
import type { CustomerLinks } from '@bigday/shared-types';
import { codeSchema } from '@bigday/validation';
import { Customer, CustomerOnly, Public } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { PlayService } from './play.service.js';

@Controller('play')
export class PlayController {
  constructor(private readonly play: PlayService, private readonly settings: SettingsService) {}

  /** For the pages /join and /website, where the buttons of the WhatsApp message lead. */
  @Public() @Get('links')
  async links(): Promise<CustomerLinks> {
    const { COMMUNITY_LINK, WEBSITE_LINK } = await this.settings.current();
    return { community: COMMUNITY_LINK ?? null, website: WEBSITE_LINK ?? null };
  }

  /** For the main page, where customers type the code of the campaign. */
  @Public() @Get('campaigns/:campaign')
  find(@Param('campaign', new ZodPipe(codeSchema)) campaign: string) { return this.play.find(campaign); }

  @Public() @Get('campaigns/:campaign/:dealer')
  page(@Param('campaign', new ZodPipe(codeSchema)) campaign: string, @Param('dealer', new ZodPipe(codeSchema)) dealer: string) { return this.play.page(campaign, dealer); }

  @CustomerOnly() @Get('me')
  state(@Customer() session: CustomerSession) { return this.play.guarded(session, () => this.play.state(session)); }
  @CustomerOnly() @Post('register') @HttpCode(200)
  register(@Customer() session: CustomerSession, @Body() body: unknown) { return this.play.guarded(session, () => this.play.register(session, body)); }
  @CustomerOnly() @Post('spin') @HttpCode(200)
  spin(@Customer() session: CustomerSession) { return this.play.guarded(session, () => this.play.spin(session)); }
}
