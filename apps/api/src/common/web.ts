import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './app-error.js';
import type { AppConfig } from './config.js';

/** Blocks forged requests: anything that changes data must come from our own website. */
export function requireOwnOrigin(webOrigin: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    next(safe || req.headers.origin === webOrigin ? undefined : new AppError('FORBIDDEN', 403, 'This request did not come from the ARS Big Day website.'));
  };
}

export type CookieName = 'admin' | 'customer';
const cookieName = (config: AppConfig, name: CookieName) => `${config.NODE_ENV === 'production' ? '__Host-' : ''}bigday_${name}`;
const cookieOptions = (config: AppConfig) => ({ httpOnly: true, secure: config.NODE_ENV === 'production', sameSite: 'lax', path: '/' }) as const;

export function readCookie(req: Request, config: AppConfig, name: CookieName): string | undefined {
  const prefix = `${cookieName(config, name)}=`;
  return req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length) || undefined;
}
export function setCookie(res: Response, config: AppConfig, name: CookieName, token: string, expires: Date): void {
  res.cookie(cookieName(config, name), token, { ...cookieOptions(config), expires });
}
export function clearCookie(res: Response, config: AppConfig, name: CookieName): void {
  res.clearCookie(cookieName(config, name), cookieOptions(config));
}

/** The browser gets the token; the database gets only its hash. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
