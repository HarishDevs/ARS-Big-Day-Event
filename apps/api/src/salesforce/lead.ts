import type { RegistrationField, SalesforceSettings, SalesforceSource } from '@bigday/shared-types';
import type { Prisma } from '@bigday/database';
import type { LeadField } from './client.js';

export const leadInclude = {
  participation: { include: { customer: { select: { mobileEncrypted: true } }, spinResult: { select: { giftName: true } }, campaignDealer: { select: { campaign: { select: { code: true, name: true, registrationConfig: true } }, dealer: { select: { code: true, name: true } } } } } },
} satisfies Prisma.CustomerLeadInclude;
export type LeadRow = Prisma.CustomerLeadGetPayload<{ include: typeof leadInclude }>;

/** The lead as Salesforce receives it. Empty answers are left out. */
export function buildLead(lead: LeadRow, mobile: string, { fields }: SalesforceSettings, lengths: Record<string, number>, timeZone: string): Record<string, string> {
  const { participation: p, customerName, customerType, city } = lead;
  const { campaign, dealer } = p.campaignDealer;
  const extra = (lead.extraFields ?? {}) as Record<string, string>;
  const questions = (campaign.registrationConfig ?? []) as unknown as RegistrationField[];
  const label = (key: string) => questions.find(q => q.key === key)?.label ?? key;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(p.createdAt);
  const gift = p.spinResult?.giftName ?? null;
  const summary = [
    ['Campaign', `${campaign.name} (${campaign.code})`], ['Dealer', `${dealer.name} (${dealer.code})`], ['Reference', p.reference], ['Registered on', day],
    ['Gift won', gift ?? 'Has not spun'], ['Accepted the terms', 'Yes'], ['Customer type', customerType], ['City', city], ...Object.entries(extra).map(([key, value]) => [label(key), value]),
  ].filter(([, value]) => value).map(([name, value]) => `${name}: ${value}`).join('\n');
  const values: Record<Exclude<SalesforceSource, 'fixed'>, string | null> = {
    name: customerName, mobile: mobile.slice(-10), mobileIntl: mobile, city, customerType, registeredOn: day, reference: p.reference,
    campaign: campaign.name, campaignCode: campaign.code, dealer: dealer.name, dealerCode: dealer.code, gift, summary,
  };
  const record: Record<string, string> = {};
  for (const { field, source, value } of fields) {
    const text = source === 'fixed' ? value : values[source];
    if (text) record[field] = lengths[field] ? text.slice(0, lengths[field]) : text;
  }
  return record;
}

const TEXT = ['string', 'textarea', 'phone', 'picklist', 'combobox', 'email', 'url'];
/** Compares the settings with the real Lead fields. Returns what is wrong, in words an administrator can act on. */
export function checkFields(settings: SalesforceSettings, fields: LeadField[]): { problems: string[]; lengths: Record<string, number> } {
  const problems: string[] = [];
  const lengths: Record<string, number> = {};
  const find = (name: string) => fields.find(f => f.name.toLowerCase() === name.toLowerCase());
  if (settings.externalIdField) {
    const f = find(settings.externalIdField);
    if (!f) problems.push(`${settings.externalIdField} does not exist on Lead, or the Salesforce user cannot see it.`);
    else if (f.type !== 'string' || !f.externalId || !f.unique || !f.createable || f.length < 11) problems.push(`${f.name} must be a text field of 11 characters or more, marked External ID and Unique, that the Salesforce user can edit.`);
  } else problems.push('Enter the external ID field.');
  for (const { field, source, value } of settings.fields) {
    const f = find(field);
    if (!f) { problems.push(`${field} does not exist on Lead, or the Salesforce user cannot see it.`); continue; }
    if (f.length) lengths[field] = f.length;
    if (!f.createable || !f.updateable) problems.push(`${field} cannot be filled in by the Salesforce user.`);
    else if (source === 'fixed') {
      if (f.type === 'picklist' && f.restrictedPicklist && !f.picklistValues.some(v => v.active && v.value === value)) problems.push(`${field} does not offer the choice "${value}".`);
      else if (![...TEXT, 'reference'].includes(f.type)) problems.push(`${field} is not a text field.`);
    } else if (!TEXT.includes(f.type) && !(source === 'registeredOn' && f.type === 'date')) problems.push(`${field} is not a text field.`);
    else if (f.type === 'picklist' && f.restrictedPicklist) problems.push(`${field} accepts only its own choices, so it needs a fixed text.`);
  }
  const used = new Set(settings.fields.filter(f => f.source !== 'city' && f.source !== 'customerType' && f.source !== 'gift').map(f => f.field.toLowerCase()));
  for (const f of fields)
    if (f.createable && !f.nillable && !f.defaultedOnCreate && f.type !== 'boolean' && !used.has(f.name.toLowerCase()) && f.name.toLowerCase() !== settings.externalIdField?.toLowerCase()) problems.push(`${f.name} is required by Salesforce and must always have a value.`);
  return { problems, lengths };
}
