# Plan: central gift stock and ledger

Written 2026-12-30 from [GIFT_STOCK_SPEC.md](BRD/GIFT_STOCK_SPEC.md) and the code after 0.19.0. All five steps are built. Section 1 shows the state before them. The user decided the conflicts in section 2 on 2026-12-30 (D37 to D41).

## 1. What exists, and what is missing

| Specification | Today |
|---|---|
| Gift master | Exists: code, name, description, category, SKU, picture, status. Missing: unit, cost, supplier, minimum level; the SKU is not unique |
| Central in-house stock | Missing. Stock appears at a dealer when a coordinator types it in |
| Suppliers, purchases, receipts | Missing |
| Allocation to a campaign | Exists per campaign, **dealer** and gift (`dealer_gift_inventory`). It is not taken from anywhere |
| Additional allocation | Exists as a second kind of movement (`RECEIVE`), without a source |
| Distribution | Exists for gifts won on the wheel: reserved at the spin, issued when staff hand it over. Missing: gifts given without a spin |
| Return, damage, shortage, closing | Missing |
| Ledger | Exists for dealer stock: every movement, never changed, and a check that adds it up again. Missing for central stock |
| Two people taking the last gift | Solved for dealer stock: one statement checks and changes. The same method will serve central stock |
| Notifications | **There is no such system.** Only the home page shows what needs attention |
| Approvals | Missing |

## 2. Conflicts with recorded decisions

| Subject | Recorded | Specification | Decided |
|---|---|---|---|
| Who brings stock in | D16: coordinators add and count the stock of their dealers. P29: Branding Admins do not see stock | Branding buys, allocates and takes back | Only Branding brings stock in (D38) |
| Where campaign stock is | Spec of the platform, D6, D9: each dealer has its own stock, and a spin can only win what is at that dealer | Allocation to a campaign, dealers are not mentioned | One campaign for one dealer (D39) |
| Deleting | D32: Super Admins may delete campaigns, dealers and gifts for good, with their stock history | Posted movements can never be deleted | Super Admins can delete everything (D41) |
| Roles | Four roles | Also Branding User, Inventory Manager, Management | Four roles, no approvals (D40) |
| Finished campaigns | P15: no new stock; gifts can still be collected | Stock is returned and the campaign's stock is closed | As in the specification |

What follows from these:

- A campaign gets exactly one dealer. Copying a wheel to other dealers and moving stock between dealers of a campaign lose their purpose: gifts go back to in-house stock and out again. Campaigns that already have several dealers must keep working until they end.
- D5 counts entries per campaign, so one person can play at several dealers. The user wants it that way (D42).
- When a campaign is deleted, in-house stock must still add up. Its lines in the central ledger therefore stay, with the campaign's name as text, and what was not returned stays out. When a gift is deleted, its central stock and ledger go with it.
- Without approvals, a reason is still required for corrections, damage and shortages, and the audit log records who entered them.

## 3. Design

- **One source of truth.** Campaign stock stays where it is, per dealer. The totals of a campaign are read from there and never stored a second time. The wheel, spins and gift collection keep working as they do.
- **Central stock** gets one row of totals per gift and its own ledger. Only one service changes it, as `StockService` does for dealers.
- **An allocation or return is one transaction with two sides**, like a transfer between dealers today: out of the one, into the other, with the same reference. So nothing is counted twice and nothing is lost in between.
- **Giving a gift never touches central stock.** It moves from the dealer's stock to "distributed".
- **Never negative:** checked in the same statement that changes the total, and again by a rule in the database.
- **Corrections** are new, opposite movements that point to the first one. The first one stays.
- **Quantities** are whole numbers. **Money** is stored as a decimal with two places.
- **Closing a campaign's stock** needs returned + damaged + missing = expected, for each dealer and gift. Gifts still waiting for a winner must first be collected, cancelled or have run out of time.
- **The stock ledger page** shows both ledgers as one list.

### Database

Only additions, so that an earlier version still runs:

| Table | For |
|---|---|
| `gift_suppliers` | Suppliers |
| `gift_purchases`, `gift_purchase_items` | Orders, with status and invoice |
| `gift_receipts`, `gift_receipt_items` | Each delivery: received, damaged, accepted. Needed for partial deliveries |
| `central_stock`, `central_stock_transactions` | Totals and ledger of central stock |
| `stock_allocations` | Reference, first or additional, reason, who asked for it and who allocated |
| `gift_distributions` | Gifts given without a spin, and their reversal |
| `stock_returns`, `stock_return_items` | Returns, with damaged and missing |
| `gift_invoices` | The scan or photo of an invoice, never public |
| `stock_attachments` | A document or photo for a return or a gift without a spin, never public |

Unit, cost, supplier and minimum level are in `central_stock`, not in `gift_master`: coordinators read gifts, and must not see prices. Opening stock, corrections and write-offs are lines in the ledger with their reason, so they need no table of their own.

New columns: returned, damaged, missing and given without a spin on `dealer_gift_inventory`; the closing of stock on `campaigns`. New kinds of movement for these. The suggested names of the specification are kept where nothing existed; `gift_campaign_allocations` and `gift_stock_ledger` would repeat existing tables.

## 4. Steps

Each step works by itself, with its tests, before the next begins.

1. **Central stock (built on 2026-12-30, tested locally):** for Branding Admins and Super Admins: gift fields, suppliers, purchases, deliveries, opening stock, adjustments, central ledger. Test scenario 1.
2. **Allocation (built on 2026-12-31, tested locally):** one dealer per campaign; first and additional, from the campaign page; requests; adding stock from nowhere ends. Scenarios 2, 4 and 6.
3. **Distribution (built on 2026-12-31, tested locally):** gifts without a spin, one or many, from a file; reversal. Scenarios 3 and 7.
4. **Return and closing (built on 2026-12-31, tested locally):** counting back, damaged, missing. Also for a dealer who left a campaign: until then gifts that are still there stay there. Scenarios 5 and 8.
5. **Dashboard, reports, downloads, alerts (built on 2026-12-31, tested locally).** Then the full test suite, a load test and the documents.

## 5. Defaults, unless the user says otherwise

- Gifts won on the wheel count as distributed by themselves when staff press "Give gift". Nobody types them in again. The new entry form is only for gifts without a spin.
- Stock that is at dealers when this goes live stays there and is marked as stock from before central stock.
- A reversal of a gift given without a spin is allowed. A gift won on the wheel stays given once handed over (P17).
- A count at a dealer that finds fewer gifts records them as missing. One that finds more needs a reason and shows as a discrepancy.
- Alerts appear on the home page and in a list with a number in the menu. No emails: there is no email service.
- PDF: a print page that the browser saves as PDF. Excel: files that open in Excel (P28).
- Invoices: pictures or PDF, up to 1 MB each, kept in the database (P31), visible only to those who may see prices.
- Prices are visible to Super Admins and Branding Admins only.
- A purchase has no draft: it is saved as ordered, and can be changed until something is delivered.
- Damaged gifts of a delivery are kept apart, and the supplier may still replace them. More good gifts than ordered are refused.
- One invoice number is used once per supplier. An SKU is used once from now on; gifts that already share one can still be saved.
- Gifts can only be given to a campaign when they are on its wheel. An allocation gives all its gifts or none.
- A coordinator has one waiting request per gift and dealer. Branding may give another number than was asked for.
- A count at a dealer cannot create stock of a gift that was never given there.
- A delivery whose gifts have partly left the store cannot be reversed. A count corrects it.
- Coordinators enter gifts without a spin for their own dealers. Only Central Coordinators, Branding and Super Admins can undo an entry.
- A file is saved in parts of 100 lines. Each line has an ID made from its content, so choosing the same or a corrected file again does not count anything twice. A line whose text was changed counts as a new one.
- A return needs remarks if something is damaged or missing. Damaged gifts of a campaign do not come back into in-house stock; they are written off with the return.
- Closing the stock of a campaign is a separate step, after the campaign has ended. It can be opened again with a reason.
- Low stock at a campaign means at most a tenth of what it got.
- A report can be printed up to 2,000 lines. The browser saves it as a PDF.
