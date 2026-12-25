// Sends waiting leads to Salesforce. Run it every 5 minutes with cron. It ends within 4 minutes, and overlapping runs are safe.
// npm run jobs
import { createApp } from '../app.js';
import { loadConfig } from '../common/config.js';
import { SalesforceSync } from '../salesforce/sync.service.js';

try {
  const app = await createApp({ ...loadConfig(process.env), DATABASE_POOL_SIZE: 2 }, [], { quiet: true });
  try {
    const run = await app.get(SalesforceSync, { strict: false }).run({ leads: 500, seconds: 200 });
    console.log(`Sent ${run.sent}, refused ${run.failed}, to try again ${run.later}.${run.error ? ` ${run.error}` : ''}`);
  } finally { await app.close(); }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
