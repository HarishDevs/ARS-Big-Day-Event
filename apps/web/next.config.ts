import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import type { NextConfig } from 'next';

const root = path.join(import.meta.dirname, '../..');

// All settings live in one .env at the top of the project. Only the public ones listed here reach the browser.
const envFile = path.join(root, '.env');
const settings = { ...(existsSync(envFile) && parseEnv(readFileSync(envFile, 'utf8'))), ...process.env };

const origin = (address: string | undefined) => (address && URL.canParse(address) ? new URL(address).origin : '');
const api = origin(settings.NEXT_PUBLIC_API_URL);
const emulator = settings.FIREBASE_AUTH_EMULATOR === 'true' ? 'http://127.0.0.1:9099' : '';
const signIn = settings.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ? `https://${settings.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}` : '';
const dev = process.env.NODE_ENV === 'development';
/**
 * What a page may load, and where it may send anything. Google's addresses are for the check that Firebase makes at admin sign-in.
 * Next.js puts small scripts in the page, which need 'unsafe-inline' because the pages are built ahead of time.
 */
const policy = Object.entries({
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", dev && "'unsafe-eval'", 'https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/', 'https://apis.google.com'],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:', api],
  'font-src': ["'self'"],
  'connect-src': ["'self'", api, emulator, dev && 'ws:', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://www.google.com/recaptcha/'],
  'frame-src': ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com', signIn, 'https://*.firebaseapp.com'],
  'object-src': ["'none'"], 'base-uri': ["'none'"], 'form-action': ["'self'"], 'frame-ancestors': ["'none'"],
}).map(([name, from]) => `${name} ${from.filter(Boolean).join(' ')}`).join('; ');

const config: NextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: settings.NEXT_PUBLIC_API_URL ?? '',
    NEXT_PUBLIC_FIREBASE_API_KEY: settings.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: settings.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: settings.FIREBASE_PROJECT_ID ?? '',
    NEXT_PUBLIC_FIREBASE_EMULATOR: settings.FIREBASE_AUTH_EMULATOR === 'true' ? 'http://127.0.0.1:9099' : '',
  },
  // A self-contained server folder, so the host does not need a full npm install.
  output: 'standalone',
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  // Image resizing is done on upload, to keep memory use low on shared hosting.
  images: { unoptimized: true },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: policy },
      // Browsers ignore this on http, so it does no harm on a developer's computer.
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ],
  }],
};
export default config;
