import { z } from 'zod';

export const CONFIG = Symbol('CONFIG');

const key = z.string().transform((value, ctx) => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 32) return bytes;
  ctx.addIssue({ code: 'custom', message: 'must be 32 bytes in base64' });
  return z.NEVER;
});
const isOrigin = (v: string) => URL.canParse(v) && new URL(v).origin === v;

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Shared hosting may pass a socket path in PORT instead of a number.
  PORT: z.string().optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().refine(isOrigin, 'must be an address without a path, such as https://bigday.arssteels.net'),
  DATABASE_URL: z.string().refine(v => URL.canParse(v) && new URL(v).protocol === 'mysql:', 'must start with mysql://'),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(20).default(5),
  MOBILE_HASH_KEY: key,
  MOBILE_ENCRYPTION_KEY: key,
  BUSINESS_TIMEZONE: z.string().default('Asia/Kolkata').refine(zone => {
    try { return !!new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { return false; }
  }, 'is not a known time zone'),
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, 'is not a Firebase project ID').optional(),
  // Local testing with the Firebase emulator, whose tokens are not signed.
  FIREBASE_AUTH_EMULATOR: z.stringbool().default(false),
  // none: sending is switched off. file: codes go to .dev/sms-outbox.txt on this computer.
  // relay: SmartPing through bigday-sms.php on another server, for a host that SmartPing does not answer.
  SMS_PROVIDER: z.enum(['none', 'file', 'smartping', 'relay']).default('none'),
  SMS_RELAY_URL: z.string().optional(),
  SMS_RELAY_KEY: z.string().min(32, 'must have 32 characters or more').optional(),
  SMARTPING_USERNAME: z.string().optional(),
  SMARTPING_PASSWORD: z.string().optional(),
  SMARTPING_SENDER_ID: z.string().regex(/^[A-Za-z0-9]{6}$/, 'must be 6 letters or numbers').optional(),
  SMARTPING_TEMPLATE_ID: z.string().regex(/^\d{4,19}$/, 'must be 4 to 19 digits').optional(),
  SMARTPING_ENTITY_ID: z.string().regex(/^\d{12,19}$/, 'must be 12 to 19 digits').optional(),
  // Must match the approved DLT template letter for letter, or the message is not delivered.
  SMARTPING_TEXT: z.string().refine(v => v.split('{code}').length === 2, 'must contain {code} once').default("{code} is your sign-in OTP. For your security, don't share it. ARS will never contact you to ask for this OTP.-ARS STEELS"),
  // WhatsApp codes for admins, sent when the key is there. The template is the approved one that the other ARS systems use.
  CEOITBOX_API_KEY: z.string().optional(),
  CEOITBOX_PHONE_ID: z.string().optional(),
  CEOITBOX_TEMPLATE: z.string().default('wa_login_otp_v1'),
  CEOITBOX_LANGUAGE: z.string().default('en'),
  OTP_EXPIRY_SECONDS: z.coerce.number().int().min(60).max(1800).default(300),
  OTP_RESEND_SECONDS: z.coerce.number().int().min(15).max(600).default(30),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  OTP_HOURLY_PER_MOBILE: z.coerce.number().int().min(1).max(50).default(5),
  // Generous, because every visitor at a dealer may share one connection.
  OTP_HOURLY_PER_IP: z.coerce.number().int().min(1).max(10_000).default(300),
  // The API prepares its database when it starts and sends waiting leads by itself. For hosts without a command line or cron.
  SELF_SERVICE: z.stringbool().default(false),
  // The website's server.js, when this app also serves the website. The package sets it.
  WEBSITE_SERVER: z.string().optional(),
  // Only used when there is no Super Admin yet.
  FIRST_ADMIN_NAME: z.string().optional(),
  FIRST_ADMIN_MOBILE: z.string().optional(),
  // For signing in with Google. Also added to a first Super Admin who has no email address yet.
  FIRST_ADMIN_EMAIL: z.email().optional(),
  // Salesforce My Domain address and the client credentials of a connected app. The other Salesforce settings are in the admin site.
  SALESFORCE_LOGIN_URL: z.string().refine(isOrigin, 'must be an address without a path, such as https://yourcompany.my.salesforce.com').optional(),
  SALESFORCE_CLIENT_ID: z.string().optional(),
  SALESFORCE_CLIENT_SECRET: z.string().optional(),
  SALESFORCE_API_VERSION: z.string().regex(/^v\d{2,3}\.0$/, 'must look like v68.0').default('v68.0'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
}).superRefine((c, ctx) => {
  if (c.MOBILE_HASH_KEY.equals(c.MOBILE_ENCRYPTION_KEY))
    ctx.addIssue({ code: 'custom', path: ['MOBILE_ENCRYPTION_KEY'], message: 'must differ from MOBILE_HASH_KEY' });
  if (c.NODE_ENV === 'production' && !c.WEB_ORIGIN.startsWith('https://'))
    ctx.addIssue({ code: 'custom', path: ['WEB_ORIGIN'], message: 'must use https in production' });
  if (c.NODE_ENV === 'production' && c.SMS_PROVIDER === 'file')
    ctx.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'file is for local testing only' });
  if (c.SMS_PROVIDER === 'smartping')
    for (const name of ['SMARTPING_USERNAME', 'SMARTPING_PASSWORD', 'SMARTPING_SENDER_ID', 'SMARTPING_TEMPLATE_ID'] as const)
      if (!c[name]) ctx.addIssue({ code: 'custom', path: [name], message: 'is needed when SMS_PROVIDER is smartping' });
  if (c.SMS_PROVIDER === 'relay') {
    if (!c.SMS_RELAY_KEY) ctx.addIssue({ code: 'custom', path: ['SMS_RELAY_KEY'], message: 'is needed when SMS_PROVIDER is relay' });
    // The key, mobile numbers and codes go to this address.
    if (!/^https:\/\/[a-z0-9.-]+\/[\w./-]+\.php$/i.test(c.SMS_RELAY_URL ?? '') && !(c.NODE_ENV === 'test' && c.SMS_RELAY_URL?.startsWith('http://127.0.0.1:')))
      ctx.addIssue({ code: 'custom', path: ['SMS_RELAY_URL'], message: 'must be the full address of the relay, https://.../bigday-sms.php' });
  }
  const salesforce = [c.SALESFORCE_LOGIN_URL, c.SALESFORCE_CLIENT_ID, c.SALESFORCE_CLIENT_SECRET].filter(Boolean).length;
  if (salesforce > 0 && salesforce < 3)
    ctx.addIssue({ code: 'custom', path: ['SALESFORCE_LOGIN_URL'], message: 'fill in the address, client ID and client secret together, or none of them' });
  // The secret and customer details go to this address.
  if (c.SALESFORCE_LOGIN_URL && !/^https:\/\/[a-z0-9.-]+\.my\.salesforce\.com$/.test(c.SALESFORCE_LOGIN_URL) && !(c.NODE_ENV === 'test' && c.SALESFORCE_LOGIN_URL.startsWith('http://127.0.0.1:')))
    ctx.addIssue({ code: 'custom', path: ['SALESFORCE_LOGIN_URL'], message: 'must be the My Domain address, ending in .my.salesforce.com' });
  if (c.FIREBASE_AUTH_EMULATOR && (c.NODE_ENV === 'production' || !c.FIREBASE_PROJECT_ID?.startsWith('demo-')))
    ctx.addIssue({ code: 'custom', path: ['FIREBASE_AUTH_EMULATOR'], message: 'needs a project ID starting with demo- and is never allowed in production' });
});
export type AppConfig = z.output<typeof schema>;

/** GoDaddy Node.js Hosting gives its database as five separate settings. */
function databaseUrl(env: NodeJS.ProcessEnv): string | undefined {
  const { DATABASE_URL, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = env;
  if (DATABASE_URL || !DB_HOST || !DB_NAME || !DB_USER) return DATABASE_URL;
  return `mysql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD ?? '')}@${DB_HOST}:${DB_PORT || 3306}/${encodeURIComponent(DB_NAME)}?allowPublicKeyRetrieval=true`;
}

/** Stops the app at start-up if a setting is wrong. Names the setting but never prints its value. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = schema.safeParse(Object.fromEntries(Object.entries({ ...env, DATABASE_URL: databaseUrl(env) }).filter(([, v]) => v !== undefined && v !== '')));
  if (result.success) return result.data;
  throw new Error('Invalid settings:\n' + result.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n'));
}
