import { reachDatabase } from '@bigday/database';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { endReservationsRegularly, forgetOldCodesRegularly, prepareDatabase, sendGiftMessagesRegularly, sendLeadsRegularly } from './start.js';
import { loadWebsite } from './website.js';

try {
  const config = loadConfig(process.env);
  if (config.SELF_SERVICE) {
    config.DATABASE_URL = await reachDatabase(config.DATABASE_URL, console.log);
    await prepareDatabase(config);
  }
  const port = config.PORT ?? config.API_PORT;
  const website = config.WEBSITE_SERVER ? await loadWebsite(config.WEBSITE_SERVER, Number(port)) : undefined;
  const app = await createApp(config, [], website && { pages: website.pages });
  // The host asks for this address, and allows only this port.
  if (website) await app.listen(Number(port), '0.0.0.0'); else await app.listen(port);
  // Always: the connection can be filled in later in the admin site. Nothing happens while sending is off.
  if (config.SELF_SERVICE) { sendLeadsRegularly(app); sendGiftMessagesRegularly(app); endReservationsRegularly(app); forgetOldCodesRegularly(app); }
  if (website) console.log(`ARS Big Day is running. Website and API: ${config.WEB_ORIGIN}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The API could not start.');
  process.exit(1);
}
