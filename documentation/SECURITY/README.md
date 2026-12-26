# Security

| Risk | Protection |
|---|---|
| Guessing a customer code | 5 tries per code, counted before checking, plus hourly limits per number and connection |
| Reusing a code | Marked used in the transaction that opens the session |
| Forged admin sign-in | Firebase signature, project, expiry, phone method and sign-in within 10 minutes are all checked |
| Stolen database | Session tokens and codes are stored as hashes; mobile numbers are encrypted |
| Requests forged by other websites | HttpOnly, SameSite cookies and a required matching `Origin` |
| Seeing another dealer's data | Dealers come from the signed-in user on every request; others answer "not found" |
| Giving a gift twice, or stock going missing | One conditional update decides who gets it; every change is in the history and the audit log with the person's name |
| Choosing or repeating a win from the browser | The API picks the gift from live stock with a secure random number; the request carries no gift, and one participation has one result |
| The next person on a shared tablet seeing a customer's result | Finish ends the session and clears the page. Without it the session ends after 30 minutes |
| Leaking the Salesforce secret or customer details | The secret is only in `.env` and is sent only to an address ending in `.my.salesforce.com`; redirects are refused; names and numbers are removed from saved error messages |
| Reports or downloads showing too much | The dealer limit and permission are checked in the API for each report; numbers are masked on screen and full only in downloads (D17); each download is in the audit log, without the search text. Downloaded files are outside our control, so staff must keep them safe |
| A customer name that runs as a formula in Excel | Text that starts like a formula is marked as text in downloads |
| Forgetting to protect a route | A route without an access rule refuses everybody |
| A role reaching a route it should not | A test tries every route as every role, and fails if a route is missing from its table |
| Foreign code or data leaving through a page | The website's content security policy names the addresses it may load from and send to. It allows inline scripts, which Next.js needs for pages built ahead of time |
| Harmful uploads | Type and size are read from the bytes. SVG is refused. Pictures are kept in the database and served with their checked type, `nosniff` and a sandbox policy |
| Losing all administrators | The last active Super Admin cannot be removed |
| Test features in production | The API refuses to start with the emulator or file SMS sender when `NODE_ENV=production` |

## Before going live

- Set `NODE_ENV=production`. The protections in the last row, and secure cookies, depend on it.
- Set `TRUST_PROXY_HOPS` to match the host, or per-connection limits will count everyone as one.
- The Firebase project is shared with ARS CMS, the Power BI website and the Approval System (D19). Signing in here adds the person to that project, so each of them must check its own user list, as our API does. Settings such as the SMS regions affect them all.
- In Firebase: allow only our domains, turn on phone sign-in, and limit SMS to India.
- Decide how long to keep used codes and ended customer sessions (Q12 in `MEMORY.md`).
- The public campaign page has no request limit of its own. Use the host's protection against floods.
- Check admin sign-in with the real Firebase project: its reCAPTCHA has not been tried with the security policy.
- Backups hold names and encrypted numbers but not the keys. Keep both private, and apart from each other.
- Back up `MOBILE_HASH_KEY` and `MOBILE_ENCRYPTION_KEY` somewhere other than the server.
