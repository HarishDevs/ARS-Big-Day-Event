export type ErrorCode =
  | 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'RATE_LIMITED' | 'PAYLOAD_TOO_LARGE' | 'BAD_REQUEST' | 'NOT_READY' | 'SERVICE_UNAVAILABLE' | 'INTERNAL_ERROR';

export interface ApiSuccess<T> { success: true; data: T; requestId: string }
export interface ApiFailure {
  success: false;
  error: { code: ErrorCode; message: string; fields?: Record<string, string> };
  requestId: string;
}
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const ROLES = {
  SUPER_ADMIN: 'Super Admin',
  CENTRAL_COORDINATOR: 'Central Coordinator',
  DEALER_COORDINATOR: 'Dealer Coordinator',
  BRANDING_ADMIN: 'Branding Admin',
} as const;
export type RoleCode = keyof typeof ROLES;

const COORDINATORS: RoleCode[] = ['CENTRAL_COORDINATOR', 'DEALER_COORDINATOR'];
/** Every permission and the roles that hold it by default. SUPER_ADMIN always holds all of them. */
export const PERMISSIONS = {
  'users.manage': [],
  'dealers.view': [...COORDINATORS, 'BRANDING_ADMIN'],
  'dealers.manage': ['BRANDING_ADMIN'],
  'campaigns.view': [...COORDINATORS, 'BRANDING_ADMIN'],
  'campaigns.manage': ['BRANDING_ADMIN'],
  /** Pause a running campaign and resume it, and nothing else. */
  'campaigns.pause': ['CENTRAL_COORDINATOR', 'BRANDING_ADMIN'],
  'gifts.view': [...COORDINATORS, 'BRANDING_ADMIN'],
  'gifts.manage': ['BRANDING_ADMIN'],
  'central.view': ['BRANDING_ADMIN'],
  'central.manage': ['BRANDING_ADMIN'],
  'stock_requests.view': [...COORDINATORS, 'BRANDING_ADMIN'],
  'inventory.view': COORDINATORS,
  'inventory.manage': COORDINATORS,
  'inventory.transfer': ['CENTRAL_COORDINATOR'],
  'participations.view': COORDINATORS,
  'collections.issue': COORDINATORS,
  'collections.cancel': ['CENTRAL_COORDINATOR'],
  'reports.view': COORDINATORS,
  'salesforce.view': ['CENTRAL_COORDINATOR'],
  'salesforce.manage': [],
  'branding.manage': ['BRANDING_ADMIN'],
  'settings.manage': [],
  'audit.view': [],
  'data.delete': [],
} as const satisfies Record<string, readonly RoleCode[]>;
export type PermissionCode = keyof typeof PERMISSIONS;

export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export interface DealerSummary { id: string; code: string; name: string; city: string | null; status: 'ACTIVE' | 'INACTIVE' }

/** The signed-in admin. dealers is 'ALL' for Super Admins. */
export interface AdminProfile {
  id: string; name: string; roles: RoleCode[]; permissions: PermissionCode[];
  dealers: 'ALL' | Pick<DealerSummary, 'id' | 'code' | 'name'>[];
}
/** The mobile number is masked. */
export interface AdminUser {
  id: string; name: string; email: string | null; mobile: string; status: 'ACTIVE' | 'INACTIVE';
  roles: RoleCode[]; dealers: Pick<DealerSummary, 'id' | 'code' | 'name'>[]; lastLoginAt: string | null;
}
/** Ways to get an admin sign-in code that are set up on the server. */
/** firebase: the web settings saved in the admin site, or null to use those the website was built with. They are public by design. */
export interface AdminSignInWays { sms: boolean; whatsapp: boolean; google: boolean; phone: boolean; firebase: { projectId: string; apiKey: string; authDomain: string } | null }
export interface OtpSent { verificationId: string; expiresInSeconds: number; resendInSeconds: number }

/** The languages of the customer pages, each with its own name. Staff type in English and can add the others. */
export const LANGUAGES = {
  en: { name: 'English', own: 'English' }, ta: { name: 'Tamil', own: 'தமிழ்' }, ml: { name: 'Malayalam', own: 'മലയാളം' }, kn: { name: 'Kannada', own: 'ಕನ್ನಡ' }, te: { name: 'Telugu', own: 'తెలుగు' },
} as const;
export type Language = keyof typeof LANGUAGES;
export type OtherLanguage = Exclude<Language, 'en'>;
export const OTHER_LANGUAGES = ['ta', 'ml', 'kn', 'te'] as const satisfies OtherLanguage[];
/**
 * What staff typed in other languages, by field. A missing text is shown in English.
 * A campaign also has question.<key>, and choices.<key> with one choice per line in the order of the English ones.
 */
export type Translations = Partial<Record<OtherLanguage, Record<string, string>>>;
/** One name in other languages. */
export type Names = Partial<Record<OtherLanguage, string>>;

export type RecordStatus = 'ACTIVE' | 'INACTIVE';
/** An uploaded image. Its address is the API address followed by path. */
export interface ImageRef { id: string; path: string }
export interface DealerDetail extends DealerSummary {
  address: string | null; state: string | null; contactPerson: string | null; email: string | null;
  /** Only for people who manage dealers. */
  mobile: string | null;
}
export interface Gift {
  id: string; code: string; name: string; description: string | null; category: string | null; sku: string | null;
  externalReference: string | null; status: RecordStatus; image: ImageRef | null; translations: Translations;
}

export type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
/** The changes a person may make. SCHEDULED also becomes ACTIVE, and ACTIVE becomes COMPLETED, by date. */
export const CAMPAIGN_NEXT: Record<CampaignStatus, CampaignStatus[]> = {
  DRAFT: ['SCHEDULED', 'ACTIVE', 'ARCHIVED'],
  SCHEDULED: ['ACTIVE', 'DRAFT'],
  ACTIVE: ['PAUSED', 'COMPLETED'],
  PAUSED: ['ACTIVE', 'COMPLETED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: [],
};
export type WinningStrategy = 'UNIFORM_ELIGIBLE' | 'WEIGHTED';
/** An extra registration question. Name, mobile number and consent are always asked. */
export interface RegistrationField { key: string; label: string; type: 'text' | 'longtext' | 'choice'; required: boolean; options: string[] }
export interface CampaignSummary { id: string; code: string; name: string; status: CampaignStatus; startsAt: string; endsAt: string; dealerCount: number;
  /** Only if there is exactly one. Campaigns of several dealers can share a name. */
  dealerName: string | null }
/** has: what was given to the campaign and did not come back, with those already won. available: can be won now. */
export interface TogetherCampaign { id: string; code: string; name: string; status: CampaignStatus; startsAt: string; endsAt: string; hasTerms: boolean;
  /** Null without a dealer, and for campaigns from before with several. */
  dealer: { id: string; code: string; name: string } | null;
  /** The active gifts on its wheel. */
  gifts: { giftId: string; has: number; available: number }[] }
/** Every campaign that is not finished, and the gifts on their wheels with what is in house. */
export interface CampaignsTogether { campaigns: TogetherCampaign[]; gifts: { id: string; code: string; name: string; inHouse: number }[] }
/** A dealer that a campaign can be copied to. taken: has a campaign with that name already. */
export interface CopyTarget { id: string; code: string; name: string; city: string | null; taken: boolean }
/** leftOut: gifts of the wheel that are inactive and so were not copied. */
export interface CopyReply { copies: { id: string; dealerId: string; code: string }[]; leftOut: string[] }
/** One line of a file, in the order it was sent. exists: it was there before. KEPT: it exists and was left as it is. */
export type ImportResult = { result: 'NEW' | 'CHANGED' | 'SAME' | 'KEPT' | 'ERROR'; exists: boolean; message: string | null }
/** inStock: at least one gift on this dealer's wheel can be won. */
export interface CampaignDealerView { id: string; code: string; name: string; status: RecordStatus; giftCount: number; inStock: boolean }
export interface CampaignDetail extends Omit<CampaignSummary, 'dealerCount' | 'dealerName'> {
  description: string | null; termsAndConditions: string | null; registrationFields: RegistrationField[];
  reservationDays: number | null; winningStrategy: WinningStrategy; dealers: CampaignDealerView[]; translations: Translations;
  /** Sent back as seenVersion when saving, so that nobody overwrites what someone else changed in between. */
  version: string;
}
export interface WheelGift {
  giftId: string; code: string; name: string; image: ImageRef | null;
  displayName: string | null; displayImage: ImageRef | null; weight: number; status: RecordStatus;
  /** The most that may be won in one day at this dealer. Null: no limit. */
  maxPerDay: number | null;
  /** The gift's own status, from the Gifts page. An inactive one stays on the wheel but never wins. */
  giftStatus: RecordStatus;
}

export interface Theme {
  primary: string; secondary: string; background: string; wheelA: string; wheelB: string; result: string;
  buttons: 'pill' | 'rounded' | 'square';
}
export const DEFAULT_THEME: Theme = {
  primary: '#005abb', secondary: '#d8182d', background: '#ebf7ff', wheelA: '#ffffff', wheelB: '#004da9', result: '#d6edff', buttons: 'pill',
};
export interface BrandingValues {
  companyLogo: ImageRef | null; campaignLogo: ImageRef | null; banner: ImageRef | null;
  theme: Partial<Theme>; welcomeMessage: string | null; instructions: string | null; translations: Translations;
}
export type FullBranding = BrandingValues & { theme: Theme };
/** own is what was set here, fallback is what applies where it is empty, and effective is the two together. */
export interface BrandingView { own: BrandingValues; fallback: FullBranding; effective: FullBranding; termsAndConditions: string | null }

/** How many of one gift one dealer has in one campaign. */
export interface StockRow {
  campaign: { id: string; code: string; name: string; status: CampaignStatus };
  dealer: { id: string; code: string; name: string };
  gift: { id: string; code: string; name: string; image: ImageRef | null };
  onWheel: boolean;
  /** Everything that came in, less what was moved to another dealer, with corrections. The seven numbers below add up to it. */
  total: number;
  available: number; reserved: number; issued: number; distributed: number; returned: number; damaged: number; missing: number;
}
export type StockMovement = 'ALLOCATE' | 'RECEIVE' | 'ADJUST' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'RESERVE' | 'ISSUE' | 'RELEASE' | 'GIVE' | 'RETURN' | 'DAMAGE' | 'MISSING';
export interface LedgerRow {
  id: string; at: string; type: StockMovement; quantity: number; availableAfter: number; reservedAfter: number; issuedAfter: number;
  campaign: string; dealer: string; gift: string; by: string | null; reason: string | null;
  /** The participation or transfer behind this movement. */
  reference: string | null;
}
/** Stock whose totals do not match its ledger. This list should always be empty. */
export interface StockCheck { checked: number; wrong: { campaign: string; dealer: string; gift: string }[] }

export type CollectionStatus = 'RESERVED' | 'ISSUED' | 'CANCELLED' | 'EXPIRED';
/** A won gift, from reservation to handover. */
export interface Collection {
  id: string; status: CollectionStatus; reference: string; gift: string; customer: string; mobile: string;
  campaign: string; dealer: string; reservedAt: string; expiresAt: string | null; closedAt: string | null; closedBy: string | null; remarks: string | null;
  /** The WhatsApp thank-you message. SENT: WhatsApp's gateway accepted it. UNCLEAR: no answer, so it may have arrived. */
  message: 'WAITING' | 'SENT' | 'FAILED' | 'UNCLEAR' | null;
  /** Whether staff can send it (again). */
  maySend: boolean;
}
/** Where the buttons of the WhatsApp message lead. */
export interface CustomerLinks { community: string | null; website: string | null }

/** What the main page needs to open a campaign by its code. New campaigns have one dealer; older ones can have several. */
export interface CampaignEntry { code: string; name: string; translations: Translations; dealers: { code: string; name: string; city: string | null }[] }

/** One part of the customer's wheel. Quantities are not shown to customers. */
export interface WheelSlice { name: string; names: Names; image: ImageRef | null; inStock: boolean }
/** What anyone may see at a campaign's address for one dealer. */
export interface PlayPage {
  state: 'OPEN' | 'UPCOMING' | 'PAUSED' | 'ENDED';
  campaign: { code: string; name: string; description: string | null; startsAt: string; endsAt: string; termsAndConditions: string | null; registrationFields: RegistrationField[]; translations: Translations };
  dealer: { code: string; name: string; city: string | null };
  branding: FullBranding;
  texts: { consent: string; privacy: string; translations: Record<OtherLanguage, { consent: string; privacy: string }> };
  wheel: WheelSlice[];
}
export interface WinResult {
  /** As recorded when it was won. names is empty if the gift has been renamed since. */
  gift: string; names: Names; image: ImageRef | null; reference: string; campaign: string; dealer: string; wonAt: string; collectBy: string | null; status: CollectionStatus;
}
/** Where the customer with a verified number has got to. */
export interface PlayState { campaignCode: string; dealerCode: string; step: 'REGISTER' | 'SPIN' | 'DONE'; name: string | null; result: WinResult | null }
/** winner is the position in wheel to stop at, or -1 if that gift has since been taken off the wheel. */
export interface SpinReply { wheel: WheelSlice[]; winner: number; result: WinResult }

/** What a Lead field can be filled with. Salesforce field names come from the settings, never from code. */
export const SALESFORCE_SOURCES = {
  name: 'Customer name', mobile: 'Mobile number, 10 digits', mobileIntl: 'Mobile number with +91', city: 'City', customerType: 'Customer type',
  registeredOn: 'Registration date', reference: 'Big Day reference', campaign: 'Campaign name', campaignCode: 'Campaign code', dealer: 'Dealer name', dealerCode: 'Dealer code',
  gift: 'Gift won', summary: 'Summary of the entry, with all answers', fixed: 'Fixed text',
} as const;
export type SalesforceSource = keyof typeof SALESFORCE_SOURCES;
export interface SalesforceField { field: string; source: SalesforceSource; value: string | null }
export interface SalesforceSettings { enabled: boolean; externalIdField: string | null; maxAttempts: number; fields: SalesforceField[] }
export type SyncStatus = 'PENDING' | 'PROCESSING' | 'SUCCESS' | 'RETRY_SCHEDULED' | 'FAILED';
export interface SyncRun { at: string; sent: number; failed: number; later: number; error: string | null }
/** settings and connection are only sent to people who may change them. The client ID and secret are never sent. */
export interface SalesforceOverview {
  enabled: boolean; counts: Record<SyncStatus, number>; lastSyncedAt: string | null; lastRun: SyncRun | null;
  settings: SalesforceSettings | null; connection: { ready: boolean; address: string | null; apiVersion: string } | null;
}
export interface SyncLead {
  id: string; status: SyncStatus; customer: string; mobile: string; reference: string; campaign: string; dealer: string; registeredAt: string;
  salesforceLeadId: string | null; attempts: number; error: string | null; syncedAt: string | null; nextAttemptAt: string | null;
}

/** Each part is null for people who may not see it. */
export interface Dashboard {
  campaigns: { total: number; active: number };
  activity: { customers: number; spins: number; waiting: number; given: number; returned: number; daily: { day: string; customers: number }[] } | null;
  stock: { available: number; reserved: number; outOfStock: number } | null;
  salesforce: { waiting: number; failed: number } | null;
  setup: { dealers: number; gifts: number; giftsWithoutPicture: number; attention: { id: string; name: string; problems: string[] }[] } | null;
  system: { sms: { sent: number; failed: number }; /** Every visitor seems to come from the same address, so all share one limit. proxies: what TRUST_PROXY_HOPS should be. */ hidden: { proxies: number } | null; users: number; adminSignIn: boolean; whatsapp: boolean; customerCodes: 'OFF' | 'TEST' | 'ON'; salesforce: boolean } | null;
}

export const AUDIT_AREAS = {
  auth: 'Sign-in', central: 'In-house stock', stock: 'Stock requests', purchase: 'Purchases', supplier: 'Suppliers', distribution: 'Gifts without a spin', return: 'Returns', user: 'Users', dealer: 'Dealers', campaign: 'Campaigns', gift: 'Gifts and collection', inventory: 'Stock', branding: 'Branding', file: 'Pictures', customer: 'Customers', salesforce: 'Salesforce', report: 'Report downloads', settings: 'Settings',
} as const;
interface ReportInfo { label: string; about: string; permission: PermissionCode; search: string; dates?: string; scope?: true; mobiles?: true; choice?: { label: string; all?: string; options: Record<string, string> } }
/** mobiles: the report has customers' full mobile numbers. choice.all is the label for no choice. Without it the first option is the default. */
export const REPORTS = {
  performance: { label: 'Campaigns and dealers', about: 'How many customers took part, and what happened to their gifts.', permission: 'reports.view', search: 'Campaign or dealer', dates: 'Registered', scope: true, choice: { label: 'One line for each', options: { both: 'Campaign and dealer', campaign: 'Campaign', dealer: 'Dealer' } } },
  customers: { label: 'Customers and gifts', about: 'Every registration, with the gift won and its collection.', permission: 'reports.view', search: 'Name, mobile or reference', dates: 'Registered', scope: true, mobiles: true, choice: { label: 'Gift', all: 'All', options: { NONE: 'Has not spun', RESERVED: 'Waiting', ISSUED: 'Given', CANCELLED: 'Cancelled', EXPIRED: 'Not collected in time' } } },
  gifts: { label: 'Gift stock', about: 'Stock at this moment, and how much of it has been won.', permission: 'reports.view', search: 'Gift name or code', scope: true, choice: { label: 'Stock', all: 'All', options: { IN: 'In stock', OUT: 'Out of stock' } } },
  salesforce: { label: 'Salesforce', about: 'Leads sent, waiting and failed.', permission: 'salesforce.view', search: 'Name, mobile or reference', dates: 'Registered', scope: true, mobiles: true, choice: { label: 'Status', all: 'All', options: { WAITING: 'Waiting', SUCCESS: 'Sent', FAILED: 'Failed' } } },
  users: { label: 'User activity', about: 'What each admin user did in the chosen period.', permission: 'audit.view', search: 'User name', dates: 'Active' },
  audit: { label: 'Audit log', about: 'Every important change, with who made it.', permission: 'audit.view', search: 'User name or record ID', dates: 'Changed', choice: { label: 'Area', all: 'All', options: AUDIT_AREAS } },
  'stock-in-house': { label: 'In-house stock', about: 'What is in house now, its value, and what is low.', permission: 'central.view', search: 'Gift, code or category', choice: { label: 'Stock', all: 'All', options: { OK: 'Enough', LOW: 'Low or out', OUT: 'Out of stock' } } },
  'stock-ledger': { label: 'Stock ledger', about: 'Every movement of every gift, in house and at campaigns, with counts, damage and losses.', permission: 'central.view', search: 'Gift, reference, campaign or user', dates: 'Moved', scope: true, choice: { label: 'Movement', all: 'All', options: { OPENING: 'Opening stock', BOUGHT: 'Bought or delivery reversed', ALLOCATED: 'To a campaign', GIVEN: 'Given to a person', RETURNED: 'Back from a campaign', MOVED: 'Between dealers', CORRECTED: 'Counted', LOST: 'Damaged, missing or thrown away' } } },
  'stock-allocations': { label: 'Gifts to campaigns', about: 'What each campaign got from in-house stock, first and later.', permission: 'central.view', search: 'Gift or reference', dates: 'Given', scope: true, choice: { label: 'Kind', all: 'All', options: { FIRST: 'First gifts', ADDITIONAL: 'Additional gifts' } } },
  'stock-given': { label: 'Gifts given without a spin', about: 'Who got a gift by hand, and which entries were undone.', permission: 'central.view', search: 'Person, mobile, gift or reference', dates: 'Given', scope: true, mobiles: true, choice: { label: 'Status', all: 'All', options: { GIVEN: 'Given', UNDONE: 'Undone' } } },
  'stock-returns': { label: 'Returns from campaigns', about: 'What came back, and what was damaged or missing.', permission: 'central.view', search: 'Gift or reference', dates: 'Returned', scope: true, choice: { label: 'Show', all: 'All', options: { LOSS: 'Only damaged or missing' } } },
  'stock-purchases': { label: 'Gifts bought', about: 'Every gift of every purchase, with prices and deliveries.', permission: 'central.view', search: 'Gift, supplier, purchase or invoice', dates: 'Purchased', choice: { label: 'Status', all: 'All', options: { ORDERED: 'Ordered', PARTLY_RECEIVED: 'Partly received', RECEIVED: 'Received', CANCELLED: 'Cancelled' } } },
  'stock-suppliers': { label: 'Purchases by supplier', about: 'How much was bought from each supplier, without cancelled purchases.', permission: 'central.view', search: 'Supplier', dates: 'Purchased' },
  'stock-months': { label: 'Stock by month', about: 'In-house stock of each gift at the start and end of each month, and why it changed.', permission: 'central.view', search: 'Gift, code or category', dates: 'Month' },
  'stock-reconciliation': { label: 'Campaign stock check', about: 'For each campaign and gift: what it got, where it went, and what is still open.', permission: 'central.view', search: 'Gift, code or category', scope: true, choice: { label: 'State', all: 'All', options: { OPEN: 'Not closed', DUE: 'Ended, not closed', CLOSED: 'Closed' } } },
  'stock-use': { label: 'Use of gifts', about: 'How much of what campaigns got reached people.', permission: 'central.view', search: 'Gift, code or category' },
} as const satisfies Record<string, ReportInfo>;
export type ReportKind = keyof typeof REPORTS;
export type StockReportKind = Extract<ReportKind, `stock-${string}`>;
export const reportInfo = (kind: ReportKind): ReportInfo => REPORTS[kind];
export type ReportCell = string | number | null;
/** Dates are sent as ISO text and shown in India time. A day has no time, such as 2026-12-30. */
export interface ReportColumn { label: string; type: 'text' | 'number' | 'date' | 'day' }
/** customers: the customer behind each line, for people who may delete them. */
export interface ReportPage extends Page<ReportCell[]> { columns: ReportColumn[]; customers?: string[] }
export interface ReportFile { fileName: string; rows: number; content: string }

export const DELETE_KINDS = ['campaigns', 'dealers', 'gifts', 'users', 'customers'] as const;
export type DeleteKind = (typeof DELETE_KINDS)[number];
/** What a person sees before deleting for good. name is what they have to type. */
export interface DeletePreview { kind: DeleteKind; id: string; name: string; counts: { label: string; count: number }[]; notes: string[] }

/** What Super Admins set in the admin site. The names are those of config.ts, where the value from the hosting page or a default applies until one is saved. */
export const SETTING_SECTIONS = {
  'sign-in': ['ADMIN_SMS', 'ADMIN_WHATSAPP', 'ADMIN_GOOGLE', 'ADMIN_FIREBASE_PHONE', 'OTP_EXPIRY_SECONDS', 'OTP_RESEND_SECONDS', 'OTP_MAX_ATTEMPTS', 'OTP_HOURLY_PER_MOBILE', 'OTP_HOURLY_PER_IP', 'ADMIN_SIGN_INS_PER_15_MINUTES', 'ADMIN_SESSION_HOURS', 'ADMIN_IDLE_MINUTES', 'CUSTOMER_SESSION_MINUTES', 'KEEP_CODES_DAYS'],
  sms: ['SMS_PROVIDER', 'SMS_RELAY_URL', 'SMS_RELAY_KEY', 'SMARTPING_USERNAME', 'SMARTPING_PASSWORD', 'SMARTPING_SENDER_ID', 'SMARTPING_TEMPLATE_ID', 'SMARTPING_ENTITY_ID', 'SMARTPING_TEXT'],
  whatsapp: ['CEOITBOX_API_KEY', 'CEOITBOX_PHONE_ID', 'CEOITBOX_TEMPLATE', 'CEOITBOX_LANGUAGE'],
  'gift-message': ['GIFT_MESSAGE', 'GIFT_MESSAGE_TEMPLATE', 'GIFT_MESSAGE_LANGUAGE', 'COMMUNITY_LINK', 'WEBSITE_LINK'],
  google: ['FIREBASE_PROJECT_ID', 'FIREBASE_WEB_API_KEY', 'FIREBASE_AUTH_DOMAIN'],
  salesforce: ['SALESFORCE_LOGIN_URL', 'SALESFORCE_CLIENT_ID', 'SALESFORCE_CLIENT_SECRET', 'SALESFORCE_API_VERSION', 'LEAD_WAIT_MINUTES'],
  texts: ['CONSENT_TEXT', 'PRIVACY_TEXT', 'CONSENT_TEXT_TA', 'PRIVACY_TEXT_TA', 'CONSENT_TEXT_ML', 'PRIVACY_TEXT_ML', 'CONSENT_TEXT_KN', 'PRIVACY_TEXT_KN', 'CONSENT_TEXT_TE', 'PRIVACY_TEXT_TE'],
} as const;
export type SettingSection = keyof typeof SETTING_SECTIONS;
export type SettingName = (typeof SETTING_SECTIONS)[SettingSection][number];
/** Kept encrypted, and never sent to the browser. */
export const SECRET_SETTINGS = ['SMS_RELAY_KEY', 'SMARTPING_PASSWORD', 'CEOITBOX_API_KEY', 'SALESFORCE_CLIENT_SECRET'] as const satisfies SettingName[];
export type SecretSetting = (typeof SECRET_SETTINGS)[number];
/** The smallest and largest value of every setting that is a number. */
export const SETTING_LIMITS = {
  OTP_EXPIRY_SECONDS: [60, 1800], OTP_RESEND_SECONDS: [15, 600], OTP_MAX_ATTEMPTS: [1, 10], OTP_HOURLY_PER_MOBILE: [1, 50], OTP_HOURLY_PER_IP: [1, 10_000],
  ADMIN_SIGN_INS_PER_15_MINUTES: [10, 1000], ADMIN_SESSION_HOURS: [1, 72], ADMIN_IDLE_MINUTES: [5, 1440], CUSTOMER_SESSION_MINUTES: [10, 240], KEEP_CODES_DAYS: [1, 365], LEAD_WAIT_MINUTES: [0, 120],
} as const satisfies Partial<Record<SettingName, readonly [number, number]>>;
export type SettingValue = string | number | boolean | null;
export interface SettingsView {
  values: Record<Exclude<SettingName, SecretSetting>, SettingValue>;
  /** Whether each secret has a value. */
  secrets: Record<SecretSetting, boolean>;
  /** IGNORE_SAVED_SETTINGS is on at the hosting page, so what is saved here has no effect. */
  ignored: boolean;
}
export const DEFAULT_CONSENT = 'I accept the terms and conditions, and that ARS Green Steel may contact me about my enquiry.';
export const DEFAULT_PRIVACY = "ARS Green Steel uses your name, mobile number and answers to run this campaign, to hold your gift, and to contact you about your enquiry. The dealer's staff can see your name, mobile number and answers.";
/** The two standard texts above. Used only while the English text is the standard one, so that nobody agrees to something else than it says. */
export const STANDARD_TEXTS: Record<OtherLanguage, { consent: string; privacy: string }> = {
  ta: {
    consent: 'விதிமுறைகளையும் நிபந்தனைகளையும் ஏற்கிறேன். எனது விசாரணை தொடர்பாக ARS Green Steel என்னைத் தொடர்புகொள்ளலாம் என்பதற்கும் சம்மதிக்கிறேன்.',
    privacy: 'இந்தத் திட்டத்தை நடத்தவும், உங்கள் பரிசை ஒதுக்கி வைக்கவும், உங்கள் விசாரணை தொடர்பாக உங்களைத் தொடர்புகொள்ளவும் உங்கள் பெயர், மொபைல் எண் மற்றும் பதில்களை ARS Green Steel பயன்படுத்துகிறது. டீலரின் பணியாளர்கள் உங்கள் பெயர், மொபைல் எண் மற்றும் பதில்களைப் பார்க்க முடியும்.',
  },
  ml: {
    consent: 'നിബന്ധനകളും വ്യവസ്ഥകളും ഞാൻ അംഗീകരിക്കുന്നു. എന്റെ അന്വേഷണവുമായി ബന്ധപ്പെട്ട് ARS Green Steel എന്നെ ബന്ധപ്പെടുന്നതിനും ഞാൻ സമ്മതിക്കുന്നു.',
    privacy: 'ഈ ക്യാമ്പെയ്ൻ നടത്താനും നിങ്ങളുടെ സമ്മാനം മാറ്റിവയ്ക്കാനും നിങ്ങളുടെ അന്വേഷണവുമായി ബന്ധപ്പെട്ട് നിങ്ങളെ ബന്ധപ്പെടാനും ARS Green Steel നിങ്ങളുടെ പേര്, മൊബൈൽ നമ്പർ, ഉത്തരങ്ങൾ എന്നിവ ഉപയോഗിക്കുന്നു. ഡീലറുടെ ജീവനക്കാർക്ക് നിങ്ങളുടെ പേരും മൊബൈൽ നമ്പറും ഉത്തരങ്ങളും കാണാൻ കഴിയും.',
  },
  kn: {
    consent: 'ನಾನು ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳನ್ನು ಒಪ್ಪುತ್ತೇನೆ. ನನ್ನ ವಿಚಾರಣೆಗೆ ಸಂಬಂಧಿಸಿದಂತೆ ARS Green Steel ನನ್ನನ್ನು ಸಂಪರ್ಕಿಸಬಹುದು ಎಂಬುದಕ್ಕೂ ಒಪ್ಪುತ್ತೇನೆ.',
    privacy: 'ಈ ಅಭಿಯಾನವನ್ನು ನಡೆಸಲು, ನಿಮ್ಮ ಬಹುಮಾನವನ್ನು ಕಾಯ್ದಿರಿಸಲು ಮತ್ತು ನಿಮ್ಮ ವಿಚಾರಣೆಗೆ ಸಂಬಂಧಿಸಿದಂತೆ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಲು ARS Green Steel ನಿಮ್ಮ ಹೆಸರು, ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಉತ್ತರಗಳನ್ನು ಬಳಸುತ್ತದೆ. ಡೀಲರ್‌ನ ಸಿಬ್ಬಂದಿ ನಿಮ್ಮ ಹೆಸರು, ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಉತ್ತರಗಳನ್ನು ನೋಡಬಹುದು.',
  },
  te: {
    consent: 'నేను నిబంధనలు మరియు షరతులను అంగీకరిస్తున్నాను. నా విచారణ గురించి ARS Green Steel నన్ను సంప్రదించవచ్చని కూడా అంగీకరిస్తున్నాను.',
    privacy: 'ఈ కార్యక్రమాన్ని నిర్వహించడానికి, మీ బహుమతిని మీ కోసం ఉంచడానికి మరియు మీ విచారణ గురించి మిమ్మల్ని సంప్రదించడానికి ARS Green Steel మీ పేరు, మొబైల్ నంబర్ మరియు సమాధానాలను ఉపయోగిస్తుంది. డీలర్ సిబ్బంది మీ పేరు, మొబైల్ నంబర్ మరియు సమాధానాలను చూడగలరు.',
  },
};

// ---------- In-house gift stock ----------

/** Money is text with two decimals, such as "1250.50", so that nothing is rounded on the way. */
export type Money = string;
export type StockLevel = 'OK' | 'LOW' | 'OUT';
export interface CentralStockRow {
  gift: { id: string; code: string; name: string; category: string | null; sku: string | null; status: RecordStatus; image: ImageRef | null };
  available: number; damaged: number;
  /** Everything accepted from suppliers, less what was reversed. */
  received: number;
  /** Good ones that came back from campaigns. */
  returned: number;
  /** Everything given to campaigns. */
  allocated: number;
  minimum: number; level: StockLevel; unit: string; unitCost: Money | null; supplier: { id: string; name: string } | null;
  /** Without any movement yet, the first number is the opening stock. */
  isNew: boolean;
}
/** ADJUST: a count. DAMAGE: found broken. WRITE_OFF: lost. DISPOSE: broken ones thrown away. */
export type CentralMovement = 'OPENING' | 'RECEIVE' | 'RECEIVE_REVERSAL' | 'ADJUST' | 'DAMAGE' | 'WRITE_OFF' | 'DISPOSE' | 'ALLOCATE' | 'RETURN';
export interface CentralLedgerRow {
  id: string; at: string; gift: string; giftId: string; type: CentralMovement; availableChange: number; damagedChange: number; availableAfter: number; damagedAfter: number;
  reference: string; purchaseId: string | null; campaignId: string | null; campaign: string | null; by: string | null; reason: string | null;
}
/** balance: what was available before the first day and after the last one, when a period is chosen. */
export interface CentralLedger extends Page<CentralLedgerRow> { balance: { opening: number; closing: number } | null }
export interface CentralCheck { checked: number; wrong: string[] }
type Named = { id: string; code: string; name: string };
/** What a campaign has of each gift on its wheel, and what in-house stock could still give. */
export interface CampaignStock {
  status: CampaignStatus; closed: { at: string; by: string | null } | null;
  dealers: { dealer: Named; active: boolean; gifts: { gift: Named & { image: ImageRef | null; status: RecordStatus }; onWheel: boolean; unit: string; inHouse: number; total: number; available: number; reserved: number; issued: number; distributed: number; returned: number; damaged: number; missing: number }[] }[];
}
export type AllocationKind = 'FIRST' | 'ADDITIONAL';
export interface Allocation { id: string; reference: string; at: string; kind: AllocationKind; campaign: Named; dealer: Named; items: { gift: Named; quantity: number }[]; reason: string | null; by: string | null }
export const RECIPIENT_TYPES = { CUSTOMER: 'Customer', EMPLOYEE: 'Employee', DEALER: 'Dealer staff', GUEST: 'Guest', OTHER: 'Other' } as const;
export type RecipientType = keyof typeof RECIPIENT_TYPES;
type Undone = { at: string; by: string | null; reason: string | null } | null;
/** A gift given without a spin. givenOn is a day. mobile has all ten digits. closed: the stock of its campaign is closed, so it cannot be undone. */
export interface Distribution {
  id: string; reference: string; givenOn: string; at: string; campaign: Named; dealer: Named; gift: Named; quantity: number; recipientName: string; recipientType: RecipientType; recipientReference: string | null; mobile: string | null;
  remarks: string | null; by: string | null; hasAttachment: boolean; closed: boolean; reversed: Undone;
}
export interface StockReturn {
  id: string; reference: string; returnedOn: string; at: string; campaign: Named; dealer: Named; returnedBy: string | null; remarks: string | null; by: string | null; hasAttachment: boolean;
  items: { gift: Named; expected: number; returned: number; damaged: number; missing: number }[]; reversed: Undone;
}
export type StockRequestStatus = 'OPEN' | 'GIVEN' | 'DECLINED' | 'WITHDRAWN';
export interface StockRequest {
  id: string; reference: string; at: string; status: StockRequestStatus; campaign: Named & { status: CampaignStatus }; dealer: Named; gift: Named; quantity: number; note: string | null; by: string | null;
  /** In-house stock now. Only for those who may see it. */
  inHouse: number | null;
  answer: string | null; answeredBy: string | null; answeredAt: string | null;
  /** What was given for it, which can be another number than was asked for. */
  given: number | null;
}
export interface StockOverview {
  /** given: won gifts handed over, and gifts given without a spin. remaining: at campaigns, with those reserved for winners. */
  totals: { categories: number; gifts: number; inHouse: number; allocated: number; given: number; remaining: number; returned: number; damaged: number; missing: number; low: number };
  /** Of everything campaigns got, how many percent reached people. */
  used: number;
  gifts: { id: string; name: string; available: number }[];
  campaigns: { id: string; name: string; status: CampaignStatus; closed: boolean; allocated: number; given: number; remaining: number; returned: number; lost: number }[];
  /** month: such as 2026-12. spent is in rupees. */
  months: { month: string; bought: number; given: number; spent: number }[];
}
export interface StockAlert { kind: 'REQUESTS' | 'CAMPAIGN_LOW' | 'IN_HOUSE_LOW' | 'NOT_RETURNED' | 'WRONG'; name: string; text: string; href: string }
/** requests: how many wait for this person's answer. */
export interface StockAlerts { requests: number; items: StockAlert[] }
export interface Supplier { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; status: RecordStatus }
export type PurchaseStatus = 'ORDERED' | 'PARTLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
/** Dates of purchases are days, such as 2026-12-30. */
export interface PurchaseSummary { id: string; number: string; date: string; supplier: { id: string; name: string }; invoiceNumber: string | null; status: PurchaseStatus; total: Money; ordered: number; accepted: number }
export interface PurchaseItem { id: string; gift: { id: string; code: string; name: string }; quantity: number; unitPrice: Money; tax: Money; total: Money; received: number; damaged: number; accepted: number }
export interface PurchaseReceipt {
  id: string; reference: string; receivedOn: string; remarks: string | null; by: string | null; createdAt: string; items: { gift: string; received: number; damaged: number }[];
  reversed: { at: string; by: string | null; reason: string | null } | null;
}
export interface PurchaseDetail extends PurchaseSummary {
  invoiceDate: string | null; reference: string | null; remarks: string | null; cancelReason: string | null; by: string | null; hasInvoice: boolean; items: PurchaseItem[]; receipts: PurchaseReceipt[];
}
