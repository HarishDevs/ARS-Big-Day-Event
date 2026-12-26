# Testing

Every suite uses databases of its own, ending in `_test`, and removes and rebuilds them. None touches `bigday_dev`, sends an SMS or contacts Salesforce.

| Command | What it does | Needs |
|---|---|---|
| `npm run build` | Always first: the tests run the built code | |
| `npm test` | 166 tests: validation, database rules, API | The database (`npm run db:up`) |
| `npm run test:relay` | 2 tests: the SMS relay in real PHP 7.4 and 8.3 | Docker |
| `npm run test:e2e` | 6 tests in a real browser, with the built website and the real API | Chrome or Edge; port 4000 free |
| `npm run test:load` | Speed and stock with 30,000 past customers and 100 new ones in a second. About 2 minutes | |

The load test takes `PAST`, `AT_ONCE` and `POOL` (database connections) from the environment.

## Where each requirement is tested

| Spec | Tests |
|---|---|
| 18.1 Customer | `auth.test.ts`, `play.test.ts`, `e2e.test.mjs` |
| 18.2 Spin | `play.test.ts`; equal parts, grey gifts and where the wheel stops: `e2e.test.mjs` |
| 18.3 Inventory | `inventory.test.ts`, `play.test.ts`, `load.mjs`, database tests |
| 18.4 Admin | `access.test.ts` tries every route as every role; `auth`, `master-data` and `reports` tests |
| 18.5 Salesforce | `salesforce.test.ts`, against a stand-in, including a restart |
| 18.6 Deployment | `migrate.test.ts`, `start.test.ts`, `website.test.ts`, `reach.test.ts`, `tests/unpack.test.mjs`; rehearsed by hand in a container (see [progress](../PROGRESS.md)); `npm run smoke` on the live site |

A new API route makes `access.test.ts` fail until it is added to the table there with the roles that may use it.

## Speed measured on 2026-12-25

On the development computer, with 5 database connections. GoDaddy will be slower and has not been measured.

| What | Result |
|---|---|
| Staff pages, 30,000 customers at 50 dealers | Under 0.35 s, except the campaigns and dealers report for all dealers: 0.6 s |
| Download of 19,373 customers | 4 s |
| 100 customers at once at one dealer with 96 gifts | 96 won, 4 told there is no stock. Slowest request 2.8 s |
| 300 customers in one second | No errors. Slowest request 9 s |
| 300 in one second with a single database connection | 169 were turned away with an error, 96 won 96 gifts. They now get "very busy, please try again" |

Stock and history agreed after each completed run.

## Only possible by hand

Real SMS, real phones and Safari, scanning a printed poster, real Firebase sign-in with its reCAPTCHA check, the real Salesforce, opening a download in Excel, and everything on GoDaddy.
