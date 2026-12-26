import { Inject, Injectable, Logger } from '@nestjs/common';
import { SECRET_SETTINGS, SETTING_SECTIONS, type SecretSetting, type SettingName, type SettingSection, type SettingsView, type SettingValue } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import type { Request } from 'express';
import type { AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import { CONFIG, problemsIn, settingShape, type AppConfig } from '../common/config.js';
import { CryptoService } from '../common/crypto.service.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';

const KEY = 'app';
/** Another copy of the API notices a change within this time. */
const FRESH_MS = 5000;
/** null: emptied on purpose, so the default applies instead of the value from the hosting page. Secrets are encrypted. */
type Saved = Partial<Record<SettingName, SettingValue>>;
const ALL = Object.values(SETTING_SECTIONS).flat() as SettingName[];
const isSecret = (name: SettingName): name is SecretSetting => (SECRET_SETTINGS as readonly string[]).includes(name);
/** A secret goes to this address. Whoever changes the address must know the secret, or it could be sent to someone else. */
const SENT_TO: Partial<Record<SettingName, SecretSetting>> = { SMS_RELAY_URL: 'SMS_RELAY_KEY', SALESFORCE_LOGIN_URL: 'SALESFORCE_CLIENT_SECRET' };

/** The settings in use: those saved by a Super Admin, over those of the hosting page, over the defaults. */
@Injectable()
export class SettingsService {
  private readonly logger = new Logger('Settings');
  private known: { config: AppConfig; until: number } | null = null;
  constructor(private readonly database: DatabaseService, private readonly crypto: CryptoService, @Inject(CONFIG) private readonly base: AppConfig) {}

  async current(): Promise<AppConfig> {
    if (this.known && this.known.until > Date.now()) return this.known.config;
    const config = this.base.IGNORE_SAVED_SETTINGS ? this.base : this.apply(await this.saved(this.database.client));
    this.known = { config, until: Date.now() + FRESH_MS };
    return config;
  }

  async view(): Promise<SettingsView> {
    const config = this.apply(await this.saved(this.database.client));
    const values = Object.fromEntries(ALL.filter(n => !isSecret(n)).map(n => [n, config[n] ?? null]));
    return { values: values as SettingsView['values'], secrets: Object.fromEntries(SECRET_SETTINGS.map(n => [n, !!config[n]])) as SettingsView['secrets'], ignored: this.base.IGNORE_SAVED_SETTINGS };
  }

  /** Saves one section. A secret that is left empty keeps its value. */
  async save(section: SettingSection, input: Record<string, unknown>, admin: AdminAccess, req: Request, audit: AuditService): Promise<SettingsView> {
    const names = SETTING_SECTIONS[section] as readonly SettingName[];
    const fields: Record<string, string> = {};
    const given: Saved = {};
    for (const name of names) {
      const raw = input[name];
      const value = typeof raw === 'string' ? raw.trim().replace(/\r\n/g, '\n') : raw;
      if (isSecret(name) && (value === undefined || value === '')) continue;
      if (typeof this.default(name) === 'boolean') {
        if (typeof value === 'boolean') given[name] = value; else fields[name] = 'Choose on or off.';
        continue;
      }
      if (value === undefined || value === null || value === '') { given[name] = null; continue; }
      const checked = typeof value === 'string' || typeof value === 'number' ? settingShape[name].safeParse(String(value)) : null;
      if (!checked?.success) fields[name] = sentence(checked?.error.issues[0]?.message ?? 'is not valid');
      else if (String(checked.data).length > 4000) fields[name] = 'This is too long.';
      else given[name] = checked.data as SettingValue;
    }
    if (Object.keys(fields).length) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', fields);
    // Emptying the boxes that can be seen disconnects Salesforce.
    if (section === 'salesforce' && given.SALESFORCE_LOGIN_URL === null && given.SALESFORCE_CLIENT_ID === null) given.SALESFORCE_CLIENT_SECRET ??= null;
    await retryDeadlock(() => this.database.client.$transaction(async tx => {
      // One change at a time, so that two sections saved together both stay.
      await tx.$queryRaw`SELECT \`key\` FROM system_settings WHERE \`key\` = ${KEY} FOR UPDATE`;
      const saved = await this.saved(tx);
      const before = this.apply(saved);
      const next: Saved = { ...saved, ...Object.fromEntries(Object.entries(given).map(([n, v]) => [n, isSecret(n as SettingName) && v !== null ? this.crypto.encrypt(String(v)) : v])) };
      const after = this.apply(next);
      for (const [address, secret] of Object.entries(SENT_TO) as [SettingName, SecretSetting][])
        if (names.includes(address) && after[address] && before[secret] && before[address] !== after[address] && given[secret] === undefined) fields[secret] = 'The address has changed. Enter this again, so that it is not sent to the wrong place.';
      for (const { path, message } of problemsIn(after)) if (names.includes(path as SettingName)) fields[path] ??= sentence(message);
      if (Object.keys(fields).length) throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', fields);
      await this.keepTheDoorOpen(tx, after);
      const value = next as Prisma.InputJsonObject;
      await tx.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } });
      const shown = (c: AppConfig) => Object.fromEntries(names.filter(n => !isSecret(n)).map(n => [n, c[n] ?? null]));
      const secrets = Object.fromEntries(SECRET_SETTINGS.filter(n => given[n] !== undefined).map(n => [n, 'changed']));
      await audit.record(tx, req, { action: 'settings.update', entityType: 'setting', entityId: section, actorUserId: admin.userId, before: shown(before) as Prisma.InputJsonObject, after: { ...shown(after), ...secrets } as Prisma.InputJsonObject });
    }));
    this.known = null;
    return this.view();
  }

  /** At least one way must be left for a Super Admin to sign in. Whether it works can only be tried out. */
  private async keepTheDoorOpen(tx: Prisma.TransactionClient, c: AppConfig): Promise<void> {
    if ((c.ADMIN_SMS && c.SMS_PROVIDER !== 'none') || (c.ADMIN_WHATSAPP && c.CEOITBOX_API_KEY) || (c.FIREBASE_PROJECT_ID && c.ADMIN_FIREBASE_PHONE)) return;
    if (c.FIREBASE_PROJECT_ID && c.ADMIN_GOOGLE && await tx.user.count({ where: { status: 'ACTIVE', email: { not: null }, roles: { some: { role: { code: 'SUPER_ADMIN' } } } } })) return;
    throw new AppError('CONFLICT', 409, 'Nothing was saved. After this change no Super Admin could sign in any more. Keep at least one way of signing in that is set up; for Google, a Super Admin needs an email address.');
  }

  private async saved(db: Pick<Prisma.TransactionClient, 'systemSetting'>): Promise<Saved> {
    return ((await db.systemSetting.findUnique({ where: { key: KEY } }))?.value ?? {}) as Saved;
  }
  private default(name: SettingName): unknown {
    const result = settingShape[name].safeParse(undefined);
    return result.success ? result.data : undefined;
  }
  private apply(saved: Saved): AppConfig {
    const config: Record<string, unknown> = { ...this.base };
    for (const name of ALL) {
      const value = saved[name];
      if (value === undefined) continue;
      if (value === null) config[name] = this.default(name);
      else if (!isSecret(name)) config[name] = value;
      else {
        // With other keys on the hosting page a saved secret cannot be read. The rest must go on working.
        try { config[name] = this.crypto.decrypt(String(value)); } catch { config[name] = undefined; this.logger.error(`${name} cannot be read. Enter it again under Settings.`); }
      }
    }
    return config as AppConfig;
  }
}

/** The messages of config.ts are written to follow the name of a setting. */
const sentence = (message: string) => {
  const text = message.replace(/ when SMS_PROVIDER is \w+$/, ' for this way of sending');
  return `${/^(is|must|needs|has)\b/.test(text) ? `This ${text}` : text[0]!.toUpperCase() + text.slice(1)}${/[.!]$/.test(text) ? '' : '.'}`;
};
