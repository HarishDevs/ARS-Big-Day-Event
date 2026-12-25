# MASTER DEVELOPMENT PROMPT
# ARS BIG DAY – Enterprise Dealer Campaign, Gift Inventory & Spin & Win Platform

## 1. ROLE AND EXPECTATIONS

Act as a Senior Solution Architect, Enterprise Full-Stack Developer, Database Architect, UI/UX Designer, Security Engineer, and QA Engineer.

Your responsibility is to design, develop, test, document, and prepare a production-ready enterprise web application named **ARS Big Day**.

This is an independent application. It is NOT a module of the existing ARS CMS.

Build a secure, scalable, modular, dealer-wise campaign management platform with:

- Customer registration and mobile verification.
- Dealer-wise campaign management.
- Dealer-wise gift inventory management.
- Dynamic Spin & Win functionality.
- Central coordinator and dealer-level administration.
- Branding administration.
- Super Admin configuration.
- Salesforce lead integration.
- Gift reservation and collection tracking.
- Reports, dashboards, audit trails, and operational controls.

Do not build only a UI prototype. Implement actual backend logic, database persistence, validation, authentication, authorization, integrations, and error handling.

Follow enterprise software engineering standards.

---

# 2. PROJECT AND TECHNOLOGY DECISIONS

## 2.1 Application name

ARS Big Day

## 2.2 Application architecture

Build this as a standalone application using a modular monolithic architecture.

Do not introduce microservices initially. Keep modules independently structured so they can be separated in the future if necessary.

## 2.3 Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js |
| Backend | Node.js with NestJS |
| Database | MySQL |
| ORM | Prisma |
| Frontend language | TypeScript |
| Backend language | TypeScript |
| Admin authentication | Firebase Authentication – Phone OTP |
| Customer authentication | Backend-managed SMS OTP |
| Lead integration | Salesforce REST API |
| API architecture | REST API |
| Deployment | GoDaddy Deluxe Shared Hosting with cPanel |
| Runtime target | Node.js 22, subject to actual hosting support |
| UI | Responsive enterprise-grade interface |

Use a compatible Next.js version and deployment approach supported by the actual GoDaddy hosting environment.

## 2.4 Hosting environment

The confirmed hosting environment is:

**GoDaddy Deluxe Shared Hosting with cPanel.**

The application must be designed specifically for shared hosting.

Important restrictions:

- Do not assume root access.
- Do not assume Docker is available.
- Do not assume Redis is available.
- Do not require a permanently running custom server process unless supported by GoDaddy's Node.js application hosting facility.
- Do not assume arbitrary background workers or cron processes can run continuously.
- Do not assume unlimited CPU, RAM, concurrent connections, or application instances.
- Use MySQL for persistent application data.
- Implement database-backed queues and retry mechanisms.
- Use supported scheduled execution mechanisms where available.
- Keep the application lightweight and optimize database queries.
- Provide a deployment approach compatible with the actual cPanel Node.js application setup.

Before finalizing deployment configuration, verify the Node.js application hosting feature, supported runtime, application limits, environment variable support, process management, and cron availability on the user's actual Deluxe account.

If a required feature is unavailable, identify the limitation and provide a compatible alternative. Do not silently assume that shared hosting can support it.

## 2.5 Proposed domains

Use the following proposed domain structure:

- Production application: `bigday.arssteels.net`
- Production API: `api-bigday.arssteels.net`
- Staging application: `bigday-staging.arssteels.net`
- Staging API: `api-bigday-staging.arssteels.net`

Keep all domains configurable through environment variables.

---

# 3. CORE BUSINESS CONCEPT

ARS Big Day is a dealer-oriented campaign platform.

Different dealers can conduct campaigns with their own gift configurations and inventory.

Customers visit a participating dealer, scan a QR code or access the campaign URL, register their details, verify their mobile number through SMS OTP, and participate in Spin & Win.

The system determines the winning gift through backend logic based on the dealer's campaign configuration and available inventory.

The frontend must never decide the winning gift.

## 3.1 Critical business rules

Implement the following rules without deviation:

1. One mobile number can participate only once per campaign across all dealers.
2. A customer cannot participate again in the same campaign by visiting another dealer.
3. Different campaigns can independently permit the same mobile number to participate once each.
4. Each dealer can have different campaign gift configurations.
5. Gift items must be dynamically configurable.
6. Gift images, names, quantities, and wheel segments must come from the database.
7. Do not hardcode gift names or wheel segments.
8. Every configured gift must remain visible on the Spin & Win wheel.
9. A gift with zero available stock must remain visible but appear disabled or greyed out.
10. A zero-stock gift must never be selected as a winning result.
11. The frontend wheel is only a visual representation; the backend is the source of truth.
12. The backend must independently validate stock before awarding a gift.
13. A successful win must reserve inventory atomically.
14. Inventory must never become negative.
15. Concurrent spins must not result in overselling.
16. Salesforce synchronization must not block customer participation or gift allocation.
17. All important administrative operations must be auditable.

---

# 4. APPLICATION MODULES

Develop the application with the following five major modules.

## MODULE 1 – CUSTOMER MODULE

Create a mobile-first customer-facing experience.

### 4.1 Customer landing page

Display:

- ARS branding.
- Campaign name.
- Dealer name.
- Campaign banner.
- Campaign description.
- Campaign dates.
- Participation instructions.
- Terms and conditions.
- Privacy information.
- Start participation button.

The landing page should be dynamically generated based on the campaign and dealer configuration.

### 4.2 Customer registration

Collect configurable customer information, including:

- Customer name.
- Mobile number.
- Dealer.
- Campaign.
- Customer type, if required.
- City or location, if configured.
- Consent to applicable terms and conditions.

Keep mandatory fields configurable where appropriate.

Normalize mobile numbers consistently, including country code handling.

### 4.3 Customer SMS OTP authentication

Customer OTP must use an SMS gateway integrated with the ARS backend.

Flow:

1. Customer enters mobile number.
2. Backend validates the number.
3. Backend checks whether the customer has already participated in the campaign.
4. Backend requests OTP generation.
5. Backend sends OTP through the configured SMS provider.
6. Customer enters OTP.
7. Backend verifies the OTP.
8. On successful verification, customer can complete registration and proceed.
9. Backend creates or updates the customer record.
10. Customer proceeds to Spin & Win.

Security requirements:

- OTP expiry.
- Resend cooldown.
- Maximum verification attempts.
- Rate limiting by mobile number and other appropriate identifiers.
- Secure OTP storage using hashing.
- Never log plaintext OTPs.
- Prevent OTP replay.
- Prevent brute-force attempts.
- Record delivery and verification status.
- Make SMS provider integration configurable.
- Keep SMS provider credentials in secure environment variables or protected configuration.

Do not hardcode an SMS provider. Implement a provider adapter so a specific gateway can be configured later.

### 4.4 Duplicate participation prevention

This is a critical requirement.

A mobile number can participate only once per campaign, irrespective of dealer.

Example:

Campaign: ARS Big Day 2027

- Dealer A: Customer mobile 9876543210 participates.
- Dealer B: The same mobile number attempts participation.
- System must reject the second attempt.

However:

- The same mobile number can participate in a different campaign.
- Dealer-level participation must not bypass the campaign-level restriction.

Implement a database-enforced unique constraint:

`UNIQUE(campaign_id, mobile_lookup_hash)`

Use a normalized mobile number and a keyed HMAC lookup hash for reliable duplicate detection.

Encrypt sensitive customer mobile data at rest where feasible.

Do not depend only on frontend validation or a preliminary API lookup.

### 4.5 Spin & Win interface

Design a visually attractive, responsive, animated Spin & Win interface.

The wheel must be dynamic.

It should retrieve all configured gifts for the selected campaign and dealer.

Display:

- Gift image.
- Gift name.
- Wheel segment.
- Available/out-of-stock visual state.

### 4.6 Critical wheel display and stock rules

This is one of the most important requirements in the application.

**Every configured gift must appear on the wheel, including gifts with zero available stock.**

Example:

| Gift | Available stock | Wheel display | Can win? |
|---|---:|---|---|
| Gift A | 10 | Normal | Yes |
| Gift B | 5 | Normal | Yes |
| Gift C | 0 | Greyed out / Disabled | No |
| Gift D | 2 | Normal | Yes |

If four gifts are configured:

- The wheel must contain four segments.
- Each segment must have equal visual angle.
- Each segment represents one configured gift.
- Zero-stock gifts must not be removed.
- Zero-stock segments must be visually distinguishable.
- The customer must not be able to win a disabled segment.

For four configured gifts, each segment must occupy 90 degrees.

The wheel's visual segmentation must not depend on stock quantity.

### 4.7 Backend winning logic

The backend must:

1. Receive an authenticated participation request.
2. Validate campaign status.
3. Validate customer eligibility.
4. Validate dealer and campaign association.
5. Retrieve all configured campaign gifts.
6. Independently retrieve live available inventory.
7. Filter eligible gifts using available stock.
8. Select a winner only from eligible gifts.
9. Reserve the selected gift atomically.
10. Create the spin result.
11. Return the selected winning gift and wheel result information.
12. Allow the frontend to animate the wheel to the exact winning segment.

The frontend must never submit its own winning gift selection as authoritative data.

The backend must reject attempts to force a gift ID through manipulated requests.

### 4.8 Winning probability

Keep the winning probability policy configurable at the campaign level.

Do not hardcode probability rules.

The currently confirmed requirement is equal visual segment sizes. Equal winning probability is not yet a confirmed business rule.

Until the probability policy is approved, implement a clearly documented, configurable default strategy that selects uniformly among eligible in-stock gifts. Keep the selection service isolated so the strategy can be changed without modifying the inventory or participation modules.

A zero-stock gift must have zero probability under every strategy.

### 4.9 No-stock condition

If all configured gifts have zero available inventory:

- Keep every gift visible on the wheel.
- Show all gifts as disabled.
- Disable the Spin button.
- Display an appropriate message such as "All gifts are currently out of stock. Please contact the campaign coordinator."
- Do not create a winning result.
- Do not reserve inventory.

### 4.10 Spin result screen

After a successful spin, display:

- Winning gift name.
- Gift image.
- Campaign name.
- Dealer name.
- Unique participation reference.
- Winning confirmation.
- Gift collection instructions.

Do not expose internal inventory identifiers or sensitive information.

---

# 5. MODULE 2 – COORDINATOR ADMIN MODULE

This module is for central coordinators and dealer-level users.

The coordinator module must support role-based access and dealer-level data isolation.

## 5.1 Coordinator roles

Support:

1. Central Coordinator
2. Dealer Coordinator

### Central Coordinator

Can access permitted dealers and campaigns based on assigned permissions.

Can:

- View dealer performance.
- Monitor campaigns.
- View inventory.
- Monitor customer participation.
- View gift reservation and collection status.
- Manage permitted dealer inventory.
- View reports.
- Track Salesforce synchronization.

### Dealer Coordinator

Can only access their assigned dealer's data.

Can:

- View their dealer campaign.
- View gift stock.
- View participation records.
- View winning records.
- Mark gifts as collected.
- View dealer reports.
- Perform permitted dealer-level operations.

Dealer-level data isolation must be enforced in the backend.

Do not rely on frontend filtering.

A dealer user must never access another dealer's records by changing an API parameter or URL.

## 5.2 Coordinator dashboard

Display:

- Total campaigns.
- Active campaigns.
- Total participating customers.
- Total spins.
- Total gifts won.
- Gifts pending collection.
- Gifts issued.
- Available stock.
- Reserved stock.
- Out-of-stock gifts.
- Salesforce pending synchronization.
- Salesforce failed synchronization.

Provide dealer-wise and campaign-wise filters based on user permissions.

## 5.3 Gift collection management

Create a collection workflow.

Gift statuses:

- RESERVED
- ISSUED
- CANCELLED
- EXPIRED, if expiry is configured

When a customer wins a gift:

- Reserve one unit.
- Reduce available inventory accordingly.

When the gift is physically collected:

- Change reservation status to ISSUED.
- Do not deduct inventory a second time.

The collection action must be idempotent.

Prevent multiple issuance records for the same spin result.

Capture:

- Customer.
- Mobile number, appropriately masked in list views.
- Campaign.
- Dealer.
- Winning gift.
- Participation reference.
- Reservation date.
- Collection date.
- Collected by.
- Collection remarks.
- Status.

Maintain a complete audit history.

---

# 6. MODULE 3 – BRANDING ADMIN MODULE

Create a separate branding administration interface.

Branding administrators should be able to manage the customer-facing appearance without modifying application logic.

Features:

- Company logo.
- Campaign logo.
- Campaign banner.
- Primary and secondary colours.
- Background colours.
- Button styles.
- Campaign welcome message.
- Terms and conditions.
- Participation instructions.
- Gift image management.
- Customer landing page appearance.
- Spin & Win visual styling.
- Result screen styling.

Support image upload with validation.

Use secure file storage appropriate for the hosting environment.

Avoid storing large binary images directly in MySQL unless there is a specific reason.

Support campaign-level branding and appropriate fallback branding.

Do not permit branding users to modify stock, winning logic, authentication configuration, or Salesforce credentials.

---

# 7. MODULE 4 – SUPER ADMIN MODULE

The Super Admin has global system control.

Build a comprehensive administration dashboard.

## 7.1 User management

- Create users.
- Edit users.
- Activate/deactivate users.
- Assign roles.
- Assign dealers.
- Manage central coordinator access.
- Manage dealer coordinator access.
- Manage branding administrators.
- Manage Super Admins.
- Reset or revoke sessions where appropriate.

## 7.2 Dealer management

Fields:

- Dealer name.
- Dealer code.
- Dealer address.
- City.
- State.
- Contact person.
- Mobile number.
- Email.
- Status.
- Campaign association.

Support multiple dealers.

## 7.3 Campaign management

Fields:

- Campaign name.
- Campaign code.
- Description.
- Start date.
- End date.
- Status.
- Campaign banner.
- Terms and conditions.
- Participation configuration.
- Dealer associations.
- Campaign branding.
- Gift configuration.
- Inventory allocation.

Campaign statuses:

- DRAFT
- SCHEDULED
- ACTIVE
- PAUSED
- COMPLETED
- ARCHIVED

Prevent participation when the campaign is not ACTIVE or outside its configured validity period.

## 7.4 Gift master

Create a dynamic gift master.

Fields:

- Gift name.
- Gift code.
- Description.
- Gift image.
- Category.
- Status.
- Optional SKU.
- Optional external reference.

Do not hardcode the gift master.

## 7.5 Campaign gift configuration

Allow Super Admin or authorized users to configure gifts for individual campaigns and participating dealers.

Fields:

- Campaign.
- Dealer.
- Gift.
- Display name, if campaign-specific.
- Display image, if campaign-specific.
- Initial allocated quantity.
- Active/inactive status.
- Display order.
- Probability configuration, if enabled.

The same gift can have different quantities or configurations for different dealers.

## 7.6 Inventory administration

Support:

- Initial stock allocation.
- Additional stock allocation.
- Stock adjustment.
- Stock transfer between authorized locations, if enabled.
- Inventory transaction history.
- Reserved inventory.
- Issued inventory.
- Available inventory.
- Inventory reconciliation.

All inventory changes must be recorded in a transaction ledger.

Never directly overwrite stock totals without creating an auditable transaction.

## 7.7 SMS configuration

Provide secure configuration for:

- Customer SMS provider.
- Provider endpoint or integration settings.
- Sender ID, if applicable.
- Template ID, if applicable.
- API credentials.
- OTP expiry.
- Resend cooldown.
- Maximum attempts.
- Rate limits.

Do not expose credentials to ordinary administrators.

Prefer environment variables or an encrypted secrets mechanism for sensitive credentials. Super Admin UI should manage only configuration that can be safely stored in the database.

## 7.8 Firebase configuration

Admin authentication must use Firebase Authentication with Phone OTP.

Provide secure environment-based Firebase configuration.

Do not expose Firebase service-account private keys to the frontend.

Verify Firebase ID tokens on the backend using the official Firebase Admin SDK or an appropriate supported verification mechanism.

## 7.9 Salesforce configuration

Allow secure configuration of:

- Salesforce instance URL.
- OAuth client details.
- OAuth authentication settings.
- API version.
- Lead field mapping.
- Integration enable/disable.
- Retry settings.
- Synchronization monitoring.

Never expose client secrets or access tokens in the frontend.

---

# 8. MODULE 5 – ADMIN AUTHENTICATION

Admin authentication must use:

**Firebase Authentication + SMS Phone OTP.**

Do not use the customer OTP implementation for administrators.

## 8.1 Admin authentication flow

1. Admin enters registered mobile number.
2. Firebase Phone Authentication initiates SMS OTP.
3. Admin completes the OTP verification.
4. Firebase returns an authenticated user session and ID token.
5. Frontend sends the Firebase ID token to the ARS backend.
6. Backend verifies the token.
7. Backend retrieves the associated admin user record.
8. Backend validates account status and assigned roles.
9. Backend creates or establishes the application authorization session.
10. Admin is redirected to the appropriate dashboard.

Important:

Firebase authentication confirms identity only.

It does not automatically grant application permissions.

The backend must validate:

- Admin record exists.
- Account is active.
- User has an authorized role.
- Dealer association is valid.
- Requested operation is permitted.

Implement session expiry, token validation, logout, and session revocation where applicable.

## 8.2 Authentication separation

| Area | Customer | Admin |
|---|---|---|
| OTP method | SMS OTP | SMS OTP |
| Verification | ARS backend | Firebase Authentication |
| SMS provider | Configurable gateway | Firebase Phone Auth |
| Authorization | Customer participation rules | Backend RBAC |
| Access | Customer experience | Admin dashboards |

---

# 9. INVENTORY MANAGEMENT ENGINE

Inventory is a critical business component.

Implement a reliable inventory ledger and atomic reservation system.

## 9.1 Inventory states

Track:

- ALLOCATED
- RECEIVED
- AVAILABLE
- RESERVED
- ISSUED
- TRANSFERRED
- ADJUSTED

Define the inventory calculation consistently.

Example:

Available Stock = Allocated + Received + Transfer In - Transfer Out - Reserved - Other Deductions

Document the precise meaning of each quantity and ensure there is no double deduction.

## 9.2 Reservation process

When the backend selects a winning gift:

1. Start a database transaction.
2. Lock the relevant inventory record or use an atomic conditional update.
3. Check current available stock.
4. Ensure stock is greater than zero.
5. Reserve exactly one unit.
6. Create the spin result.
7. Create the reservation record.
8. Create the appropriate inventory transaction.
9. Commit the transaction.

If any step fails, roll back the complete transaction.

Use database constraints and atomic operations.

## 9.3 Concurrency protection

Multiple customers may spin at the same time at different dealer booths.

The system must prevent:

- Negative stock.
- Duplicate reservations.
- Double issuance.
- Race conditions.
- Incorrect winning results.

Use MySQL transactions, row locking where appropriate, conditional updates, and idempotency keys.

Test simultaneous spins against the same inventory record.

## 9.4 Reservation lifecycle

Winning:

- Available stock decreases by one.
- Reserved stock increases by one.

Collection:

- Reserved stock decreases by one.
- Issued quantity increases by one.
- Available stock must not be reduced again.

Cancellation or expiry:

- Release reservation only through an authorized, audited workflow.
- Restore available stock exactly once.

---

# 10. SALESFORCE INTEGRATION

Salesforce is the destination for customer lead information.

Implement a robust asynchronous integration.

## 10.1 Lead creation

After successful customer registration and required participation processing, create the corresponding local lead record.

Capture the customer information and campaign context.

Potential fields:

- Customer name.
- Mobile number.
- Dealer.
- Campaign.
- Campaign code.
- Participation reference.
- Participation date.
- Winning gift, if applicable.
- Source.
- Consent.
- Salesforce synchronization status.

Confirm the actual Salesforce Lead object fields and field API names before implementation.

Do not invent Salesforce custom field API names.

## 10.2 Asynchronous synchronization

Salesforce must not block the customer experience.

Implement an outbox-based integration:

1. Create the local customer/lead record.
2. Create a Salesforce outbox event.
3. Complete the local transaction.
4. Process the outbox through a supported worker or scheduled mechanism.
5. Authenticate with Salesforce.
6. Send the lead.
7. Store the Salesforce Lead ID.
8. Mark the event as synchronized.
9. Retry recoverable failures.

## 10.3 Retry mechanism

Support:

- Pending.
- Processing.
- Success.
- Failed.
- Retry scheduled.

Use exponential backoff with a maximum retry limit.

Provide authorized manual retry.

Prevent duplicate Salesforce lead creation using a stable local external reference or another deduplication strategy supported by the Salesforce org.

Do not assume that a Salesforce external ID field already exists. Confirm or propose the required Salesforce field configuration.

## 10.4 Salesforce monitoring dashboard

Display:

- Total leads.
- Successfully synchronized.
- Pending synchronization.
- Failed synchronization.
- Last synchronization time.
- Salesforce Lead ID.
- Error message.
- Retry count.

Keep logs free of credentials and unnecessary personal data.

---

# 11. DATABASE ARCHITECTURE

Use MySQL with Prisma.

Create a normalized relational schema.

Suggested entities:

## Authentication and access

- users
- roles
- permissions
- role_permissions
- user_roles
- dealer_users
- otp_verifications
- admin_sessions, if required

## Dealer and campaign

- dealers
- campaigns
- campaign_dealers
- booth_devices
- qr_codes

## Gift and inventory

- gift_master
- campaign_gifts
- dealer_gift_inventory
- inventory_transactions
- inventory_transfers
- inventory_transfer_items

## Customer and participation

- customers
- customer_leads
- participations
- spin_results
- gift_issuances

## Integrations

- salesforce_sync_outbox
- salesforce_sync_logs
- sms_delivery_logs

## Branding and configuration

- branding_settings
- system_settings
- file_assets

## Audit and monitoring

- audit_logs
- application_logs, where appropriate

These are suggested entities. Design appropriate fields, foreign keys, indexes, constraints, timestamps, and relationships.

## 11.1 Mandatory database constraints

Implement at least:

- UNIQUE(campaign_id, mobile_lookup_hash) on participations.
- UNIQUE(participation_id) on spin_results.
- UNIQUE(spin_result_id) on gift_issuances.
- UNIQUE(dealer_id, campaign_id, gift_id) on dealer gift inventory, where applicable.
- Unique dealer codes.
- Unique campaign codes.
- Unique gift codes.
- Unique user identifiers.

Use appropriate foreign keys and referential integrity.

Do not rely on application-level validation alone.

## 11.2 Database standards

- Use UTC timestamps internally.
- Display timestamps in the configured business timezone.
- Use appropriate decimal or integer types.
- Avoid floating-point types for inventory quantities.
- Index frequently queried fields.
- Add pagination for large datasets.
- Use soft deletion or archival for business records where appropriate.
- Do not permanently delete transactional history.
- Maintain migration files.
- Seed development data separately from production data.

---

# 12. BACKEND API ARCHITECTURE

Use a versioned REST API.

Base path:

`/api/v1`

Suggested modules:

- auth
- users
- roles
- permissions
- dealers
- campaigns
- gifts
- inventory
- spin-engine
- customers
- leads
- salesforce
- reports
- branding
- settings
- audit
- files

## 12.1 Customer authentication APIs

- POST `/auth/otp/send`
- POST `/auth/otp/verify`
- POST `/auth/customer/register`
- POST `/auth/logout`

## 12.2 Public campaign APIs

- GET `/public/campaigns/:code`
- GET `/public/dealers/:code`
- GET `/public/campaigns/:code/wheel`
- POST `/public/participations`
- GET `/public/participations/:reference`

## 12.3 Admin authentication APIs

- POST `/admin/auth/firebase/verify`
- POST `/admin/auth/logout`
- GET `/admin/auth/me`

The frontend obtains the Firebase ID token through Firebase Authentication and sends it to the backend verification endpoint.

## 12.4 Admin APIs

Create APIs for:

- Users.
- Roles.
- Dealers.
- Campaigns.
- Gift master.
- Campaign gift configuration.
- Inventory allocation.
- Inventory adjustments.
- Inventory transfers.
- Spin results.
- Gift reservations.
- Gift collection.
- Salesforce status.
- Salesforce retry.
- Reports.
- Branding.
- System configuration.
- Audit logs.

Apply role permissions and dealer scoping to every protected endpoint.

Use consistent API response formats and meaningful HTTP status codes.

---

# 13. FRONTEND DESIGN AND USER EXPERIENCE

The application must have a professional enterprise-grade visual design.

## 13.1 Customer interface

Design principles:

- Mobile-first.
- Simple registration.
- Clear OTP screen.
- Attractive campaign landing page.
- Responsive Spin & Win wheel.
- Smooth wheel animation.
- Clear disabled gift appearance.
- Attractive winning result.
- Accessible typography.
- Fast loading.
- Clear error messages.

## 13.2 Admin interface

Design principles:

- Modern enterprise dashboard.
- Consistent navigation.
- Responsive sidebar.
- Dashboard KPI cards.
- Data tables with search and pagination.
- Filters.
- Date range selection.
- Status indicators.
- Confirmation dialogs for critical actions.
- Empty states.
- Loading states.
- Error states.
- Mobile and desktop compatibility.

## 13.3 Separate route groups

Suggested Next.js route structure:

- `/` – Customer landing.
- `/campaign/[code]` – Campaign page.
- `/campaign/[code]/register` – Customer registration.
- `/campaign/[code]/spin` – Spin & Win.
- `/campaign/[code]/result` – Winning result.
- `/admin/login` – Admin login.
- `/admin/coordinator` – Coordinator dashboard.
- `/admin/branding` – Branding dashboard.
- `/admin/super-admin` – Super Admin dashboard.

Organize routes using separate route groups and layouts.

Do not duplicate common UI components.

## 13.4 UI consistency

Maintain a unified design system:

- Typography.
- Spacing.
- Colours.
- Buttons.
- Cards.
- Forms.
- Tables.
- Modals.
- Alerts.
- Navigation.
- Responsive breakpoints.

Use reusable components.

Avoid inconsistent page layouts.

---

# 14. REPORTS AND DASHBOARDS

Implement reports with appropriate access controls.

## Super Admin reports

- Campaign-wise participation.
- Dealer-wise participation.
- Customer registrations.
- Gift distribution.
- Inventory utilization.
- Gift reservation.
- Gift issuance.
- Out-of-stock gifts.
- Salesforce synchronization.
- Failed integrations.
- User activity.
- Audit logs.

## Coordinator reports

- Assigned dealer performance.
- Campaign participation.
- Gift stock.
- Gifts won.
- Gifts pending collection.
- Gifts issued.

## Dealer reports

- Dealer participation.
- Winning records.
- Gift collection status.
- Dealer inventory.

Provide:

- Date filters.
- Campaign filters.
- Dealer filters, according to permissions.
- Search.
- Pagination.
- CSV or Excel export where appropriate.

Do not expose other dealers' data to dealer-level users.

---

# 15. SECURITY REQUIREMENTS

Implement enterprise security practices.

### Authentication

- Customer SMS OTP verification.
- Admin Firebase Phone OTP.
- Secure session handling.
- Token validation.
- Session expiry.
- Logout.
- Revocation where supported.

### Authorization

- RBAC.
- Dealer-level data isolation.
- Campaign-level access restrictions.
- Backend authorization guards.
- No reliance on hidden frontend buttons.

### Application security

- Input validation.
- Output encoding.
- SQL injection prevention.
- XSS protection.
- CSRF protection where applicable.
- Secure CORS configuration.
- Rate limiting.
- Secure HTTP headers.
- File upload validation.
- MIME type and file size restrictions.
- Secret management.
- Sensitive data masking.
- Secure error handling.

### Audit

Record:

- User login.
- User creation.
- Role changes.
- Dealer assignments.
- Campaign changes.
- Gift configuration.
- Inventory allocation.
- Inventory adjustment.
- Reservation.
- Gift collection.
- Cancellation.
- Salesforce configuration changes.
- Manual synchronization retries.

Audit records should include the actor, action, entity, timestamp, and relevant before/after values where appropriate.

---

# 16. PERFORMANCE AND RELIABILITY

The application must be optimized for the shared hosting environment.

Implement:

- Database indexing.
- Efficient Prisma queries.
- Pagination.
- Image optimization.
- Lazy loading.
- Caching only where safe.
- Efficient API payloads.
- Transactional inventory updates.
- Database-backed synchronization queues.
- Retry handling.
- Idempotency.
- Graceful error handling.

Do not introduce Redis as a mandatory dependency.

Do not use an in-memory queue as the only mechanism for important Salesforce jobs.

Critical outbox events must survive application restarts.

Provide database backup and restoration procedures.

---

# 17. PROJECT STRUCTURE

Use a clean, maintainable monorepo structure.

Suggested structure:

```text
ars-big-day/
│
├── apps/
│   ├── web/
│   │   ├── app/
│   │   │   ├── (customer)/
│   │   │   ├── (admin)/
│   │   │   ├── (coordinator)/
│   │   │   ├── (branding)/
│   │   │   └── (super-admin)/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── styles/
│   │
│   └── api/
│       └── src/
│           ├── auth/
│           ├── users/
│           ├── roles/
│           ├── dealers/
│           ├── campaigns/
│           ├── gifts/
│           ├── inventory/
│           ├── spin-engine/
│           ├── customers/
│           ├── leads/
│           ├── salesforce/
│           ├── reports/
│           ├── branding/
│           ├── settings/
│           ├── audit/
│           └── common/
│
├── packages/
│   ├── database/
│   ├── shared-types/
│   ├── validation/
│   └── ui/
│
├── infrastructure/
│   ├── deployment/
│   ├── backups/
│   └── environments/
│
├── documentation/
│   ├── BRD/
│   ├── API/
│   ├── DATABASE/
│   ├── DEPLOYMENT/
│   ├── SECURITY/
│   └── TESTING/
│
├── .env.example
├── package.json
└── README.md
```

Adapt the structure if the actual hosting environment or framework requires a different deployment arrangement. Preserve logical module separation.

---

# 18. TESTING AND ACCEPTANCE CRITERIA

Do not consider the application complete until the following tests pass.

## 18.1 Customer participation

- Customer can register using SMS OTP.
- Invalid OTP is rejected.
- Expired OTP is rejected.
- Resend cooldown works.
- Excessive OTP attempts are blocked.
- Customer can participate once per campaign.
- Same mobile number cannot participate through another dealer in the same campaign.
- Same mobile number can participate in a different campaign.

## 18.2 Spin & Win

- All configured gifts appear.
- All segments have equal visual angles.
- Zero-stock gifts remain visible.
- Zero-stock gifts are greyed out.
- Zero-stock gifts can never be selected by the backend.
- Frontend manipulation cannot force a zero-stock gift.
- All-zero-stock campaigns disable spinning.
- Winning animation matches the backend result.
- Participation cannot create multiple spin results.

## 18.3 Inventory

- Successful win reserves one gift.
- Reservation decreases available stock.
- Collection does not deduct inventory twice.
- Cancellation releases inventory exactly once.
- Inventory never becomes negative.
- Simultaneous spins cannot oversell.
- All changes appear in the inventory ledger.

## 18.4 Admin

- Firebase Phone OTP works.
- Invalid Firebase tokens are rejected.
- Inactive admin accounts cannot access the system.
- Dealer coordinators cannot access other dealers.
- Central coordinators see only their assigned scope.
- Super Admin has global permissions.
- Unauthorized actions are rejected by the backend.

## 18.5 Salesforce

- Local lead is created successfully.
- Salesforce failure does not block customer participation.
- Pending synchronization is retained.
- Retry works.
- Duplicate lead creation is prevented through the configured deduplication strategy.
- Salesforce errors are logged.
- Successful Salesforce Lead ID is stored.

## 18.6 Deployment

- Application starts successfully on the supported GoDaddy Node.js runtime.
- MySQL connection works.
- Environment variables are configured securely.
- Frontend and API domains work.
- SSL works.
- Application survives a restart without losing queued Salesforce events.
- Database backup and restore are tested.

---

# 19. DEVELOPMENT PHASES

Implement the application in the following phases.

## Phase 1 – Foundation

- Inspect existing repository.
- Set up monorepo or appropriate project structure.
- Configure Next.js.
- Configure NestJS.
- Configure MySQL.
- Configure Prisma.
- Set up environment variables.
- Create initial database migrations.
- Implement common error handling and validation.

## Phase 2 – Authentication and access

- Customer SMS OTP.
- Firebase admin Phone OTP.
- Backend token verification.
- User management.
- Roles and permissions.
- Dealer-level access isolation.

## Phase 3 – Master data

- Dealer management.
- Campaign management.
- Gift master.
- Campaign gift configuration.
- Branding configuration.

## Phase 4 – Inventory

- Inventory allocation.
- Inventory ledger.
- Inventory adjustments.
- Transfers, if enabled.
- Reservation engine.
- Collection workflow.
- Concurrency protection.

## Phase 5 – Customer application

- Campaign landing page.
- Customer registration.
- OTP verification.
- Duplicate participation prevention.
- Dynamic wheel.
- Disabled zero-stock gifts.
- Backend winning engine.
- Winning result screen.

## Phase 6 – Salesforce

- OAuth integration.
- Lead creation.
- Outbox.
- Retry mechanism.
- Synchronization logs.
- Admin monitoring.

## Phase 7 – Administration dashboards

- Coordinator dashboard.
- Branding dashboard.
- Super Admin dashboard.
- Inventory reports.
- Participation reports.
- Collection reports.
- Salesforce reports.

## Phase 8 – Testing and hardening

- Unit tests.
- Integration tests.
- End-to-end tests.
- Security testing.
- Concurrency testing.
- Performance testing.
- Data integrity testing.

## Phase 9 – Production deployment

- GoDaddy hosting verification.
- Production configuration.
- Domain mapping.
- SSL.
- Database setup.
- Backup configuration.
- Production deployment.
- Smoke testing.
- Handover documentation.

---

# 20. CLAUDE DEVELOPMENT INSTRUCTIONS

Follow these instructions throughout the project.

## 20.1 First inspect, then build

Before changing any code:

1. Inspect the existing project directory.
2. Identify the framework and current dependencies.
3. Identify existing components and reusable modules.
4. Inspect database configuration.
5. Identify existing code that can be reused.
6. Identify missing functionality.
7. Prepare an implementation plan.

Do not overwrite an existing working implementation without understanding it.

If this is a new project, initialize the structure described above.

## 20.2 Implement real functionality

Do not create buttons that do nothing.

Do not use static data as a substitute for database-backed functionality.

Do not hardcode gifts, dealers, campaigns, inventory, or winning results.

Use seed data only for development and testing.

Every form must have proper validation and persistence.

Every important operation must have loading, success, and failure states.

## 20.3 Work incrementally

Implement one phase at a time.

For each phase:

1. Explain the planned changes.
2. Implement the backend.
3. Implement the database changes.
4. Implement the frontend.
5. Run tests.
6. Fix errors.
7. Document completed work.
8. Identify remaining work.

Maintain a project progress document.

Do not mark a phase complete if critical acceptance criteria are not satisfied.

## 20.4 Do not make unsupported assumptions

The following details require configuration or confirmation:

- Exact SMS gateway provider and credentials.
- Exact Salesforce Lead field API names.
- Salesforce OAuth configuration.
- Firebase project credentials and authorized domains.
- Final campaign probability policy.
- Final campaign terms and conditions.
- Final production domain and database credentials.
- Actual GoDaddy runtime and process-management capabilities.

Implement provider abstractions and configuration points wherever possible.

Never fabricate API credentials, Salesforce field names, provider endpoints, or production settings.

When a decision is essential and cannot be safely defaulted, ask a concise question before proceeding.

## 20.5 Mandatory business-rule priority

If any implementation choice conflicts with the following rules, the business rules take priority:

1. One participation per mobile number per campaign across all dealers.
2. Zero-stock gifts remain visible on the wheel.
3. Zero-stock gifts must never win.
4. Wheel segments remain equal in visual size.
5. Winning selection is performed by the backend.
6. Inventory reservation must be atomic.
7. Inventory cannot become negative.
8. Collection must not deduct inventory twice.
9. Dealer data must be isolated.
10. Salesforce synchronization must not block customer participation.
11. Customer OTP uses backend-managed SMS OTP.
12. Admin OTP uses Firebase Phone Authentication with SMS.

---

# 21. REQUIRED PROJECT DELIVERABLES

Deliver the following:

1. Complete source code.
2. Working customer application.
3. Working coordinator administration.
4. Working branding administration.
5. Working Super Admin administration.
6. MySQL database schema.
7. Prisma schema and migrations.
8. Customer SMS OTP integration.
9. Firebase admin Phone OTP integration.
10. Dealer-wise inventory engine.
11. Dynamic Spin & Win engine.
12. Atomic gift reservation system.
13. Gift collection workflow.
14. Salesforce integration.
15. Reports and dashboards.
16. API documentation.
17. Environment variable template.
18. Security documentation.
19. Deployment guide for GoDaddy Deluxe cPanel hosting.
20. Backup and restoration guide.
21. Testing documentation.
22. Production handover guide.

---

# 22. FINAL ACCEPTANCE STANDARD

The application must be production-oriented, secure, maintainable, and fully functional.

The most important operational scenario to validate is:

A customer visits Dealer A, enters their mobile number, receives an SMS OTP, verifies it, registers, and spins the wheel. The backend selects a gift with available stock and reserves it atomically. The frontend animates to that winning gift. The local customer lead is saved and synchronized with Salesforce asynchronously. The customer collects the gift, and the coordinator marks it as issued without deducting inventory a second time.

If the same customer attempts to participate at Dealer B in the same campaign, the system rejects the attempt.

If a gift has zero stock, it remains visible on the wheel in a disabled state and can never be selected.

If all gifts have zero stock, the customer cannot spin.

These behaviours must work reliably under concurrent usage.

**Start by inspecting the repository and producing the technical implementation plan. Then proceed phase by phase. Do not skip database design, backend business logic, security, or testing in favour of visual UI development.**
