import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { Logger } from '@nestjs/common';
import { AppError } from './app-error.js';
/** Blocks forged requests: anything that changes data must come from our own website. */
export function requireOwnOrigin(webOrigin) {
    return (req, _res, next) => {
        const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
        next(safe || req.headers.origin === webOrigin ? undefined : new AppError('FORBIDDEN', 403, 'This request did not come from the ARS Big Day website.'));
    };
}
/** Limits count per visitor's address. If the host's proxy hides it, everyone shares one limit: say so in the log, once. */
export function warnIfAddressHidden() {
    let warned = false;
    return (req, _res, next) => {
        const ip = (req.ip ?? '').replace(/^::ffff:/, '');
        if (!warned && (!isIP(ip) || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$)/.test(ip))) {
            warned = true;
            const proxies = String(req.headers['x-forwarded-for'] ?? '').split(',').filter(part => part.trim()).length;
            new Logger('Network').warn(`Visitors' addresses are hidden, so all of them share one limit. This request passed ${proxies} known proxies. Set TRUST_PROXY_HOPS to that number.`);
        }
        next();
    };
}
const cookieName = (config, name) => `${config.NODE_ENV === 'production' ? '__Host-' : ''}bigday_${name}`;
const cookieOptions = (config) => ({ httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
export function readCookie(req, config, name) {
    const prefix = `${cookieName(config, name)}=`;
    return req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length) || undefined;
}
export function setCookie(res, config, name, token, expires) {
    res.cookie(cookieName(config, name), token, { ...cookieOptions(config), expires });
}
export function clearCookie(res, config, name) {
    res.clearCookie(cookieName(config, name), cookieOptions(config));
}
/** The browser gets the token; the database gets only its hash. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');
//# sourceMappingURL=web.js.map