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
  'gifts.view': [...COORDINATORS, 'BRANDING_ADMIN'],
  'gifts.manage': ['BRANDING_ADMIN'],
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
export interface AdminSignInWays { sms: boolean; whatsapp: boolean }
export interface OtpSent { verificationId: string; expiresInSeconds: number; resendInSeconds: number }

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
  externalReference: string | null; status: RecordStatus; image: ImageRef | null;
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
export interface CampaignSummary { id: string; code: string; name: string; status: CampaignStatus; startsAt: string; endsAt: string; dealerCount: number }
export interface CampaignDealerView { id: string; code: string; name: string; status: RecordStatus; giftCount: number }
export interface CampaignDetail extends Omit<CampaignSummary, 'dealerCount'> {
  description: string | null; termsAndConditions: string | null; registrationFields: RegistrationField[];
  reservationDays: number | null; winningStrategy: WinningStrategy; dealers: CampaignDealerView[];
}
export interface WheelGift {
  giftId: string; code: string; name: string; image: ImageRef | null;
  displayName: string | null; displayImage: ImageRef | null; weight: number; status: RecordStatus;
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
  theme: Partial<Theme>; welcomeMessage: string | null; instructions: string | null;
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
  /** Everything that came in, less what was moved away, with corrections. */
  total: number;
  available: number; reserved: number; issued: number;
}
export type StockMovement = 'ALLOCATE' | 'RECEIVE' | 'ADJUST' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'RESERVE' | 'ISSUE' | 'RELEASE';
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
}

/** One part of the customer's wheel. Quantities are not shown to customers. */
export interface WheelSlice { name: string; image: ImageRef | null; inStock: boolean }
/** What anyone may see at a campaign's address for one dealer. */
export interface PlayPage {
  state: 'OPEN' | 'UPCOMING' | 'PAUSED' | 'ENDED';
  campaign: { code: string; name: string; description: string | null; startsAt: string; endsAt: string; termsAndConditions: string | null; registrationFields: RegistrationField[] };
  dealer: { code: string; name: string; city: string | null };
  branding: FullBranding;
  wheel: WheelSlice[];
}
export interface WinResult {
  gift: string; image: ImageRef | null; reference: string; campaign: string; dealer: string; wonAt: string; collectBy: string | null; status: CollectionStatus;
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
  system: { users: number; adminSignIn: boolean; whatsapp: boolean; customerCodes: 'OFF' | 'TEST' | 'ON'; salesforce: boolean } | null;
}

export const AUDIT_AREAS = {
  auth: 'Sign-in', user: 'Users', dealer: 'Dealers', campaign: 'Campaigns', gift: 'Gifts and collection', inventory: 'Stock', branding: 'Branding', file: 'Pictures', salesforce: 'Salesforce', report: 'Report downloads',
} as const;
interface ReportInfo { label: string; about: string; permission: PermissionCode; search: string; dates?: string; scope?: true; mobiles?: true; choice?: { label: string; all?: string; options: Record<string, string> } }
/** mobiles: the report has customers' full mobile numbers. choice.all is the label for no choice. Without it the first option is the default. */
export const REPORTS = {
  performance: { label: 'Campaigns and dealers', about: 'How many customers took part, and what happened to their gifts.', permission: 'reports.view', search: 'Campaign or dealer', dates: 'Registered', scope: true, choice: { label: 'One line for each', options: { both: 'Campaign and dealer', campaign: 'Campaign', dealer: 'Dealer' } } },
  customers: { label: 'Customers and gifts', about: 'Every registration, with the gift won and its collection.', permission: 'reports.view', search: 'Name or reference', dates: 'Registered', scope: true, mobiles: true, choice: { label: 'Gift', all: 'All', options: { NONE: 'Has not spun', RESERVED: 'Waiting', ISSUED: 'Given', CANCELLED: 'Cancelled', EXPIRED: 'Not collected in time' } } },
  gifts: { label: 'Gift stock', about: 'Stock at this moment, and how much of it has been won.', permission: 'reports.view', search: 'Gift name or code', scope: true, choice: { label: 'Stock', all: 'All', options: { IN: 'In stock', OUT: 'Out of stock' } } },
  salesforce: { label: 'Salesforce', about: 'Leads sent, waiting and failed.', permission: 'salesforce.view', search: 'Name or reference', dates: 'Registered', scope: true, mobiles: true, choice: { label: 'Status', all: 'All', options: { WAITING: 'Waiting', SUCCESS: 'Sent', FAILED: 'Failed' } } },
  users: { label: 'User activity', about: 'What each admin user did in the chosen period.', permission: 'audit.view', search: 'User name', dates: 'Active' },
  audit: { label: 'Audit log', about: 'Every important change, with who made it.', permission: 'audit.view', search: 'User name or record ID', dates: 'Changed', choice: { label: 'Area', all: 'All', options: AUDIT_AREAS } },
} as const satisfies Record<string, ReportInfo>;
export type ReportKind = keyof typeof REPORTS;
export const reportInfo = (kind: ReportKind): ReportInfo => REPORTS[kind];
export type ReportCell = string | number | null;
/** Dates are sent as ISO text and shown in India time. */
export interface ReportColumn { label: string; type: 'text' | 'number' | 'date' }
export interface ReportPage extends Page<ReportCell[]> { columns: ReportColumn[] }
export interface ReportFile { fileName: string; rows: number; content: string }
