import type { SalesforceSettings, SyncRun } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';

export const SETTINGS_KEY = 'salesforce';
export const RUN_KEY = 'salesforce.lastRun';
/** lengths: how long each Lead field may be, read from Salesforce when sending was switched on. */
export interface StoredSettings { settings: SalesforceSettings; lengths: Record<string, number> }

/** A starting point using fields that exist on the ARS Lead object. The external ID field has to be made first, so it is empty. */
const START: SalesforceSettings = {
  enabled: false, externalIdField: null, maxAttempts: 8,
  fields: [
    { field: 'LastName', source: 'name', value: null }, { field: 'Company', source: 'fixed', value: 'Individual' }, { field: 'MobilePhone', source: 'mobile', value: null },
    { field: 'City', source: 'city', value: null }, { field: 'LeadSource', source: 'fixed', value: 'Customer Event' }, { field: 'Lead_Date__c', source: 'registeredOn', value: null }, { field: 'Remarks__c', source: 'summary', value: null },
  ],
};
type Db = Pick<Prisma.TransactionClient, 'systemSetting'>;
export async function readSettings(db: Db): Promise<StoredSettings> {
  const row = await db.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
  return (row?.value as unknown as StoredSettings | undefined) ?? { settings: START, lengths: {} };
}
export async function readLastRun(db: Db): Promise<SyncRun | null> {
  return ((await db.systemSetting.findUnique({ where: { key: RUN_KEY } }))?.value as unknown as SyncRun | undefined) ?? null;
}
