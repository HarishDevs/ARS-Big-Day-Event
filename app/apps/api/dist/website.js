// One app for the host: the API answers under /api and hands every other page to the website, which runs next to it.
import { fork } from 'node:child_process';
import { Agent, request } from 'node:http';
import { createServer } from 'node:net';
import path from 'node:path';
const HERE = '127.0.0.1';
// These belong to one connection and are not passed on.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'proxy-connection'];
const passOn = (headers, not) => Object.fromEntries(Object.entries(headers).filter(([name]) => !not.includes(name)));
/** Hands pages to the website on this port. The API's own paths go on to the API. */
export function websiteOn(port) {
    // A new connection each time: a kept one could be closed by the website at the moment it is used.
    const agent = new Agent({ keepAlive: false });
    return (req, res, next) => {
        if (/^\/api(\/|$|\?)/.test(req.url))
            return next();
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.status(405).set('Allow', 'GET, HEAD').end();
            return;
        }
        // The website only sends pages. It does not need to see who is signed in.
        const out = request({ host: HERE, port, path: req.url, method: req.method, agent, headers: passOn(req.headers, [...HOP, 'cookie', 'content-length']) }, answer => {
            res.writeHead(answer.statusCode, passOn(answer.headers, HOP));
            answer.on('error', () => res.destroy()).pipe(res);
        });
        out.on('error', () => { if (res.headersSent)
            res.destroy();
        else
            res.status(502).type('text').send('ARS Big Day is starting. Please try again in a moment.'); });
        res.on('close', () => out.destroy());
        out.end();
    };
}
const freePort = () => new Promise((resolve, reject) => {
    const probe = createServer().on('error', reject).listen(0, HERE, () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
/** Starts the website where only this machine can reach it, and waits until it answers. ended is called if it stops by itself. */
export async function startWebsite(server, ended) {
    const port = await freePort();
    // It gets none of our settings: the keys and the database password stay in this process.
    const { PATH, TZ, SystemRoot } = process.env;
    const child = fork(server, { cwd: path.dirname(server), env: { PATH, TZ, SystemRoot, NODE_ENV: 'production', PORT: String(port), HOSTNAME: HERE }, execArgv: [] });
    let stopping = false, over = '';
    child.on('error', error => { over ||= error.message; }).on('exit', (code, signal) => {
        over ||= `The website stopped (${signal ?? code}).`;
        if (!stopping)
            ended(over);
    });
    const stop = () => { stopping = true; child.kill(); };
    process.once('exit', stop);
    for (const end = Date.now() + 60_000;;) {
        if (over)
            throw new Error(over);
        if (await fetch(`http://${HERE}:${port}/admin/login`, { signal: AbortSignal.timeout(5000) }).then(r => r.ok, () => false))
            break;
        if (Date.now() > end) {
            stop();
            throw new Error('The website did not start within a minute.');
        }
        await new Promise(r => setTimeout(r, 100));
    }
    return { port, stop };
}
//# sourceMappingURL=website.js.map