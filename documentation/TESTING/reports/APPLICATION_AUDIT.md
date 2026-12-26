# Application audit, 2026-12-26

How the app is built and what the audit covered. Findings are in the [bug report](BUG_REPORT.md); the outcome is in the [final report](FINAL_QA_REPORT.md).

## What it is

| Part | Details |
|---|---|
| Website | Next.js 16, React 19. Customer page `/c/[campaign]/[dealer]`, admin site `/admin` |
| API | NestJS 12, 61 routes under `/api/v1`. On the host, website and API are one process |
| Database | MySQL 8, Prisma 7 |
| Sign-in | Customers: SMS code. Admins: SMS or WhatsApp code, Firebase phone code, Google |
| Outside services | SmartPing through a relay on cPanel, CEOITBox, Firebase, Salesforce (switched off) |
| Roles | Super Admin, Central Coordinator, Dealer Coordinator, Branding Admin |

The app sends no email. The only uploads are pictures; the only downloads are reports for Excel and the QR posters.

## Main paths

1. **Customer:** campaign page, mobile number, code, details, spin, result. The server picks the gift and reserves it.
2. **Gift:** reserved, then given or cancelled, or it expires. A cancelled gift goes back to the stock.
3. **Campaign:** draft, scheduled, active, paused, completed, archived. Dates start and end it.
4. **Stock:** first stock, receipt, count, move between dealers. Every change is written to the history.
5. **Salesforce:** each registration waits in a queue and is sent later. A failure never stops a customer.

## How the audit was done

- All of the API and website code was read.
- A new Playwright suite runs the finished app, as on the host, against a database of its own.
- The existing API, database, browser, relay and load tests were run again.
- **The live site was not tested**, and its data was not touched. No SMS was sent and Salesforce was not contacted.
