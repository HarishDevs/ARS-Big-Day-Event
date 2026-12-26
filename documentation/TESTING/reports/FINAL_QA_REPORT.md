# Final test report, 2026-12-26

Version 0.15.0. Details: [bugs](BUG_REPORT.md), [coverage](TEST_COVERAGE_REPORT.md), [final run](REGRESSION_REPORT.md), [features](FEATURE_INVENTORY.md), [security](SECURITY_AUDIT.md), [speed](PERFORMANCE_REPORT.md), [accessibility](ACCESSIBILITY_REPORT.md), [how it was done](APPLICATION_AUDIT.md).

## Summary

- **14 problems found: 13 fixed, 1 not fixed** (low severity, accepted by the owner).
- 258 test runs in the final run: 257 passed, 1 failed because this computer stalled. It passed 5 of 5 times when repeated.
- No way was found into the app, to another dealer's data, or to a chosen gift.
- **Not ready to be called production-ready yet:** some checks can only be done on the live site or by the owner. They are listed below.

| Severity | Found | Fixed | Open |
|---|---|---|---|
| P0 critical | 0 | 0 | 0 |
| P1 high | 2 | 2 | 0 |
| P2 medium | 3 | 3 | 0 |
| P3 low | 5 | 4 | 1 |
| P4 cosmetic | 4 | 4 | 0 |
| **All** | **14** | **13** | **1** |

## By module

The runs of the Playwright suite. API and database tests (166, all passed) come on top.

| Module | Total | Passed | Failed | Blocked | Status |
|---|---|---|---|---|---|
| Authentication | 14 | 14 | 0 | Real Google, Firebase, SMS, WhatsApp | Pass with stand-ins |
| Dashboard, reports and other workflows | 16 | 15 | 1 | Real Salesforce | Pass; the failure was this computer |
| Users, dealers, gifts, campaigns, branding | 11 | 11 | 0 | | Pass |
| Roles | 5 | 5 | 0 | | Pass |
| API | 10 | 10 | 0 | | Pass |
| Security | 9 | 9 | 0 | | Pass |
| Screen sizes | 7 | 7 | 0 | Real phones | Pass |
| Accessibility | 4 | 4 | 0 | Screen readers | Pass |
| Speed | 1 | 1 | 0 | GoDaddy | Pass on this computer |
| Regression | 7 | 7 | 0 | | Pass |

## Before the first real campaign

| Check | Who | Status |
|---|---|---|
| Put version 0.15.0 on the live site, then `npm run smoke` | Owner, then Claude | To do |
| Play once on a real Android phone and an iPhone | Owner | To do |
| `TRUST_PROXY_HOPS=1` on GoDaddy | Owner | Not confirmed |
| SmartPing password changed | Owner | Not confirmed |
| Backups of the live database (Q13) | Owner, with GoDaddy | Open |
| Start with an empty database (Q14) | Owner | Open |
| Approved consent and privacy wording (Q9) | Owner | Open |
| Decision on BUG-011 | Owner | Done: left as it is (D31) |

No database change was needed for any fix, so going back to 0.14.0 is safe.
