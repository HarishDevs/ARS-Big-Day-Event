# Technical

Stack, environment and code map. Never put passwords, keys or visitor details in this file.

## Stack

| Part | Version |
|---|---|
| Node.js | 22.18 or later in the 22 line, or 24.11 or later |
| TypeScript | 5.9 |
| Next.js / React | 16.5.3 / 19.3.1 |
| NestJS | 12.7 (Express) |
| Prisma | 7.10.1 with the MariaDB driver, which also serves MySQL |
| Database | MySQL 8.0.16+ or MariaDB 10.2.1+ (CHECK constraints are needed) |
| Validation | Zod 4 |
| Sign-in | SMS: SmartPing's JSON request, through a PHP relay on cPanel (`SMS_PROVIDER=relay`, PHP 7.4 or later with curl) or directly (`smartping`). WhatsApp: CEOITBox `sendMessage` with an approved template. Google and phone codes: Firebase web library 13.5 in the browser; `jose` 6.3 checks tokens in the API, with no private key |
| Salesforce | REST API v68.0, the version the ARS org reported; client credentials sign-in. No library |
| QR codes | `uqr` 0.1.3, drawn in the browser |
| Tests | Node's built-in test runner, on the compiled code. `playwright-core` 1.66 drives the installed Chrome or Edge. The audit suite uses `@playwright/test` 1.66.1 and `@axe-core/playwright` 4.14.1 |

`package.json` overrides `mysql2` and `effect` with patched versions. Both are used only by the Prisma command line. `npm ls` calls them "invalid" because of this. Drop the overrides when Prisma 7 updates them.

## Host

GoDaddy Node.js Hosting (D20): a container with Node.js 22 that runs install, build and `npm start`. One app (D24): the website runs inside the API's process and answers every page outside `/api`. The host allows one port only (`PORT`); opening any other fails with `EACCES`. Its MySQL is 8.4.8 and wants encryption at a first sign-in. No staging (D22). No command line, no cron, no lasting disk. See [GODADDY.md](documentation/DEPLOYMENT/GODADDY.md).

## Development environment

| Item | Value |
|---|---|
| Machine | Windows 11, Node.js 24.22.1, npm 11.17.0, Docker |
| Database | Container `ars-big-day-mysql-dev`, MySQL 8.0, port 3310, database `bigday_dev` |
| Test database | `bigday_constraints_test`, `bigday_api_test`, `bigday_master_test`, `bigday_inventory_test`, `bigday_play_test`, `bigday_salesforce_test`, `bigday_reports_test`, `bigday_access_test`, `bigday_deleting_test`, `bigday_allocation_test`, `bigday_settings_test`, `bigday_gift_message_test`, `bigday_returns_test`, `bigday_stock_reports_test`, `bigday_central_test`, `bigday_browser_test`, `bigday_migrate_test`, `bigday_start_test`, `bigday_website_test`, `bigday_reach_test`, `bigday_qa_test` and `bigday_load_test`, dropped and rebuilt by the tests |
| Other projects | Containers on ports 3306 and 3307 belong to other systems. Never touch them. |
| Git | Branch `main`, remote `https://github.com/HarishDevs/ARS-Big-Day-Event.git` |
| Ports | Web 3000, API 4000, Firebase emulator 9099, control port of the Playwright tests 4001 |

Commands are in [README.md](README.md). Settings are described in `.env.example`; real values are only in `.env`.

## Code map

| Path | Contents |
|---|---|
| `apps/api/src/app.ts` | Builds the API: security, CORS, limits, replies, errors |
| `apps/api/src/common/` | Settings, encryption, error types, validation pipe, logging |
| `apps/api/src/database/` | Database connection |
| `apps/api/src/access/` | Who may use each route, and dealer isolation |
| `apps/api/src/admin-auth/`, `customer-auth/` | Admin sign-in: `admin-code.service.ts` (SMS, WhatsApp), `firebase.service.ts` (Google, phone). Customer codes. All gateways: `sms.ts` |
| `apps/api/src/users/`, `dealers/`, `audit/` | User management, dealer list, audit records |
| `apps/api/src/files/`, `gifts/`, `campaigns/`, `branding/` | Images, gift master, campaigns with wheel set-up, branding |
| `apps/api/src/inventory/` | `stock.service.ts`: the only code that changes stock, reserves and closes gifts. `inventory.service.ts`: adding, counting, transfers, history, check |
| `apps/api/src/central/` | In-house stock. `central-stock.service.ts`: the only code that changes it, with its ledger. `purchases.service.ts`: suppliers, purchases, deliveries, invoices. `allocations.service.ts`: gifts to campaigns, and requests for more. `distributions.service.ts`: gifts without a spin. `returns.service.ts`: returns and closing. `overview.service.ts`: overview and alerts. `attachments.service.ts`: documents |
| `apps/api/src/collections/` | List, issue and cancel won gifts. `gift-messages.service.ts`: the WhatsApp message afterwards, a queue in `gift_messages` |
| `apps/api/src/play/` | Customer pages: `play.service.ts` (page, registration, spin), `winner.ts` (picks the gift) |
| `apps/api/src/salesforce/` | `client.ts` sign-in and requests, `lead.ts` mapping and field check, `sync.service.ts` queue, `queue.ts` marks a lead for sending |
| `apps/api/src/deleting/` | Deleting for good: what goes with a record, and removing it in the right order |
| `apps/api/src/settings/` | Settings of the admin site: saved values over those of the hosting page. In `system_settings`, key `app` |
| `apps/api/src/reports/` | `dashboard.service.ts` home page totals, `reports.service.ts` the reports and downloads, `stock-reports.service.ts` the ten of gift stock, `csv.ts`, `sql.ts` limits for hand-written queries |
| `apps/api/src/testing.ts` | Starts the API for tests |
| `apps/api/src/cli/` | For this computer: create a Super Admin; `run-jobs.ts` sends waiting leads once |
| `apps/api/src/start.ts` | On the host: makes the tables and first Super Admin before the API answers, and sends leads every 5 minutes and waiting WhatsApp messages every minute. Deletes old codes and customer sessions every 10 minutes (`KEEP_CODES_DAYS`). On when `SELF_SERVICE` is true, which the package sets |
| `apps/api/src/website.ts` | On the host: loads the website into this process and passes pages to it. On when `WEBSITE_SERVER` is set, which the package does |
| `apps/api/src/health/` | Health checks |
| `apps/web/app/` | Pages, fonts and design tokens (`globals.css`) |
| `apps/web/app/c/[campaign]/[dealer]/` | Customer page, one file per step, `journey.tsx` the three steps, `honours.tsx` ribbon, laurels, crown and rays, and `play.css` |
| `apps/web/app/(links)/` | The main page, where customers type the campaign code (`code-entry.tsx`). `/join` and `/website`, where the buttons of the WhatsApp message lead. Their addresses are in the approved template: never change them |
| `apps/web/app/admin/` | Admin screens and `admin.css` |
| `apps/web/components/` | `icon.tsx` all icons, `phone-box.tsx` the +91 number box. Shared form, list with its filters in the address, dealer picker, daily chart and the wheel (`wheel-preview.tsx`), used by customers and admins |
| `apps/web/lib/words/`, `translate.ts`, `language.tsx` | The four translations of the customer pages, looking a text up, and the choice of language |
| `apps/web/lib/` | API calls, Firebase sign-in, India-time dates, picture shrinking, wheel sounds |
| `scripts/` | `release.mjs` builds the package, `live-branches.mjs` puts it on the branch `live` that GoDaddy pulls, `smoke.mjs` checks a live site |
| `infrastructure/cpanel/` | `bigday-sms.php`, the SMS relay for cPanel, and an example of its settings. `release.mjs` fills them in |
| `infrastructure/deployment/` | Start-up files and settings examples for the server |
| `tests/e2e/`, `playwright.config.ts` | The Playwright suite, see the [testing guide](documentation/TESTING/README.md) |
| `tests/` | Browser test, load test, package test and relay test |
| `apps/web/public/brand/`, `apps/web/app/` icons | Logo as SVG, scenes, podium, ready-made gift pictures; favicon, app icons and link picture. All made by `scripts/brand` |
| `scripts/brand/` | Makes those files. `trace-logo.py` draws the logo from `documentation/brand/ars-green-steel-original.png`, `render/` draws the 3D pictures on the graphics card (own `npm install`), `compose.py` makes the web pictures, `icons.mjs` the browser icons and link picture. Run in that order |
| `documentation/gift-pictures/` | Gift pictures from the v3 page |
| `packages/database/prisma/` | Schema and migrations |
| `packages/database/src/` | Client, seed and database rule tests. `reach.ts`: the first connection on the host, which names the reason if it fails, waits, uses encryption if needed and creates a missing database |
| `packages/shared-types/src/` | API reply shapes, roles, permissions |
| `packages/validation/src/` | Mobile number, code and paging rules |

## Rules for new code

- Throw `AppError` for expected failures; check input with `ZodPipe`.
- Get mobile numbers through `normalizeMobile`, then store hash, encrypted copy and last four digits. Never log them.
- Give every route `@Public()`, `@CustomerOnly()`, `@AnyAdmin()` or `@RequirePermission()`. Without one it refuses everybody.
- Limit dealer data with `dealerFilter` and `requireDealer`. Never trust a dealer ID from a request.
- Record admin changes with `AuditService` in the same transaction.
- Admin and customer codes share the gateway only. Never mix their tables (`admin_codes`, `otp_verifications`), limits or sessions, and never let a reply's text show whether a number is an admin's. The reply time, and the error when a code could not be sent, may (D31).
- Log a gateway failure only through `smsFailure`: replies may hold the number or the code.
- From Firebase, accept only `phone` and `google.com` with a verified address. Email with a password is also on in that project, and anyone can make such an account.
- The relay takes a number and a code only, holds the approved text itself, and stores nothing. Keep it so: its address is public.
- To add an SMS gateway: a class in `sms.ts`, its name in `SMS_PROVIDER` in `config.ts`, and its fields on the Settings page.
- Read settings with `await SettingsService.current()` at the moment of use, never at start-up and never from `CONFIG`, which holds only the values of the hosting page. Gateways come from `Gateways`. A change applies at once in the same process, and within 5 seconds in another.
- To add a setting: `config.ts` (rule and default), `SETTING_SECTIONS` in shared types, and its label in `settings/page.tsx`. Add a secret to `SECRET_SETTINGS` too: it is then encrypted, never sent to the browser and never in the audit log. A secret that goes to an address belongs in `SENT_TO`.
- Database, `MOBILE_` keys, `WEB_ORIGIN`, ports and `TRUST_PROXY_HOPS` stay on the hosting page: the app needs them before it can read the database. The website is built with a Firebase project; saved Firebase settings replace it on the sign-in page.
- A new table that points to a campaign, dealer, gift, customer or user must be added to `deleting.service.ts`, or the database refuses the deletion. Stock history of stock that stays must stay too.
- Records can vanish during a request. Customer routes run inside `PlayService.guarded`; the Salesforce queue skips a lead that is gone.
- Change stock only through `StockService`, which writes the ledger row too. Call `expireDue()` before showing stock or drawing a winner.
- Change in-house stock only through `CentralStockService.move`. Never run `createMany` with `skipDuplicates` on a row that may exist before changing it: it takes a shared lock, and people working at the same time then block each other (error 500). After waiting for a lock, use a locking read: a plain read may show what was there before the wait.
- Stock reaches a campaign only through `AllocationsService.allocate`, which writes both histories with the same key and reference. It locks the campaign, then the gifts in the order of their IDs, then the stock. Keep that order. In tests use `stockUp`.
- A campaign has one dealer (D39). Do not count on it when reading: older campaigns can have several.
- Never insert with `skipDuplicates` a row that may exist and is changed next: the shared lock makes people block each other. Change it first, insert only if it is missing.
- Prices, suppliers and invoices are only for `central.view`. Never add them to gifts, which coordinators read. Money is a decimal in the database, text in the API, and is added in whole paise (`paise`, `rupees`, `lineTotal`).
- For a spin: `StockService.reserve` inside `StockService.transaction`. If it returns null the gift has run out; draw again.
- A spin runs as `ReadCommitted`. The limit per day (`campaign_gifts.max_per_day`) depends on it: `reserve` locks the stock row, then counts today's wins with a plain read.
- A gift can be won only if it is active in the campaign and on the Gifts page (`gift_master.status`). Use both when asking whether there is anything to win; the wheel itself shows inactive gifts too (D46).
- `PUT /admin/campaigns/:id/status` is open to `campaigns.pause`; `requireMayPause` in the service refuses everything but pausing and resuming own campaigns.
- Column labels of a report can come from staff (questions) and can repeat: never use them as a key.
- The browser never sends or chooses a gift. `POST /play/spin` has no input, and repeating it returns the same result.
- When an entry changes in a way Salesforce should know, call `sendAgain` in the same transaction. Never call Salesforce during a customer's request.
- Salesforce field names are settings. Never write them into the sending code. The client secret is saved under Settings, encrypted, or comes from the hosting page (D33).
- A message to a customer is queued in the transaction of what it reports, and sent after it. Repeat it by itself only when it certainly did not go out (`SmsRefused.retry`, or no connection was made); a time-out may have arrived. Never store or log the gateway's own words.
- Design (D34): colours, corners and fonts are tokens in `globals.css`; use them, not new values. `.scene` is the plant with steel, `.plate` the white logo plate that hangs from the top edge, `.card` a white panel on the scene. On the customer page, text on a Branding colour uses its `--on-` colour, so any brand colour stays readable. Gold belongs to the result screen, `--electric` to text and light on navy. Kaushan Script is only for the congratulations line. Capitals only for the line "ARS Green Steel" above the campaign name.
- Customer texts go through `t` (fixed text), `say` (a message from the server or a form) or `typed` and `nameOf` (typed by staff). Texts are found by their English words, so changing an English text means changing it in all four files of `lib/words/`; numbers in messages stand as `{n}`. `tests/words.test.mjs` fails if one is missing, also for a new message of the API to customers.
- Translations typed by staff are in the column `translations` of `campaigns`, `gift_master` and `branding_settings`. Left out of a request, the saved ones stay. A translation must come from the same row as its English text. Never store or send to Salesforce what was shown in another language.
- Letters of Indian scripts can be several characters: cut text with `Intl.Segmenter`, never by length, and use no letter-spacing on them.
- Icons: add to `icon.tsx` as `[line, tone]`, drawn on 24 by 24. They are always decoration: the button has its own words or label. Never add an icon library or a picture from elsewhere.
- The result screen shows only what the server returned. No celebration for a cancelled or expired gift.
- The admin menu is one list: a popover below 860px, in place above it. Add a page to `GROUPS` in the signed-in layout.
- Registration is checked by `registrationSchema` in both the browser and the API.
- To add a report: an entry in `REPORTS` (shared types), its columns and its query in `reports.service.ts`. The screen, filters and download follow from these. Order the rows fully, or a download can repeat or miss lines.
- In hand-written SQL, limit dealers with `sqlScope` and pass dates with `utc`. Days start at midnight in `BUSINESS_TIMEZONE` (`common/days.ts`).
- Staff see full mobile numbers (D29): use `CryptoService.showMobile`. The audit log, the logs and replies to customers stay masked. The privacy text on the customer page says that dealer staff see the number; keep the two in step.
- Only create CSV through `toCsv`. It stops names from running as Excel formulas.
- After changing `PERMISSIONS`, run `npm run db:seed`: the API reads them from the database.
- `dealerFilter` and `requireDealer` take a permission that lifts the dealer limit. Use it for set-up data only, never for stock, customers or collection.
- Call `CampaignClock.sync()` before relying on a campaign's status.
- Lock the campaign row before changing anything under it, as `CampaignsService.locked` does.
- Uploaded pictures are in the table `file_contents`. Never write files on the server: they may be lost, and the disk may be read-only.
- Keep nothing important in memory between requests.
- Rebuild before running tests. `npm run release` leaves a build with the live addresses, so run `npm run build` after it.
- The host gives `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`; `config.ts` makes `DATABASE_URL` from them. Only ports 80, 443 and that database can be reached from there.
- A release may only add to the tables: preview and live share one database, and an earlier version must still run on it.
- `npm run release` makes the package: the whole app is in `app.bundle`, and `unpack.cjs` makes `app/` from it. Publishing on the host copies the preview's folder without `node_modules` and `.next`, and a pull brings only changed files on top of the old ones. So never move or change `app.bundle`, and rehearse pull and publish, not only first installs.
- Never edit the branch `live` by hand; it is made from `main`.
- Website paths must not start with `/api`: those go to the API. The website gets no cookies on the host, but shares the process and so its settings: never read a private setting in `apps/web`.
- The version is in the root `package.json`. Tag it in Git.
- Never edit an applied migration, not even its line endings: `.gitattributes` keeps them the same.
- Put every transaction in `retryDeadlock`: MySQL may stop one of two at the same moment and expects it to be repeated. Do only database work inside it.
- Search text goes through `literal` (`common/list.ts`), or `%` and `_` match everything.
- A repeated request ID must carry the same numbers; otherwise answer 409. Never report a number that was not saved.
- Turn typed text into a number only if it is all digits: `Number(' ')` is 0.
- Admin sections get their title from their own `layout.tsx`. When a reply says the session has ended, `lib/api.ts` tells the layout, which shows a link to sign in.
- Add every new route to the table in `access.test.ts`.
- Import of dealers and users: `lib/list-file.ts` reads the file, `components/list-import.tsx` is the screen, `common/import.ts` holds the shared rules. The API checks and saves each line by itself through the normal create and update, at most 50 a request; `check` only says what would happen. Sending a file again must never add anybody twice.
- Copying a campaign: the browser chooses the IDs of the copies, so that a repeated request makes no second one. A new column or setting of a campaign, its branding or its wheel must be added to `CampaignsService.copy`, or copies lack it.
- Many campaigns together: `campaigns/together/page.tsx` calls the normal routes for one campaign after another. An ID stays with the same gifts for the same campaign until the reply arrives, and the list is loaded again after each run, so a lost reply cannot give twice. `obstacle` there repeats the API's rules for starting; change both.
- Campaigns can share a name. Show them in choices with `campaignLabel` (`lib/campaigns.ts`), and load all with `useAll`, never one page of 100.
- The values of the gift message stand in `CeoitboxGiftSender` in the order of the approved template. Changing either means changing both, and a new approval.
- A stock movement `GIVE`, `RETURN`, `DAMAGE` or `MISSING` is negative when it is undone. Never change or delete the first entry.
- Refuse stock changes when `campaigns.stock_closed_at` is set (`requireStockOpen`). Lock in this order: campaign, central stock, dealer stock, each by gift ID.
- A new kind of dealer stock total must be in `totals` (`inventory.service.ts`), the check rule of the database and the stock reports, or the check reports a difference.
- `lib/given-file.ts` makes the ID of a line from its content. Changing how changes which lines count as already saved.
- The website's security policy is in `next.config.ts`. A page that loads anything from a new address needs it added there.
- When no database connection comes free, the API answers 503 with `Retry-After` (`isBusy` in `common/http.ts`).
- Show the name of a won gift with `enteredName` and search it with `nameContains` (`common/list.ts`): `customers.name` holds the newest name, `customer_leads.customer_name` the one of that campaign.
- `seenVersion` (details), `seenIds` (dealers) and `seen` (wheel) are optional: what the person saw. If it is not what is stored, answer 409 with that field. A form keeps what was typed and offers a way on. Without them nothing is compared.
- Give a try back with `RateLimitService.giveBack` only if `certainlyNotSent` says so: a time-out may have been delivered. Never give back the limit per connection.
- JSON requests may have 100 kB; 1 MB for `/admin/campaigns` and 250 kB for `/admin/branding`, which hold long texts in five languages (`app.ts`). Raise a limit only for the route that needs it.
- Uncollected gifts go back every minute (`endReservationsRegularly` in `start.ts`). Still call `expireDue()` before relying on stock.
- Lists: give `useList` the standard filters only. It reads and writes the address itself, never the search text, so pages can link to a filtered list.
- A form that fills a page calls `useUnsaved(dirty)`, and code that throws typed text away asks `mayLeave()` first. Dialogs do not.
- `useForm` puts the focus on the first wrong box; do not do it again in a page.
- `/admin/login?next=` takes only addresses inside `/admin` (`target` in `login-form.tsx`).
- Tables become blocks below 900px of their own width, so that no action is out of sight.

More: [testing](documentation/TESTING/README.md), [plan](documentation/IMPLEMENTATION_PLAN.md), [database](documentation/DATABASE/README.md), [API](documentation/API/README.md).
