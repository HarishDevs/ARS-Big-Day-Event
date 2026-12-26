# Implementation plan

Source: [MASTER_SPEC.md](BRD/MASTER_SPEC.md). Status: [PROGRESS.md](PROGRESS.md). Last updated: 2026-12-25.

## What existed

One file, `ARS_Big_Day_Spin_Wheel_v3.html`: a front end for a Google Apps Script backend that is not here.

- **Reused so far:** logo, icon, fonts, colours.
- **To reuse in Phase 5:** wheel drawing, spin animation, sounds, confetti and gift pictures.
- **Not reused:** its backend calls, booth codes and stock handling. The file stays as a reference.

## Architecture

- `apps/web`: Next.js, built as a self-contained server folder. Talks only to the API.
- `apps/api`: NestJS, one module per business area. The only part that touches the database.
- `packages/database`: Prisma schema, migrations, database client.
- `packages/validation`, `packages/shared-types`: rules, roles and API shapes used by both apps.

### Fitting GoDaddy Deluxe

GoDaddy's help pages list 1 CPU core, 1 GB RAM, 30 entry processes and 30 MySQL connections for this plan. They also describe a "Setup Node.js App" screen. None of this is checked on the real account yet.

| Limit | Design |
|---|---|
| Few database connections | 5 per API process, set by `DATABASE_POOL_SIZE` |
| No Redis | Rate limits, job locks and the Salesforce queue are MySQL tables |
| Processes may be stopped when idle | Nothing important lives in memory. The API runs the queue every 5 minutes (D20). |
| Low memory | Prisma without its separate engine; images resized on upload. Measured idle on Windows: API 152 MB, web 98 MB. |
| Builds may exceed limits | Build elsewhere and upload the result |

If the account cannot run two Node.js apps, the choices are to serve the web app as static files or move to a VPS.

## How the critical rules are enforced

| Rule | Enforced by |
|---|---|
| One participation per mobile per campaign | `UNIQUE(campaign_id, mobile_lookup_hash)` |
| Stock never negative or inconsistent | Two CHECK constraints on `dealer_gift_inventory` |
| No overselling | Reservation is `UPDATE ... WHERE available > 0` in the spin transaction; if it changes no row, that gift is out and another eligible gift is drawn |
| One spin, one issuance | Unique keys on `spin_results` and `gift_issuances` |
| No double deduction | Collection moves reserved to issued; `available` is untouched |
| Each stock event applied once | Unique `idempotency_key` in the ledger |
| Dealer isolation | API guard takes the dealers from the signed-in user, never from the request |
| Salesforce cannot block a customer | Queue row saved in the registration transaction; sent later |

Stock formula. The spec's example leaves out issued stock, which would make a gift available again after collection, so it is included here:

`available = allocated + received + transfer in - transfer out + adjusted - reserved - issued`

## Phases

| Phase | Work | Needed from ARS |
|---|---|---|
| 1 Foundation | Monorepo, schema, migration, API and web base | - |
| 2 Authentication | Customer SMS OTP, Firebase admin sign-in, users, roles, dealer isolation, rate limits, audit | Firebase project; SMS provider for live messages |
| 3 Master data | Dealers, campaigns, gifts, wheel set-up, branding, image upload | - |
| 4 Inventory | Allocation, ledger, adjustments, transfers, reservation, collection, cancellation | - |
| 5 Customer app | Landing, registration, wheel, winning engine, result | Registration fields, terms |
| 6 Salesforce | OAuth, field mapping, queue worker, retry, monitoring | Lead field API names, connected app |
| 7 Dashboards | Coordinator, branding, Super Admin, reports, exports | - |
| 8 Hardening | End-to-end, security, load and data-integrity tests | - |
| 9 Deployment | Hosting check, domains, SSL, backups, handover | GoDaddy Node.js Hosting |

**The hosting check should happen now, not in Phase 9,** because a missing feature would change the design.
