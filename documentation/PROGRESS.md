# Progress

| Phase | Status |
|---|---|
| 1 Foundation | Complete locally, 2026-12-25 |
| 2 Authentication | Built and tested locally, 2026-12-25. More ways for admins added 2026-12-26. Real SMS and Google work on the live site; WhatsApp not confirmed |
| 3 Master data | Complete locally, 2026-12-25 |
| 4 Inventory | Complete locally, 2026-12-25 |
| 5 Customer application | Complete locally with test codes, 2026-12-25. A test campaign worked on the live site, 2026-12-26 |
| 6 Salesforce | Built and tested locally against a stand-in, 2026-12-25. Not complete: never connected to the real Salesforce |
| 7 Dashboards and reports | Complete locally, 2026-12-25 |
| 8 to 9 | Not started |

## Phase 1

Done:
- Monorepo with strict TypeScript, shared validation and types.
- Database: 34 tables and 49 foreign keys, one migration, a seed for roles and permissions.
- API: settings checked at start-up, standard replies and errors, request IDs, logs without personal data, security headers, CORS, mobile hashing and encryption, health checks.
- Web: brand base, home, not-found and error pages.

Verified on Windows with MySQL 8.0:
- 23 automated tests pass: 4 validation, 9 database, 10 API.
- Includes 8 simultaneous registrations of one number (1 accepted) and 40 simultaneous reservations against 10 in stock (10 accepted).
- Both apps start from their production builds. `npm audit` reports no known vulnerabilities.

Not verified:
- Anything on GoDaddy or on Linux.
- The spin transaction itself, which is Phase 4 and 5 work. The tests above prove the database rules it will rely on.

Left for later phases:
- `packages/ui`: shared components stay in `apps/web` while there is only one web app.
- Content Security Policy: Phase 8, once the Firebase addresses are known.

## Phase 2

Done:
- Customer OTP: send, verify, session, sign out. Expiry, resend wait, attempt limit, hourly limits, single use, delivery status.
- SMS adapter with two senders: `none` (switched off) and `file` (local testing).
- Admin sign-in with Firebase Phone OTP, checked by our API, with our own sessions: 12 hours at most, 2 hours if idle.
- Roles, permissions and dealer isolation. A route that does not state who may use it is closed.
- User management: list, search, add, edit, deactivate, sign out everywhere. Audited.
- Screens: admin sign-in, home, users. A command to create the first Super Admin.
- Dealers can be read, for assigning them to users. Adding dealers is Phase 3.

Verified:
- 51 automated tests: 4 validation, 9 database, 38 API. They cover forged tokens, 30 simultaneous guesses, 8 simultaneous sends, dealer isolation, and two Super Admins removing each other.
- In a browser with the Firebase emulator: wrong and right code, adding a user, phone layout, sign out.

Not done or not verified:
- SmartPing, or any real SMS. Skipped at the user's request.
- Sign-in with a real Firebase project and real SMS.
- Customer screens and `POST /auth/customer/register`: Phase 5, with participation.

## Phase 3

Done:
- Dealers and gift master: list, search, add, edit, switch off. Codes are fixed once saved.
- Image upload: PNG, JPEG or WebP, checked by content, 1 MB, at most 4000 pixels a side. Stored as files, not in MySQL. The browser shrinks pictures first.
- Campaigns: details, extra registration questions, dealers, and status. Start and end happen by date without a scheduled job.
- A campaign cannot be scheduled or started without terms, a dealer, and a gift for every dealer.
- Gifts per dealer: order, own name and picture, weight, copy to all dealers, wheel preview with equal segments.
- Branding: default and per campaign, with a preview. Branding administrators could change only the look, gift pictures and terms; D13 widened this in Phase 4.

Verified:
- 68 automated tests: 4 validation, 9 database, 55 API. They include simultaneous saves, dealer isolation, wrong files and branding limits.
- In a browser: gift with picture, campaign from draft to active, reordering, copying to all dealers, branding, a 9 MB banner, phone layout of the campaign page.

Not done or not verified:
- Stock quantities: Phase 4. A gift on the wheel has no stock yet.
- Weights are saved, but the winner is not chosen until the spin engine exists.
- The customer pages that use the branding and questions: Phase 5.
- QR codes. The spec lists the table but no screen; proposed for Phase 5.
- Uploads on GoDaddy: the folder and its permissions.

## Phase 4

Done:
- Stock per campaign, dealer and gift: add, count with a reason, move between dealers. Repeating a request counts once.
- Stock history, and a check that every total matches it.
- Reservation: takes one unit and records the win in one transaction, or changes nothing if the gift has run out.
- Gift collection: search, give, cancel with a reason. Uncollected gifts return to stock after the campaign's collection days, when someone next opens stock or collection. No scheduled job is needed.
- New role rules D13 to D16.

Verified:
- 86 automated tests: 4 validation, 9 database, 73 API. They include 30 simultaneous winners against 7 in stock (7 succeed), 8 simultaneous handovers of one gift, handover against cancellation, crossing transfers during wins, and dealer isolation.
- In a browser with test data: sign-in, moving stock, refused quantities, giving, cancelling, history and the check as a Central Coordinator; the lists as a Dealer Coordinator on a phone layout; dealers, gifts and campaigns as a Branding Admin.

Not done or not verified:
- Choosing the winner and the wheel for customers: Phase 5. Won gifts in the browser check were made by a script.
- Adding stock and saving a correct count were tested through the API, not clicked in a browser.
- Load on GoDaddy.

## Phase 5

Done:
- Campaign page per dealer: branding, dates, instructions, terms, and messages for campaigns that are upcoming, paused, ended or out of stock.
- Mobile number and code, registration with the campaign's extra questions, consent.
- Winner chosen by the API, equally or by weight, from gifts in stock. If a gift runs out at that moment, another is drawn.
- Wheel with equal parts; gifts out of stock are grey and never win. Sound can be switched off, and there is no spinning for people who ask for less motion.
- Result with reference and collect-by date. Finish clears the page for the next person.
- Each registration is saved as a lead and queued for Salesforce.
- QR posters, one A4 page per dealer, and QR downloads.

Verified:
- 98 automated tests: 4 validation, 9 database, 85 API. They include 8 simultaneous spins by one customer (one gift), 40 customers for 9 gifts (9 win), one number at two dealers at once, and no stock.
- In a browser at phone size, with test data: wrong number, code, reload while waiting for the code, missing answers, spin, result, reload, Finish, second dealer refused, dealer without stock, wrong address. The wheel stopped on the gift the API chose, and the win appeared in gift collection.
- QR codes read back correctly with a separate reader. The poster fits one A4 page.

Not done or not verified:
- Real SMS, real phones, Safari, and scanning a printed poster.
- Paused, ended and upcoming pages, resending a code, weighted chances, and the reduced-motion version were not viewed in a browser. The API side of pausing, resending and weights is tested.
- Approved consent and privacy wording (Q9).
- Load on GoDaddy: Phase 8 and 9.

## Phase 6

Done:
- Sending through the database queue: waiting, sending, sent, will try again, failed. Growing waits and a limit on tries.
- No double leads: Salesforce creates or updates by our reference in an external ID field.
- Set-up mistakes and outages stop the run instead of failing every lead. One refused lead does not hold up the others.
- Admin screen: totals, leads with Lead ID, error and tries, retry, send now, field mapping, connection check. Sending can only be switched on when the check passes.
- `npm run jobs` for cron, and [set-up steps](DEPLOYMENT/SALESFORCE.md).

Verified:
- 113 automated tests: 4 validation, 9 database, 100 API. They include outages, a lost reply, an expired sign-in, a run cut off half-way, a spin during sending, and 5 runs at once.
- In a browser against the stand-in: check, switch on, send, a refused lead, retry; a Central Coordinator on a phone layout. The command was run too.

Not done or not verified:
- Anything against the real Salesforce: sign-in, permissions, validation rules, duplicate rules, automations.
- Sending on GoDaddy. Since Phase 9 the API does this by itself.

## Phase 7

Done:
- Home page per role. Coordinators: campaigns, customers, spins, gifts won, waiting and given, stock, Salesforce (Central), customers per day, with campaign and dealer filters. Branding Admins: campaigns, dealers, gifts, and what each campaign still needs. Super Admins: all of it, plus users and the state of the connections.
- Reports: campaigns and dealers, customers and gifts, gift stock, Salesforce, user activity, audit log. Search, dates, campaign and dealer filters, pages, download for Excel.
- An index on the registration date.

Verified:
- 124 automated tests: 4 validation, 9 database, 111 API. The new ones compare the totals with figures worked out by hand, and cover dealer isolation on screen and in downloads, each role, days in India time, a download of several batches, the limit, and names that look like formulas.
- In a browser with test data: the home page of all four roles, filters, chart, reports on a wide screen and a phone, the content of a downloaded file. The numbers on the home page matched the reports.

Not done or not verified:
- Opening a download in Excel itself.
- Speed with a full campaign's data, and on GoDaddy: Phase 8 and 9.

## Phase 8

Done:
- Security review of sign-in, access, customer, stock, upload and user code. No way in was found.
- New tests: every route as every role; one number in two campaigns; leads waiting through a restart; the reply when the database is too busy; the full journey in a real browser; a load test.
- Content security policy and HTTPS-only header on the website.
- A clear "very busy" message instead of a general error when the database cannot keep up.
- [Testing guide](TESTING/README.md) with the measured speeds.

Verified:
- 134 automated tests: 4 validation, 9 database, 116 API, 5 browser. Web build clean, no known vulnerabilities in the packages.
- Admin sign-in under the new policy, with the Firebase emulator.

Not done or not verified:
- Anything on GoDaddy, real phones, Safari, real Firebase, SMS and Salesforce.
- Backup and restore: Phase 9.

## Full audit, 2026-12-26

Asked for by the user after Phase 9 went live. Reports: [final report](TESTING/reports/FINAL_QA_REPORT.md) and the others beside it.

- A Playwright suite in Chromium, Firefox and WebKit, on seven screen sizes.
- 13 bugs fixed in version 0.15.0, each with a test. One small weakness stays, by the user's decision (BUG-011, D31).
- Not tested: the live site, real SMS, WhatsApp, Google, Firebase and Salesforce, and real phones.

## Phase 9

**Live, not complete.** Version 0.12.0 runs at `https://bigday.arssteels.net` since 2026-12-26 and passes the smoke test. Admin sign-in with Google and with a real SMS code works there. A test campaign worked too. A WhatsApp code is not confirmed.

The first plan was cPanel (commit `a9a58f2`). On 2026-12-26 the hosting turned out to be GoDaddy's Node.js Hosting, so this was changed.

Done:
- `npm run release` and `npm run release:github`: one finished app on the branch `live`, following GoDaddy's published rules.
- The API makes its tables and the first Super Admin when it starts, and sends leads every 5 minutes.
- Pictures are kept in the database.
- `npm run smoke`: checks a live site from outside.
- A log message when the host hides visitors' addresses, which would make everyone share one limit.
- One app at one address since version 0.10.0. Since 0.10.3 the website runs inside the API's process, because the host allows one port.
- Guides: [GoDaddy](DEPLOYMENT/GODADDY.md), [backup](DEPLOYMENT/BACKUP.md), [handover](DEPLOYMENT/HANDOVER.md).

Verified:
- 174 automated tests with MySQL 8.0.
- A rehearsal of version 0.9.0 in Linux containers: install, build and `npm start`, Node.js 22, 1 processor, 512 MB, a read-only disk, an ordinary user and a separate MySQL 8.0 server. Two API copies started together on an empty database: one set it up, the other waited. 226 MB for the API and 64 MB for the website.
- A rehearsal of version 0.10.0 (one app) from the branch `live`, the same way and behind https: smoke test passed, 277 MB, a clean restart, and the app ends when its website part is killed, so that the host can start it again.

Not done or not verified:
- On GoDaddy itself: signing in, pictures after a new version, limits, proxies, speed. The app, its database, address and certificate work.
- Speed with pictures in the database under load.
- Backups (Q13).
- MariaDB since the pictures moved.
- Real SMS, WhatsApp, Google sign-in and Salesforce.

Version 0.11.0 added SmartPing, CEOITBox and Google sign-in, tested against stand-ins only. Version 0.12.0 added the SMS relay for cPanel, tested with PHP 7.4 and 8.3 against a stand-in; the first real code arrived on 2026-12-26. Version 0.13.0 shows staff full mobile numbers (D29). Version 0.14.0 has the new design (D30), checked with screenshots of every screen on phone and desktop; not yet seen on the live site. Version 0.15.0 has the fixes of the audit. Version 0.16.0 lets Super Admins delete for good (D32) and change the settings in the admin site (D33); tested locally, not on the live site. Version 0.17.0 has the design from the user's pictures (D34), checked with screenshots from 320 to 1366 pixels wide, with Tamil text, 12 gifts and unusual brand colours; not yet seen on the live site or on a real phone. Version 0.18.0 has the customer pages and posters in five languages (D35), checked with screenshots of every step in each language on phone and desktop; no speaker of the languages has read the texts.
Version 0.19.0 has the WhatsApp message to customers who received a gift (D36), tested against a stand-in; no real message has been sent, because the template is not approved yet.

Version 0.20.0 has the improvements of the [user experience audit](../BIG_DAY_PRODUCT_AUDIT.md): 12 defects fixed, no migration. Not yet pulled on GoDaddy.

Gift stock ([plan](GIFT_STOCK_PLAN.md)) is in version 0.21.0, tested locally only. Not yet pulled on GoDaddy.

Version 0.23.0 has inactive gifts that never win, a limit per day, pausing by Central Coordinators, answers in the report and the deletion of old codes (D46 to D50), tested locally only. Not yet pulled on GoDaddy.

Version 0.24.0 has the import of dealers and users from a file and the copying of a campaign to other dealers (P57, P58), tested locally only. Not yet pulled on GoDaddy.

Version 0.25.0 adds one page to give gifts to many campaigns and to schedule or start them (P59), without a migration, tested locally only. Not yet pulled on GoDaddy.
