# Putting ARS Big Day on GoDaddy Node.js Hosting

GoDaddy's **Node.js Hosting** is part of the Deluxe plan (decision D20). It is not cPanel's "Setup Node.js App". Its rules are published at [godaddy/nodejs-hosting-agent-skill](https://github.com/godaddy/nodejs-hosting-agent-skill); the packages follow contract version 3.

Rehearsed on 2026-12-26 in a Linux container with the same steps (install, build, `npm start`), a read-only disk and a separate MySQL server. **Not yet run on GoDaddy itself.** Its page may use slightly different names.

There is **one live site and no staging** (decision D22). Testing is done on the live site before the first real campaign. That makes two apps:

| App | Branch on GitHub | Address |
|---|---|---|
| API | `live-api` | `api-bigday.arssteels.net` |
| Website | `live-web` | `bigday.arssteels.net` |

GoDaddy pulls both apps from GitHub (decision D23). `main` holds the source of both and **cannot be deployed**: GoDaddy builds one app from the top of a branch. The two `live-` branches hold the finished apps.

## 1. Build the apps (on the development computer)

1. Copy `infrastructure/deployment/release.env.example` to `.env.production` and fill it in. Public values only.
2. `npm run release -- production`. This also makes `release/production/bigday-api.env`, the private settings for the hosting page.
3. `npm run release:github`, then `git push origin live-api live-web`.

Everything is included. The host has nothing to download.

## 2. The API

1. In Node.js Hosting, make an app, choose Connect GitHub, the repository `HarishDevs/ARS-Big-Day-Event` and the branch **`live-api`**. Choose the region nearest to India.
2. Add the managed **MySQL** database to it. The host gives the app its name and password by itself.
3. Enter the settings from `bigday-api.env`, or upload that file if the page allows it. For the first start, also `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE`. **Keep a copy of the two keys somewhere safe.**
4. Deploy it. If it was deployed before the database and settings were there, deploy it again.
5. Read the log. When it starts, the API makes its tables and the first Super Admin. It should say `Database ... Applied: ...` and `Super Admin created`. If a setting is wrong it is named there, without its value.
6. Remove `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE`. They do nothing once there is a Super Admin.
7. Publish it and connect its address.

## 3. The website

Make a second app **without** a database or settings, from the branch **`live-web`**, publish it and connect its address.

Use the published addresses. A preview can only be opened by someone signed in to GoDaddy, so the website cannot reach an API that is only a preview.

An address that already exists in cPanel points to the cPanel server. It has to point to Node.js Hosting instead: follow what GoDaddy shows when the address is connected. It may have to be removed from Domains in cPanel first.

## 4. Check it

1. `npm run smoke -- https://bigday.arssteels.net https://api-bigday.arssteels.net`. Every line must say OK.
2. Look in the API's log. If it says that visitors' addresses are hidden, set `TRUST_PROXY_HOPS` to the number it names and start it again. **Otherwise all customers together share one limit of 300 codes an hour.**
3. Sign in as Super Admin and set up a small test campaign with pictures.
4. Deploy the same version again and check that the campaign and pictures are still there.
5. Go through it on a phone: QR code, SMS, registration, spin, giving the gift.

## 5. From testing to the first real campaign

Test entries cannot be deleted in the app: they stay in the reports, use up stock, and block those mobile numbers in that campaign.

1. While testing, leave the three `SALESFORCE_` settings empty, or test leads go to the sales team.
2. When testing is finished, give the API app a **new, empty database** and set `FIRST_ADMIN_NAME` and `FIRST_ADMIN_MOBILE` again. The API sets everything up from the beginning. How GoDaddy replaces a database is not known yet.
3. Enter the real dealers, gifts and campaign, then connect Salesforce.
4. **Never do step 2 once real customers have taken part.**

## Preview and live share one database

GoDaddy gives the preview and the published copy of an app **the same database**. A test in the preview of the production API is a real entry. 

## A new version

1. Change `version` in `package.json`, commit, and tag it (`git tag v0.9.1`).
2. Run all tests on the development computer. There is no staging to catch mistakes.
3. Build both apps and make the branches as in section 1.
4. Choose a quiet moment, not during a campaign. **A push may go live by itself**: GoDaddy's pages do not agree on whether it does or waits for "Pull from GitHub". Push `live-api` first, wait until it runs, then `live-web`.
5. Run the smoke test.

Each commit on the `live-` branches is one version. Its `VERSION` file names the commit on `main` that it was made from. The same apps are also in `release/production` as zips; GoDaddy may refuse a zip while an app is connected to GitHub.

**Going back:** deploy the earlier version again. The database keeps its newer tables, and the earlier version accepts that. For this reason a new version may only **add** to the tables; removing or renaming has to wait for a later version.

## If something is wrong

| What you see | What to do |
|---|---|
| `Could not read package.json` | A zip with a folder at the top. Use the branch, or the zip from `release/` as it is |
| `Missing script: "start"`, or the build fails on `prisma` or `tsc` | The app is connected to `main`. Choose `live-api` or `live-web` |
| `Invalid settings` | The names below it are missing or wrong on the hosting page |
| `DATABASE_URL: Invalid input` | The app has no MySQL database yet |
| `Another set-up is running` | Two copies started together and one waited too long. Start it again |
| The website says it cannot reach ARS Big Day | Run the smoke test. `WEB_ORIGIN` must be exactly the website's address |
| Admin sign-in fails after the code | Phone sign-in and authorized domains in Firebase |
| Leads stay on Waiting | The Salesforce page in the admin site. The API sends them every 5 minutes |
