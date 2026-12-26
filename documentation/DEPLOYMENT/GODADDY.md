# Putting ARS Big Day on GoDaddy Node.js Hosting

GoDaddy's **Node.js Hosting** is part of the Deluxe plan (decision D20). It is not cPanel's "Setup Node.js App". Its rules are published at [godaddy/nodejs-hosting-agent-skill](https://github.com/godaddy/nodejs-hosting-agent-skill); the packages follow contract version 3.

Rehearsed on 2026-12-26 in a Linux container with the same steps (install, build, `npm start`), a read-only disk and a separate MySQL server. **Not yet run on GoDaddy itself.** Its page may use slightly different names.

Do everything for **staging** first, then again for **production**. That makes four apps; Deluxe allows ten published ones.

| App | Zip | Address |
|---|---|---|
| Staging API | `bigday-api-staging-<version>.zip` | `api-bigday-staging.arssteels.net` |
| Staging website | `bigday-web-staging-<version>.zip` | `bigday-staging.arssteels.net` |
| Production API | `bigday-api-<version>.zip` | `api-bigday.arssteels.net` |
| Production website | `bigday-web-<version>.zip` | `bigday.arssteels.net` |

## 1. Build the zips (on the development computer)

1. Copy `infrastructure/deployment/release.env.example` to `.env.staging` or `.env.production` and fill it in. Public values only.
2. `npm run release -- staging`, or `production`. The zips are in `release/`.

Everything is included. The host has nothing to download.

## 2. The API

1. In Node.js Hosting, make an app and choose the region nearest to India.
2. Add the managed **MySQL** database to it. The host gives the app its name and password by itself.
3. Enter the settings from `infrastructure/deployment/server.env.example`, one by one. For the first start, also `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE`. **Keep a copy of the two keys somewhere safe.**
4. Upload the API zip and deploy it.
5. Read the log. When it starts, the API makes its tables and the first Super Admin. It should say `Database ... Applied: ...` and `Super Admin created`. If a setting is wrong it is named there, without its value.
6. Remove `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE`. They do nothing once there is a Super Admin.
7. Publish it and connect its address.

## 3. The website

Make a second app **without** a database or settings, upload the website zip, publish it and connect its address.

Use the published addresses. A preview can only be opened by someone signed in to GoDaddy, so the website cannot reach an API that is only a preview.

An address that already exists in cPanel points to the cPanel server. It has to point to Node.js Hosting instead: follow what GoDaddy shows when the address is connected. It may have to be removed from Domains in cPanel first.

## 4. Check it

1. `npm run smoke -- https://bigday-staging.arssteels.net https://api-bigday-staging.arssteels.net`. Every line must say OK.
2. Look in the API's log. If it says that visitors' addresses are hidden, set `TRUST_PROXY_HOPS` to the number it names and start it again. **Otherwise all customers together share one limit of 300 codes an hour.**
3. Sign in as Super Admin and set up a small test campaign with pictures.
4. Deploy the same zip again and check that the campaign and pictures are still there.
5. Go through it on a phone: QR code, SMS, registration, spin, giving the gift.

Do the test campaign on staging. Test entries on production cannot be deleted, and would be sent to Salesforce.

## Preview and live share one database

GoDaddy gives the preview and the published copy of an app **the same database**. A test in the preview of the production API is a real entry. That is why staging has apps of its own.

## A new version

1. Change `version` in `package.json`, commit, and tag it (`git tag v0.9.1`).
2. Build the zips, upload them to the staging apps and check them.
3. Production: first the API, then the website. Run the smoke test.

Each zip has its number in its name, and a `VERSION` file with the Git commit it was made from.

**Going back:** deploy the earlier version again. The database keeps its newer tables, and the earlier version accepts that. For this reason a new version may only **add** to the tables; removing or renaming has to wait for a later version.

## If something is wrong

| What you see | What to do |
|---|---|
| `Could not read package.json` | The zip has a folder at the top. Upload the zip from `release/` as it is |
| `Missing script: "start"` | An old package. Build it again |
| `Invalid settings` | The names below it are missing or wrong on the hosting page |
| `DATABASE_URL: Invalid input` | The app has no MySQL database yet |
| `Another set-up is running` | Two copies started together and one waited too long. Start it again |
| The website says it cannot reach ARS Big Day | Run the smoke test. `WEB_ORIGIN` must be exactly the website's address |
| Admin sign-in fails after the code | Phone sign-in and authorized domains in Firebase |
| Leads stay on Waiting | The Salesforce page in the admin site. The API sends them every 5 minutes |
