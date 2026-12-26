# Bugs found in the audit of 2026-12-26

Thirteen bugs were proven and fixed in the source. Each has a test that was seen to fail on the old code and passes now; BUG-010 was measured under load before and after. One weakness was accepted by the owner (D31).

Severity: P0 critical, P1 high, P2 medium, P3 low, P4 cosmetic. "How to see it" is on version 0.14.0.

| ID | Severity | Where | Status |
|---|---|---|---|
| BUG-001 | P3 | Search in every list | Fixed |
| BUG-002 | P3 | Report "Campaigns and dealers" | Fixed |
| BUG-003 | P2 | Campaign dates | Fixed |
| BUG-004 | P2 | Adding, counting and moving stock | Fixed |
| BUG-005 | P1 | Counting stock | Fixed |
| BUG-006 | P3 | Every list with pages | Fixed |
| BUG-007 | P2 | Customer code | Fixed |
| BUG-008 | P3 | Every admin page | Fixed |
| BUG-009 | P4 | Every admin page | Fixed |
| BUG-010 | P1 | Admin sign-in; the same gap in ten other places | Fixed |
| BUG-011 | P3 | Asking for an admin code | Accepted by the owner, not fixed |
| BUG-012 | P4 | Stock forms | Fixed |
| BUG-013 | P4 | Customer steps | Fixed |
| BUG-014 | P4 | Every page, in Firefox | Fixed |

## BUG-001: `%` and `_` in a search match everything

- **Route, role:** all admin lists except the performance report; every admin.
- **How to see it:** search for `%` in Dealers. Expected: names with a % sign. Actual: all dealers.
- **Cause:** the text went into a SQL `LIKE` without escaping. This was not an injection: values were always passed separately.
- **Fix:** `literal()` in `common/list.ts`, used by every search. **Test:** `api/robustness.spec.ts`.

## BUG-002: a huge page number gives an error 500

- **Route, role:** `GET /admin/reports/performance?page=9007199254740991`; anyone who may see reports.
- **Expected:** a message or an empty page. **Actual:** 500, because the row number is too large for MySQL.
- **Fix:** page numbers stop at 1,000,000. **Test:** `api/robustness.spec.ts`.

## BUG-003: impossible campaign dates are saved as others, or give an error 500

- **Route, role:** `POST` and `PUT /admin/campaigns`; Super Admin, Branding Admin.
- **How to see it:** start in the year 0001. Expected: refused. Actual: saved as 2001. An end after the year 9999 gave a 500.
- **Cause:** MySQL reads small years as two-digit years, and nothing checked the range.
- **Fix:** years 2000 to 2099 only. **Test:** `api/robustness.spec.ts`.

## BUG-004: repeating a stock change with a different number says "saved", but it is not

- **Route, role:** `POST /admin/inventory/add`, `/count`, `/transfers`; Super Admin, coordinators.
- **How to see it:** add 5; the connection drops after it was saved. Change it to 50 in the same form and press Save. Expected: the truth. Actual: "Added 50", while 5 were added.
- **Cause:** a repeated request was recognised by its ID only; the number was not compared.
- **Fix:** another number is refused with "This was already saved with a different number". Repeating the same number still counts once. **Test:** `api/robustness.spec.ts`.

## BUG-005: a space in the stock count sets the stock to 0

- **Route, role:** `/admin/stock`, Count; Super Admin, coordinators.
- **How to see it:** type a space as the count, give a reason, press Save. Expected: "Enter a whole number". Actual: the stock becomes 0 and customers can no longer win the gift. `1e3` counted as 1000.
- **Cause:** `Number(" ")` is 0 in JavaScript.
- **Fix:** digits only. **Test:** `regression/bugs.spec.ts`.

## BUG-006: an empty page after the last item of the last page goes away

- **How to see it:** 26 active dealers, filter Active, page 2, switch the only one off. Expected: page 1. Actual: an empty list and "Page 2 of 1". The same happens in Gift collection when the last waiting gift of a page is handed over.
- **Fix:** the list goes to the last page there is. **Test:** `regression/bugs.spec.ts`.

## BUG-007: a lost connection right after the code costs the customer another code

- **Route, role:** `/c/[campaign]/[dealer]`; customer.
- **How to see it:** the code is accepted, but the connection drops before the next request. Press Continue again. Expected: go on. Actual: the code "can no longer be used".
- **Fix:** the page remembers that the code was accepted and only asks for the next step. **Test:** `regression/bugs.spec.ts`.

## BUG-008: nothing leads to the sign-in page when the session ends on an open page

- **How to see it:** leave a list open until the session ends, then search. Expected: a way to sign in. Actual: "Please sign in." with a "Try again" that cannot work.
- **Fix:** every admin page now shows "Your session has ended. Sign in to continue." What was typed stays. **Test:** `authentication/admin.spec.ts`.

## BUG-009: all admin pages have the same title

- **Expected:** a title per page, for browser tabs and screen readers (WCAG 2.4.2). **Actual:** "Admin" everywhere.
- **Fix:** a title per section. **Test:** `regression/bugs.spec.ts`.

## BUG-010: some admin sign-ins fail when several people sign in at once

- **Route, role:** `POST /admin/auth/otp/verify`; every admin.
- **How to see it:** 12 sign-ins at a time. Expected: all succeed. Actual: 34 of 573 failed with "Something went wrong", and the code was used up.
- **Cause:** a sign-in clears old sessions and adds a new one. MySQL can stop one of two such changes (a deadlock, `P2034`) and expects it to be repeated. Other parts of the app did that; sign-in did not, and neither did sign-out, customer codes, dealers, gifts, pictures, branding, new campaigns, campaign dates and the Salesforce settings.
- **Fix:** the existing `retryDeadlock` now covers them all. They only touch the database and are undone completely first, so repeating is safe.
- **Test:** `regression/bugs.spec.ts` signs in 120 people. The same load after the fix: 265 of 265.

## BUG-011 (accepted on 2026-12-26, D31): a patient stranger can find out whether a number belongs to an admin

- **Route:** `POST /admin/auth/otp/send`.
- **What happens:** the words are the same for every number, but for a real admin the reply waits for the SMS gateway, so it is slower. If the gateway fails, only a real admin's number gives an error.
- **Effect:** small. It does not let anyone in, and an address may ask only 30 times in 15 minutes.
- **Why it is not fixed:** the sure way is to answer before the SMS is sent. Then an admin is no longer told when the SMS could not be sent. That is a choice for the owner.
- **Decision:** the owner chose to leave it, so that admins are still told when their code could not be sent.

## BUG-012: a stock form opened right after saving shows the old numbers

- **How to see it:** on a slow connection add 5 to 10, then open "Move" at once. Expected: 15 available. Actual: 10, and moving 12 is refused.
- **Cause:** the form kept a copy of the row from before the list was loaded again. No stock was ever wrong.
- **Fix:** the form follows the list. **Test:** `regression/bugs.spec.ts`.

## BUG-013: very early typing can be lost when a customer step opens

- **Cause:** the page moved the focus to the step's title just after drawing it. On a slow phone that can take it from a box that was already tapped.
- **Fix:** the focus moves before drawing. **Test:** `regression/bugs.spec.ts`.

## BUG-014: Firefox reports a blocked script on every page

- **Effect:** none for people; it hides real errors in the browser's log.
- **Cause:** the library that checks forms (Zod) tries out `eval`, which our security policy forbids.
- **Fix:** Zod's own setting for this, in the browser only. The security policy is unchanged. **Test:** all Firefox tests fail on such an error.

## Noticed, not bugs

- When two admins edit the same campaign, dealer or gift, the last one to save wins, without a warning.
- Leaving a form with unsaved text gives no warning.
- Branding offers the 100 newest campaigns only.
- If a person registers with another name in a later campaign, older entries keep their own name in the lead, but the customer record shows the newest.
- On a 1366-pixel screen, dates in lists wrap over three lines when dealer names are very long.
