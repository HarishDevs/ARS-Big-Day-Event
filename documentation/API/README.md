# API

Base path: `/api/v1`

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | The process is running |
| GET | `/health/ready` | The database is reachable; 503 if not |
| POST | `/auth/otp/send` | Send a customer code: `campaignCode`, `dealerCode`, `mobile` |
| POST | `/auth/otp/verify` | Check it: `verificationId`, `code`. Sets the customer cookie |
| GET | `/auth/session` | The verified customer, number masked |
| POST | `/auth/logout` | End the customer session |
| GET | `/play/campaigns/:campaign/:dealer` | Campaign page by code: details, branding, wheel with in-stock flags, no quantities; the texts of staff in all languages. Public |
| GET | `/play/campaigns/:campaign` | Where a campaign code leads: name and active dealers. 404 for a draft or an unknown code. Public |
| GET | `/play/links` | Where the buttons of the WhatsApp message lead: group and website. Public |
| GET | `/play/me` | The verified customer's step (`REGISTER`, `SPIN`, `DONE`) and result. Customer cookie |
| POST | `/play/register` | `name`, `consent` and one value per extra question. Customer cookie |
| POST | `/play/spin` | No input. Returns the wheel, the winning part and the result. Customer cookie |
| POST | `/admin/auth/firebase/verify` | Exchange a Firebase `idToken` (phone code or Google) for an admin session cookie |
| GET | `/admin/auth/ways` | Whether codes by SMS and WhatsApp are set up |
| POST | `/admin/auth/otp/send` | Send an admin a code: `mobile`, `by` (`sms` or `whatsapp`). The reply is the same for numbers without access |
| POST | `/admin/auth/otp/verify` | Exchange `verificationId` and `code` for an admin session cookie |
| GET | `/admin/auth/me` | Name, roles, permissions and dealers |
| POST | `/admin/auth/logout` | End the admin session |
| GET | `/admin/dealers`, `/admin/dealers/:id` | Own dealers only, or all with `dealers.manage`. Needs `dealers.view` |
| POST, PUT | `/admin/dealers`, `/admin/dealers/:id` | Add and replace. Needs `dealers.manage` |
| POST | `/admin/files` | Upload an image: the body is the file itself. Needs `gifts.manage` or `branding.manage` |
| GET | `/files/:id` | Show an image. Public |
| GET, POST | `/admin/gifts` | List and add. Needs `gifts.view`, `gifts.manage` |
| PUT | `/admin/gifts/:id` | Replace. Needs `gifts.manage`. For gifts, campaigns and branding, `translations` that are left out stay as they were |
| GET | `/admin/central/stock`, `/admin/central/ledger`, `/admin/central/check` | In-house stock per gift, its history, and a check that adds the history up again. This and the next lines need `central.view` to read and `central.manage` to change |
| POST | `/admin/central/change` | `kind`: `OPENING`, `ADJUST` (a count, with the `expected` number), `DAMAGE`, `WRITE_OFF` or `DISPOSE`; `requestId`, `giftId`, `quantity`, `reason` |
| PUT | `/admin/central/gifts/:id` | Unit, usual price and supplier, warning level |
| POST | `/admin/dealers/import`, `/admin/users/import` | Lines of a file, at most 50 (`items`), one result each: `NEW`, `CHANGED`, `SAME`, `KEPT` or `ERROR`. `update` also changes existing ones; `check` saves nothing. Needs `dealers.manage`, `users.manage` |
| GET | `/admin/campaigns/together` | Every campaign that is not finished, with its dealer and how many of each gift it has, and what is in house. Needs `central.manage`. Giving and starting go through `/admin/central/allocations` and `/admin/campaigns/:id/status`, one campaign at a time |
| GET, POST | `/admin/campaigns/:id/copies` | The dealers to choose from; make one draft per dealer, at most 20 (`copies`: `id` chosen by the caller, `dealerId`). Repeating a request makes no second copy. Needs `campaigns.manage` |
| GET | `/admin/campaigns/:id/stock`, `/admin/central/allocations` | What a campaign has of each gift, with what is in house; what was given |
| POST | `/admin/central/allocations` | Give gifts to a campaign, all or none: `requestId`, `campaignId`, `dealerId`, `items` (`giftId`, `quantity`), `reason`, `requestIds` (the requests it answers) |
| GET, POST | `/admin/stock-requests` | Requests for more. Branding sees all; coordinators see those of their dealers, without the in-house number. Asking needs `inventory.manage` |
| POST | `/admin/stock-requests/:id/decline`, `/admin/stock-requests/:id/withdraw` | Decline with a `reason` (`central.manage`); withdraw (`inventory.manage`) |
| GET | `/admin/central/overview` | Totals, campaigns and 12 months of gift stock |
| GET | `/admin/stock-alerts` | What needs attention; `full=1` also adds up both histories. Needs `stock_requests.view`; coordinators get their own dealers only |
| GET, POST | `/admin/distributions` | Gifts without a spin, 1 to 100 at once, all or none; each item has its own `requestId`. Needs `collections.issue` or `central.view` to read, `collections.issue` or `central.manage` to add |
| POST | `/admin/distributions/:id/reverse` | Undo with a `reason`. Needs `collections.cancel` or `central.manage` |
| GET, POST | `/admin/central/returns` | What came back from a campaign: per gift `expected`, `returned`, `damaged`, `missing` |
| POST | `/admin/central/returns/:id/reverse` | Undo with a `reason` |
| GET, PUT | `/admin/distributions/:id/file`, `/admin/central/returns/:id/file` | A document or photo, up to 1 MB. Never public |
| PUT | `/admin/campaigns/:id/stock/closed` | Close the stock (`closed`), or open it again with a `reason` |
| GET, POST, PUT | `/admin/suppliers`, `/admin/suppliers/:id` | Suppliers |
| GET, POST, PUT | `/admin/purchases`, `/admin/purchases/:id` | Purchases. After a delivery the goods and prices can no longer change |
| POST | `/admin/purchases/:id/cancel` | With a `reason`; not while its gifts are in stock |
| POST | `/admin/purchases/:id/receipts`, `…/receipts/:receiptId/reverse` | A delivery: `requestId`, `receivedOn`, and `received` and `damaged` per item. Reversing it needs a `reason` |
| GET, PUT | `/admin/purchases/:id/invoice` | The invoice: the body is the file itself, PDF or picture, up to 1 MB. Never public |
| GET, POST | `/admin/campaigns` | List and add. Needs `campaigns.view`, `campaigns.manage` |
| GET, PUT | `/admin/campaigns/:id` | Read and replace. Optional `seenVersion`: the `version` that was read; 409 if it changed since |
| PUT | `/admin/campaigns/:id/status`, `/admin/campaigns/:id/dealers` | Change status; replace the dealer list. Optional `seenIds`: the active dealers that were shown |
| GET, PUT | `/admin/campaigns/:id/dealers/:dealerId/gifts` | A dealer's wheel, in order. `copyToAll` applies it to every dealer. Optional `seen`: the list that was shown. `maxPerDay`: the most that may be won in a day; left out, the saved one stays |
| GET, PUT | `/admin/branding/default`, `/admin/branding/campaigns/:id` | Branding. Needs `branding.manage` |
| GET | `/admin/inventory` | Stock (`campaignId`, `dealerId`, `giftId`, `search`, `stock`). Needs `inventory.view` |
| GET | `/admin/inventory/ledger` | Stock history, also by `type`. Needs `inventory.view` |
| POST | `/admin/inventory/count` | Correct stock to a count. Needs `inventory.manage`. Stock is no longer added here: it comes from `/admin/central/allocations` |
| POST | `/admin/inventory/transfers` | Move stock between dealers of a campaign. Needs `inventory.transfer` |
| GET | `/admin/inventory/check` | Compare totals with the history. Needs `inventory.manage` |
| GET | `/admin/collections` | Won gifts, with full mobile numbers. Needs `collections.issue` |
| POST | `/admin/collections/:id/issue`, `/admin/collections/:id/cancel` | Give a gift; cancel with `remarks`. Needs `collections.issue`, `collections.cancel` |
| POST | `/admin/collections/:id/message` | Send the WhatsApp thank-you message for a gift that was given: for the first time, or again after it failed. Does nothing if it was sent. Needs `collections.issue` |
| GET | `/admin/salesforce`, `/admin/salesforce/leads` | Totals and leads, own dealers only. Needs `salesforce.view` |
| PUT, POST | `/admin/salesforce/settings`, `/admin/salesforce/check` | Save the settings; compare them with the real Lead fields. Needs `salesforce.manage` |
| POST | `/admin/salesforce/run` | Send up to 25 due leads now. Needs `salesforce.manage` |
| POST | `/admin/salesforce/leads/:id/retry`, `/admin/salesforce/retry-failed` | Queue failed leads again. Needs `salesforce.manage` |
| GET, PUT | `/admin/settings`, `/admin/settings/:section` | Read all settings, without secrets; save one section. Needs `settings.manage` |
| POST | `/admin/settings/test/:channel` | Send a test code by `sms` or `whatsapp`, or an example of the `gift-message`, to your own number. Needs `settings.manage` |
| GET, POST | `/admin/delete/:kind/:id` | What goes with it; delete for good with `confirm` set to the name. Kinds: `campaigns`, `dealers`, `gifts`, `users`, `customers`. Needs `data.delete` |
| GET | `/admin/dashboard` | Home page totals (`campaignId`, `dealerId`). Parts a person may not see are `null` |
| GET | `/admin/reports/:kind` | `performance`, `customers`, `gifts` need `reports.view`; `salesforce` needs `salesforce.view`; `users`, `audit` need `audit.view`. Filters: `search`, `from`, `to`, `campaignId`, `dealerId`, `choice`, `page`, `pageSize` |
| POST | `/admin/reports/:kind/export` | The same filters in the body. Returns the CSV text, with full mobile numbers for `customers` and `salesforce`, and records the download |
| GET, POST | `/admin/users` | List (`search`, `role`, `status`, `page`, `pageSize`) and add. Needs `users.manage` |
| GET, PUT | `/admin/users/:id` | Read and replace. Leave `mobile` out to keep it |
| POST | `/admin/users/:id/revoke-sessions` | Sign the user out everywhere |

Requests that change data must come from the website: the `Origin` header has to match `WEB_ORIGIN`.

Stock changes carry a `requestId` made by the browser. Sending the same one again changes nothing and returns the current result.

Success: `{ "success": true, "data": ..., "requestId": "..." }`

Failure: `{ "success": false, "error": { "code", "message", "fields"? }, "requestId": "..." }`

| Status | Code |
|---|---|
| 400 | `BAD_REQUEST` |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 422 | `VALIDATION_FAILED`, with a message for each field |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL_ERROR` |
| 503 | `NOT_READY`, `SERVICE_UNAVAILABLE` |
