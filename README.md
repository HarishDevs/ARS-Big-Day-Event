# ARS Big Day

Dealer campaign, gift inventory and Spin & Win platform. See the [plan](documentation/IMPLEMENTATION_PLAN.md) and [progress](documentation/PROGRESS.md).

## First run

Needs Node.js 22.18+ (or 24.11+) and Docker.

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in. For the local database use `mysql://root:<DEV_MYSQL_ROOT_PASSWORD>@127.0.0.1:3310/bigday_dev`.
3. `npm run db:up`
4. `npm run build`
5. `npm run db:migrate`
6. `npm run db:seed`

## Trying admin sign-in locally

1. In `.env` set `FIREBASE_PROJECT_ID=demo-bigday`, `FIREBASE_AUTH_EMULATOR=true`, `NEXT_PUBLIC_FIREBASE_API_KEY=demo` and `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=localhost`.
2. `npm run admin:create -- --name "Your Name" --mobile 9XXXXXXXXX`
3. Run `npm run dev:firebase`, `npm run dev:api` and `npm run dev:web`, each in its own terminal.
4. Open http://localhost:3000/admin. No SMS is sent: the code appears in the `dev:firebase` terminal.

For SMS codes, for customers and admins, set `SMS_PROVIDER=file`; they are written to `.dev/sms-outbox.txt`.

Customer pages are at `/c/<campaign code>/<dealer code>`. Open or print them from Campaigns > the campaign > QR codes.

## Daily use

| Command | Does |
|---|---|
| `npm run dev:api` | API on http://localhost:4000/api/v1 |
| `npm run dev:web` | Website on http://localhost:3000 |
| `npm run dev:firebase` | Local stand-in for Firebase sign-in |
| `npm run jobs` | Sends waiting leads to Salesforce and waiting WhatsApp messages once. On the host the API does this by itself |
| `npm test` | All tests, using the built code and the local database |
| `npm run test:e2e` | The full journey in Chrome or Edge. Stop the website and API first |
| `npm run release` | Makes the finished app. `npm run release:github` puts it on the branch `live`, which GoDaddy pulls. See [putting it on GoDaddy](documentation/DEPLOYMENT/GODADDY.md) |
| `npm run smoke -- https://<website> https://<api>` | Checks a live site from outside |
| `npm run test:load` | Speed test with a full campaign of data. About 2 minutes |
