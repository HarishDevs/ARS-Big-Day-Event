# Final run, 2026-12-26

Everything was run again on the finished code after the last fix.

| Suite | Result |
|---|---|
| Playwright | 83 of 84 passed |
| API, database, input rules, package | 166 of 166 passed |
| Older browser test | 6 of 6 passed |
| SMS relay | 2 of 2 passed |
| Load test | 96 of 96 gifts won, stock agreed |

## The one that failed

"Customer wins a gift and the coordinator hands it over" in Firefox: after "Finish", the page took 20 seconds to come back, longer than the test waits.

- The recording shows the 20 seconds passed **before the browser sent the request**. The app then answered in 75 ms.
- The same happened in earlier runs with other tests and browsers (10 seconds, answered in 15 ms). Once, a separate small program that did not use the app stopped for 10 seconds too.
- Repeated five times straight after: 5 of 5 passed.

So the delay came from this computer, not from the app. What caused it there is not known. The computer had about 1 GB of memory free, with many other programs open. No limit was raised and no test was weakened or skipped.

## Did the tests find the bugs?

The new regression tests were also run against the old code: the tests for BUG-005, 006, 007, 012 and 013 failed there, as they should. The tests for BUG-001 to 004, 008, 009 and 014 failed before their fixes. BUG-010 was measured: 34 of 573 sign-ins failed before, 0 of 265 after.
