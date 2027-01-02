// What a host without a command line or cron needs: the API prepares its own database and sends its own leads.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplicationContext } from '@nestjs/common';
import { createDatabase, databaseIsSupported, migrate, seedRoles } from '@bigday/database';
import type { AppConfig } from './common/config.js';
import { CryptoService } from './common/crypto.service.js';
import { GiftMessages } from './collections/gift-messages.service.js';
import { CustomerAuthService } from './customer-auth/customer-auth.service.js';
import type { DatabaseService } from './database/database.module.js';
import { StockService } from './inventory/stock.service.js';
import { SalesforceSync } from './salesforce/sync.service.js';
import { SettingsService } from './settings/settings.service.js';
import { addFirstEmail, createSuperAdmin } from './users/first-admin.js';

/** In a release the migrations are next to the code; in the project they belong to the database package. */
const MIGRATIONS = ['../../../migrations', '../../../packages/database/prisma/migrations'].map(p => fileURLToPath(new URL(p, import.meta.url))).find(existsSync)!;

/** Runs before the API answers anybody. Safe to repeat, and safe when two copies start at once. If it throws, the API must not start. */
export async function prepareDatabase(config: AppConfig, say: (line: string) => void = console.log): Promise<void> {
  const db = createDatabase(config.DATABASE_URL, 1);
  let used = config;
  try {
    const [row] = await db.$queryRaw<{ v: string }[]>`SELECT VERSION() AS v`;
    if (!databaseIsSupported(row!.v)) throw new Error(`Database ${row!.v} is too old. MySQL 8.0.16 or MariaDB 10.2.1 is needed.`);
    // After going back to an earlier version the database is newer than the code. Changes only add, so that works.
    await migrate(config.DATABASE_URL, MIGRATIONS, true, { allowNewer: true, afterwards: async ({ pending, unknown }) => {
      say(`Database ${row!.v}. ${pending.length ? `Applied: ${pending.map(p => p.name).join(', ')}` : 'The tables are up to date.'}`);
      if (unknown.length) say(`The database has changes from a newer version: ${unknown.join(', ')}`);
      await seedRoles(db);
      if (!await db.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPER_ADMIN' } } } } })) {
        if (config.FIRST_ADMIN_MOBILE) {
          try {
            await createSuperAdmin(db, new CryptoService(config), { name: config.FIRST_ADMIN_NAME, mobile: config.FIRST_ADMIN_MOBILE, email: config.FIRST_ADMIN_EMAIL }, 'first start');
            say('Super Admin created. Remove the FIRST_ADMIN settings.');
          } catch (error) { say(`The Super Admin was not created. ${(error as Error).message}`); }
        } else say('There is no Super Admin yet. Set FIRST_ADMIN_NAME and FIRST_ADMIN_MOBILE, then start again.');
      } else if (config.FIRST_ADMIN_MOBILE) {
        try {
          if (config.FIRST_ADMIN_EMAIL && await addFirstEmail(db, new CryptoService(config), { mobile: config.FIRST_ADMIN_MOBILE, email: config.FIRST_ADMIN_EMAIL })) say('The email address was added to the Super Admin.');
        } catch { say('The email address was not added to the Super Admin. Another user may have it.'); }
        say('There is a Super Admin. Remove the FIRST_ADMIN settings.');
      }
    } });
    used = await new SettingsService({ client: db } as DatabaseService, new CryptoService(config), config).current();
  } finally { await db.$disconnect(); }
  if (config.IGNORE_SAVED_SETTINGS) say('IGNORE_SAVED_SETTINGS is on: the settings saved in the admin site are not used.');
  if (used.SMS_PROVIDER === 'none') say('No SMS gateway: customers cannot get a code.');
  const ways = [used.ADMIN_SMS && used.SMS_PROVIDER !== 'none' && 'SMS', used.ADMIN_WHATSAPP && used.CEOITBOX_API_KEY && 'WhatsApp', used.FIREBASE_PROJECT_ID && (used.ADMIN_GOOGLE || used.ADMIN_FIREBASE_PHONE) && 'Google and Firebase'].filter(Boolean);
  say(`Admins can sign in with: ${ways.join(', ') || 'nothing is set up'}.`);
  if (!used.SALESFORCE_LOGIN_URL) say('Salesforce is not set up: leads wait in the queue.');
}

/** Sends waiting leads every few minutes. Several copies may do this at once: each lead is claimed by one. */
export function sendLeadsRegularly(app: INestApplicationContext, every = 5 * 60_000): () => void {
  const sync = app.get(SalesforceSync, { strict: false });
  return regularly('leads', every, () => sync.run({ leads: 200, seconds: 200 }));
}
/** WhatsApp messages that did not get through the first time. */
export function sendGiftMessagesRegularly(app: INestApplicationContext, every = 60_000): () => void {
  const messages = app.get(GiftMessages, { strict: false });
  return regularly('gift messages', every, () => messages.run());
}
/** Ends reservations that were not collected in time, so that nobody has to wait for it after a quiet night. Stops after 1,000 and carries on a minute later. */
export function endReservationsRegularly(app: INestApplicationContext, every = 60_000): () => void {
  const stock = app.get(StockService, { strict: false });
  return regularly('expired reservations', every, async () => { for (let i = 0; i < 20 && await stock.expireDue(); i++); });
}
/** Deletes old codes and customer sessions. At most 20 parts at a time; the rest follows ten minutes later. */
export function forgetOldCodesRegularly(app: INestApplicationContext, every = 10 * 60_000): () => void {
  const codes = app.get(CustomerAuthService, { strict: false });
  return regularly('old codes', every, async () => { for (let i = 0; i < 20 && await codes.forgetOld(); i++); });
}
function regularly(what: string, every: number, work: () => Promise<unknown>): () => void {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await work(); } catch (error) { console.error(`Regular work (${what}) failed: ${(error as Error).name}`); } finally { busy = false; }
  }, every);
  timer.unref();
  return () => clearInterval(timer);
}
