import { LANGUAGES, OTHER_LANGUAGES, RECIPIENT_TYPES, type RecipientType, ROLES, type RoleCode, SALESFORCE_SOURCES, type SalesforceSource } from '@bigday/shared-types';
import { z } from 'zod';

// Zod tries out eval to work faster. The website's security policy forbids it, and Firefox then reports an error on every page.
if ('document' in globalThis) z.config({ jitless: true });

/**
 * Turns the ways people write an Indian mobile number into one form, +91XXXXXXXXXX.
 * Returns null if it is not a valid Indian mobile number.
 */
export function normalizeMobile(input: string): string | null {
  const text = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  const national = text.startsWith('+')
    ? /^91(\d{10})$/.exec(digits)?.[1]
    : /^(?:0091|91|0)?(\d{10})$/.exec(digits)?.[1];
  return national && /^[6-9]/.test(national) ? `+91${national}` : null;
}

export const maskMobile = (last4: string): string => `••••••${last4}`;

export const mobileSchema = z.string().max(24).transform((value, ctx) => {
  const mobile = normalizeMobile(value);
  if (mobile) return mobile;
  ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit mobile number.' });
  return z.NEVER;
});

/** Dealer, campaign and gift codes. */
export const codeSchema = z.string().trim().toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,39}$/, 'Use 2 to 40 letters, numbers or hyphens.');

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const roleSchema = z.enum(Object.keys(ROLES) as [RoleCode, ...RoleCode[]]);
const userFields = {
  name: z.string().trim().min(2, 'Enter the full name.').max(120),
  email: z.preprocess(v => (v === '' ? null : v), z.email('Enter a valid email address.').max(190).nullable().default(null)),
  roles: z.array(roleSchema).min(1, 'Choose at least one role.').transform(v => [...new Set(v)]),
  dealerIds: z.array(z.uuid()).max(500).default([]).transform(v => [...new Set(v)]),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
};
function checkDealers(user: { roles: RoleCode[]; dealerIds: string[] }, ctx: z.RefinementCtx): void {
  const central = user.roles.includes('CENTRAL_COORDINATOR');
  const dealer = user.roles.includes('DEALER_COORDINATOR');
  const fail = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (central && dealer) fail('roles', 'Choose either Central Coordinator or Dealer Coordinator.');
  else if (dealer && user.dealerIds.length !== 1) fail('dealerIds', 'Choose one dealer for a Dealer Coordinator.');
  else if (central && !user.dealerIds.length) fail('dealerIds', 'Choose at least one dealer.');
  else if (!central && !dealer && user.dealerIds.length) fail('dealerIds', 'Only coordinators are given dealers.');
}
export const userCreateSchema = z.object({ ...userFields, mobile: mobileSchema }).superRefine(checkDealers);
/** Leave mobile out to keep the current number. */
export const userUpdateSchema = z.object({ ...userFields, mobile: mobileSchema.optional() }).superRefine(checkDealers);
export type UserCreate = z.output<typeof userCreateSchema>;
export type UserUpdate = z.output<typeof userUpdateSchema>;

export const otpSendSchema = z.object({ campaignCode: codeSchema, dealerCode: codeSchema, mobile: mobileSchema });
export const adminOtpSendSchema = z.object({ mobile: mobileSchema, by: z.enum(['sms', 'whatsapp']).default('sms') });
export const otpVerifySchema = z.object({ verificationId: z.uuid(), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') });

const optionalText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`).nullable().default(null).transform(v => v || null);
const statusSchema = z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE');
const imageId = z.uuid().nullable().default(null);
const nameSchema = (max: number) => z.string().trim().min(2, 'Enter a name.').max(max);

/** Leave translations out of a request to keep those that are saved. */
const translations = z.partialRecord(z.enum(OTHER_LANGUAGES), z.record(z.string().max(60), z.string().trim())).optional()
  .transform(all => all && Object.fromEntries(Object.entries(all).map(([l, texts]) => [l, Object.fromEntries(Object.entries(texts ?? {}).filter(([, text]) => text))]).filter(([, texts]) => Object.keys(texts!).length)) as Partial<Record<(typeof OTHER_LANGUAGES)[number], Record<string, string>>>);
type Translatable = Record<string, { label: string; english: string | null; max: number; /** The number of lines it must have. */ lines?: number }>;
function checkTranslations(all: z.output<typeof translations>, fields: Translatable, ctx: z.RefinementCtx): void {
  for (const language of OTHER_LANGUAGES) for (const [key, text] of Object.entries(all?.[language] ?? {})) {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', path: ['translations'], message: `${LANGUAGES[language].name}: ${message}` });
    const field = Object.hasOwn(fields, key) ? fields[key]! : null;
    if (!field) fail('one of these texts does not belong here.');
    else if (!field.english) fail(`fill in the English text for "${field.label}" too, or leave the translation empty.`);
    else if (text.length > field.max) fail(`use at most ${field.max} characters for "${field.label}".`);
    else if (field.lines && linesOf(text).length !== field.lines) fail(`give "${field.label}" exactly ${field.lines} choices, one per line and in the same order.`);
  }
}
export const linesOf = (text: string): string[] => text.split('\n').map(line => line.trim()).filter(Boolean);

const dealerFields = {
  name: nameSchema(160), address: optionalText(500), city: optionalText(100), state: optionalText(100), contactPerson: optionalText(120),
  mobile: z.preprocess(v => v || null, mobileSchema.nullable()), email: userFields.email, status: statusSchema,
};
/** Codes appear in QR codes and web addresses, so they cannot be changed later. */
export const dealerUpdateSchema = z.object(dealerFields);
export const dealerCreateSchema = z.object({ code: codeSchema, ...dealerFields });

/** Lines of a file. Each is checked on its own, so that one mistake does not stop the others. check: only say what would happen. */
export const MAX_IMPORT = 50;
const importOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item).min(1).max(MAX_IMPORT), update: z.boolean().default(false), check: z.boolean().default(false) });
const cell = z.string().max(2000).default('');
/** An empty cell is not given: for a dealer or user that exists, what is saved stays. */
export const dealerImportSchema = importOf(z.object({ code: cell, name: cell, address: cell, city: cell, state: cell, contactPerson: cell, mobile: cell, email: cell, status: cell }));
export const userImportSchema = importOf(z.object({ mobile: cell, name: cell, email: cell, status: cell, roles: z.array(z.string().max(60)).max(10).default([]), dealerCodes: z.array(z.string().max(60)).max(500).default([]) }));
export type UserImport = z.output<typeof userImportSchema>;

const giftFields = {
  name: nameSchema(120), description: optionalText(500), category: optionalText(80), sku: optionalText(80), externalReference: optionalText(120),
  imageId, status: statusSchema, translations,
};
const checkGift = (g: { name: string; translations?: z.output<typeof translations> }, ctx: z.RefinementCtx) => checkTranslations(g.translations, { name: { label: 'Gift name', english: g.name, max: 120 } }, ctx);
export const giftUpdateSchema = z.object(giftFields).superRefine(checkGift);
export const giftCreateSchema = z.object({ code: codeSchema, ...giftFields }).superRefine(checkGift);

export const registrationFieldsSchema = z.array(z.object({
  key: z.string().regex(/^[a-z][a-zA-Z0-9]{1,39}$/, 'This question needs a different name.'),
  label: z.string().trim().min(2, 'Enter the question.').max(80),
  type: z.enum(['text', 'longtext', 'choice']),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
}).superRefine((field, ctx) => {
  if (['name', 'mobile', 'consent'].includes(field.key)) ctx.addIssue({ code: 'custom', message: 'Name, mobile number and consent are always asked.' });
  if (field.type === 'choice' && new Set(field.options).size < 2) ctx.addIssue({ code: 'custom', message: `Give "${field.label}" at least two different choices.` });
}).transform(f => ({ ...f, options: f.type === 'choice' ? [...new Set(f.options)] : [] }))).max(10, 'Use at most 10 extra questions.').superRefine((fields, ctx) => {
  if (new Set(fields.map(f => f.key)).size !== fields.length) ctx.addIssue({ code: 'custom', message: 'Two questions have the same name.' });
});
const dateTime = z.iso.datetime({ offset: true, error: 'Choose a date and time.' }).transform(v => new Date(v))
  // The database reads the year 0001 as 2001, and refuses years after 9999.
  .refine(d => d.getUTCFullYear() >= 2000 && d.getUTCFullYear() < 2100, 'Choose a year from 2000 to 2099.');
const campaignFields = z.object({
  name: nameSchema(160), description: optionalText(5000), startsAt: dateTime, endsAt: dateTime,
  termsAndConditions: optionalText(20_000), registrationFields: registrationFieldsSchema.default([]),
  reservationDays: z.number().int().min(1, 'Use at least 1 day.').max(365, 'Use at most 365 days.').nullable().default(null),
  winningStrategy: z.enum(['UNIFORM_ELIGIBLE', 'WEIGHTED']).default('UNIFORM_ELIGIBLE'), translations,
});
const checkCampaign = (c: z.output<typeof campaignFields>, ctx: z.RefinementCtx) => {
  if (c.endsAt <= c.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start.' });
  checkTranslations(c.translations, {
    name: { label: 'Campaign name', english: c.name, max: 160 }, description: { label: 'Description', english: c.description, max: 5000 },
    termsAndConditions: { label: 'Terms and conditions', english: c.termsAndConditions, max: 20_000 },
    ...Object.fromEntries(c.registrationFields.flatMap(f => [
      [`question.${f.key}`, { label: f.label, english: f.label, max: 80 }],
      ...(f.type === 'choice' ? [[`choices.${f.key}`, { label: f.label, english: f.label, max: 3000, lines: f.options.length }]] : []),
    ])),
  }, ctx);
};
/** seenVersion, seenIds and seen: what the person saw when they started. Left out, nothing is compared. */
export const campaignUpdateSchema = campaignFields.extend({ seenVersion: z.string().max(60).optional() }).superRefine(checkCampaign);
/** Without a code, the API makes one. */
export const campaignCreateSchema = campaignFields.extend({ code: z.preprocess(v => (typeof v === 'string' && !v.trim() ? undefined : v), codeSchema.optional()) }).superRefine(checkCampaign);
/** One draft per dealer. The browser chooses the IDs, so that sending a request again makes no second copy. */
export const campaignCopySchema = z.object({
  name: nameSchema(160), startsAt: dateTime, endsAt: dateTime,
  copies: z.array(z.object({ id: z.uuid(), dealerId: z.uuid() })).min(1, 'Choose at least one dealer.').max(20),
}).superRefine((c, ctx) => {
  if (c.endsAt <= c.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start.' });
  if (new Set(c.copies.map(x => x.dealerId)).size !== c.copies.length || new Set(c.copies.map(x => x.id)).size !== c.copies.length) ctx.addIssue({ code: 'custom', path: ['copies'], message: 'A dealer is in the list twice.' });
});
export const campaignStatusSchema = z.object({ status: z.enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']) });
export const campaignDealersSchema = z.object({ dealerIds: z.array(z.uuid()).max(500).transform(v => [...new Set(v)]), seenIds: z.array(z.uuid()).max(500).optional() });

export const MAX_WHEEL_GIFTS = 12;
/** The order of the list is the order on the wheel. */
const wheelGifts = z.array(z.object({
  giftId: z.uuid(), displayName: optionalText(120), displayImageId: imageId, status: statusSchema,
  weight: z.number().int().min(1, 'Use at least 1.').max(1000, 'Use at most 1000.').default(1),
  // Left out by a page that does not know it yet: then the saved limit stays.
  maxPerDay: z.number().int().min(1, 'Use at least 1, or leave it empty.').max(10_000, 'Use at most 10,000.').nullable().optional(),
})).max(30);
export const wheelSchema = z.object({
  gifts: wheelGifts, seen: wheelGifts.optional(),
  copyToAll: z.boolean().default(false),
}).superRefine(({ gifts }, ctx) => {
  if (new Set(gifts.map(g => g.giftId)).size !== gifts.length) ctx.addIssue({ code: 'custom', path: ['gifts'], message: 'A gift can be on the wheel only once.' });
  if (gifts.filter(g => g.status === 'ACTIVE').length > MAX_WHEEL_GIFTS) ctx.addIssue({ code: 'custom', path: ['gifts'], message: `Use at most ${MAX_WHEEL_GIFTS} active gifts.` });
});

const colour = z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a colour.').toLowerCase().optional();
export const themeSchema = z.object({
  primary: colour, secondary: colour, background: colour, wheelA: colour, wheelB: colour, result: colour, buttons: z.enum(['pill', 'rounded', 'square']).optional(),
});
export const brandingSchema = z.object({
  companyLogoId: imageId, campaignLogoId: imageId, bannerId: imageId, theme: themeSchema.default({}),
  welcomeMessage: optionalText(500), instructions: optionalText(5000), translations,
  /** Left out: the campaign's terms stay as they are. */
  termsAndConditions: z.string().trim().max(20_000, 'Use at most 20000 characters.').nullable().transform(v => v || null).optional(),
}).superRefine((b, ctx) => checkTranslations(b.translations, {
  welcomeMessage: { label: 'Welcome message', english: b.welcomeMessage, max: 500 }, instructions: { label: 'How to take part', english: b.instructions, max: 5000 },
}, ctx));

const quantity = z.number('Enter a whole number.').int('Enter a whole number.').max(100_000, 'Use at most 100000.');
const stockTarget = {
  /** Made once per form, so sending the same form twice counts once. */
  requestId: z.uuid(), campaignId: z.uuid(), dealerId: z.uuid(), giftId: z.uuid(),
};
const giftQuantities = z.array(z.object({ giftId: z.uuid(), quantity: quantity.min(1, 'Enter at least 1.') })).min(1, 'Enter how many to give.').max(50, 'Use at most 50 gifts at once.')
  .refine(items => new Set(items.map(i => i.giftId)).size === items.length, 'List each gift once.');
/** From in-house stock to a campaign. requestIds: the requests of coordinators that this answers. */
export const allocationSchema = z.object({
  requestId: z.uuid(), campaignId: z.uuid(), dealerId: z.uuid('Choose a dealer.'), items: giftQuantities, reason: optionalText(500), requestIds: z.array(z.uuid()).max(50).transform(v => [...new Set(v)]).default([]),
});
/** Gifts given without a spin. Each entry has an ID of its own, so that sending it again counts once. */
const distributionItem = z.object({
  requestId: z.uuid(), giftId: z.uuid('Choose a gift.'), quantity: quantity.min(1, 'Enter at least 1.'), givenOn: z.iso.date('Enter a valid date.').refine(d => d >= '2020-01-01', 'Enter a valid date.'),
  recipientName: z.string().trim().min(2, 'Enter a name.').max(120, 'Use at most 120 characters.'), recipientType: z.enum(Object.keys(RECIPIENT_TYPES) as [RecipientType, ...RecipientType[]], 'Choose from the list.'),
  recipientReference: optionalText(80), mobile: z.string().trim().nullable().default(null).transform(v => v || null).pipe(mobileSchema.nullable()), remarks: optionalText(500),
});
export const MAX_DISTRIBUTIONS = 100;
export const distributionSchema = z.object({
  campaignId: z.uuid('Choose a campaign.'), dealerId: z.uuid('Choose a dealer.'),
  items: z.array(distributionItem).min(1).max(MAX_DISTRIBUTIONS).refine(items => new Set(items.map(i => i.requestId)).size === items.length, 'Each entry needs an ID of its own.'),
});
const counted = quantity.min(0, 'Enter 0 or more.');
/** expected: what should be there. Fewer in total is a partial return. */
export const stockReturnSchema = z.object({
  requestId: z.uuid(), campaignId: z.uuid(), dealerId: z.uuid(), returnedOn: z.iso.date('Enter a valid date.'), returnedBy: optionalText(120), remarks: optionalText(500),
  items: z.array(z.object({ giftId: z.uuid(), expected: z.number().int().min(0), returned: counted, damaged: counted, missing: counted })).min(1).max(50)
    .refine(items => new Set(items.map(i => i.giftId)).size === items.length, 'List each gift once.'),
}).superRefine((r, ctx) => {
  r.items.forEach((i, n) => { if (i.returned + i.damaged + i.missing > i.expected) ctx.addIssue({ code: 'custom', path: ['items', n, 'returned'], message: `Together at most ${i.expected}.` }); });
  if (!r.items.some(i => i.returned + i.damaged + i.missing > 0)) ctx.addIssue({ code: 'custom', path: ['items', 0, 'returned'], message: 'Enter how many came back.' });
  if (r.items.some(i => i.damaged || i.missing) && !r.remarks) ctx.addIssue({ code: 'custom', path: ['remarks'], message: 'Say what happened to the damaged or missing gifts.' });
});
export const stockCloseSchema = z.object({ closed: z.boolean(), reason: optionalText(500) }).refine(c => c.closed || (c.reason?.length ?? 0) >= 3, { path: ['reason'], message: 'Say why it is opened again.' });
export const stockRequestSchema = z.object({ ...stockTarget, quantity: quantity.min(1, 'Enter at least 1.'), note: optionalText(500) });
/** counted and expected cover everything physically at the dealer: available and reserved. */
export const stockCountSchema = z.object({
  ...stockTarget, counted: quantity.min(0, 'Enter 0 or more.'), expected: z.number().int().min(0),
  reason: z.string().trim().min(3, 'Say why the number changed.').max(500),
});
export const stockTransferSchema = z.object({
  requestId: z.uuid(), campaignId: z.uuid(), fromDealerId: z.uuid(), toDealerId: z.uuid('Choose a dealer.'),
  items: z.array(z.object({ giftId: z.uuid(), quantity: quantity.min(1, 'Enter at least 1.') })).min(1).max(30), reason: optionalText(500),
}).superRefine((t, ctx) => {
  if (t.fromDealerId === t.toDealerId) ctx.addIssue({ code: 'custom', path: ['toDealerId'], message: 'Choose a different dealer.' });
  if (new Set(t.items.map(i => i.giftId)).size !== t.items.length) ctx.addIssue({ code: 'custom', path: ['items'], message: 'List each gift once.' });
});
export const collectionIssueSchema = z.object({ remarks: optionalText(500) });
export const collectionCancelSchema = z.object({ remarks: z.string().trim().min(3, 'Say why it is cancelled.').max(500) });

/** The sizes of the columns these two answers have of their own. */
const ANSWER_LIMIT: Record<string, number> = { customerType: 80, city: 120 };
/** The registration form of one campaign. Used by the form and by the API. */
export function registrationSchema(fields: readonly { key: string; label: string; type: 'text' | 'longtext' | 'choice'; required: boolean; options: string[] }[]) {
  const answers = Object.fromEntries(fields.map(f => {
    const max = ANSWER_LIMIT[f.key] ?? (f.type === 'longtext' ? 1000 : 120);
    return [f.key, z.string().trim().max(max, `Use at most ${max} characters.`).default('').superRefine((value, ctx) => {
      if (!value) { if (f.required) ctx.addIssue({ code: 'custom', message: f.type === 'choice' ? 'Choose an answer.' : 'Please answer this.' }); }
      else if (f.type === 'choice' && !f.options.includes(value)) ctx.addIssue({ code: 'custom', message: 'Choose one of the answers.' });
    })];
  }));
  return z.object({
    ...answers,
    name: z.string('Enter your name.').trim().min(2, 'Enter your name.').max(120),
    consent: z.literal(true, 'Please accept the terms to take part.'),
  });
}

const fieldName = z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{0,79}$/, 'Enter the API name, such as City or Remarks__c.');
export const salesforceSettingsSchema = z.object({
  enabled: z.boolean(),
  externalIdField: z.preprocess(v => v || null, fieldName.nullable()),
  maxAttempts: z.coerce.number('Enter a number.').int('Enter a whole number.').min(1, 'Enter at least 1.').max(15, 'Enter at most 15.'),
  fields: z.array(z.object({ field: fieldName, source: z.enum(Object.keys(SALESFORCE_SOURCES) as [SalesforceSource, ...SalesforceSource[]]), value: optionalText(255) })).max(40, 'Use at most 40 fields.'),
}).superRefine((s, ctx) => {
  const names = s.fields.map(f => f.field.toLowerCase());
  const problem = (message: string, path = 'fields') => ctx.addIssue({ code: 'custom', path: [path], message });
  if (new Set(names).size < names.length) problem('Each Salesforce field can be used once.');
  if (names.includes('id') || (s.externalIdField && names.includes(s.externalIdField.toLowerCase()))) problem('The ID fields are filled in automatically. Remove them from the list.');
  if (s.fields.some(f => f.source === 'fixed' && !f.value)) problem('Enter the text for every fixed field.');
  if (s.enabled && !s.externalIdField) problem('Needed before sending can be switched on.', 'externalIdField');
});

const day = z.preprocess(v => v || undefined, z.iso.date('Enter a valid date.').optional());
const reportFilters = { search: z.string().trim().max(100).default(''), from: day, to: day, campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), choice: z.string().max(40).optional() };
export const reportQuerySchema = pageSchema.extend(reportFilters);
export const reportExportSchema = z.object(reportFilters);

// ---------- In-house gift stock ----------

const date = z.iso.date('Choose a date.').refine(d => d >= '2000' && d < '2100', 'Choose a year from 2000 to 2099.');
const optionalDate = z.preprocess(v => v || null, date.nullable());
/** Rupees with at most two decimals. It stays text: numbers in a computer cannot hold 0.10 exactly. */
const money = z.union([z.string(), z.number()]).transform(v => String(v).trim().replaceAll(',', '')).pipe(z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter an amount, such as 125.50.'));
const optionalMoney = z.preprocess(v => (v === '' || v === undefined ? null : v), money.nullable());
const reason = z.string().trim().min(3, 'Say why.').max(500);

/** Whole paise, for exact sums. */
export const paise = (amount: string): bigint => { const [rupees, part = ''] = amount.split('.'); return BigInt(rupees!) * 100n + BigInt(part.padEnd(2, '0')); };
export const rupees = (amount: bigint): string => `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
export const lineTotal = (i: { quantity: number; unitPrice: string; tax: string }): bigint => BigInt(i.quantity) * paise(i.unitPrice) + paise(i.tax);

export const supplierSchema = z.object({
  name: nameSchema(160), contactPerson: optionalText(120), email: userFields.email, address: optionalText(500), status: statusSchema,
  phone: z.preprocess(v => v || null, z.string().trim().regex(/^\+?[\d\s()-]{6,24}$/, 'Enter a valid phone number.').nullable()),
});
export const giftStockSchema = z.object({ unit: z.string().trim().min(1, 'Enter a unit, such as Nos or Box.').max(20), unitCost: optionalMoney, supplierId: z.preprocess(v => v || null, z.uuid().nullable()), minimum: quantity.min(0, 'Enter 0 or more.') });
/** requestId is made once per form, so sending the same form twice counts once. */
export const centralChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('OPENING'), requestId: z.uuid(), giftId: z.uuid(), quantity: quantity.min(1, 'Enter at least 1.'), reason: optionalText(500) }),
  z.object({ kind: z.literal('ADJUST'), requestId: z.uuid(), giftId: z.uuid(), quantity: quantity.min(0, 'Enter 0 or more.'), expected: z.number().int().min(0), reason }),
  z.object({ kind: z.enum(['DAMAGE', 'WRITE_OFF', 'DISPOSE']), requestId: z.uuid(), giftId: z.uuid(), quantity: quantity.min(1, 'Enter at least 1.'), reason }),
]);

const purchaseFields = {
  supplierId: z.uuid('Choose a supplier.'), purchaseDate: date, invoiceNumber: optionalText(80), invoiceDate: optionalDate, reference: optionalText(120), remarks: optionalText(500),
  items: z.array(z.object({ giftId: z.uuid('Choose a gift.'), quantity: quantity.min(1, 'Enter at least 1.'), unitPrice: money, tax: z.preprocess(v => (v === '' || v == null ? '0' : v), money) })).min(1, 'Add at least one gift.').max(50, 'Use at most 50 gifts in one purchase.'),
};
const onceEach = (p: { items: { giftId: string }[] }, ctx: z.RefinementCtx) => p.items.forEach((item, i) => {
  if (p.items.findIndex(x => x.giftId === item.giftId) !== i) ctx.addIssue({ code: 'custom', path: ['items', i, 'giftId'], message: 'This gift is already in the list.' });
});
export const purchaseCreateSchema = z.object({ requestId: z.uuid(), ...purchaseFields }).superRefine(onceEach);
export const purchaseUpdateSchema = z.object(purchaseFields).superRefine(onceEach);
/** received is everything that arrived, also what is damaged. */
export const receiptSchema = z.object({
  requestId: z.uuid(), receivedOn: date, remarks: optionalText(500),
  items: z.array(z.object({ itemId: z.uuid(), received: quantity.min(0, 'Enter 0 or more.'), damaged: quantity.min(0, 'Enter 0 or more.').default(0) })).min(1).max(50),
}).superRefine((r, ctx) => {
  r.items.forEach((item, i) => { if (item.damaged > item.received) ctx.addIssue({ code: 'custom', path: ['items', i, 'damaged'], message: 'More than what arrived.' }); });
  if (new Set(r.items.map(i => i.itemId)).size !== r.items.length) ctx.addIssue({ code: 'custom', path: ['items'], message: 'List each gift once.' });
  if (r.items.every(i => !i.received)) ctx.addIssue({ code: 'custom', path: ['items'], message: 'Enter how many arrived.' });
});
export const reasonSchema = z.object({ reason });
