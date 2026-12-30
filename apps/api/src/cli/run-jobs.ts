// Sends waiting leads to Salesforce and waiting WhatsApp messages to customers. On the host start.ts does this. It ends within 4 minutes, and overlapping runs are safe.
// npm run jobs
import { GiftMessages } from '../collections/gift-messages.service.js';
import { createApp } from '../app.js';
import { loadConfig } from '../common/config.js';
import { SalesforceSync } from '../salesforce/sync.service.js';

try {
  const app = await createApp({ ...loadConfig(process.env), DATABASE_POOL_SIZE: 2 }, [], { quiet: true });
  try {
    const run = await app.get(SalesforceSync, { strict: false }).run({ leads: 500, seconds: 200 });
    console.log(`Sent ${run.sent}, refused ${run.failed}, to try again ${run.later}.${run.error ? ` ${run.error}` : ''}`);
    const thanks = await app.get(GiftMessages, { strict: false }).run();
    console.log(`WhatsApp: sent ${thanks.sent}, refused ${thanks.failed}, to try again ${thanks.later}.`);
  } finally { await app.close(); }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
