# Product audit of ARS Big Day

Date: 2026-12-30. Based on version 0.19.0 (commit b1d7a8b). The work was merged into `main` on 2026-12-31 and released as version 0.20.0. When this was written it was not merged, not published and has no version number yet.

Every screen was looked at in real pictures on a desktop (1366x768), a tablet (820x1180) and a phone (390x844), before and after the changes. The game rules, stored data, tables and the design of D34 are unchanged. Big missing features (bulk import, audiences, notifications) are in `documentation/TESTING/reports/FEATURE_COMPLETENESS.md` and are left out here.

## 1. Summary

- The product is complete for its purpose. No dead link, placeholder or button without effect was found.
- Twelve defects were found and fixed: seven came from the other audit (B1, B3 to B8) and were confirmed here first, five are new (D8 to D12).
- The biggest improvements: work is no longer lost without a word, lists remember their filters, a campaign says what it still needs, and gift collection and stock are easier on a phone and a tablet.
- Quality score: 79 before, 92 after, out of 100. See section 12.

## 2. Inventory

### Pages

| Address | Who | What is on it |
|---|---|---|
| `/` | Everyone | What this site is |
| `/c/[campaign]/[dealer]` | Customers | Start, number, code, details, wheel, result. Language choice. Closed, paused, ended and "not found" screens |
| `/join`, `/website` | Customers | Lead on to the links saved under Settings |
| `/admin/login` | Staff | Code by SMS, WhatsApp or Firebase; Google |
| `/admin` | Every role | Totals, won gifts, daily chart, campaigns that need something, connections. Changes with the role |
| `/admin/collections` | Coordinators | List of won gifts. Dialogs: give, cancel (Central), send thanks |
| `/admin/stock` | Coordinators | List. Dialogs: add, count, move (Central). Check records |
| `/admin/stock/history` | Coordinators | Every movement |
| `/admin/reports`, `/admin/reports/[kind]` | Coordinators; user activity and audit log for Super Admins only | Six reports: campaigns and dealers, customers and gifts, gifts and stock, Salesforce, user activity, audit log. Download for each |
| `/admin/campaigns`, `/new`, `/[id]` | All see; Branding Admins change | Details, questions, translations, dealers, wheel. Dialogs: change of status, delete |
| `/admin/campaigns/[id]/qr` | All | One poster per dealer in five languages: print, copy link, open, download |
| `/admin/gifts`, `/admin/dealers` | All see; Branding Admins change | List, form, delete |
| `/admin/branding` | Branding Admins | Default look and look per campaign, with preview |
| `/admin/salesforce` | Super Admins; Central Coordinators see leads | Leads, retry, send now, field mapping, check |
| `/admin/users` | Super Admins | List, form, sign out everywhere, delete |
| `/admin/settings` | Super Admins | Seven sections, test messages |

Lists have search, filters, pages and actions per row: campaigns, gifts, dealers, users, collections, stock, history, leads, reports.

### API, data and background work

- 67 API routes in 18 controllers, all in the table of `access.test.ts`, which tries each one as each role.
- 4 roles and 20 permissions (`PERMISSIONS` in shared types). Super Admins have all.
- 37 tables. `booth_devices` and `qr_codes` are not used (P18).
- Main relations: campaign, campaign dealer, campaign gift, dealer stock, stock history; customer, participation, lead, spin, issue of the gift, WhatsApp message.
- Settings in seven sections: texts, sign-in, SMS, WhatsApp, thank-you message, Google, Salesforce. Four of them are secrets.
- Outside services: SmartPing (through the relay), CEOITBox, Firebase, Salesforce.
- Work in the background: leads and thank-you messages every 5 minutes, uncollected gifts back to stock every minute (new), campaigns that start and end by date (at each use), old counters removed now and then.

### Workflows checked

Customer from poster to result; staff sign-in; new campaign to running, paused, completed and archived; stock in, count, move; gift given or cancelled; thanks; branding; users; Salesforce set-up and retry; deleting for good; settings with test messages.

## 3. Review per part

| Part | Good | Weak before | Now |
|---|---|---|---|
| Customer pages | Clear steps, one task per screen, five languages, errors in words, result can be copied | "Change number" emptied the box | The number stays |
| Sign-in | Several ways, clear texts, limits | After a session ended, people landed on Home and had lost their place | Back to the same page and filters |
| Home | Totals link to details | Sideways scrolling on a phone for coordinators; four tiles under each other; "Active" tiles opened unfiltered lists | Fixed; tiles two by two |
| Gift collection | Full facts before giving, safe to press twice | The main action was a small text link beside "Cancel"; a search found nothing if the gift was already given, without saying why | A real button; an offer to look under every status; the list renews when the phone wakes |
| Stock | Every change has a history | Actions out of sight on a tablet; no result shown before saving | Blocks on a tablet; "13 will be available" |
| Reports | Full filters, same download | Filters lost on refresh | Kept |
| Campaigns | Everything on one page | See D1, D2; nothing said what was missing before the start | Checklist, warnings, links to stock and report |
| Branding | Live preview | Could put back old terms (D10) | Fixed |
| Settings | Clear texts, tests | Long page | Links to the sections |
| Users | Sensible form | "Sign out everywhere" closed the form and lost changes | The form stays open |

## 4. Defects found and fixed

Lines are those of version 0.19.0.

| ID | Defect | Where | Test |
|---|---|---|---|
| D1 (B1) | "Start now" on a scheduled campaign was always refused | `campaigns.service.ts:94, 181` | `master-data.test.ts`, BUG-015 |
| D2 (B3) | Two people editing a campaign, its dealers or its wheel overwrote each other silently | `campaigns.service.ts:76` | `master-data.test.ts`, BUG-016 |
| D3 (B4) | Long texts in five languages were refused: the limit was 100 kB, the longest allowed campaign is about 800 kB. Branding too | `app.ts:115` | `master-data.test.ts` |
| D4 (B5) | Gift collection, its search, the WhatsApp message and the customer's own page used the name from a later campaign | `collections.service.ts:21, 39`, `gift-messages.service.ts:72`, `play.service.ts:103` | `play.test.ts`, `gift-messages.test.ts` |
| D5 (B6) | A code that was certainly not sent used up one of the 5 tries | `customer-auth.service.ts:44` | `auth.test.ts`, `gateways.test.ts` |
| D6 (B7) | Uncollected gifts returned to stock only when somebody opened a list, at most 50 at a time | `stock.service.ts`, `expireDue` | `inventory.test.ts` |
| D7 (B8) | Copying a wheel to all dealers did not record what the others had | `campaigns.service.ts:140` | `master-data.test.ts` |
| D8 | Home scrolls sideways on a phone with a long name | `admin.css:174` | BUG-017 |
| D9 | On a tablet, Count, Move and History of a stock line were beyond the edge | `admin.css:81` | BUG-018 |
| D10 | Saving the branding of a campaign put back the terms that were shown, even if someone had changed them since | `branding/page.tsx:94` | `comfort.spec.ts` |
| D12 | With more than 20 dealers, a dealer that was unticked vanished from the list, so a slip could not be put right without a search | `dealer-picker.tsx:24` | BUG-019 |
| D11 | "Sign this user out everywhere" closed the form and dropped other changes without a word | `user-dialog.tsx` | None; seen in the code |

Each fix with a test was switched off or replaced by the old code, and the test then failed.

Not changed: B2, a gift made inactive stays on running wheels. See section 11.

## 5. Register

Class: A critical fix, B high impact, C quick win, D medium, E optional. "Done" means done on this branch.

| ID | Module | Screen | Observation | Suggested improvement | User benefit | Priority | Complexity | Class | Status |
|---|---|---|---|---|---|---|---|---|---|
| R1 | Campaigns | Campaign | D1 | Move the start to now, and say so | A campaign can start early | Critical | Small | A | Done |
| R2 | Campaigns | Campaign | D2 | Compare with what the person saw; keep what was typed | No lost work | Critical | Medium | A | Done |
| R3 | Campaigns, Branding | Campaign | D3 | Higher limit for these two routes only | Translations can be saved | High | Small | A | Done |
| R4 | Collection | List, message | D4 | Name of that entry | The right name at the counter | High | Small | A | Done |
| R5 | Customer | Code | D5 | Give the try back | Not locked out by a gateway fault | High | Small | A | Done |
| R6 | Stock | - | D6 | Regular work each minute | Gifts can be won again | High | Small | A | Done |
| R7 | Audit | - | D7 | Record it | A mistake can be put right | Medium | Small | A | Done |
| R8 | Admin | Home | D8 | Break long words | Usable on a phone | High | Small | A | Done |
| R9 | Admin | All lists | D9 | Blocks up to 900 px, in two columns on a tablet | Every action in sight | High | Small | A | Done |
| R10 | Branding | Branding | D10 | Send terms only if changed | Terms stay right | High | Small | A | Done |
| R11 | Admin | All lists | Filters and page lost on refresh and Back | Keep them in the address; never the search text | No repeated clicks; links can be shared | High | Small | B | Done |
| R12 | Admin | Long forms | Leaving lost all changes without a question | Ask first | No lost work | High | Small | B | Done |
| R13 | Campaigns | Campaign | Nobody saw what was missing until the start was refused | A list of four points, and a warning about dealers without stock | A start without surprises | High | Small | B | Done |
| R14 | Collection | List | Main action hard to see and hit | A button, 46 px high on a phone | Faster at the counter | High | Small | B | Done |
| R15 | Collection | List | Empty search without a way on | "Look under every status" | Answers "did I get it already?" | High | Small | B | Done |
| R16 | Sign-in | Sign-in | Place lost after a session ended | Return to it; only addresses inside `/admin` | Work goes on | High | Small | B | Done |
| R17 | Admin | Lists | The same campaigns and dealers were loaded again on each page | Keep them for a minute, or until something is saved | Faster on a phone | High | Small | B | Done |
| R18 | Admin | Lists | No total, no "clear", old data after the phone slept | Count, Clear filters, Refresh, renew on waking | Trust in the list | Medium | Small | C | Done |
| R19 | All | Forms | After an error, the wrong box could be out of sight | Focus it | Found at once | Medium | Small | C | Done |
| R20 | All | Forms | Boxes stop at their limit silently | Say how much still fits, near the end | No cut texts | Medium | Small | C | Done |
| R21 | Stock | Dialog | No result shown before saving | Show it | Fewer typing mistakes | Medium | Small | C | Done |
| R22 | Campaigns | QR codes | Only all posters could be printed | Print one, copy the link | Send one dealer its link | Medium | Small | C | Done |
| R23 | Campaigns | Dealers | Removing a dealer kills its printed codes | Say so before saving | No dead posters | Medium | Small | C | Done |
| R24 | Customer | Number | "Change number" emptied the box | Keep the number | Correct one digit only | Medium | Small | C | Done |
| R25 | Admin | Home, Campaign | "Active" tiles opened everything; no way from a campaign to its stock | Filtered links | Fewer clicks | Medium | Small | C | Done |
| R26 | Settings | Settings | Long page | Links to the sections | Found faster | Low | Small | C | Done |
| R27 | Campaigns | Add campaign | No way back | "All campaigns" | Clear way out | Low | Small | C | Done |
| R28 | Users | Dialog | D11 | Stay open, say what happened | No lost changes | Medium | Small | C | Done |
| R41 | Campaigns, Users | Choice of dealers | D12 | Keep it listed | A slip is put right at once | Medium | Small | C | Done |
| R29 | Campaigns | Wheel | An inactive gift stays on running wheels (B2) | Take it off, or say so | No surprise | High | Small | D | Waits for approval |
| R30 | Customer | Result | "Finish" ends the visit at once, and the result cannot be opened again (P20) | Ask first, or show it again after a new code | No lost reference | Medium | Small | D | Waits for approval |
| R31 | Dealers, Gifts, Users | Dialogs | The last save still wins, as for campaigns before | The same check | No lost work | Medium | Medium | D | Proposed |
| R32 | Reports | Audit log | Shows names such as `inventory.add` | Plain words for each action | Readable for everybody | Medium | Medium | D | Proposed |
| R33 | Stock | Stock | Only "out of stock" is marked | A warning level per gift | Refill in time | Medium | Medium | D | Waits for approval |
| R34 | Campaigns | Dealers | 100 dealers need 100 clicks | "Choose all that match" | Minutes saved | Medium | Small | D | Proposed |
| R35 | Gifts | List | "Gifts without a picture" opens all gifts | A filter in the API and list | Found at once | Low | Small | C | Proposed |
| R36 | Admin | Lists | Fixed order | Sorting by column | Useful only for long lists; search and filters cover most | Low | Medium | E | Proposed |
| R37 | Branding | Branding | Offers the 100 newest campaigns only | Search | Matters after 100 campaigns | Low | Small | E | Proposed |
| R38 | Customer | Unexpected error | That one page is in English only | Four translations | Rare | Low | Small | E | Proposed |
| R39 | Sign-in | Admin codes | A code that was not sent still counts for admins | As for customers | Rare; needs care with D31 | Low | Small | E | Waits for approval |
| R40 | Admin | Codes | Codes that failed to send are not listed | A list; needs an index on the date | Problems seen early | Medium | Medium | D | Proposed |

## 6. Quick wins

R18 to R28 were done. R35 is the only one left.

Small things that were looked at and left out, with the reason:

- Undo: giving a gift is final by decision (P17), so a clear confirmation is used instead.
- Warning in dialogs: they are short, and Escape closing them is expected. Long forms do warn.
- Browser Back inside the site: browsers do not let a page stop it safely. The warning covers links, refresh, closing and sign-out.
- Keyboard shortcuts, recent items, personal settings: a handful of pages in one menu; nothing would be saved.
- Fixed table headers: a list has 25 lines at most, and phones show labels in each block.
- Date and time: the browser's own boxes, in India time, with a clear hint.
- A tour for new people: the campaign checklist and the texts on the pages say what to do at the moment it matters.
- Sent twice by a double press: already prevented, by disabled buttons and in the API.

## 7. Performance

Measured on the development computer with the test server and MySQL 8.0. GoDaddy was not measured.

| What | Before | After | How |
|---|---|---|---|
| API requests on a walk over 7 admin pages, with 230 dealers and 121 campaigns | 50 | 20 | Counted in the browser; Super Admin |
| Data of those requests | 361 kB | 82 kB | Same walk, before compression |
| Files of the website, all pages together | 1,631 kB | 1,603 kB | Size of `.next/static` on disk |
| Pictures | Largest 67 kB | Same | WebP, `public/brand` |
| Staff pages with 30,000 customers at 50 dealers | - | Middle at most 0.34 s; the report of campaigns and dealers for all dealers 0.61 s, slowest 0.72 s | `npm run test:load` |
| Search in gift collection by name | - | Dealer 30 ms, all dealers 203 ms (slowest 260 ms) | Same |
| 100 customers in one second at one dealer with 96 gifts | 2.8 s (slowest, 2026-12-25) | 2.9 s; 96 won, 4 told there is no stock | Same |

- `/admin/auth/me` is asked on every page on purpose: a person whose access ends is out at the next click.
- No console error or failed request on any page: every Playwright test fails if there is one.
- Indexes: the lists use existing ones. A list of failed SMS (R40) would need one on the date.
- When the connection is lost, forms keep their text and say so; customers do not lose a code (BUG-007). Failed leads and messages are tried again with growing pauses.

## 8. Security and reliability

Read again and tested; no hole found. The most important points:

- Routes refuse everybody unless a role is named; dealers are separated in the API. Sessions are stored as hashes and end by time and idle time.
- Changes need the site's own origin. Pictures are recognised by content. Input is checked in the API as in the browser.
- One gift, one spin and one stock change stay one, however often and however fast the request comes.
- New: the page to return to after sign-in is limited to `/admin`; made-up addresses are tested. The larger request limit holds for two groups of routes only; see the note below. A try is given back only after a certain failure, never below zero, and the limit per connection still counts every request.
- Filters are in the address, search text never is, because it can be a name or number.

Note: the server reads the body before it checks who is asking, so a stranger can also send up to 1 MB to the campaign routes. The picture route already allowed that.

## 9. Responsive and accessible

- Seven sizes from 360 to 1920 pixels wide: nothing sticks out on any page (`screens.spec.ts`).
- The suite checks pages with axe for WCAG 2.2 AA, and keyboard use, focus and names.
- New controls have names, 40 to 46 px height in lists, and messages that a screen reader hears.
- Not tested: real phones, real Safari and a real screen reader.

## 10. What was implemented

| Subject | Files |
|---|---|
| Campaigns: start, conflicts, record | `apps/api/src/campaigns/*`, `packages/validation`, `packages/shared-types`, `campaign-form.tsx`, `campaigns/[id]/page.tsx`, `wheel-editor.tsx` |
| Names per entry | `common/list.ts`, `collections/*`, `play/play.service.ts` |
| Codes | `common/rate-limit.service.ts`, `customer-auth/*` |
| Regular work | `start.ts`, `main.ts`, `inventory/stock.service.ts` |
| Request size | `app.ts` |
| Lists and filters | `components/list.tsx`, `components/scope-filters.tsx`, `lib/api.ts` |
| Forms | `components/form.tsx`, `lib/language.tsx`, `lib/words/*` (one new text, drafts) |
| Pages | `collections`, `stock`, `branding`, `settings`, `salesforce`, `users`, `reports`, `qr`, home, sign-in, `verify.tsx`, `register.tsx`, `admin.css` |
| Tests | `modules/comfort.spec.ts` (10), `regression/bugs.spec.ts` (5), 11 in the API |

The API only gained optional fields: `seenVersion`, `seenIds` and `seen` in requests, `version` and `inStock` in replies. There is no migration.

### Tests

Run on the final build of 2026-12-30, on the development computer:

| Command | Result |
|---|---|
| `npm test` | 214 of 214 passed (14 + 5 + 16 + 179) |
| `npm run test:qa` | 140 of 140 runs passed in 5 minutes: Chromium, Firefox, WebKit, phone, iPhone, tablet. Firefox and WebKit from the container |
| `npm run test:e2e` | 6 of 6 passed |
| `npm run test:load` | Finished; stock and history agree for all 400 records |

Earlier runs of the same day, for honesty:

- The first complete Playwright run had 2 failures in 139. One test expected the old wording of an empty list. The other showed defect D12, which was then fixed.
- One run of `npm test` had 2 failures, both in `gift-messages.test.ts`. The same tests passed in every other run: 4 complete runs and more than 20 of that file alone. The reason was not proven; the test database has a fixed name, so tests running at the same moment in another checkout would explain it.
- `npm run test:relay` was not run: the relay was not changed.

## 11. Waits for the owner's approval

1. B2: should a gift made inactive leave running wheels at once, or should the form only say where it is still used?
2. "Finish" on the result screen: ask first? May a customer see the result again with a new code (changes P20)?
3. A warning level for low stock: one for all gifts, or per gift?
4. May a draft start before its planned date with "Start now", as a scheduled campaign now can?
5. Give back admin codes that could not be sent (touches D31)?
6. Defaults P45 to P48 in `DECISIONS.md`.
7. The new text "{n} characters left." in four languages (Q16).

## 12. Quality score

| Part | Weight | Before | After | Why not full |
|---|---|---|---|---|
| Functions complete and correct | 25 | 20 | 23 | B2 open; last save wins on small forms |
| Easy to use | 20 | 14 | 18 | Audit log wording, many clicks for many dealers |
| Look and consistency | 15 | 13 | 14 | One-box forms show two error lines |
| Phone, tablet, accessibility | 15 | 11 | 14 | Real phones and screen readers not tested |
| Speed | 10 | 8 | 9 | GoDaddy not measured |
| Security and reliability | 15 | 13 | 14 | Backup (Q13) and proxies (Q1) not confirmed on the host |
| **Total** | **100** | **79** | **92** | |

The points are a judgement by the person who did the audit, not a measurement.
