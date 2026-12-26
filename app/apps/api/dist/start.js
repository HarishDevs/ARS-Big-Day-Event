// What a host without a command line or cron needs: the API prepares its own database and sends its own leads.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDatabase, databaseIsSupported, migrate, seedRoles } from '@bigday/database';
import { CryptoService } from './common/crypto.service.js';
import { SalesforceSync } from './salesforce/sync.service.js';
import { createSuperAdmin } from './users/first-admin.js';
/** In a release the migrations are next to the code; in the project they belong to the database package. */
const MIGRATIONS = ['../../../migrations', '../../../packages/database/prisma/migrations'].map(p => fileURLToPath(new URL(p, import.meta.url))).find(existsSync);
/** Runs before the API answers anybody. Safe to repeat, and safe when two copies start at once. If it throws, the API must not start. */
export async function prepareDatabase(config, say = console.log) {
    const db = createDatabase(config.DATABASE_URL, 1);
    try {
        const [row] = await db.$queryRaw `SELECT VERSION() AS v`;
        if (!databaseIsSupported(row.v))
            throw new Error(`Database ${row.v} is too old. MySQL 8.0.16 or MariaDB 10.2.1 is needed.`);
        // After going back to an earlier version the database is newer than the code. Changes only add, so that works.
        await migrate(config.DATABASE_URL, MIGRATIONS, true, { allowNewer: true, afterwards: async ({ pending, unknown }) => {
                say(`Database ${row.v}. ${pending.length ? `Applied: ${pending.map(p => p.name).join(', ')}` : 'The tables are up to date.'}`);
                if (unknown.length)
                    say(`The database has changes from a newer version: ${unknown.join(', ')}`);
                await seedRoles(db);
                if (!await db.user.count({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPER_ADMIN' } } } } })) {
                    if (config.FIRST_ADMIN_MOBILE) {
                        try {
                            await createSuperAdmin(db, new CryptoService(config), { name: config.FIRST_ADMIN_NAME, mobile: config.FIRST_ADMIN_MOBILE }, 'first start');
                            say('Super Admin created. Remove FIRST_ADMIN_NAME and FIRST_ADMIN_MOBILE from the settings.');
                        }
                        catch (error) {
                            say(`The Super Admin was not created. ${error.message}`);
                        }
                    }
                    else
                        say('There is no Super Admin yet. Set FIRST_ADMIN_NAME and FIRST_ADMIN_MOBILE, then start again.');
                }
                else if (config.FIRST_ADMIN_MOBILE)
                    say('There is a Super Admin. Remove FIRST_ADMIN_NAME and FIRST_ADMIN_MOBILE from the settings.');
            } });
    }
    finally {
        await db.$disconnect();
    }
    if (!config.FIREBASE_PROJECT_ID)
        say('Firebase is not set up: nobody can sign in to the admin site.');
    if (config.SMS_PROVIDER === 'none')
        say('No SMS gateway: customers cannot get a code.');
    if (!config.SALESFORCE_LOGIN_URL)
        say('Salesforce is not set up: leads wait in the queue.');
}
/** Sends waiting leads every few minutes. Several copies may do this at once: each lead is claimed by one. */
export function sendLeadsRegularly(app, every = 5 * 60_000) {
    const sync = app.get(SalesforceSync, { strict: false });
    let busy = false;
    const timer = setInterval(async () => {
        if (busy)
            return;
        busy = true;
        try {
            await sync.run({ leads: 200, seconds: 200 });
        }
        catch (error) {
            console.error(`Sending leads failed: ${error.name}`);
        }
        finally {
            busy = false;
        }
    }, every);
    timer.unref();
    return () => clearInterval(timer);
}
//# sourceMappingURL=start.js.map