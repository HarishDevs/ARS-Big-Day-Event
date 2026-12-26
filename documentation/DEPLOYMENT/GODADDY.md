# Putting ARS Big Day on GoDaddy Node.js Hosting

GoDaddy's **Node.js Hosting** is part of the Deluxe plan (decision D20). It is not cPanel's "Setup Node.js App". Its rules are published at [godaddy/nodejs-hosting-agent-skill](https://github.com/godaddy/nodejs-hosting-agent-skill); the packages follow contract version 3.

Rehearsed on 2026-12-26 in a Linux container with the same steps (install, build, `npm start`), a read-only disk and a separate MySQL server. **On GoDaddy itself** version 0.10.4 has been live since 2026-12-26 and passes the smoke test; section 3 from step 2 on is not confirmed yet. Its page may use slightly different names.

There is **one live site and no staging** (decision D22), and it is **one app at one address** (D24):

| Branch on GitHub | Address |
|---|---|
| **`live`** | `bigday.arssteels.net` |

The API answers under `/api`; every other page comes from the website, in the same process. The host lets an app open one port only.

GoDaddy pulls the app from GitHub (D23). `main` holds the source and **cannot be deployed**. The branch `live` holds the finished app. The branches `live-api` and `live-web` are from version 0.9.2, which had two apps, and are no longer used.

## 1. Build the app (on the development computer)

1. Copy `infrastructure/deployment/release.env.example` to `.env.production` and fill it in. Public values only.
2. `npm run release`. This also makes `release/production/bigday.env`, the private settings for the hosting page.
3. `npm run release:github`, then `git push origin live`.

Everything is included. The host has nothing to download.

## 2. Set it up on GoDaddy

1. In Node.js Hosting, make an app, choose Connect GitHub, the repository `HarishDevs/ARS-Big-Day-Event` and the branch **`live`**. Choose the region nearest to India.
2. Add the managed **MySQL** database to it. The host gives the app its name and password by itself. The app makes its tables, and the database too if the server does not have it. **Do not enter `DB_` settings or `DATABASE_URL` by hand.**
3. Enter the settings from `bigday.env`, or upload that file if the page allows it. For the first start, also `FIRST_ADMIN_NAME`, `FIRST_ADMIN_MOBILE` and, to sign in with Google, `FIRST_ADMIN_EMAIL`. The email address is also added to a Super Admin who exists already and has none. Add `CEOITBOX_API_KEY` by hand: it is not in the file. SMS needs the relay below. **Keep a copy of the two keys somewhere safe.**
4. Deploy it. If it was deployed before the database and settings were there, deploy it again.
5. Read the log. It should say `Database ... Applied: ...`, `Super Admin created` and `ARS Big Day is running`. If a setting is wrong it is named there, without its value.
6. Remove `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE`. They do nothing once there is a Super Admin.
7. When the preview runs, publish it. GoDaddy then builds it again from the preview's files, so read that log too. Check that the published app has the same settings. Connect `bigday.arssteels.net`.

That address exists in cPanel and points to the cPanel server. It has to point to Node.js Hosting instead: follow what GoDaddy shows when the address is connected. It may have to be removed from Domains in cPanel first.

**Use only that address.** Pages open on GoDaddy's own preview address, but signing in and anything else that changes data is refused there, because it is not the address in `WEB_ORIGIN`.

## 3. Check it

1. `npm run smoke -- https://bigday.arssteels.net`. Every line must say OK.
2. Look in the log. If it says that visitors' addresses are hidden, set `TRUST_PROXY_HOPS` to the number it names and start it again. **Otherwise all customers together share one limit of 300 codes an hour.**
3. Sign in as Super Admin and set up a small test campaign with pictures.
4. Deploy the same version again and check that the campaign and pictures are still there.
5. Go through it on a phone: QR code, SMS, registration, spin, giving the gift.

## 4. From testing to the first real campaign

Test entries stay in the reports, use up stock, and block those mobile numbers in that campaign, until a Super Admin deletes them.

1. While testing, leave the Salesforce connection empty, or test leads go to the sales team.
2. When testing is finished, sign in as Super Admin and delete the test campaign (on its page), then test dealers, gifts and users (in their lists). Its customers, spins and stock go with the campaign. The audit log stays.
3. Enter the real dealers, gifts and campaign, then connect Salesforce.
4. **A deletion cannot be undone.** Once real customers have taken part, download the reports first.

## Settings

A Super Admin changes sign-in, code limits, SMS, WhatsApp, Google, Salesforce and the customers' texts under **Settings** in the admin site. That needs no new version and no restart. A value saved there comes before the one on the hosting page.

The hosting page keeps: the database, `MOBILE_HASH_KEY`, `MOBILE_ENCRYPTION_KEY`, `WEB_ORIGIN` and `TRUST_PROXY_HOPS`. Never change the two keys: stored numbers and saved passwords could no longer be read.

**Nobody can sign in after a change?** Set `IGNORE_SAVED_SETTINGS=true` on the hosting page and start the app again. It then uses the hosting page's values. Sign in, correct the settings, remove that line and start again.

## SMS through cPanel

SmartPing does not answer the hosting server, but it answers Singapore, where the cPanel server is. So the codes go through one small file there (D28). `npm run release` puts both files in `release/production/cpanel/`.

1. Upload `bigday-sms.php` to `public_html` in cPanel's File Manager.
2. Open https://arssteels.net/bigday-sms.php. It must say `SmartPing: answers this server`. If not, stop: the relay will not help.
3. Type the SmartPing password in `bigday-sms-settings.php`, between the quotes. Upload it to the **home folder, above `public_html`**, and set its permissions to 0600. Then delete the copy with the password from this computer.
4. Open the address again. It must say `Settings file: complete`.
5. Under Settings in the admin site, or on the hosting page, set `SMS_PROVIDER=relay`, `SMS_RELAY_URL` and `SMS_RELAY_KEY` from `bigday.env`, and remove every `SMARTPING_` setting. Version 0.12.0 or later must be there first: older ones refuse to start with `relay`.
6. Publish, then ask for a code by SMS.

To change the password later, change it in the settings file only. To stop using the relay, set `SMS_PROVIDER=smartping` with the `SMARTPING_` settings, and delete both files.

## Preview and live share one database

GoDaddy gives the preview and the published copy of an app **the same database**. Both work on the same campaigns.

## A new version

1. Change `version` in `package.json`, commit, and tag it (`git tag v0.9.1`).
2. Run all tests on the development computer. There is no staging to catch mistakes.
3. Build the app and make the branch as in section 1.
4. Choose a quiet moment, not during a campaign. On 2026-12-26 a push did not go live by itself: press "Pull from GitHub". GoDaddy's pages do not agree on this, so do not count on it.
5. Run the smoke test.

Each commit on `live` is one version. Its `VERSION` file names the commit on `main` that it was made from. The same app is also in `release/production` as a zip; GoDaddy may refuse a zip while an app is connected to GitHub.

**Going back:** deploy the earlier version again. The database keeps its newer tables, and the earlier version accepts that. For this reason a new version may only **add** to the tables; removing or renaming has to wait for a later version.

## If something is wrong

| What you see | What to do |
|---|---|
| `Could not read package.json` | A zip with a folder at the top. Use the branch, or the zip from `release/` as it is |
| `Missing script: "start"`, `This branch (main) holds the source code`, or the build fails on `prisma` or `tsc` | The app is connected to `main`, or still has an old upload. Choose the branch `live` and deploy again |
| `The package is not complete` | Pull from GitHub again. If that does not help, disconnect the repository and connect it again. Version 0.10.3 always gave this when publishing; 0.10.4 does not |
| The log still shows the old version number | Press "Pull from GitHub"; a restart uses the copy that is already there |
| `Invalid settings` | The names below it are missing or wrong on the hosting page |
| `DATABASE_URL: Invalid input` | The app has no MySQL database yet |
| `Cannot reach the database` | The lines below it give the reason. `refuses the user name or password`: remove any `DB_` or `DATABASE_URL` settings entered by hand, so that the host's own are used. `Nothing answers` or `ETIMEDOUT`: the MySQL database is not ready or not connected to this app |
| `Another set-up is running` | Two copies started together and one waited too long. Start it again |
| Signing in or registering is refused | `WEB_ORIGIN` must be exactly the address that is open |
| `listen EACCES` | The app tried to open a second port, which the host forbids. Fixed in 0.10.3 |
| Admin sign-in: `operation-not-allowed` | Phone sign-in is off in Firebase, or India is not allowed under Settings, SMS region policy. **Before turning it on**, read Q2 in `MEMORY.md` |
| Admin sign-in: `billing-not-enabled` | Firebase sends SMS only on its Blaze plan, whatever the console says about 10 a day. Also allow India under Authentication, Settings, SMS region policy: new projects allow no country |
| Log: `code-failed` or `sms-failed`, `http 401` | SmartPing or CEOITBox refuses the user name, password or key |
| The same, `code 2051` | SmartPing does not know the sender ID |
| `code 2070` | Wrong SmartPing user name or password, or the account has expired |
| `code 2054` | SmartPing says the number is not valid |
| `code 6001` | No SmartPing credit left |
| `code 7001` | The DLT template ID was not found |
| `relay http 403: relay key` | `relay_key` on cPanel and `SMS_RELAY_KEY` here differ |
| `relay http 404` or `relay http 403` without more | `SMS_RELAY_URL` is wrong, or cPanel's security blocks the file |
| `relay http 503: relay not set up` | Open the relay's address in a browser: it says what is missing |
| `relay http 502: smartping no answer` | SmartPing does not answer cPanel either |
| Log: `code-failed` or `sms-failed`, `TimeoutError` | The gateway does not answer this server. SmartPing ignores some countries, the Netherlands among them: ask it to allow the server (Q3 in `MEMORY.md`) |
| SmartPing accepts the message but nothing arrives | The text differs from the approved DLT template. Correct `text` in the relay's settings, or `SMARTPING_TEXT` without the relay |
| Google sign-in: does not have admin access | The email address is not in that person's user record |
| Admin sign-in fails after the code | The number is not that of an active admin, or `FIREBASE_PROJECT_ID` is wrong |
| Leads stay on Waiting | The Salesforce page in the admin site. The API sends them every 5 minutes |
