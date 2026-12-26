import { reachDatabase } from '@bigday/database';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { prepareDatabase, sendLeadsRegularly } from './start.js';
import { startWebsite } from './website.js';
function stop(message) { console.error(message); process.exit(1); }
try {
    const config = loadConfig(process.env);
    if (config.SELF_SERVICE) {
        config.DATABASE_URL = await reachDatabase(config.DATABASE_URL, console.log);
        await prepareDatabase(config);
    }
    // If the website stops, the whole app stops, so that the host starts it again.
    const website = config.WEBSITE_SERVER ? await startWebsite(config.WEBSITE_SERVER, stop) : undefined;
    const app = await createApp(config, [], website && { websitePort: website.port });
    await app.listen(config.PORT ?? config.API_PORT);
    if (config.SELF_SERVICE && config.SALESFORCE_LOGIN_URL)
        sendLeadsRegularly(app);
    if (website) {
        // Ctrl+C or a stop by the host reaches both programs at once. That is not a failure.
        for (const signal of ['SIGTERM', 'SIGINT'])
            process.once(signal, website.stop);
        console.log(`ARS Big Day is running. Website and API: ${config.WEB_ORIGIN}`);
    }
}
catch (error) {
    stop(error instanceof Error ? error.message : 'The API could not start.');
}
//# sourceMappingURL=main.js.map