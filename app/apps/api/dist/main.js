import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { prepareDatabase, sendLeadsRegularly } from './start.js';
try {
    const config = loadConfig(process.env);
    if (config.SELF_SERVICE)
        await prepareDatabase(config);
    const app = await createApp(config);
    await app.listen(config.PORT ?? config.API_PORT);
    if (config.SELF_SERVICE && config.SALESFORCE_LOGIN_URL)
        sendLeadsRegularly(app);
}
catch (error) {
    console.error(error instanceof Error ? error.message : 'The API could not start.');
    process.exit(1);
}
//# sourceMappingURL=main.js.map