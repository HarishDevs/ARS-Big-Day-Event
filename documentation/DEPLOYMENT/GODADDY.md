# Putting ARS Big Day on GoDaddy (cPanel)

**Do the [hosting check](HOSTING_CHECK.md) first.** If "Setup Node.js App" is missing or its Node.js is older than 22.18, stop: this plan cannot run the application, and another host or plan has to be chosen (decision D4).

This was rehearsed in a Linux container with 1 processor and 1 GB of memory, not on GoDaddy itself. Names in cPanel can differ slightly.

Do everything for **staging** first, then repeat it for **production**. Its packages come from `.env.staging` and `npm run release -- staging`, and make folders of their own: `bigday-api-staging` and `bigday-web-staging`. Give it its own database, keys and data folder (`bigday-data-staging`), and never the production database.

Replace `USER` with the cPanel user name everywhere.

## 1. Addresses

In cPanel, Domains, create `bigday.arssteels.net` and `api-bigday.arssteels.net`. Give each a document root of its own, which stays empty and is **outside `public_html`** (for example `/home/USER/site-bigday`). Inside it, the redirect rules of `arssteels.net` also apply and send visitors to the wrong page: seen on 2026-12-26. Check in SSL/TLS Status that both have a certificate, then turn on Force HTTPS Redirect for both.

If `arssteels.net` is managed somewhere else, both names first need a DNS record that points to this server.

## 2. Database

In MySQL Databases, create an empty database and a user with a long password, and add the user to the database with All Privileges.

## 3. Build the packages (on the development computer)

1. Copy `infrastructure/deployment/release.env.example` to `.env.production` and fill it in. These are public values only.
2. `npm run release -- production`
3. This makes `release/production/bigday-api.tar.gz` and `bigday-web.tar.gz`. No installing or building is needed on the server.

The Firebase project must list `bigday.arssteels.net` under Authentication, Settings, Authorized domains, or admin sign-in is refused.

## 4. Upload

In File Manager, upload both files to `/home/USER` (not `public_html`) and extract them there. This makes `bigday-api` and `bigday-web`.

Also create the folder `/home/USER/bigday-data`. The cron jobs write their logs there and do nothing if it is missing.

In File Manager's Settings, turn on Show Hidden Files, or `.env` cannot be seen.

In `bigday-api`, copy `env.example` to `.env`, fill it in and set its permissions to 600. **Keep a copy of the two keys somewhere safe, away from the server.**

## 5. The two applications

In Setup Node.js App, create:

| | API | Website |
|---|---|---|
| Node.js version | 22 | 22 |
| Mode | Production | Production |
| Application root | `bigday-api` | `bigday-web` |
| Application URL | `api-bigday.arssteels.net` | `bigday.arssteels.net` |
| Startup file | `app.cjs` | `app.cjs` |

Do not press "Run NPM Install". Everything is included.

The top of each application's page shows a command that contains a path such as `/home/USER/nodevenv/bigday-api/22/bin/activate`. The Node.js program is in the same folder: `/home/USER/nodevenv/bigday-api/22/bin/node`. It is called `NODE` below.

## 6. Prepare the database

Our account has no Terminal or SSH (checked on 2026-12-25), so a cron job runs the commands once.

1. In Cron Jobs, add a job for a few minutes ahead, with this command in one line. Fill in `USER`, `NODE`, the name and the mobile number of the first Super Admin:

   ```sh
   cd /home/USER/bigday-api && (NODE run.cjs setup; NODE run.cjs admin:create --name "Full Name" --mobile 9XXXXXXXXX; NODE run.cjs check) > /home/USER/bigday-data/setup.log 2>&1
   ```

2. When the time has passed, open `bigday-data/setup.log` in File Manager. It must say "Super Admin created", and `check` must show no FAIL. The line with "Settings are complete" also names the exact Node.js release, which must be 22.18 or later.
3. **Delete the cron job and `setup.log`**: the job contains a mobile number.
4. Restart both applications in Setup Node.js App.

If something has to be corrected, run it again. Nothing is made twice; the second time it says that the user already exists.

"Run JS script" on the API's page may also offer `setup`, `check`, `jobs` and `backup`. It cannot run `admin:create`.

With a Terminal, the same three commands can be typed in the `bigday-api` folder.

## 7. Cron jobs

| When | Command |
|---|---|
| Every 5 minutes (`*/5 * * * *`), or the shortest allowed | `cd /home/USER/bigday-api && NODE run.cjs jobs > /home/USER/bigday-data/jobs.log 2>&1` |
| Every night (`30 2 * * *`) | `cd /home/USER/bigday-api && NODE run.cjs backup > /home/USER/bigday-data/backup.log 2>&1` |

Production only needs the backup. See [backup and restore](BACKUP.md).

## 8. Check it

1. On the development computer: `npm run smoke -- https://bigday.arssteels.net https://api-bigday.arssteels.net`. Every line must say OK.
2. Look in the API's log (the `stderr.log` file in `bigday-api`, or the log path set on its page). If it says that visitors' addresses are hidden, set `TRUST_PROXY_HOPS` in `.env` to the number it names and restart. **Otherwise all customers together share one limit of 300 codes an hour.** If it names 0, the host does not pass addresses on: raise `OTP_HOURLY_PER_IP` instead.
3. Sign in as Super Admin and set up a small test campaign.
4. Go through it on a phone: QR code, SMS, registration, spin, giving the gift.
5. Restart the API and check that the waiting lead is still listed under Salesforce.

Do the test campaign on staging. Test entries on production cannot be deleted, and would be sent to Salesforce.

## A new version

1. Run `backup` (a cron job for a few minutes ahead, as in section 7), and check in `backup.log` that it says Saved.
2. Build and upload the new packages.
3. In `bigday-api`, rename `app` to `app-old`. Do the same in `bigday-web`.
4. Extract both packages over the folders. `.env` is not in the package and stays as it is.
5. Run `setup` as in section 6, but without `admin:create`, and read the log. Then restart the API, then the website.
6. Run the smoke test. Delete `app-old` when all is well.

Choose a quiet moment: the site is away for a few minutes between steps 3 and 5.

**Going back:** rename `app` to `app-new` and `app-old` to `app`, then restart. This only works if step 5 did not say "Applied". If it did, the database has changed as well: ask the developer, or restore the backup, which loses what happened since.

## If something is wrong

| What you see | Look at |
|---|---|
| "We're sorry, but something went wrong", or 503 | The application's log. Wrong settings are named there without their values |
| The website opens but says it cannot reach ARS Big Day | Run the smoke test. `WEB_ORIGIN` on the server must be exactly the website's address |
| Admin sign-in fails after the code | Firebase authorized domains; `FIREBASE_PROJECT_ID` the same in `.env` and `.env.production` |
| "Very busy" messages | Resource Usage in cPanel. The plan's limits may have been reached |
| Leads stay on Waiting | `jobs.log`, then the Salesforce page in the admin site |
