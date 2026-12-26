# Security audit, 2026-12-26

No way was found to get in, to see another dealer's data or to change the winner. One small weakness remains, accepted by the owner: BUG-011.

| Checked | Result | Where |
|---|---|---|
| Every route as every role, signed out and as a customer | Refused where it should be | `apps/api/src/access.test.ts` |
| Another dealer's data by changed address, filter, report, download or request | 404 every time | `permissions/roles.spec.ts` |
| SQL injection in searches and filters | None. BUG-001 was wildcards only | `api/robustness.spec.ts` |
| Script in names, terms and messages (XSS) | Shown as text on all pages tried | `security/security.spec.ts` |
| Changes sent from another website (CSRF) | 403 | `security/security.spec.ts` |
| Session cookies | Not readable by scripts, `SameSite=Lax`, end after 30 minutes for customers | `security/security.spec.ts` |
| `Secure` on cookies, HTTPS only | Set in production mode; tests run without HTTPS | code, `npm run smoke` |
| Codes: wrong, expired, used, guessed at once | Refused; locked after 5 tries | `authentication/admin.spec.ts`, API tests |
| Switched-off user | Out at once, gets no new code | `authentication/admin.spec.ts` |
| Limits on codes and sign-ins | Work, counted in the database | API tests |
| Choosing the gift from the browser | Ignored | `security/security.spec.ts` |
| Uploads: page, SVG, program, damaged, too large | Refused | `security/security.spec.ts` |
| Error replies | No technical details | `api/robustness.spec.ts` |
| Headers: content policy, framing, file types | Present | `security/security.spec.ts` |
| Sending visitors to another site | Not possible | `security/security.spec.ts` |
| Known weaknesses in packages (`npm audit`) | 0, including development packages | 2026-12-26 |
| Formulas in downloads | Made harmless | API tests |

## Open

- **BUG-011:** whether a number is an admin's can be guessed from the reply time, or from an error while the gateway is down. The owner chose to leave it (D31).
- **`TRUST_PROXY_HOPS`** must be 1 on the live site. If it is not, all visitors share one limit. Not confirmed.
- **The SmartPing password** was shared in chat. Whether it was changed is not confirmed.
- **Firebase project shared with other systems:** anyone can make an account there. Big Day checks its own user list; whether the others do is not known (Q2).
- Used codes and ended customer sessions are kept without end (Q12).

The live site was not attacked or probed. This audit is not a penetration test by an outside party.
