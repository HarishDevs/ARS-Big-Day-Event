# Connecting Salesforce

Try it in a sandbox first. A Salesforce administrator does steps 1 to 3. Never put the client secret in a document or chat.

1. **Field on Lead.** Create a Text field, length 20, marked External ID and Unique. Suggested label: Big Day Reference. Let the user from step 2 see and edit it. Do not reuse `Heroku_Lead_Id__c`.
2. **User.** Choose or create a user for this integration with API access, and permission to read, create and edit Leads and every mapped field. Nothing else is needed.
3. **App.** Create a connected app or external client app with OAuth, the "Manage user data via APIs (api)" scope and the client credentials flow. Set the user from step 2 as its run-as user.
4. **Server.** In `.env` fill in `SALESFORCE_LOGIN_URL` (the My Domain address), `SALESFORCE_CLIENT_ID` and `SALESFORCE_CLIENT_SECRET`, then restart the API.
5. **Admin site.** Sign in as a Super Admin and open Salesforce. Enter the API name of the field from step 1, review the mapping, and press "Check connection".
6. **Before switching on:** customers already waiting are sent as well, including any test customers.
7. Tick "Send customers to Salesforce", save, press "Send now", and look at the first lead in Salesforce.
8. **Cron.** Run `npm run jobs` in the application folder every 5 minutes. The exact cPanel line depends on the hosting check.

## Good to know

- A second send, after a late spin or a lost reply, writes the mapped fields again. Anything staff typed into those fields in between is replaced.
- If a duplicate rule blocks a lead, it shows as failed with `DUPLICATES_DETECTED`.
- If Salesforce is changed later, use "Check connection" again.
