# Testing

Every suite uses databases of its own, ending in `_test`, and removes and rebuilds them. None touches `bigday_dev`, sends an SMS or contacts Salesforce.

| Command | What it does | Needs |
|---|---|---|
| `npm run build` | Always first: the tests run the built code | |
| `npm test` | 261 tests: validation, database rules, API | The database (`npm run db:up`) |
| `npm run test:relay` | 2 tests: the SMS relay in real PHP 7.4 and 8.3 | Docker |
| `npm run test:qa` | 177 runs of 112 tests with Playwright: every page, role, form and workflow, attacks, seven screen sizes, accessibility and speed. 5 to 7 minutes | Port 4000 free; browsers from `npx playwright install` |
| `npm run test:e2e` | 6 tests in a real browser, with the built website and the real API | Chrome or Edge; port 4000 free |
| `npm run test:load` | Speed and stock with 30,000 past customers and 100 new ones in a second. About 2 minutes | |

Results of the full audit of 2026-12-26: [final report](reports/FINAL_QA_REPORT.md) and the other files in [reports](reports/).

## The Playwright tests

- They are in `tests/e2e`, by subject. `helpers/server.ts` starts the finished app with the database `bigday_qa_test`; `helpers/bench.ts` makes dealers, campaigns and signed-in people; `helpers/pages.ts` holds what a customer and an admin do.
- All run in Chromium. Those with `@everywhere` in the name also run in Firefox, WebKit (Safari's engine), and as a phone, iPhone and tablet.
- Every test also fails on a script error, a message in the browser's error log or a reply 500.
- After a failure: `npx playwright show-report`. It has a screenshot and a recording of every step. One part only: `npm run test:qa -- security`.
- They run two at a time. More makes a computer with 16 GB so slow that tests run out of time. If one does, look at the times of the requests in the recording before blaming the app, and never raise a limit to hide it.
- On 2026-12-27 the first pages of a run sometimes hung for 10 to 45 seconds. It is this computer: for about 10 seconds after a browser starts, all new local connections wait, also those of an unrelated program, while the server uses almost no processor time. The antivirus (Avast) is suspected, not proven. Such tests stop at `page.goto`; run them again with `--last-failed`.
- For each bug fixed, add a test to `regression/bugs.spec.ts` and see it fail without the fix.

If Windows does not start Playwright's Firefox ("side-by-side configuration is incorrect"), use a container. The version must be that of `@playwright/test`:

```powershell
docker run -d --rm --init --ipc=host --name bigday-qa-firefox -p 127.0.0.1:4555:3000 mcr.microsoft.com/playwright:v1.66.1-noble npx -y playwright@1.66.1 run-server --port 3000 --host 0.0.0.0
```

```powershell
$env:QA_FIREFOX = 'ws://127.0.0.1:4555/'; $env:QA_WEBKIT = 'ws://127.0.0.1:4555/'; npm run test:qa
```

Use the container for WebKit too: its Windows version now and then loses a request ("rewinding of the data stream failed"). On 2026-12-26 that failed the sign-in test twice, while WebKit on Linux passed 42 of 42 and 24,838 direct requests to the server were all answered.

The load test takes `PAST`, `AT_ONCE` and `POOL` (database connections) from the environment.

## Where each requirement is tested

| Spec | Tests |
|---|---|
| 18.1 Customer | `auth.test.ts`, `play.test.ts`, `e2e.test.mjs` |
| 18.2 Spin | `play.test.ts`; equal parts, grey gifts and where the wheel stops: `e2e.test.mjs` |
| 18.3 Inventory | `inventory.test.ts`, `play.test.ts`, `load.mjs`, database tests |
| 18.4 Admin | `access.test.ts` tries every route as every role; `auth`, `master-data` and `reports` tests |
| Deleting (D32), settings (D33) | `deleting.test.ts`, `settings.test.ts`, `modules/super-admin.spec.ts` |
| Languages (D35) | `tests/words.test.mjs`: every text in every language. `workflows/languages.spec.ts`: the whole journey in each, no English left over, 320 pixels wide, posters, and what staff type |
| Campaign code (D45) | `workflows/campaign-code.spec.ts`, and the code tests in `play.test.ts` and `master-data.test.ts` |
| WhatsApp message (D36) | `gift-messages.test.ts`, `gateways.test.ts`, `workflows/thanks.spec.ts` |
| Gift stock, [specification](../BRD/GIFT_STOCK_SPEC.md) scenarios 1 to 8 | `central.test.ts`, `allocations.test.ts`, `returns.test.ts`, `stock-reports.test.ts`, `tests/given-file.test.mjs`; `workflows/buying`, `allocation` and `returns.spec.ts` |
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
