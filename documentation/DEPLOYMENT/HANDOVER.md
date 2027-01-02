# Handover and going live

## Before going live

- [ ] The whole journey works on a real phone
- [ ] Test entries are gone: a new, empty database after testing ([steps](GODADDY.md))
- [ ] Every admin can sign in at least two ways (SMS, WhatsApp, Google), and has their email address in Users for Google
- [ ] Firebase project: only our domains. For phone codes also Blaze, and SMS limited to India
- [ ] SMS gateway connected, with a **new** password. Until then no customer can take part
- [ ] Salesforce set up and tried in a sandbox ([steps](SALESFORCE.md)), or a decision to go live without it. Leads then wait and are sent later
- [ ] Consent and privacy wording approved
- [x] Used codes and ended customer sessions are deleted after 7 days (D49)
- [ ] The two keys are saved away from the server
- [ ] It is known how the database is backed up and restored ([open question](BACKUP.md))
- [ ] The smoke test passes on production
- [ ] Campaign, dealers, gifts and stock entered, and the wheel looked at for every dealer
- [ ] The Tamil, Malayalam, Kannada and Telugu texts read by people who speak them, above all the consent line and how details are used
- [ ] Campaign, gifts and branding translated under "Other languages", or English accepted there
- [ ] The WhatsApp thank-you message approved, tried and switched on ([steps](WHATSAPP.md)), or left off
- [ ] QR posters printed **from the live website**, and one scanned with a phone
- [ ] Every coordinator has signed in once

## Who does what

| Task | Role |
|---|---|
| Users, Salesforce, audit log | Super Admin |
| Dealers, gifts, campaigns, wheel, branding, QR posters | Branding Admin |
| Pausing a running campaign and resuming it | Branding Admin, Central Coordinator |
| Stock, transfers, giving and cancelling gifts | Central Coordinator |
| Own dealer's stock, giving gifts | Dealer Coordinator |

## Looking after it

| When | What |
|---|---|
| Daily during a campaign | Home page: gifts running low, failed leads |
| Weekly | Read the API's log. Press "Check records" on the Stock page |
| When someone leaves | Set the user to Inactive. They are signed out at once |
| Monthly | Run the smoke test, which also checks the certificates |
| Every few months | A developer updates the packages (`npm audit`), runs all [tests](../TESTING/README.md) and makes a new version |

## Where things are

| What | Where |
|---|---|
| Code | GitHub, in a public repository. Never commit anything private |
| Installing and updating | [GODADDY.md](GODADDY.md) |
| Backups | [BACKUP.md](BACKUP.md) |
| Security | [SECURITY](../SECURITY/README.md) |
| Decisions and open questions | `DECISIONS.md`, `MEMORY.md` |
