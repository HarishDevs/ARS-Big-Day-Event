export const SETTINGS_KEY = 'salesforce';
export const RUN_KEY = 'salesforce.lastRun';
/** A starting point using fields that exist on the ARS Lead object. The external ID field has to be made first, so it is empty. */
const START = {
    enabled: false, externalIdField: null, maxAttempts: 8,
    fields: [
        { field: 'LastName', source: 'name', value: null }, { field: 'Company', source: 'fixed', value: 'Individual' }, { field: 'MobilePhone', source: 'mobile', value: null },
        { field: 'City', source: 'city', value: null }, { field: 'LeadSource', source: 'fixed', value: 'Customer Event' }, { field: 'Lead_Date__c', source: 'registeredOn', value: null }, { field: 'Remarks__c', source: 'summary', value: null },
    ],
};
export async function readSettings(db) {
    const row = await db.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
    return row?.value ?? { settings: START, lengths: {} };
}
export async function readLastRun(db) {
    return (await db.systemSetting.findUnique({ where: { key: RUN_KEY } }))?.value ?? null;
}
//# sourceMappingURL=settings.js.map