# Security

| Risk | Protection |
|---|---|
| Guessing a customer code | 5 tries per code, counted before checking, plus hourly limits per number and connection |
| Reusing a code | Marked used in the transaction that opens the session |
| Forged admin sign-in | Firebase signature, project, expiry, method (phone, or Google with a verified address) and sign-in within 10 minutes are all checked. Accounts with an email and password are refused |
| Finding out who is an admin | Asking for a code gives the same reply and the same limits for every number. A slower reply can still be a hint, because only real admins are sent a message |
| Guessing admin codes | 6 digits, 5 minutes, 5 tries, 5 codes an hour per number; stored as a keyed hash; a customer's code never works for an admin |
| Stolen database | Session tokens and codes are stored as hashes; mobile numbers are encrypted |
| Requests forged by other websites | HttpOnly, SameSite cookies and a required matching `Origin` |
| Seeing another dealer's data | Dealers come from the signed-in user on every request; others answer "not found" |
| Giving a gift twice, or stock going missing | One conditional update decides who gets it; every change is in the history and the audit log with the person's name |
| Choosing or repeating a win from the browser | The API picks the gift from live stock with a secure random number; the request carries no gift, and one participation has one result |
| The next person on a shared tablet seeing a customer's result | Finish ends the session and clears the page. Without it the session ends after 30 minutes |
| Leaking the Salesforce secret or customer details | The secret is in the server's settings, or encrypted in the database if saved under Settings; it is never shown again, and is sent only to an address ending in `.my.salesforce.com`; redirects are refused; names and numbers are removed from saved error messages |
| Deleting by mistake or by a misused account | Super Admins only, after typing the name, which the API checks. The audit log keeps who, when and what, and cannot be deleted. There is no undo: only a backup brings data back |
| Settings that send secrets elsewhere or lock everyone out | Super Admins only. A changed relay or Salesforce address needs its secret again; the last way to sign in cannot be switched off; every change is in the audit log without secrets |
| Reports or downloads showing too much | The dealer limit and permission are checked in the API for each report; staff see full numbers, but only of their own dealers' customers (D17, D29); each download is in the audit log, without the search text. Downloaded files are outside our control, so staff must keep them safe |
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
- In Firebase: allow only our domains, and limit SMS to India if phone codes are used.
- Whoever controls an admin's phone, WhatsApp or Google account can sign in as them. Admins should use two-step verification on Google.
- The CEOITBox key belongs only on the hosting page, and SmartPing's password only in the relay's settings on cPanel, above `public_html`.
- The SMS relay on cPanel sees customers' numbers and codes but stores none. It needs a secret key, and can send nothing but the approved text. Whoever controls that cPanel, or gets the key, could send such messages at our cost.
- Used codes and ended customer sessions are deleted after 7 days (D49), changeable under Settings.
- The public campaign page has no request limit of its own. Use the host's protection against floods.
- Check admin sign-in with the real Firebase project: Google's window and real codes have not been completed.
- Backups hold names and encrypted numbers but not the keys. Keep both private, and apart from each other.
- Back up `MOBILE_HASH_KEY` and `MOBILE_ENCRYPTION_KEY` somewhere other than the server.
