import { createApp } from './app.js';
import { loadConfig } from './common/config.js';

try {
  const config = loadConfig(process.env);
  const app = await createApp(config);
  await app.listen(config.PORT ?? config.API_PORT);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The API could not start.');
  process.exit(1);
}
