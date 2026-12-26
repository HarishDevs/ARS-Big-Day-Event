# What the tests cover, 2026-12-26

Counts come from the results files of the final run. "Runs" counts a test once for each browser.

| Suite | Runs | Passed | Failed |
|---|---|---|---|
| Playwright (`npm run test:qa`) | 84 | 83 | 1, see the [regression report](REGRESSION_REPORT.md) |
| API | 140 | 140 | 0 |
| Database rules | 16 | 16 | 0 |
| Input rules | 4 | 4 | 0 |
| Package for the host | 6 | 6 | 0 |
| Older browser test (`npm run test:e2e`) | 6 | 6 | 0 |
| SMS relay, PHP 7.4 and 8.3 | 2 | 2 | 0 |
| **All** | **258** | **257** | **1** |

The load test also ran without errors; see the [speed report](PERFORMANCE_REPORT.md).

## Playwright, by subject

| Subject | Runs | | Browser or device | Runs |
|---|---|---|---|---|
| Authentication | 14 | | Chromium | 69 |
| Workflows | 16 | | Firefox (in a container) | 3 |
| Modules and forms | 11 | | WebKit | 3 |
| API | 10 | | Phone (Pixel 7) | 3 |
| Security | 9 | | iPhone 14 | 3 |
| Screen sizes | 7 | | Tablet (iPad Mini) | 3 |
| Regression | 7 | | | |
| Roles | 5 | | | |
| Accessibility | 4 | | | |
| Speed | 1 | | | |

Seven sizes: 1920x1080, 1366x768, 1280x720, 1024x768, 768x1024, 390x844, 360x800. Screenshots of 360, 768 and 1366 pixels were also looked at by eye.

## Not covered

| What | Why | What is needed |
|---|---|---|
| Real SMS, WhatsApp, Google and Firebase sign-in | Tests use stand-ins and must not send messages | Try each once on the live site |
| Real Salesforce | Not connected yet (Q6) | The connected app and the new field |
| The live site | Its data must not be touched | `npm run smoke` after each update; speed measured on a real phone |
| Real iPhones, Safari and Android phones | None here. WebKit is close to Safari, not the same | Play once on each |
| Code coverage in percent | Not measured | |
| Comparing screenshots automatically | Not set up: the design has just changed | Can be added once the design is approved |
| Screen readers, printing a poster, opening a download in Excel | By hand only | A person |
