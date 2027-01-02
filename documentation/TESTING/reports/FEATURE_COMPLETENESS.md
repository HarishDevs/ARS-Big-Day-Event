# What is missing for real use, 2026-12-30

Read from the code of version 0.19.0 (commit `b1d7a8b`). Nothing was run: no build, test, server or database, and the live site was not opened. "Works" here means that the code does it. Speeds were not measured.

The WhatsApp thank-you message (D36) was being built during this audit. It is listed, but not judged.

Paths are shortened: `api/` is `apps/api/src/`, `admin/` is `apps/web/app/admin/(signed-in)/`, `play-page/` is `apps/web/app/c/[campaign]/[dealer]/`, `web/` is `apps/web/`, `validation` is `packages/validation/src/index.ts`, `shared` is `packages/shared-types/src/index.ts`.

## Summary

**The customer's side is complete. The staff's side works for a few dealers, but is slow to set up for many, and hides some problems that staff must see on the day.**

- One campaign can be set up, run, paused, ended, collected and reported on. Stock and spins are protected against double counting.
- There is no import of any kind and no action on several records at once. First stock is typed in one window per gift per dealer: 50 dealers with 8 gifts are 400 windows.
- Staff cannot see that codes by SMS are failing, cannot find a customer by mobile number unless they have won, and cannot see the answers to a campaign's own questions.
- A campaign can start without any stock.
- Scheduling works: campaigns start and end by themselves. But the button "Start now" on a scheduled campaign can never work (B1).
- **500 or 5,000 users cannot be imported today**, only added one by one. It can be built reliably without a queue service; see U-import below.
- Much of the list describes a tool for messages to employees. Big Day has no departments, no passwords and no audience to choose: customers come by QR code. Those points are marked "Not needed", with what is useful here instead.

| Count | |
|---|---|
| Gaps: must before a real campaign | 9, of which 2 only if there are many dealers and 2 are mostly decisions |
| Gaps: useful | 18 |
| Not needed or does not fit | 14 |
| Bugs | 8: 3 that matter, 3 smaller, 2 minor |
| Matrix, 17 modules × 14 points | 119 available, 20 incomplete, 13 missing, 86 not applicable |

## Matrix

"Not applicable" means it is left out on purpose or has no meaning there. Mobile support is judged from the styles, not tried on a phone; an earlier [audit](FINAL_QA_REPORT.md) tried it in browsers.

| Module | Create | Edit | View | Delete/Archive | Bulk Import | Bulk Export | Search | Advanced Filters | Notifications | Scheduling | Reports | Audit History | Permissions | Mobile Support |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Users | Available | Available | Available | Available | Missing | Incomplete | Available | Incomplete | Missing | Not applicable | Available | Available | Available | Available |
| Dealers | Available | Available | Available | Available | Missing | Missing | Available | Available | Not applicable | Not applicable | Available | Available | Available | Available |
| Gifts | Available | Available | Available | Available | Missing | Missing | Available | Available | Not applicable | Not applicable | Available | Available | Available | Available |
| Campaigns | Available | Incomplete | Available | Available | Not applicable | Available | Available | Incomplete | Missing | Incomplete | Available | Available | Available | Available |
| Wheel set-up | Available | Available | Available | Available | Not applicable | Not applicable | Available | Not applicable | Not applicable | Not applicable | Not applicable | Incomplete | Available | Available |
| Stock | Available | Available | Available | Not applicable | Missing | Incomplete | Available | Incomplete | Missing | Not applicable | Incomplete | Available | Available | Available |
| Gift collection | Not applicable | Not applicable | Available | Available | Not applicable | Available | Available | Incomplete | Incomplete | Available | Incomplete | Available | Available | Available |
| Customers | Available | Missing | Incomplete | Available | Not applicable | Incomplete | Incomplete | Available | Not applicable | Not applicable | Available | Available | Available | Available |
| Branding | Not applicable | Available | Available | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Available | Available | Available |
| QR posters | Available | Not applicable | Available | Not applicable | Not applicable | Incomplete | Missing | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Available | Available |
| Salesforce | Not applicable | Available | Available | Not applicable | Not applicable | Available | Incomplete | Available | Missing | Available | Available | Available | Available | Available |
| Reports | Not applicable | Not applicable | Available | Not applicable | Not applicable | Available | Available | Available | Not applicable | Missing | Not applicable | Available | Available | Available |
| Audit log | Not applicable | Not applicable | Incomplete | Not applicable | Not applicable | Available | Incomplete | Available | Not applicable | Not applicable | Available | Not applicable | Available | Available |
| Settings | Not applicable | Available | Available | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Available | Available | Available |
| Home page | Not applicable | Not applicable | Available | Not applicable | Not applicable | Not applicable | Not applicable | Available | Incomplete | Not applicable | Available | Not applicable | Available | Available |
| Admin sign-in | Not applicable | Not applicable | Available | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Available | Not applicable | Available | Available | Available | Available |
| Customer page | Available | Not applicable | Available | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable | Available | Available | Available | Not applicable | Not applicable | Available |

Why some cells are not "Available":

- **Users, export:** the report "User activity" has name, status and roles, but no number, email or dealers (`api/reports/reports.service.ts:99`). **Filters:** no dealer (`admin/users/page.tsx:24-26`).
- **Campaigns, edit:** B3 and B4. **Filters:** search and status only (`admin/campaigns/page.tsx:17-18`). **Scheduling:** B1.
- **Wheel, audit:** B8.
- **Stock, export and report:** stock now can be downloaded, its history cannot (`admin/stock/history/page.tsx:23-26`).
- **Gift collection, report:** dates filter on registration only, so "given yesterday" cannot be asked (`api/reports/reports.service.ts:133`).
- **Customers, view and export:** extra answers are missing (M5). **Edit:** U10. **Search:** M4.
- **Gift collection, delete:** cancelling with a reason, for Central Coordinators.
- **QR posters:** all pages can be printed at once, but codes are downloaded one by one (`admin/campaigns/[id]/qr/page.tsx:28,46`).
- **Audit log:** shows raw record IDs, and needs one to find a record (`api/reports/reports.service.ts:178,180`).

## Must before a real campaign

Size: S is a small change in a few files. M is a new screen or route with tests. L is several of those.

### M1. Know whether all customers share one limit (S)

- **Missing:** `TRUST_PROXY_HOPS` is 0 unless it is set on the hosting page (`api/common/config.ts:106`), and nobody has confirmed it there (Q1). If it is wrong, all visitors count as one connection, and only 300 requests for a code an hour are accepted from all dealers together (`api/common/config.ts:70`, `api/customer-auth/customer-auth.service.ts:32`). Only one line in the server's log says so (`api/common/web.ts:17-28`).
- **Hurts:** every dealer at once, at the busiest hour. Customers read "Too many attempts".
- **Solution:** confirm the setting now. Then show the same warning on the home page under Connections.
- **Needs:** access to the hosting page. No schema change.

### M2. Enter stock for many gifts at once (M)

- **Missing:** stock is added one gift at one dealer at a time (`admin/stock/page.tsx:58-59`, `api/inventory/inventory.controller.ts:24`, `validation:171`).
- **Hurts:** coordinators, in the days before the start. Many windows also mean many typing mistakes.
- **Solution:** a sheet for one campaign: a row per dealer, a column per gift, one Save. Later the same route takes a CSV file (U-import). Each cell gets its own request ID, so a repeated save counts once, as now (`api/inventory/inventory.service.ts:140-151`). Send at most about 50 cells per request, because changes wait for each other per campaign (`:154`).
- **Needs:** nothing. No schema change.

### M3. Import dealers and users (M, after U-import)

Built on 2027-01-02, without the table for the history: the audit log shows each record (P57). Copying a campaign to other dealers is built too (P58), and so is giving gifts to many campaigns and starting them together (P59).

- **Must only if there are more than about 20 dealers.** How many there will be is not recorded (Q7).
- **Missing:** both have only a route for one record (`api/dealers/dealers.controller.ts:39`, `api/users/users.controller.ts:23`). Choosing dealers for a campaign also goes one tick at a time, 20 shown, with no "all" (`web/components/dealer-picker.tsx:14,29,33`).
- **Hurts:** Branding Admins and Super Admins at set-up.
- **Solution:** see U-import. Add "Choose all that match" to the dealer list.
- **Schema:** one new table for the history of imports.

### M4. Find any customer by mobile number (S)

- **Missing:** the customer and Salesforce lists search name and reference only (`api/reports/reports.service.ts:133`, `api/salesforce/salesforce.service.ts:51`). Gift collection takes a number, but lists only people who won (`api/collections/collections.service.ts:36-41`).
- **Hurts:** staff at the dealer, when someone says "it tells me I have already registered". That message appears for a number that registered elsewhere (`api/customer-auth/customer-auth.service.ts:38`), and staff cannot see where.
- **Solution:** use the same lookup by hash as Gift collection. A coordinator still sees only their own dealers (D9); decide whether they may be told that the entry is at another dealer (question 5).
- **Needs:** nothing. No schema change.

### M5. Show the answers to the campaign's own questions (S to M)

- **Missing:** answers are saved (`api/play/play.service.ts:112,124`), but the only code that reads them is the Salesforce part (`api/salesforce/lead.ts:14`, `api/salesforce/sync.service.ts:93`). The customer report has only customer type and city (`api/reports/reports.service.ts:96,139`). Salesforce is not connected (Q6).
- **Hurts:** sales. Customers fill in "immediate requirement", and nobody can read it.
- **Solution:** one column "Other answers" on screen, and one column per question in the download when one campaign is chosen. The labels are in the campaign.
- **Needs:** the privacy text says staff see "some of your answers" (`shared:272`). Change it if they see all (Q9). No schema change.

### M6. See that codes by SMS are failing (S)

- **Missing:** each SMS is recorded as sent or failed (`api/customer-auth/customer-auth.service.ts:55,60,64`), but no screen reads it. The home page shows only whether a gateway is chosen (`api/reports/dashboard.service.ts:103`). The relay (D28) is one more part that can fail.
- **Hurts:** all dealers. Nobody can take part, and the office hears it by phone.
- **Solution:** on the home page: codes sent and failed in the last hour and today, in red if several fail one after the other. "Sent" means that SmartPing accepted it, not that it arrived.
- **Schema:** an index on the date of `sms_delivery_logs`, which has none.

### M7. Do not start a campaign without stock (S)

- **Missing:** the check before a start looks at end, terms, dealers and gifts, but not at stock or SMS (`api/campaigns/campaigns.service.ts:181-190`). "Campaigns that need something" does not name them either (`api/reports/dashboard.service.ts:88-90`). A dealer added to a running campaign starts with no gifts (`api/campaigns/campaigns.service.ts:102-123`); the home page does list that.
- **Hurts:** the first customers at a dealer that was forgotten: "All gifts are currently out of stock".
- **Solution:** warn in the window that starts a campaign, and on the home page: "No stock at 4 dealers", "Codes by SMS are off". A warning, not a refusal, because stock may arrive later.
- **Needs:** nothing. No schema change.

### M8. A backup that is known to work (decision, then S or L)

- **Missing:** the app has none, and nobody knows whether GoDaddy makes one (Q13, [BACKUP.md](../../DEPLOYMENT/BACKUP.md)).
- **Hurts:** everybody. If the database is lost, so are winners, stock and leads.
- **Solution:** ask GoDaddy first. If the answer is no, the app needs an own encrypted copy sent to a place the user chooses (L). Until then, download the customer and stock reports each evening (at most 20,000 lines each, `api/reports/reports.service.ts:29`).

### M9. Decide how long codes and sessions are kept (decision, then S)

- **Missing:** used codes and ended customer sessions hold encrypted numbers and are never cleaned up, unless the customer, dealer or campaign is deleted. Only counters for limits are (`api/common/rate-limit.service.ts:27`). This is Q12.
- **Solution:** a daily job in the timer that is already there (`api/start.ts:62-71`), in small parts.
- **Needs:** the number of days from the user. No schema change.

## Useful

### U-import. One shared import (M for the frame, S for each kind)

**What exists:** downloads already share one frame: a list of reports, one screen, one CSV writer, a limit of 20,000 lines, permissions, dealer limits and an audit line (`shared:221-228`, `api/reports/reports.service.ts:47-63`, `api/reports/csv.ts`). There is nothing for imports.

**Would 500 or 5,000 users work?** Not as one upload. A request may hold 100 kB (`api/app.ts:115`), the database has 5 connections by default (`api/common/config.ts:29`), and one process serves customers at the same time. So:

1. The browser reads the file, matches the columns and checks every row with the same rules as the form (`validation:56`). The file itself is never sent or stored.
2. It sends about 100 rows at a time to a "check" route, which answers for each row: new, same, changed, or wrong. The person sees a preview.
3. After "Import", it sends the same parts to an "apply" route, one after the other, never at once. Progress is shown.
4. Each row is its own small transaction. A bad row does not stop the others.
5. Repeating is safe: a number or email can exist only once (`api/users/users.service.ts:113-115`), a code too, and stock has request IDs. If the connection is lost, start the file again; finished rows come back as "same".
6. At the end: totals, and a CSV of the failed rows with the reason, made in the browser.

This needs no queue, no Redis (D3) and no long request, so no time-out. How long 5,000 rows take must be measured on GoDaddy first, best outside opening hours. In practice one or two users per dealer are likely.

- **History:** a new table: who, when, what kind, totals. No names or numbers, and no file. The rows are in the audit log as now.
- **Existing records:** left alone, unless the person ticks "Update existing".
- **Super Admins** should not be made by import.
- **File type:** CSV needs no library. Excel files need one, in the browser only (question 2).
- **Order:** stock, dealers, users, gifts.

### Others, in order of value

| ID | What is missing | Evidence | Who it hurts, and when | Solution | Size | Schema |
|---|---|---|---|---|---|---|
| U1 | Copy a campaign | No such route (`api/campaigns/campaigns.controller.ts:17-39`) | Branding Admin, for each new campaign. It is also the only way on after a wrong end date, because a completed campaign is final (P11) | "Copy": texts, questions, translations, dealers, wheels and branding into a new draft with a new code. No stock, no customers. New posters are needed | M | None |
| U2 | Look at a draft's customer page | A draft answers "does not exist" (`api/play/play.service.ts:68`), and there is no staging (D22) | Branding Admin, before the start | A preview for signed-in staff, with "Preview" on it and no way to take part | M | None |
| U3 | Warning when stock runs low | Only "out of stock" is counted (`api/reports/dashboard.service.ts:71`), though the [handover guide](../../DEPLOYMENT/HANDOVER.md) says the home page shows gifts running low | Coordinators, on the day | A number per campaign, for example 5, and a filter "Low" on Stock | S | One optional column on `campaigns` |
| U4 | Protect valuable gifts | With the default (P1) one television has the same chance as 500 key rings, so it is soon gone. Weights exist (`api/play/winner.ts:7-10`), limits per day do not | The user's budget, in the first hours | First: explain it beside the choice and show each gift's real chance. Then a most-per-day per gift and dealer | S, then M | One optional column on `campaign_gifts` |
| U5 | Dates for won and given gifts, and a stock history to download | Only the registration date (`api/reports/reports.service.ts:133`); history has no dates (`api/inventory/inventory.controller.ts:11`) | Coordinators, at the end of each day and for accounts | "Date of": registered, won, given. Stock history as a seventh report | S | None; perhaps an index |
| U6 | See where customers drop out | Codes, sessions, registrations, spins and collections are stored, but not shown together | Marketing. This is the useful form of "delivery and open rates" | A report: codes asked, confirmed, registered, spun, collected, per campaign and dealer. Opening the page is not recorded | M | None |
| U7 | Tell staff about trouble | The home page must be open | Super Admin, when SMS or Salesforce fails at night | The home page first (M6). Then one WhatsApp message a day at most, to admins, through the D27 gateway | M | Needs an approved template (Q15) |
| U8 | Remind customers of a gift they have not collected | Unclaimed gifts simply expire (`api/inventory/stock.service.ts:84`) | Customers, and dealers with gifts left | A reminder one or two days before, through the queue of the thank-you message. Only if the user wants it: needs a template and matching consent | M | One additive change |
| U9 | Move and close stock in one go | The API moves up to 30 gifts, the screen sends one (`validation:179`, `admin/stock/stock-dialog.tsx:31`). After the end nothing can be moved (P15, `api/inventory/inventory.service.ts:158-160`) | Central Coordinators, during and after | Choose several gifts in one move. At the end, a list of what is left per dealer | M | None |
| U10 | Correct a customer's entry | No route changes a name or dealer | Staff, after a typing mistake or a scan of the wrong poster (P7) | Super or Central Coordinators correct a name, with a reason. Moving to another dealer only before the spin | M | None |
| U11 | Change several records at once | No list has tick boxes (`web/components/list.tsx:60-88`) | Super Admin, after an event: switch off 50 dealer users | Tick boxes in the shared list for users, dealers and gifts: activate or switch off. Shows how many, asks, and names each failure. Never delete in bulk: D32 asks for the name of each | M | None |
| U12 | Give users their way in | A new user is told nothing (`admin/users/user-dialog.tsx:26-29`) | Super Admin and new coordinators | After saving, a text to copy: address, their number, how to sign in. "Never signed in" as a filter | S | None |
| U13 | Lists of users, dealers and gifts to download, and a dealer filter for users | See the matrix | Super Admin | Three more reports in the existing frame | S | None |
| U14 | Warning when a dealer is switched off | Its coordinator loses access at once (`api/access/access.guard.ts:60`), and its campaign page closes (`api/play/play.service.ts:68`) | Winners there: only a Super Admin can still give them their gift | Say so before saving, with the number of waiting gifts | S | None |
| U15 | Version, last lead run and health on one screen | No version is shown anywhere in the admin site; the health address says only "ok" or "ready" (`api/health/health.controller.ts:14-32`) | Whoever answers "is the new version live?" | One panel under Settings | S | None |
| U16 | Audit lines people can read | `campaign.update`, raw IDs (`api/reports/reports.service.ts:180`) | Super Admin, looking into a complaint | Words for actions, names for records, a link "History" on each record. Sign-ins and refused sign-ins are already there | M | None |
| U17 | Lists that keep themselves up to date, and keep their filters | No list reloads by itself (`web/components/list.tsx:30`), and filters are lost on leaving (`:9`) | The counter, waiting for the next winner to appear | Gift collection reloads every 20 seconds while it is visible. Filters go into the address; never the search text, which can be a name | S | None |

Smaller points: the chart always shows 14 days, and not by hour (`api/reports/dashboard.service.ts:14`). Only Super Admins and Branding Admins can pause a campaign (`shared:28`), so a coordinator cannot stop one in an emergency (question 7). Salesforce is told about the spin, but not when the gift is given or cancelled (`api/play/play.service.ts:155` is the only call). Only the time of consent is stored, not the wording; the audit log keeps changes of the wording.

## Not needed

| Item | Why | What serves here |
|---|---|---|
| Departments, department filters and targets | Dealers are the units (D9, D16) | Dealer and role |
| Passwords and bulk password resets | Nobody has one (D25 to D27) | U12; "Sign this user out everywhere" exists |
| Audiences, exclusions, custom groups, counts | Customers come by QR code at a dealer | The dealers of a campaign |
| Bulk messages to customers | Consent covers their enquiry only (`shared:271`). Only approved texts may be sent (D25, D35) | The thank-you message (D36), U8 |
| Email campaigns, open and click rates | No customer email is collected | U6 |
| Messages inside the app, read and unread, preferences | A customer's visit lasts minutes; staff are few | Home page, U7 |
| Approval before a campaign starts | Branding Admins may do it alone (D13, D15) | Question 6 |
| Own roles and rights on screen | Four fixed roles, enforced in code (`shared:23-44`) | A user can have several roles |
| Campaign type, objective, tags, attachments, owner | Few campaigns; nothing would use them | Description; the audit log names who made it |
| Import of customers | It would go around code and consent (D5, D25) | – |
| PDF downloads | Reports open in Excel; posters print to PDF | – |
| Saved filters, search history, column choice, search across everything | Six short reports and small lists | Links from the home page, U17 |
| Bulk delete and restore | D32: for good, one at a time, after typing the name | Inactive and Archived |
| Scheduled import, export or reports by email | There is no email, and files hold full numbers (D17) | The home page |

## Bugs

### B1. "Start now" on a scheduled campaign never works

The button is offered (`shared:97`, `admin/campaigns/[id]/page.tsx:54`), but the start is then refused because it is "still in the future" (`api/campaigns/campaigns.service.ts:184`). Once the time has come, the campaign has already started by itself (`:91`).

*Example:* a campaign is scheduled for 10:00. The guests are there at 9:30. The Branding Admin presses "Start now", confirms "Customers will be able to take part straight away", and gets an error. *Way around:* change the start to a time that has passed. *Fix (S):* "Start now" sets the start to now, and says so.

### B2. An inactive gift can still be won

The wheel looks only at the gift's status in the campaign (`api/play/play.service.ts:182`), never at the gift's own status. But the window for deleting says: "To only stop using it, set the gift to inactive instead" (`api/deleting/deleting.service.ts:57`).

*Example:* a faulty mixer is set to Inactive on the Gifts page. It stays on every wheel, and customers keep winning it. *Way around:* switch it off on the wheel of each dealer. *Fix (S):* leave inactive gifts out of the wheel, the start check and the home page's check.

### B3. Two people editing a campaign undo each other's work

Saving replaces every field, without checking whether someone else saved in between (`api/campaigns/campaigns.service.ts:76-86`). The terms can also be edited under Branding (`api/branding/branding.service.ts:64-68`).

*Example:* the campaign page is open since morning. At noon a colleague corrects the terms under Branding. At three o'clock someone changes the end date on the open page and saves: the old terms are back, and nobody is told. *Fix (S):* send the time of the last change along and answer "Someone else changed this". No schema change if the table's change date is used.

### B4. Long terms in all languages cannot be saved

Each language may have 20,000 characters (`validation:120,128`), but a request may hold 100 kB (`api/app.ts:115`), and an Indian letter takes 3 bytes. About 8,000 characters in each of the five languages is already too much: "The request is too large." (`api/common/http.ts:35`). Nothing says which text is too long. *Fix (S):* a larger limit for this one route.

### B5. Gift collection shows the name from another campaign

The list shows the customer's latest name (`api/collections/collections.service.ts:21`), which every new registration replaces (`api/play/play.service.ts:119`). The report shows the name given in that campaign (`api/reports/reports.service.ts:147`).

*Example:* Ravi wins in campaign A. His daughter registers with the same phone in campaign B. The counter now sees her name beside his gift, and a search for "Ravi" does not find it. The number and reference still match. *Fix (S):* use the name saved with the entry, also in the search.

### B6. Failed SMS use up the customer's five codes

A code is counted before it is sent (`api/customer-auth/customer-auth.service.ts:44`) and stays counted if sending fails (`:61-66`). The customer may try again at once.

*Example:* the relay is down for two minutes. A customer presses five times and is then refused until the next full hour, though no SMS ever came. *Fix (S):* take the count back when the gateway certainly refused or was not reached.

### B7. More than 50 expired reservations at once (minor)

Each reading ends at most 50 (`api/inventory/stock.service.ts:86`), one after the other, while someone waits. After a quiet night with 200 due, the first few readings show too little stock, and the first customer's page is slow. *Fix (S):* also do it in the regular timer.

### B8. A wheel copied to all dealers hides what was there before (minor)

The audit line has the earlier gifts of one dealer only, though all were replaced (`api/campaigns/campaigns.service.ts:168`). *Fix (S).*

### Does scheduling work?

| Case | Verdict |
|---|---|
| Starts and ends by itself, without cron | Yes. Checked whenever campaigns are read, and again for each customer step (`api/campaigns/campaign-clock.service.ts:16-40`) |
| India time, whatever the computer is set to | Yes (`web/lib/dates.ts:4,12-14`) |
| Moving the start before it has started | Yes |
| Moving the start afterwards | Refused, with the reason (`api/campaigns/campaigns.service.ts:79`) |
| Moving the end while it runs | Yes, to any time in the future (`:81`) |
| Pause, resume, back to draft | Yes. A paused campaign still ends on its date |
| "Start now" when scheduled | No, B1 |
| Reopening after the end | No, on purpose (P11). A wrong end date cannot be undone; see U1 |

## Order of building

Each phase can go live alone. All changes to the tables only add something.

1. **Safe to start:** M1, M6, M7 and bugs B1 to B6. Decide M8 and M9.
2. **Help at the counter:** M4, M5, U17, U5.
3. **Set-up for many dealers:** M2, then U-import with stock, dealers and users (M3), U12, U13.
4. **The next campaign:** U1, U2, U3, U4.
5. **Looking back and after the end:** U6, U9, U16, U15.
6. **As wanted:** U7, U8, U10, U11, U14, B7, B8.

If the first campaign has more than about 20 dealers, do phase 3 before phase 2.

## Questions for the user

1. How many dealers, gifts per dealer and users will the first campaign have? This decides whether M3 is a must.
2. Is CSV enough for imports (Excel can save it), or must .xlsx files work?
3. May an import change existing users and dealers, or only add new ones?
4. Who may see the answers to extra questions: dealer staff too, or only the central office?
5. May a coordinator be told that a number has registered at another dealer, and at which one? D9 keeps dealers apart.
6. May a Branding Admin start a campaign alone, or should a second person approve it?
7. May Central Coordinators pause a campaign in an emergency?
8. Should an inactive gift disappear from running wheels at once (B2)?
9. Should valuable gifts have a limit per day (U4)?
10. Do you want reminders for gifts that were not collected (U8)? The consent text and an approved template must allow it.
11. Should Salesforce learn when a gift was given or cancelled?
12. Still open from before: Q1 (proxy setting), Q9 and Q16 (texts), Q12 (how long to keep codes), Q13 (backup).

## Appendix: the whole list

| Item | Verdict | Where or why |
|---|---|---|
| **1. Users** | | |
| Create one | Available | `api/users/users.controller.ts:23` |
| Import with template, mapping, checks, preview, partial import, error file, history | Missing | U-import, M3 |
| Duplicates | Available for one at a time | `api/users/users.service.ts:113-115` |
| 500 or 5,000 users | Not possible today | U-import |
| Bulk activate, switch off, roles | Missing | U11 |
| Permission for one person | Not needed | Roles |
| Bulk password reset | Not needed | No passwords |
| Invitation, welcome message | Missing | U12 |
| Profile completion | Not needed | Three fields |
| Search, filters | Available, no dealer filter | U13 |
| Export | Incomplete | U13 |
| Archive and restore | Available | Inactive and Active; deleting is for good (D32) |
| **2. Campaigns** | | |
| Name, description, dates, status, banner | Available | `admin/campaigns/campaign-form.tsx:71-110`; banner under Branding |
| Type, category, objective, owner, tags, attachments | Not needed | See above |
| Audience: targets, import, exclusions, preview, count | Not needed | Dealers of the campaign |
| Draft, schedule, pause, resume | Available | `shared:95-102` |
| Publish now | Works from a draft whose start has passed; broken when scheduled | B1 |
| Cancel | Available | Back to draft, Complete or Archive |
| Copy | Missing | U1 |
| Approval | Not there | Question 6 |
| Notices, delivery status, failed deliveries, retry | Exist for leads; the thank-you message is in progress; missing for SMS | M6 |
| Targeted, delivered, opened, clicked | Not needed | U6 |
| Participation per campaign and dealer, with export | Available | `api/reports/reports.service.ts:110-128` |
| Per user | Available | Report "User activity" |
| **3. Bulk operations** | | |
| Create, update, status, assignment | Missing, except wheel to all dealers and dealers of a campaign | M2, M3, U11 |
| Delete, restore | Not needed | D32 |
| Notifications, approvals, category, tags | Not needed | See above |
| Export | Available | Reports |
| Retry | Available | All failed leads at once |
| Selection count, progress, summary, failures | Missing | U11, U-import |
| **4. Import and export** | | |
| Import | Missing | U-import |
| CSV that opens in Excel | Available | `api/reports/csv.ts` |
| .xlsx, PDF | Missing; not needed | Question 2 |
| Filtered, by date, by permission | Available | `api/reports/reports.service.ts:66-80` |
| Column mapping, templates, preview, error file | Missing | U-import |
| Large data | At most 20,000 lines, read 1,000 at a time | `:29-30` |
| Working in the background | Not needed at this size | The person waits; an earlier test took about 4 seconds for 19,572 lines on a development computer |
| History | Available for downloads | Audit log |
| **5. Notifications** | | |
| One customer | Codes by SMS; thank-you message in progress | D25, D36 |
| Bulk, scheduled, campaign | Not needed | Consent |
| Email, inside the app, read and unread, preferences | Not needed | See above |
| Templates | Available as settings | `shared:246-248` |
| History, tracking, failures | Recorded for SMS, not shown | M6 |
| No duplicates | Available | Waiting time and limits for codes |
| For staff | Missing | U7 |
| **6. Administration** | | |
| Users, roles | Available | Four fixed roles |
| Permissions on screen, departments | Not needed | See above |
| Categories | Available as free text on gifts | `validation:96` |
| Master data | Available | Dealers, gifts |
| Custom fields | Available | Up to 10 questions per campaign (`validation:112`) |
| System, sign-in, SMS, WhatsApp, texts, branding settings | Available | `shared:244-252`, with test messages |
| Email and import settings | Not needed | No email |
| Audit log, sign-ins, user activity | Available, hard to read | U16 |
| System health, version | Incomplete | U15 |
| **7. Search and data** | | |
| In each module | Available | Except customers by number, M4 |
| Across everything | Not needed | – |
| Several filters, status, dates, dealer | Available in reports; not in every list | U5, U13 |
| Clear all, suggestions, saved filters, history | Missing; not needed | U17 keeps filters |
| Sorting, column choice | Missing | Fixed, sensible orders. Sorting is worth adding only if asked for |
| Pages | Available | `web/components/list.tsx:79-85` |
| Filtered export | Available | Reports |
| **8. Reports** | | |
| Dashboard, detail, by date, dealer, campaign, status, user | Available | Six reports |
| Department | Not needed | – |
| Trends | 14 days | `api/reports/dashboard.service.ts:14` |
| Comparison | Between dealers and campaigns; not between periods | – |
| Drill-down | Available | Links from the home page |
| Scheduled reports | Missing; not needed | No email |
| **9. Automation** | | |
| Campaigns by date, automatic status, expiry | Available | See "Does scheduling work?" |
| Retry of failed jobs | Available | 8 tries for leads (P26) |
| Reminders | Missing | U8 |
| Recurring campaigns | Not needed | U1 |
| Automatic reports, scheduled import and export | Not needed | See above |
| Clean-up | Missing | M9 |
| **11. Not on the list** | | |
| Starting without stock | Missing | M7 |
| Low stock, stock left at the end | Missing | U3, U9 |
| Limits for valuable gifts | Missing | U4 |
| Answers of customers | Missing | M5 |
| Preview of a campaign | Missing | U2 |
| Backup | Unknown | M8 |
| Dealer switched off with waiting gifts | No warning | U14 |
| Finding the poster of one of many dealers | Missing | Small: a search box on the QR page |
| Tables `booth_devices` and `qr_codes` | Not used by any screen | On purpose for `qr_codes` (P18) |
