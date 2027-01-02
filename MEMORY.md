# Memory

What the project is, where it stands, and what is still open.
Decisions go in [DECISIONS.md](DECISIONS.md). Stack, environment and API go in [TECHNICAL.md](TECHNICAL.md).

Last updated: 2027-01-02

## Project

- ARS Big Day: dealer campaigns, gift inventory and Spin & Win for ARS Green Steel.
- Full requirements: [MASTER_SPEC.md](documentation/BRD/MASTER_SPEC.md). Read the relevant section before each phase.
- `ARS_Big_Day_Spin_Wheel_v3.html` is the earlier single-file version. Keep it: Phase 5 reuses its wheel and gift pictures.

## Current state

- Phase 1 (Foundation) is complete locally.
- Phase 2 (Authentication) is complete, apart from two optional ways for admins: customer codes by SMS (SmartPing); admin sign-in by SMS, WhatsApp (CEOITBox), Google or a Firebase phone code (D25 to D27). Google sign-in and a real code by SMS work on the live site. Not confirmed: WhatsApp (Q15) and Firebase phone codes (Q2).
- Phase 3 (Master data) is complete locally: dealers, gifts, pictures, campaigns, wheel set-up and branding.
- Phase 4 (Inventory) is complete locally: stock, history, transfers, reservation and gift collection.
- Phase 5 (Customer application) is complete: campaign page, code, registration, spin, result and QR posters. The user ran a test campaign on the live site on 2026-12-26 and it worked.
- Phase 6 (Salesforce) is built and tested locally against a stand-in. Nothing has been sent to the real Salesforce. To complete it: Q6.
- Phase 7 (Dashboards and reports) is complete locally: a home page per role, six reports with Excel downloads, and the audit log.
- Phase 8 (Testing and hardening) is complete locally: automated tests, a browser test and a load test. See the [testing guide](documentation/TESTING/README.md). Speed on GoDaddy is not measured.
- Full audit on 2026-12-26 with Playwright: 13 bugs fixed, 1 small weakness accepted (D31). See the [final report](documentation/TESTING/reports/FINAL_QA_REPORT.md).
- Phase 9 (Production deployment): version 0.22.0 is live (checked 2027-01-02) at `https://bigday.arssteels.net` (the site itself since 2026-12-26), on GoDaddy Node.js Hosting (D20), pulled from the branch `live` (D23, D24). The smoke test passes. The Super Admin can sign in. A test campaign worked. Not confirmed there yet: `TRUST_PROXY_HOPS`. Before the first real campaign: Q7, Q9, Q13. Super Admins can delete the test data (Q14). Steps: [guide](documentation/DEPLOYMENT/GODADDY.md), section 3. There is no staging (D22).
- Since 0.16.0 Super Admins can delete everything except the audit log (D32) and change the settings in the admin site (D33). Tested locally only.
- Since 0.17.0 the site has the design of D34. Existing gifts keep their old picture until someone chooses a new one.
- Since 0.18.0 the customer pages and posters work in five languages (D35). The translations are Claude's; nobody who speaks the languages has checked them (Q16).
- Version 0.19.0 adds the WhatsApp message to customers who received a gift (D36). Tested against a stand-in only; off until its template is approved (Q17). Live as part of 0.21.0.
- Version 0.20.0 has the improvements of the user experience audit, without a migration. It contains 0.19.0. Live as part of 0.21.0.
- Audit of missing features on 2026-12-30, from the code only: 9 gaps to close before a real campaign, 18 useful ones, 8 bugs. See the [report](documentation/TESTING/reports/FEATURE_COMPLETENESS.md), which also lists questions for the user (Q18).
- Central gift stock (D37 to D41): all 5 steps are in version 0.21.0, tested locally: purchases, in-house stock, gifts to campaigns, gifts without a spin (also from a file), returns, closing, overview, alerts and 10 reports. It has 3 migrations that only add. Live since 2026-12-31. In-house stock starts empty there: Branding has to enter the opening stock before gifts can be given to a campaign.
- The WhatsApp message uses the user's text (D43) since 0.21.0. Versions 0.19.0 and 0.20.0 send other values: do not switch the message on with them.
- Version 0.22.0: the main page asks for a campaign code and opens that campaign (D45), and a campaign without a code gets one. No migration. Live.
- Version 0.23.0, on GitHub, not yet published on GoDaddy: inactive gifts that never win (D46), pausing by Central Coordinators (D47), answers to extra questions in the report "Customers and gifts" (D48), deleting old codes (D49) and a limit per day for gifts (D50). One migration, which adds an optional column. On the first start after the release, codes and sessions older than 7 days are deleted for good.
- The first real campaigns will have more than 100 dealers (the user, 2027-01-02). Importing dealers and users from a file (P57) and copying a campaign to other dealers (P58) are in version 0.24.0, without a migration: on GitHub, not yet published on GoDaddy. Tested locally only. Giving stock to many campaigns and scheduling or starting them together (P59) is in version 0.25.0, also without a migration, on GitHub and not yet published.
- Details and what is unverified: [PROGRESS.md](documentation/PROGRESS.md).
- The folder is a Git repository, branch `main`. It is on GitHub in a public repository (D18), so never commit anything private.

## Open questions

| ID | Question | Needed for |
|---|---|---|
| Q1 | On Node.js Hosting: memory and processor limits, database size, and how many proxies are in front (the log says 1, so `TRUST_PROXY_HOPS=1`; not confirmed as set). Which region and outgoing IP address does the server have | Confirming the design |
| Q2 | Firebase (D19): Google is on and free. Phone codes still need the Blaze plan (`BILLING_NOT_ENABLED`) and India allowed for SMS; does the user want that, now that SMS and WhatsApp exist? Anyone can make a user in that shared project, so: do the CMS, Power BI website and Approval System let in only people on their own user lists? | Firebase phone codes; safety of the other systems |
| Q3 | SMS works on the live site through the relay on cPanel (D28): a real admin code arrived on 2026-12-26. SmartPing does not answer the hosting server itself. Will SmartPing allow it, so that the relay can go? Not confirmed: that the password shared in chat was changed. The DLT entity ID is not sent, because SmartPing's JSON document does not list it. | Removing the relay; safety of the SmartPing account |
| Q15 | WhatsApp codes are switched on on the live site; a real one is not confirmed. Is `wa_login_otp_v1` fine for Big Day too (P33)? Its daily limit is shared with the other systems. | Admin codes on WhatsApp |
| Q4 | Confirm or change defaults P1 to P12, P14 to P26, P28 to P30, P38 to P50, P52 to P59 (the design, languages, WhatsApp message, saving and lists, gift stock) in `DECISIONS.md` | P2, P4, P7, P8, P11, P12 and P14 to P22 affect Phases 2 to 5 |
| Q5 | Keep the v3 form's influencer, influencer type, site address and immediate requirement fields? The spec does not list them. They can be added to a campaign as extra questions, without new code. | Phase 5 content |
| Q6 | In Salesforce: a new unique external ID text field on Lead, and a connected app (steps in [SALESFORCE.md](documentation/DEPLOYMENT/SALESFORCE.md)). Lead field names were read on 2026-12-25. | Phase 6, live leads |
| Q10 | Confirm the lead mapping (P24), and whether to also fill `Scheme_Event_Name__c`, `Lead_Type__c`, `Dealer_Code__c` or `Preferred_Dealers__c` | Phase 6, live leads |
| Q11 | Does Salesforce block or allow a lead whose mobile number already exists? A blocked lead shows as failed here. | Phase 6, live leads |
| Q8 | Is P18 right for QR codes, and who prints them? | Printing |
| Q9 | Approved wording for the consent line and "How your details are used". The current text is Claude's draft. It now says that dealer staff can see the mobile number (D29); before, it wrongly said only the last four digits, although downloads showed all. A Super Admin can change both texts under Settings. Since D48 the standard text says that dealer staff see all answers, in all five languages (Claude's drafts); a text saved under Settings has to be changed by hand. Neither text mentions WhatsApp messages yet, which D36 needs. | Going live |
| Q16 | Who checks the Tamil, Malayalam, Kannada and Telugu texts? They are Claude's drafts, in `apps/web/lib/words/`. Most important: the consent line and "How your details are used", which a Super Admin can change under Settings. | Going live in those languages |
| Q13 | Does GoDaddy back up the managed MySQL database, and how is it restored? If not, the app needs a backup of its own ([details](documentation/DEPLOYMENT/BACKUP.md)). | Going live |
| Q14 | Test data on the live site can now be deleted by a Super Admin (D32), so a new database is not needed for that. Has it been deleted? The audit log keeps its lines. | Going live |
| Q17 | For the WhatsApp message (D36): the approval of `bigday_gift_received_v1` (waiting on 2026-12-31), whether its button leads to `/website`, and which address is the ARS website? `www.arssteels.net` answers, but with a "Coming Soon" page. | Switching the message on |
| Q18 | M1, M4 to M7 and M9 are built, and B2 is settled (D46). The import of dealers and users (M3) is built with defaults (P57): is CSV enough or must Excel files work, and is it right that existing records change only when that is ticked? | Setting up more than 100 dealers |
| Q7 | Campaign dates, dealers, gifts, quantities, terms | Phase 5 content |

## Log

- 2026-12-25: Read the v3 page. Created the project records.
- 2026-12-25: Received the master spec. Wrote the plan and completed Phase 1 locally.
- 2026-12-25: Built Phase 2 without the SMS gateway.
- 2026-12-25: Completed Phase 3 locally.
- 2026-12-25: The user changed who manages what (D13 to D16). Completed Phase 4 locally.
- 2026-12-25: Completed Phase 5 locally.
- 2026-12-25: With the user's agreement, read the Lead field definitions in Salesforce (no records). Built Phase 6.
- 2026-12-25: Completed Phase 7 locally. Corrected the Salesforce stand-in in the tests: it ended earlier sign-ins, which made one test fail now and then.
- 2026-12-25: The user chose full mobile numbers in downloads (D17).
- 2026-12-25: Completed Phase 8 locally. Added a content security policy to the website and a "very busy" reply when the database cannot keep up.
- 2026-12-25: The user asked to put the project on GitHub. Checked the files for secrets and committed them locally.
- 2026-12-25: Prepared Phase 9. Tested on MariaDB 10.6 as well as MySQL 8.0. Backup and restore tested in a container.
- 2026-12-25: The user chose to push to the public GitHub repository (D18).
- 2026-12-25: The user confirmed that cPanel has "Setup Node.js App", with Node.js 22 or 24.
- 2026-12-25: The user said GoDaddy's database is MySQL. Tested backup and restore with MySQL 8.0's own programs.
- 2026-12-25: The user confirmed that GoDaddy's MySQL is 8.0.16 or later.
- 2026-12-25: The user said cPanel has no Terminal or SSH. Changed the guides to use cron, and corrected them: the log folder must exist first.
- 2026-12-25: The user confirmed that cPanel has Cron Jobs.
- 2026-12-26: The user chose the CMS Firebase project for admin sign-in (D19). Its settings are still needed.
- 2026-12-26: Received the Firebase web settings and built the staging packages. Prepared the staging server settings with new keys in `.env.staging.server` (not in Git). Nothing uploaded.
- 2026-12-26: Checked the new addresses from outside. The staging website exists without a trusted certificate; the staging API address does not exist yet. Both websites sit inside `public_html` and pick up a wrong redirect.
- 2026-12-26: Both staging addresses now exist with valid certificates. Their folders are still inside `public_html`, so the wrong redirect remains, and `.env.staging.server` is not filled in.
- 2026-12-26: The staging folders were moved out of `public_html` and the wrong redirect is gone. `bigday` (production) still has it. Next: fill in `.env.staging.server`, Force HTTPS, upload.
- 2026-12-26: An upload failed with `Missing script: "start"`. It went to GoDaddy's Node.js Hosting, not cPanel. The user chose that hosting (D20) and version control with GitHub (D21). Moved pictures into the database, made the API set itself up and send leads without cron, and made new zips, version 0.9.0.
- 2026-12-26: The user decided against staging (D22). Moved the settings to `.env.production` and `.env.production.server`, with the same keys, and made version 0.9.1 for the live addresses.
- 2026-12-26: The user will deploy from GitHub (D23). Added the branches `live-api` and `live-web` with the finished apps, version 0.9.2.
- 2026-12-26: The GoDaddy log still said `Missing script: "start"`: it was running `main` or an old upload. The user asked for one app (D24). Joined the website and API, version 0.10.0, on the branch `live`; `main` now says which branch to choose.
- 2026-12-26: GoDaddy pulls the branch `live` and starts it, but the app could not connect to the MySQL database; the pool hid the reason. Version 0.10.1 names the reason, keeps trying, uses encryption if the server asks for it and, as the user asked, creates the database if it is missing.
- 2026-12-26: Updating on GoDaddy failed with `EEXIST` in `unpack.cjs`: the host puts a new version on top of the old one. Version 0.10.2 unpacks over any earlier version and checks every file. A push did not deploy by itself; the user pulls it on the hosting page.
- 2026-12-26: Version 0.10.2 reached GoDaddy's MySQL (8.4.8, encrypted) and made the tables, but could not start: the host allows only one port. Version 0.10.3 runs the website inside the API's process.
- 2026-12-26: Publishing 0.10.3 failed with `The package is not complete`: GoDaddy publishes a copy of the preview's folder without `node_modules` and `.next`. Version 0.10.4 carries the whole app in one file, `app.bundle`.
- 2026-12-26: The user published 0.10.4. From outside: the address points to the new host, the certificate is valid, http leads to https, the database answers, and the whole smoke test passes.
- 2026-12-26: Admin sign-in on the live site fails because Phone sign-in is off in Firebase. The page now names Firebase's reason (not released yet).
- 2026-12-26: The user turned on Phone sign-in in Firebase. Codes are still refused: the project is on the free Spark plan, and Firebase sends SMS only on Blaze.
- 2026-12-26: The user asked for SmartPing for customers and admins, and Firebase, Google and WhatsApp as further ways for admins (D25 to D27). Built them, version 0.11.0. The CEOITBox request was taken from the Power BI website and Approval System; the CMS code is not on this computer.
- 2026-12-26: Version 0.11.0 is live and passes the smoke test. The user signed in as Super Admin with Google. SMS and WhatsApp are switched on there.
- 2026-12-26: Codes by SMS fail on the live site because SmartPing does not answer that server (Q3). Nothing to change in the app.
- 2026-12-26: The user said GoDaddy has no region setting. Found that the cPanel server is in Singapore, where SmartPing answers; suggested a relay there.
- 2026-12-26: The user chose the relay (D28) and pointed to SmartPing's document again; the request follows its JSON method. Built and tested the relay, version 0.12.0. Corrected the meaning of codes 6001 and 7001 in the guide.
- 2026-12-26: The user uploaded the relay to cPanel. SmartPing answers that server.
- 2026-12-26: The first real SMS code arrived, through the relay. Version 0.12.0 is live and passes the smoke test.
- 2026-12-26: The user ran a test campaign on the live site; it worked.
- 2026-12-26: The user first asked to remove the hashing of mobile numbers, then chose to show full numbers on screen and keep the stored numbers protected (D29). Version 0.13.0. Corrected the privacy text.
- 2026-12-26: The user asked for a complete, professional redesign (D30). Redesigned the customer pages, admin site, sign-in and QR posters, version 0.14.0. Checked on phone and desktop, with a pale brand colour and Tamil text.
- 2026-12-26: The user asked for a complete audit with Playwright. Built the suite, found 14 problems and fixed 13, among them admin sign-ins that failed when several came at once, and a space in a stock count that set the stock to 0. Version 0.15.0. The live site was not tested.
- 2026-12-26: Version 0.15.0 is on GitHub, not yet pulled on GoDaddy. The user chose to leave BUG-011 as it is (D31).
- 2026-12-26: The user wants Super Admins to delete all data (D32) and to do all configuration in the admin site (D33). Built both, version 0.16.0, with a migration that adds two columns and makes one optional. Found while testing: a customer busy at the moment of a deletion got an error; fixed.
- 2026-12-26: The user asked for the design again, with self-made icons, pictures and browser icons, and supplied pictures of the five customer screens (D34). Rebuilt customer pages, sign-in, admin site and posters, version 0.17.0. Found and fixed on the way: a wrong code was reported twice on the page.
- 2026-12-27: The user asked for five languages (D35). Built them, version 0.18.0, with a migration that adds one optional column to three tables. Found on the way: the Tamil font file was the bold one, so all Tamil text was too heavy; it now serves headings only. Browser tests sometimes hang on this computer: all local connections stop for about 10 seconds after a browser starts, also those of an unrelated program.
- 2026-12-27: The user published 0.18.0. The live files are those of the release, the smoke test passes, and the "page not found" screen shows in Tamil, Malayalam, Kannada and Telugu. A real campaign page in these languages has not been checked there.
- 2026-12-30: The user asked for a WhatsApp confirmation with thanks when a gift is received, with buttons for the group or community and the website (D36). Built it, version 0.19.0, with a migration that adds one table. All 203 tests and 125 browser runs pass, the 8 in Firefox in a container.
- 2026-12-30: The user asked for two audits: missing features, and the whole experience with safe improvements. The first is done, as a report only.
- 2026-12-30: The user asked for an audit of the whole user experience, with the safe improvements built. See [BIG_DAY_PRODUCT_AUDIT.md](BIG_DAY_PRODUCT_AUDIT.md). Fixed 12 defects, among them: "Start now" was refused on scheduled campaigns, two people could overwrite each other's campaign, and long texts in five languages could not be saved. Lists keep their filters, unsaved work is not lost without a question, and a campaign shows what it still needs. No migration, no version number yet, not published. Questions for the owner are in section 11 of that document.
- 2026-12-30: The user asked for central gift stock with a ledger. Saved the specification, wrote the [plan](documentation/GIFT_STOCK_PLAN.md) and asked four questions (D37 to D41). Nothing built yet.
- 2026-12-30: Built step 1 of central gift stock, with a migration that adds eight tables. Found while testing: many people changing one gift at the same moment sometimes got an error, though the stock stayed right; fixed by locking in another order.
- 2026-12-31: The user agreed to merge the improvements of that audit into `main`. Not published: no version number yet.
- 2026-12-31: The user decided that a person may play at several dealers (D42), which answers Q19.
- 2026-12-31: Built step 2 of central gift stock, with a migration that adds three tables and two optional columns. Coordinators can no longer add stock; a count cannot create stock where nothing was ever given. While testing `main` after the merge, one WhatsApp queue test failed once after a 50-second wait for a database lock and passed four times after that. The cause of the wait was not found; the queue now repeats a status change after such a conflict. All 240 tests and 156 browser runs pass, and the load test gave 96 of 96 gifts with no stock error.
- 2026-12-31: The user asked to release the audit improvements: version 0.20.0.
- 2026-12-31: The user asked to build everything in one go. Built steps 3 to 5 of gift stock and four small gaps of the feature audit. Found while testing: nobody could take gifts back once a campaign had ended; fixed.
- 2026-12-31: The user supplied the text of the WhatsApp message (D43). The app now sends four values instead of three. The user submitted the template and wants no group button (D44); the group link is now optional.
- 2026-12-31: The user asked to release it when the tests pass. All 261 automated tests, the 170 Playwright runs (two failed at first, were corrected and passed when repeated), the browser test and the load test pass: version 0.21.0.
- 2026-12-31: Right after 0.21.0 was pushed to GitHub (about 11:34), the live site answered mostly with an empty 404 that comes from the hosting, not from the app. Now and then an older version answered. Later that day GoDaddy's own page failed too: "Pull from GitHub failed" twice, and "Logs failed to load" for preview and published app, while the branch `live` could be cloned by anyone. This points to the hosting; not confirmed. The user was advised to contact GoDaddy and not to delete the app or database.
- 2026-12-31: The live site is back and runs 0.21.0; what GoDaddy's fault was is not known. The user reported the QR code and link as wrong. Both were right, but the printed link broke in the middle of the dealer code. The user then asked for a main page where customers type a campaign code (D45). Built it, without a migration.
- 2026-12-31: The user asked to release it: version 0.22.0. All 177 Playwright runs, the browser test and the load test pass, and 263 of 264 automated tests. One stock test failed while the computer was overloaded, in its own preparation (no free database connection for 5 seconds), and passed three times alone.
- 2027-01-02: The user published 0.22.0. The smoke test passes, and on the live site the main page refuses a wrong code and opens the test campaign with its own.
- 2027-01-02: The user asked what is still missing, then answered the questions (D46 to D51) and had four functions and the limit per day built. Found while testing: spins that waited for each other because of the new limit; fixed by reading with ReadCommitted.
- 2027-01-02: The user asked to release it when the tests pass: version 0.23.0, with one migration that only adds. All 185 Playwright runs, the browser test and the load test pass. Of 230 API tests one failed, in its own preparation on an overloaded computer, as on 2026-12-31; it now prepares in small steps, and its file passes. Updating from 0.22.0, publishing and going back were rehearsed in containers.
- 2027-01-02: The user asked to start on the import and the copying of campaigns. Built both with defaults for the unanswered questions (P57, P58). Found on the way: the Branding page offered only the 100 newest campaigns; it now offers all. All 233 API tests pass, after four failed in a first run on an overloaded computer: the test files now run four at a time, and one sign-in test no longer depends on the clock. Of 198 Playwright runs one failed, because the test waited too briefly in Safari; corrected, and it passes. The browser test and the load test pass.
- 2027-01-02: The user asked to release it: version 0.24.0, without a migration of its own. Updating from 0.22.0 and from 0.23.0, publishing and going back were rehearsed in containers.
- 2027-01-02: The user asked for one screen to stock and start many campaigns. Built it (P59), without a migration and without a version number. All 234 API tests, the browser test and the load test pass. Of 205 Playwright runs 4 failed, all in Safari's tablet size, while another project's tests used nearly all memory of this computer; run one at a time, all 4 passed (the customer test at the second attempt). In a browser slowed down on purpose, the customer test fails at the same step only because the page is still loading.
- 2027-01-02: The user asked to release it: version 0.25.0, without a migration of its own. Updating from 0.22.0, 0.23.0 and 0.24.0, publishing and going back were rehearsed in containers.
