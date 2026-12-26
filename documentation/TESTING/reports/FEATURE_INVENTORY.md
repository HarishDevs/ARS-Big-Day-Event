# Features, 2026-12-26

"Pass" means an automated test ran it and it passed on this date. "Blocked" means it needs a real outside service. Bug numbers refer to the [bug report](BUG_REPORT.md); fixed ones passed again.

SA = Super Admin, CC = Central Coordinator, DC = Dealer Coordinator, BA = Branding Admin.

| Module | Feature | Route | Role | Expected | Status | Issues |
|---|---|---|---|---|---|---|
| Customer | Campaign page and its states | `/c/…` | Visitor | Shows the wheel, or why it is closed | Pass | |
| Customer | Code by SMS | `/c/…` | Visitor | One code, limited tries and resends | Pass (stand-in) | BUG-007 |
| Customer | Registration | `/c/…` | Customer | Name, consent and the campaign's questions are checked | Pass | BUG-013 |
| Customer | Spin and result | `/c/…` | Customer | One spin; gift in stock; the same result after a refresh | Pass | |
| Sign-in | Code by SMS | `/admin/login` | Admin | Only active admins get in | Pass (stand-in) | BUG-010, 011 |
| Sign-in | Code by WhatsApp | `/admin/login` | Admin | As SMS | Pass (stand-in) | |
| Sign-in | Google, Firebase phone | `/admin/login` | Admin | Only a proven number or address on the user list | API part passes; real service blocked | |
| Sign-in | Session end, sign out | `/admin` | Admin | Ends at once, for that browser only | Pass | BUG-008 |
| Home | Totals, chart, what campaigns need | `/admin` | All | Agrees with the database, own dealers only | Pass | |
| Gift collection | List, give, cancel | `/admin/collections` | SA, CC, DC (no cancel) | Once only, stock follows | Pass | BUG-006 |
| Stock | List, add, count, move | `/admin/stock` | SA, CC, DC (no move) | Never below zero, history written | Pass | BUG-004, 005, 012 |
| Stock | History, check records | `/admin/stock/history` | SA, CC, DC | History adds up to the stock | Pass | |
| Campaigns | Add, edit, dealers, wheel, status | `/admin/campaigns` | SA, BA; others look | Cannot start until complete | Pass | BUG-003 |
| Campaigns | QR posters | `/admin/campaigns/[id]/qr` | All who see campaigns | One per dealer | Pass on screen; printing by hand | |
| Gifts | List, add, edit, picture | `/admin/gifts` | SA, BA; others look | Unique code, real pictures only | Pass | |
| Dealers | List, add, edit | `/admin/dealers` | SA, BA; others look | Unique code | Pass | BUG-001 |
| Branding | Look, message, terms | `/admin/branding` | SA, BA | Reaches the customer page | Pass | |
| Users | List, add, edit, switch off | `/admin/users` | SA | Unique number, dealers fit the role | Pass | |
| Reports | Six reports, filters, download | `/admin/reports/…` | By report | Own dealers only | Pass | BUG-002 |
| Salesforce | Settings, leads, retry | `/admin/salesforce` | SA; CC looks | Queue survives failure | Pass (stand-in); real service blocked | |
| System | Health, start-up, updates | `/api/v1/health` | Anyone | Answers when the database does | Pass | |
