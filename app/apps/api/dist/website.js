// One app for the host: the API answers under /api, and the website answers every other page in the same process.
// The host allows a single port, so the website cannot have one of its own.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Logger } from '@nestjs/common';
/** Hands pages to the website. The API's own paths go on to the API. */
export function websiteOn(pages) {
    return (req, res, next) => {
        if (/^\/api(\/|$|\?)/.test(req.url))
            return next();
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.status(405).set('Allow', 'GET, HEAD').end();
            return;
        }
        // The website only sends pages. It does not need to see who is signed in.
        delete req.headers.cookie;
        pages(req, res).catch((error) => {
            new Logger('Website').error(`A page failed: ${error.message}`);
            if (res.headersSent)
                res.destroy();
            else
                res.status(500).type('text').send('This page could not be shown. Please try again.');
        });
    };
}
/** Loads the finished website from the folder of its server.js. Opens no port. */
export async function loadWebsite(server, port) {
    const dir = path.dirname(server);
    // The finished website carries its settings, as its own server.js does. Without them Next.js looks for its build tools.
    const { config } = JSON.parse(readFileSync(path.join(dir, '.next/required-server-files.json'), 'utf8'));
    process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
    const next = createRequire(path.join(dir, 'server.js'))('next');
    const before = process.listeners('uncaughtException');
    const app = next({ dev: false, dir, hostname: '127.0.0.1', port });
    await app.prepare();
    // Next.js would keep a broken process alive. This one must end, so that the host starts it again.
    for (const listener of process.listeners('uncaughtException'))
        if (!before.includes(listener))
            process.off('uncaughtException', listener);
    return { pages: app.getRequestHandler(), close: () => app.close() };
}
//# sourceMappingURL=website.js.map