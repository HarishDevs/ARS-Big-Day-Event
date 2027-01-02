# Decisions

Follow every **Confirmed** decision. **Default** means Claude chose it because the spec left it open: follow it until the user confirms or changes it.
Do not delete an old decision. Mark it "Replaced by D<n>" and add the new one.

## Confirmed by the user

| ID | Date | Decision |
|---|---|---|
| D1 | 2026-12-25 | `MEMORY.md`, `DECISIONS.md` and `TECHNICAL.md` are the project's record. All work follows them. |
| D2 | 2026-12-25 | Build ARS Big Day as a standalone platform, following `documentation/BRD/MASTER_SPEC.md`. It is not part of ARS CMS. |
| D3 | 2026-12-25 | Modular monolith: Next.js, NestJS, MySQL, Prisma, TypeScript, REST. No microservices, no required Redis. |
| D4 | 2026-12-25 | Replaced by D20. Was: host on GoDaddy Deluxe shared hosting with cPanel, Node.js 22 if supported. |
| D5 | 2026-12-25 | One participation per mobile number per campaign, across all dealers. |
| D6 | 2026-12-25 | The backend picks the winner. Zero-stock gifts stay on the wheel, greyed out, and never win. Segments are equal in size. |
| D7 | 2026-12-25 | Reservation is atomic, stock is never negative, and collection does not deduct twice. |
| D8 | 2026-12-25 | Changed by D25 to D27 for admins. Customers use SMS OTP run by our backend, through a replaceable provider. Admins use Firebase Phone OTP. |
| D9 | 2026-12-25 | Dealer data is isolated in the backend. |
| D10 | 2026-12-25 | Salesforce sync is asynchronous, through a database outbox, and never blocks a customer. |
| D11 | 2026-12-25 | Work one phase at a time. A phase is complete only when its critical checks pass. |
| D12 | 2026-12-25 | Replaced by D25. Was: skip the SMS gateway (SmartPing) for now and build the rest of Phase 2. |
| D13 | 2026-12-25 | Branding Admins manage dealers, gifts and campaigns, as well as the look, gift pictures and terms. |
| D14 | 2026-12-25 | Super Admins look after configuration, and keep full access to everything. |
| D15 | 2026-12-25 | Branding Admins may set how the winner is chosen and each gift's chance. Replaces the spec's rule that they must not change winning logic. |
| D16 | 2026-12-25 | Coordinators manage their own dealers. Central and Dealer Coordinators both add and count stock; only Central moves stock between dealers. |
| D17 | 2026-12-25 | Downloaded reports show full mobile numbers. Replaces P27. Changed by D29: lists on screen show them too. |
| D18 | 2026-12-25 | The code is kept in the public GitHub repository `HarishDevs/ARS-Big-Day-Event`. |
| D19 | 2026-12-26 | Admin sign-in uses the Firebase project of ARS CMS, with a web app of its own. The project the user gave is also used by the Power BI website and the Approval System. Everything else stays separate (D2). |
| D20 | 2026-12-26 | Host on GoDaddy's Node.js Hosting, which is part of the Deluxe plan, with its managed MySQL. Not cPanel. |
| D21 | 2026-12-26 | Changes are committed, given a version number and pushed to GitHub. |
| D22 | 2026-12-26 | There is no staging. Testing is done directly on the live site. Replaces the staging addresses in the spec. |
| D23 | 2026-12-26 | GoDaddy pulls the apps from GitHub instead of uploaded zips. |
| D24 | 2026-12-26 | The website and the API run as one app, at `bigday.arssteels.net`. Replaces the separate API address in the spec. |
| D25 | 2026-12-26 | SMS codes go through SmartPing, for customers and for admins. Customers have SMS only. Replaces the spec's rule that admins only use Firebase; admin codes still have their own records, limits and sessions. |
| D26 | 2026-12-26 | Admins can also sign in with a Firebase phone code or with Google. They choose one way; they do not need several. |
| D27 | 2026-12-26 | Admins can also get their code on WhatsApp, through CEOITBox, as in the other ARS systems. |
| D28 | 2026-12-26 | SMS codes go to SmartPing through a small relay file on the user's cPanel, because SmartPing does not answer the hosting server. Remove it if SmartPing allows that server. |
| D29 | 2026-12-26 | Staff see full mobile numbers on screen, not only in downloads. Replaces the spec's masking rule and the last sentence of D17. In the database numbers stay encrypted, with a hash to find repeats; the user considered removing both and chose to keep them. |
| D30 | 2026-12-26 | The whole website gets a new, professional design: customer pages and admin site. The user asked for it; the choices in it are P35. |
| D31 | 2026-12-26 | BUG-011 stays as it is: the reply time, or an error while the SMS gateway is down, can show whether a number is an admin's. In return, admins are told when their code could not be sent. |
| D32 | 2026-12-26 | Super Admins may delete campaigns, dealers, gifts, users and single customers for good, with their entries, spins and stock history, after typing the name. The audit log is kept and cannot be deleted. Replaces the spec's rule never to delete transactional history. Nobody else can delete. |
| D33 | 2026-12-26 | Super Admins do all configuration in the admin site, so that changes need no code. Changes the rule that connection details and the Salesforce secret stay in the server's settings. |
| D34 | 2026-12-26 | The five customer screens follow the pictures the user supplied: ARS royal blue, dark navy, steel silver and electric blue, a plant and steel coils behind, a glowing wheel, and a result screen with a podium, copy button and screenshot reminder. All icons, pictures and browser icons are made for this project, with the user's logo as the source. Game rules, API and database stay as they are. Replaces the look of D30. |
| D35 | 2026-12-27 | The customer pages and the printed QR posters work in English, Tamil, Malayalam, Kannada and Telugu. Customers choose at the top of the page. The admin site stays in English, and so does the SMS, because only the approved text may be sent. Staff can add translations of the campaign, its questions and terms, the gifts and the branding texts; where one is missing, customers see the English text. |
| D36 | 2026-12-30 | Customers get a WhatsApp message when they have received their gift: a confirmation, thanks, a button to the WhatsApp group or community, and a button to the ARS website. |
| D37 | 2026-12-30 | Build central gift stock following `documentation/BRD/GIFT_STOCK_SPEC.md`: purchases, in-house stock, allocation to campaigns, distribution, return and a ledger. The plan is `documentation/GIFT_STOCK_PLAN.md`. |
| D38 | 2026-12-30 | Only Branding brings stock into a campaign, from in-house stock. Coordinators can still count and hand over gifts, and can ask for more. Changes D16 (coordinators adding stock) and P29 (Branding not seeing stock). |
| D39 | 2026-12-30 | One campaign is for one dealer. Stock allocated to a campaign is therefore at that dealer. |
| D40 | 2026-12-30 | No approvals in gift stock: entries count at once. The four roles stay; the specification's Branding User, Inventory Manager and Management are not added. |
| D41 | 2026-12-30 | D32 also covers gift stock: Super Admins can delete campaigns, dealers and gifts with their stock history. Replaces the specification's rule that posted movements can never be deleted. |
| D42 | 2026-12-31 | A person may play once at each dealer, also when the campaigns run at the same time. D5 stays: one entry per mobile number per campaign, and each campaign has one dealer (D39). |
| D43 | 2026-12-31 | The WhatsApp message after a gift (D36) uses the user's own text, with four places: name, campaign, gift, campaign. It is in `documentation/DEPLOYMENT/WHATSAPP.md`. |
| D44 | 2026-12-31 | The WhatsApp message has one button, to the ARS website. No button to a group or community. Changes D36. |
| D45 | 2026-12-31 | The main address asks for a campaign code, checks it and opens that campaign. Every campaign has a unique code. |
| D46 | 2027-01-02 | A gift set to inactive stays on the wheels it is on and looks as before, but the wheel never stops on it. Gifts won before can still be collected. |
| D47 | 2027-01-02 | Central Coordinators may pause a running campaign of their own dealers and resume it. Nothing else about a campaign changes for them. |
| D48 | 2027-01-02 | Dealer staff see the answers to a campaign's extra questions, for customers of their own dealers. |
| D49 | 2027-01-02 | Used SMS codes and ended customer sessions are deleted after 7 days. |
| D50 | 2027-01-02 | Branding can set the most that may be won per day for a gift. When it is reached, the gift is greyed out until the next day. |
| D51 | 2027-01-02 | No WhatsApp reminder for uncollected gifts for now. |

## Defaults awaiting confirmation

| ID | Default | Reason |
|---|---|---|
| P1 | Every in-stock gift has an equal chance of winning | The spec asks for this until a policy is approved |
| P2 | Only Indian mobile numbers are accepted | Dealers are in India; not stated in the spec |
| P3 | Available stock also subtracts issued stock | The spec's example formula leaves it out, which would return collected gifts to stock |
| P4 | Dealer Coordinators can mark gifts issued but not cancel a reservation. Central Coordinators can do both. Who manages stock: replaced by D16. | The spec requires cancellation to be authorised but does not say by whom |
| P5 | Prisma 7, not 8 | Prisma 8 has MySQL in early access and refuses MySQL older than 8.4 |
| P6 | TypeScript 5.9, not 7 | Chosen for compatibility with NestJS decorators; 7 has not been tried |
| P7 | A customer who registers at one dealer cannot move to another dealer in that campaign, even before spinning | Strict reading of D5 |
| P8 | A Dealer Coordinator has exactly one dealer. A Central Coordinator has one or more, chosen by a Super Admin. | The spec says "their assigned dealer" and "permitted dealers" |
| P9 | Admin sessions end after 12 hours, or 2 hours without use | The spec asks for expiry but gives no times |
| P10 | Customer codes last 5 minutes, 5 tries, 30 seconds between sends, 5 sends an hour per number, 300 an hour per connection | The spec asks for limits but gives no numbers. Changeable in `.env` |
| P11 | Campaigns start and complete by date. A completed or archived campaign cannot be changed or reopened. The start is fixed once it has started. | The spec lists statuses but no rules for moving between them |
| P12 | At most 12 active gifts on a wheel | More than that cannot be read on a phone |
| P13 | Replaced by D13 to D15. Was: only Super Admins manage dealers, gifts, campaigns and wheel set-up. Branding Admins manage the look, gift pictures and terms. | The spec says "Super Admin or authorized users" without naming others |
| P14 | A stock count includes gifts reserved for winners and cannot go below them. A reason is required. | They are still at the dealer; the spec does not define a count |
| P15 | A finished campaign takes no new stock or transfers, but can still be counted and its gifts collected or cancelled | The spec does not say |
| P16 | A customer whose gift is cancelled or not collected in time cannot spin again in that campaign | Strict reading of D5 |
| P17 | Issued and cancelled gifts cannot be changed back | The spec lists no way back |
| P18 | A QR code opens the campaign page of one dealer. The campaign page in admin has one printable poster per dealer. The `qr_codes` table is not used yet. | The spec lists the table only |
| P19 | A customer who registered but did not spin can return to the same dealer, verify again and spin | Otherwise a lost connection would cost them their turn |
| P20 | A customer who has spun cannot get another code in that campaign. They see the result until they press Finish or the 30-minute session ends; staff can find it by reference, name or number. | Strict reading of D5 |
| P21 | Everyone who spins wins a gift. If nothing is in stock, nobody can spin. | The spec has no "no prize" result |
| P22 | The lead is saved, and queued for Salesforce, at registration rather than after the spin | A customer who leaves before spinning is still a lead |
| P23 | A lead is sent straight after the spin, or 10 minutes after registration if there is no spin. A later spin updates the same lead. | The gift should arrive with the lead |
| P24 | Lead mapping to start with: `LastName` full name, `Company` "Individual", `MobilePhone` 10 digits, `City`, `LeadSource` "Customer Event", `Lead_Date__c`, `Remarks__c` a summary with everything else. Changeable in the admin site. | Uses only fields that exist on the ARS Lead object; `Company` is required |
| P25 | A new external ID field is made for Big Day. `Heroku_Lead_Id__c`, the only one on Lead, is not used. | Its name suggests another integration fills it |
| P26 | A lead is tried 8 times, over about 10 hours, then waits for a Super Admin to retry it. Central Coordinators can see their dealers' leads but not send or retry. | The spec asks for a limit and authorised retry |
| P27 | Replaced by D17. Was: mobile numbers stay masked in reports and downloads, for every role | The spec asks for masking in lists and does not mention downloads |
| P28 | Downloads are CSV files that open in Excel, at most 20,000 lines each, and every download is recorded in the audit log | The spec allows CSV or Excel; the limit suits shared hosting |
| P29 | The audit log and user activity are for Super Admins only. The Salesforce report is for Super Admins and Central Coordinators. Branding Admins see campaigns and gifts, but no customers, stock or reports. | Follows the spec's report lists per role |
| P30 | "Customers" counts registrations, so a person in two campaigns counts twice. There is one home page that changes with the role, instead of three addresses. | The spec asks for totals without defining them, and only suggests the addresses |
| P31 | Pictures are kept in the database | The host does not promise to keep files |
| P32 | The API makes its tables at start, creates the first Super Admin from two settings, and sends leads every 5 minutes by itself | The host has no command line and no cron |
| P33 | WhatsApp codes use the approved template `wa_login_otp_v1` in English, and go to the admin's own mobile number | The Approval System and Power BI website use it; the CMS code was not on this computer |
| P34 | With Google, an admin is recognised by the email address in their user record. No record, no entry | The spec has no Google sign-in; the address is already optional there |
| P35 | Replaced by D34 and P38. Was: design: blue and red from the ARS logo on steel grey. Customers see the wheel rising over a horizon with the logo's red blade, and the three steps counted. Admin has a grouped blue menu and flat white panels. Fonts stay Montserrat and DM Sans. Colours set under Branding still decide the customer pages. The main colour now fills the top of the page, and buttons on it use black or white instead | The user left the look open |
| P36 | Deleting a customer returns a waiting gift to stock; a gift already given stays counted as given. The number can then take part again. Deleting a gift also deletes the entries of customers who won it. Stock moved from a deleted dealer stays with the other dealer | Stock must keep agreeing with its history |
| P37 | Settings saved in the admin site come before those on the hosting page. Secrets are encrypted and never shown again. A changed relay or Salesforce address needs its secret again. The last way for a Super Admin to sign in cannot be switched off. `IGNORE_SAVED_SETTINGS=true` on the hosting page is the way back in | Safety of the accounts and of the site |
| P38 | The scene and its navy are always ARS. Branding colours now mean: main colour the buttons, second colour the pointer, page background the panel with gifts and instructions, wheel colours the wheel, winner colour the box with the reference. The admin site has the same navy, a banner on the home page and white panels. A gift that was cancelled or not collected in time is shown without the celebration | The user's pictures cover the customer screens only |
| P39 | The gift pictures are drawings, not photos of the real gifts. Eleven can be chosen when adding a gift; real photos can still be uploaded. Existing gifts keep their picture | No photos of the gifts were supplied |
| P40 | A page opens in the language of the poster that was scanned, or else the one chosen before on that phone, or else the phone's own, or else English | The user asked for a choice, not for how the first one is made |
| P41 | Answers to choice questions are stored and sent to Salesforce in English, whatever the customer saw. Dealer names, and a gift name given for one campaign only, are shown as typed | Reports must add up across languages |
| P42 | Body text in the four languages uses the fonts of the phone. Only Tamil headings use a font from the site | Nothing extra to download; phones in India have these fonts |
| P43 | The message goes out when staff mark the gift as given, through CEOITBox (D27), in English, and is off until a Super Admin switches it on. It is not repeated by itself if it may have arrived. All who can give gifts can send it again | The user asked for the message, not for how it is sent |
| P44 | Its buttons lead to `/join` and `/website` on this site, which lead on to links saved under Settings | WhatsApp is reported to refuse template buttons that link to WhatsApp, and the links can then change without a new approval |
| P45 | "Start now" on a scheduled campaign moves its start to that moment, and the audit log keeps the old one. A draft with a later start still has to be scheduled first. Starting with dealers that have no stock is allowed, with a warning | A scheduled campaign could not be started early at all |
| P46 | Who saves over somebody else's change to a campaign, its dealers or its wheel is told first, keeps what they typed, and may still save their version. Other forms: the last save wins | Nobody should lose work without knowing |
| P47 | The name shown for a won gift, and in its WhatsApp message, is the one given in that campaign, not a later one | Staff compare it with the person at the counter |
| P48 | Filters and page of a list stand in the address; the search text does not | Back, refresh and links keep them. A search can be a name or number |
| P49 | Gift stock follows the defaults in section 5 of the [plan](documentation/GIFT_STOCK_PLAN.md), among them: only good gifts of a delivery become available, prices are for Branding and Super Admins only, and a purchase needs no draft | The specification leaves these open |
| P50 | Branding sees who got a gift without a spin, with the mobile number, and all gift stock reports, but not the customers who played. Changes P29 | Branding answers for these gifts; the specification asks for the reports |
| P51 | Customers and Salesforce lists can be searched by mobile number, within a coordinator's own dealers. The home page shows failed customer codes of the last 24 hours, campaigns without gifts in stock, and a wrong `TRUST_PROXY_HOPS` | Gaps M1, M4, M6 and M7 of the feature audit, which need no decision |
| P52 | Staff may choose the campaign code; left empty, the app makes one of 6 signs, without vowels and signs that look alike. Existing codes stay. A QR code still opens the campaign directly; the poster prints the code and the main address instead of the long link. An older campaign with several dealers asks which one | The user asked for the code page, not for these details. Printed QR codes must keep working |
| P53 | When only inactive gifts are left, they are greyed out too, so that nobody is invited to spin for a gift that cannot be won. A campaign with only inactive gifts cannot start | D46 does not say, and the customer would register for nothing |
| P54 | The limit per day is counted per campaign and dealer from midnight in India. A gift that was won and then cancelled still counts for that day | D50 does not say |
| P55 | The 7 days of D49 can be changed under Settings, Signing in and codes. Admin codes hold no mobile number and are kept | D33 |
| P56 | In an older campaign with several dealers, a Central Coordinator can pause only if all of them are theirs | Dealers are kept apart (D9) |
| P57 | Dealers and users are imported from CSV files only. Existing ones, known by code or mobile number, change only if that is ticked; empty cells change nothing. Lines with mistakes are left out, the others are saved. Super Admins cannot be added or changed by a file | The user asked for the import and has not answered the two questions in Q18 |
| P58 | A campaign is copied to chosen dealers, one draft each, with details, questions, terms, translations, look and wheel. Stock, customers and inactive gifts are not copied. Copies may share a name, so lists and choices show the dealer too | One campaign has one dealer (D39), and there will be more than 100 |
| P59 | Gifts for many campaigns are entered as the number each should have, counting gifts already won there; a campaign gets only what it lacks. If in-house stock is too small for all, nothing is given. Campaigns that cannot be scheduled or started are left out and named. Requests of coordinators are not answered by this; that stays on the campaign's page | The user asked for one screen for both, not for these details |

## Old v3 page

Decisions E1 to E9 described the single-file wheel and its Apps Script register. Replaced by D2. The file is kept for reference.
