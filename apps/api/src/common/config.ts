import { DEFAULT_CONSENT, DEFAULT_PRIVACY, SETTING_LIMITS } from '@bigday/shared-types';
import { z } from 'zod';

export const CONFIG = Symbol('CONFIG');

const key = z.string().transform((value, ctx) => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 32) return bytes;
  ctx.addIssue({ code: 'custom', message: 'must be 32 bytes in base64' });
  return z.NEVER;
});
const isOrigin = (v: string) => URL.canParse(v) && new URL(v).origin === v;

/** A whole number within the limits that the admin site shows too. */
function number(name: keyof typeof SETTING_LIMITS, normal: number) {
  const [min, max] = SETTING_LIMITS[name];
  const message = `must be a whole number from ${min} to ${max}`;
  return z.coerce.number(message).int(message).min(min, message).max(max, message).default(normal);
}
const text = (max: number) => z.string().trim().max(max, `must have ${max} characters or fewer`);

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
  // The website is built with these two. Only needed here after they are changed in the admin site.
  FIREBASE_WEB_API_KEY: z.string().regex(/^[\w-]{10,100}$/, 'is not a Firebase web API key').optional(),
  FIREBASE_AUTH_DOMAIN: z.string().regex(/^[a-z0-9-]+\.firebaseapp\.com$/, 'must end in .firebaseapp.com').optional(),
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
  // The WhatsApp message to a customer who received a gift. Its two buttons are part of the approved template and lead to /join and /website here,
  // because WhatsApp refuses templates with buttons that link to WhatsApp itself.
  GIFT_MESSAGE: z.stringbool().default(false),
  GIFT_MESSAGE_TEMPLATE: z.string().regex(/^[a-z0-9_]{1,512}$/, 'may only have small letters, numbers and _').optional(),
  GIFT_MESSAGE_LANGUAGE: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'must look like en or en_US').default('en'),
  COMMUNITY_LINK: z.string().regex(/^https:\/\/(chat\.whatsapp\.com|(www\.)?whatsapp\.com\/channel)\/[\w-]+\/?(\?[\w=&%.-]*)?$/, 'must be an invitation link that starts with https://chat.whatsapp.com/').optional(),
  WEBSITE_LINK: z.string().refine(v => URL.canParse(v) && new URL(v).protocol === 'https:' && !new URL(v).username, 'must be a full address that starts with https://').optional(),
  OTP_EXPIRY_SECONDS: number('OTP_EXPIRY_SECONDS', 300),
  OTP_RESEND_SECONDS: number('OTP_RESEND_SECONDS', 30),
  OTP_MAX_ATTEMPTS: number('OTP_MAX_ATTEMPTS', 5),
  OTP_HOURLY_PER_MOBILE: number('OTP_HOURLY_PER_MOBILE', 5),
  // Generous, because every visitor at a dealer may share one connection.
  OTP_HOURLY_PER_IP: number('OTP_HOURLY_PER_IP', 300),
  CUSTOMER_SESSION_MINUTES: number('CUSTOMER_SESSION_MINUTES', 30),
  // Used codes and ended customer sessions hold encrypted mobile numbers. They are deleted after this many days.
  KEEP_CODES_DAYS: number('KEEP_CODES_DAYS', 7),
  // Which ways of signing in are offered to admins, once they are set up.
  ADMIN_SMS: z.stringbool().default(true),
  ADMIN_WHATSAPP: z.stringbool().default(true),
  ADMIN_GOOGLE: z.stringbool().default(true),
  ADMIN_FIREBASE_PHONE: z.stringbool().default(true),
  ADMIN_SIGN_INS_PER_15_MINUTES: number('ADMIN_SIGN_INS_PER_15_MINUTES', 30),
  ADMIN_SESSION_HOURS: number('ADMIN_SESSION_HOURS', 12),
  ADMIN_IDLE_MINUTES: number('ADMIN_IDLE_MINUTES', 120),
  // Texts on the customer's registration page.
  CONSENT_TEXT: text(500).default(DEFAULT_CONSENT),
  PRIVACY_TEXT: text(4000).default(DEFAULT_PRIVACY),
  // In the other languages. Empty: the standard translation, or the English text above if that is not the standard one.
  CONSENT_TEXT_TA: text(500).optional(), PRIVACY_TEXT_TA: text(4000).optional(),
  CONSENT_TEXT_ML: text(500).optional(), PRIVACY_TEXT_ML: text(4000).optional(),
  CONSENT_TEXT_KN: text(500).optional(), PRIVACY_TEXT_KN: text(4000).optional(),
  CONSENT_TEXT_TE: text(500).optional(), PRIVACY_TEXT_TE: text(4000).optional(),
  // A way back in if saved settings lock everyone out: the settings saved in the admin site are then not used.
  IGNORE_SAVED_SETTINGS: z.stringbool().default(false),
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
  // Usually long enough for the spin, so that Salesforce gets the gift with the lead.
  LEAD_WAIT_MINUTES: number('LEAD_WAIT_MINUTES', 10),
  SALESFORCE_API_VERSION: z.string().regex(/^v\d{2,3}\.0$/, 'must look like v68.0').default('v68.0'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});
type Checked = z.output<typeof schema>;
/** What each setting may be, on its own. */
export const settingShape = schema.shape;

/** Settings that must fit together. Used at start-up and when a Super Admin saves settings. */
export function problemsIn(c: Checked): { path: string; message: string }[] {
  const problems: { path: string; message: string }[] = [];
  const ctx = { addIssue: ({ path, message }: { code: 'custom'; path: [string]; message: string }) => { problems.push({ path: path[0], message }); } };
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
  if (c.GIFT_MESSAGE) {
    if (!c.GIFT_MESSAGE_TEMPLATE) ctx.addIssue({ code: 'custom', path: ['GIFT_MESSAGE_TEMPLATE'], message: 'is needed to send the message' });
    else if (!c.CEOITBOX_API_KEY) ctx.addIssue({ code: 'custom', path: ['GIFT_MESSAGE_TEMPLATE'], message: 'needs the CEOITBox API key first, under WhatsApp' });
    // Without them a button of the message would lead nowhere.
    if (!c.WEBSITE_LINK) ctx.addIssue({ code: 'custom', path: ['WEBSITE_LINK'], message: 'is needed for the button in the message' });
  }
  const salesforce = [c.SALESFORCE_LOGIN_URL, c.SALESFORCE_CLIENT_ID, c.SALESFORCE_CLIENT_SECRET].filter(Boolean).length;
  if (salesforce > 0 && salesforce < 3)
    ctx.addIssue({ code: 'custom', path: ['SALESFORCE_LOGIN_URL'], message: 'fill in the address, client ID and client secret together, or none of them' });
  // The secret and customer details go to this address.
  if (c.SALESFORCE_LOGIN_URL && !/^https:\/\/[a-z0-9.-]+\.my\.salesforce\.com$/.test(c.SALESFORCE_LOGIN_URL) && !(c.NODE_ENV === 'test' && c.SALESFORCE_LOGIN_URL.startsWith('http://127.0.0.1:')))
    ctx.addIssue({ code: 'custom', path: ['SALESFORCE_LOGIN_URL'], message: 'must be the My Domain address, ending in .my.salesforce.com' });
  if (c.FIREBASE_AUTH_EMULATOR && (c.NODE_ENV === 'production' || !c.FIREBASE_PROJECT_ID?.startsWith('demo-')))
    ctx.addIssue({ code: 'custom', path: ['FIREBASE_AUTH_EMULATOR'], message: 'needs a project ID starting with demo- and is never allowed in production' });
  return problems;
}
export type AppConfig = Checked;

/** GoDaddy Node.js Hosting gives its database as five separate settings. */
function databaseUrl(env: NodeJS.ProcessEnv): string | undefined {
  const { DATABASE_URL, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = env;
  if (DATABASE_URL || !DB_HOST || !DB_NAME || !DB_USER) return DATABASE_URL;
  return `mysql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD ?? '')}@${DB_HOST}:${DB_PORT || 3306}/${encodeURIComponent(DB_NAME)}?allowPublicKeyRetrieval=true`;
}

/** Stops the app at start-up if a setting is wrong. Names the setting but never prints its value. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = schema.safeParse(Object.fromEntries(Object.entries({ ...env, DATABASE_URL: databaseUrl(env) }).filter(([, v]) => v !== undefined && v !== '')));
  const problems = result.success ? problemsIn(result.data) : result.error.issues.map(i => ({ path: i.path.join('.'), message: i.message }));
  if (result.success && !problems.length) return result.data;
  throw new Error('Invalid settings:\n' + problems.map(p => `  ${p.path}: ${p.message}`).join('\n'));
}
