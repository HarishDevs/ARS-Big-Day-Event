# BIG DAY – GIFT STOCK MANAGEMENT & INVENTORY LEDGER MODULE
## Detailed Functional Requirements, Workflow, Database Architecture & Implementation Specification

### 1. PROJECT OBJECTIVE

Develop a comprehensive **Gift Stock Management and Inventory Ledger Module** within the existing Big Day Web Application.

The module must allow the Branding Department to manage gifts purchased in bulk, maintain centralized in-house inventory, allocate gifts to individual campaigns, track actual gift distribution, monitor available and allocated quantities, and return unused campaign stock to the central inventory after campaign completion.

The system must maintain a complete, auditable stock ledger for every inventory transaction.

**Core Business Concept:**

Branding purchases gifts in bulk and records them in the Big Day application as In-House Stock. When creating or managing a campaign, the Branding team can allocate gifts from the available inventory.

During the campaign, every gift distributed must be recorded against the allocated quantity. If additional gifts are required, Branding must be able to allocate additional quantities, subject to available stock.

Once the campaign is completed, all unused allocated gifts must be returned to In-House Stock through a formal stock-return process.

Every purchase, allocation, distribution, adjustment, and return must automatically generate a stock ledger entry.

---

### 2. COMPLETE INVENTORY LIFECYCLE

Implement the following inventory workflow:

**Stage 1 – Bulk Purchase**
- Branding purchases gifts in bulk.
- Authorized users enter purchase details.
- Record gift name, category, quantity, unit price, supplier, invoice number, purchase date and total purchase value.
- Purchased quantity increases the central In-House Stock.

**Stage 2 – In-House Stock Management**
- All purchased gifts are maintained in a centralized inventory.
- Display total purchased quantity.
- Display available stock.
- Display allocated stock.
- Display distributed stock.
- Display returned stock.
- Display damaged or written-off stock.
- Maintain gift-wise stock balances.

**Stage 3 – Campaign Stock Allocation**
- While creating or editing a campaign, Branding can select gifts from available In-House Stock.
- Allocate the required quantity to the campaign.
- Prevent allocation beyond available inventory.
- Allow multiple gift types within one campaign.
- Allow multiple allocations against the same campaign.
- Record allocation date, allocated quantity and allocated by.

**Stage 4 – Gift Distribution**
- Record actual gift distribution during the campaign.
- Capture recipient/customer/employee details wherever applicable.
- Capture distribution date, quantity and remarks.
- Automatically reduce the campaign's remaining allocated stock.
- Automatically update the stock ledger.
- Prevent distribution beyond the campaign's available allocated quantity.

**Stage 5 – Additional Stock Allocation**
- If campaign stock is insufficient, Branding can request or directly allocate additional stock, depending on permissions.
- Validate central inventory availability.
- Record additional allocation as a separate ledger transaction.
- Maintain the complete allocation history.

**Stage 6 – Campaign Closure & Stock Return**
- When the campaign is completed, initiate the stock-return process.
- Display all gifts allocated to the campaign.
- Display total allocated, distributed and remaining quantities.
- Allow Branding to enter the actual physical quantity returned.
- Record damaged, missing or unaccounted stock separately.
- Return accepted quantities to In-House Stock.
- Generate stock-return ledger entries.
- Require confirmation before final campaign stock closure.

**Stage 7 – Stock Reconciliation**
- Compare system-calculated remaining stock against physically returned stock.
- Highlight discrepancies.
- Require remarks and approval for shortages, damages or adjustments.
- Finalize campaign inventory reconciliation.

---

### 3. MAIN MODULE STRUCTURE

Create the following menu structure under Gift Stock Management:

1. Inventory Dashboard
2. Gift Master
3. In-House Stock
4. Bulk Purchase Entry
5. Campaign Stock Allocation
6. Gift Distribution
7. Stock Return & Reconciliation
8. Stock Ledger
9. Stock Reports
10. Stock Settings

Integrate Campaign Stock Allocation directly into the existing Campaign Management module.

Do not create duplicate campaign records or duplicate campaign management workflows.

---

### 4. GIFT MASTER

Create a centralized Gift Master.

Fields:

- Gift ID (Auto-generated)
- Gift Name
- Gift Category
- Gift Description
- Gift Image
- SKU / Item Code
- Unit of Measurement (Nos, Box, Set, Pack, etc.)
- Standard Unit Cost
- Preferred Supplier
- Minimum Stock Level
- Reorder Alert Quantity
- Status (Active / Inactive)
- Created By
- Created Date
- Last Updated Date

Features:

- Add, edit and view gifts.
- Search and filter by gift name and category.
- Upload gift images.
- Prevent duplicate SKU entries.
- Prevent deletion of gifts with transaction history.
- Allow deactivation instead of deletion.
- Display current stock availability.
- Support future expansion for new gift categories.

---

### 5. BULK PURCHASE MANAGEMENT

Create a Purchase Entry screen for recording gifts purchased in bulk.

#### Purchase Header

- Purchase ID (Auto-generated)
- Purchase Date
- Supplier Name
- Supplier Contact
- Invoice Number
- Invoice Date
- Purchase Reference
- Uploaded Invoice Copy
- Remarks
- Entered By
- Approval Status

#### Purchase Items (Multiple Items Allowed)

- Gift Name
- Gift SKU
- Purchased Quantity
- Unit Price
- Tax (Optional)
- Total Amount
- Received Quantity
- Damaged Quantity
- Accepted Quantity

Calculation:

Total Purchase Amount = Quantity × Unit Price + Applicable Tax.

Only accepted physical quantities should increase available inventory.

If the purchase requires approval, stock must not become available until the goods receipt is approved.

#### Purchase Workflow

Draft → Submitted → Approved → Stock Updated.

Support:
- Multiple gift items in one purchase.
- Partial goods receipt.
- Purchase cancellation with reversal entries.
- Purchase invoice attachment.
- Purchase history.
- Supplier-wise purchase reports.

---

### 6. IN-HOUSE STOCK MANAGEMENT

Create the central inventory screen.

Display the following columns:

| Field | Description |
|---|---|
| Gift ID | Unique gift identifier |
| Gift Name | Name of the gift |
| Category | Gift category |
| Total Received | Total accepted purchase receipts |
| Total Allocated | Current campaign allocations |
| Total Distributed | Cumulative distributions |
| Total Returned | Accepted returns |
| Available Stock | Current free stock |
| Damaged Stock | Recorded damaged quantity |
| Minimum Stock | Reorder threshold |
| Stock Status | Available / Low Stock / Out of Stock |

Important:

Use transaction-based inventory calculations rather than manually editing stock balances.

The system must distinguish:

- Available Stock: Stock physically held in the central inventory and not allocated.
- Allocated Stock: Stock currently assigned to active campaigns.
- Distributed Stock: Stock issued to campaign recipients.
- Returned Stock: Previously allocated stock physically received back and accepted.
- Damaged Stock: Stock identified as damaged and not available for distribution.

Do not double-count returned stock. A return must decrease campaign allocation and increase central available inventory simultaneously.

---

### 7. CAMPAIGN STOCK ALLOCATION

Integrate this functionality into the existing Campaign Creation and Campaign Details screens.

Add a new tab:

**Gift & Stock Allocation**

#### Allocation Interface

When a campaign is created or edited, Branding should be able to:

1. Open Gift & Stock Allocation.
2. View all available gifts.
3. Select one or multiple gifts.
4. Enter the required quantity.
5. View current available stock.
6. View the requested allocation.
7. Confirm allocation.

Display:

| Gift | Available Stock | Requested Allocation | Remaining Central Stock |
|---|---:|---:|---:|
| Gift A | 1,000 | 300 | 700 |
| Gift B | 500 | 150 | 350 |

Use real-time inventory validation.

#### Allocation Rules

- A campaign can have multiple gifts.
- A gift can be allocated to multiple campaigns.
- Multiple allocation transactions can exist for the same gift and campaign.
- Do not allow allocation beyond available central stock.
- Maintain original and additional allocations separately.
- Every allocation must have a unique transaction reference.
- Record the allocation date and user.
- Allow allocation only to eligible campaign statuses.

#### Allocation Summary

For each campaign and gift, show:

- Initial Allocation
- Additional Allocation
- Total Allocation
- Total Distributed
- Remaining Allocated Quantity
- Returned Quantity
- Damaged Quantity
- Shortage Quantity

Formula:

Total Allocation = Initial Allocation + Additional Allocation

Remaining Campaign Stock = Total Allocation − Total Distributed − Accepted Returns − Approved Write-offs − Approved Shortages.

The campaign stock should be available for distribution only when the allocation is confirmed.

---

### 8. GIFT DISTRIBUTION MANAGEMENT

Create a Gift Distribution screen within each campaign.

Allow Branding users to record every gift distribution.

Fields:

- Distribution ID
- Campaign ID
- Campaign Name
- Gift Name
- Distribution Date
- Recipient Name
- Recipient Type
- Recipient Reference / Employee ID / Customer ID (Optional)
- Contact Number (Optional)
- Quantity Distributed
- Distributed By
- Remarks
- Supporting Attachment (Optional)

Features:

- Single distribution entry.
- Bulk distribution entry.
- Multiple recipients.
- Import distribution details through Excel.
- Download distribution template.
- Export distribution history.
- Search recipient-wise distribution history.
- Filter by gift and distribution date.

#### Automatic Stock Deduction

Whenever a distribution is confirmed:

1. Validate available campaign stock.
2. Record the distribution transaction.
3. Deduct distributed quantity from campaign remaining stock.
4. Update campaign stock summary.
5. Generate a stock ledger entry.
6. Record user and timestamp.

Do not allow negative stock.

Allow authorized users to reverse an incorrect distribution only through an auditable reversal transaction. Never delete historical distribution transactions.

---

### 9. ADDITIONAL CAMPAIGN STOCK ALLOCATION

Sometimes the initial campaign allocation may not be sufficient.

Provide an Additional Allocation feature.

Example:

Initial Allocation: 300 gifts

Distributed: 280 gifts

Remaining: 20 gifts

Additional Requirement: 100 gifts

Available Central Stock: 500 gifts

Additional Allocation: 100 gifts

New Campaign Allocation: 400 gifts

New Remaining Quantity: 120 gifts.

Capture:

- Campaign ID
- Gift ID
- Previous Allocation
- Additional Quantity
- Total Allocation After Addition
- Reason for Additional Allocation
- Requested By
- Approved By (Where approval is enabled)
- Allocation Date

Additional allocations must be recorded as independent ledger transactions.

---

### 10. STOCK RETURN & CAMPAIGN CLOSURE

This is a critical component.

Once a campaign is completed, the system must initiate a stock reconciliation process.

Create a Return Stock screen.

#### Return Summary

For each allocated gift:

| Particulars | Quantity |
|---|---:|
| Initial Allocation | 300 |
| Additional Allocation | 100 |
| Total Allocation | 400 |
| Total Distributed | 280 |
| Expected Remaining | 120 |
| Physically Returned | 115 |
| Damaged | 3 |
| Missing / Shortage | 2 |

The system should automatically calculate the expected remaining quantity.

#### Return Entry Fields

- Campaign ID
- Campaign Name
- Return Reference Number
- Return Date
- Gift Name
- Expected Remaining Quantity
- Actual Returned Quantity
- Damaged Quantity
- Missing Quantity
- Return Remarks
- Returned By
- Received By
- Supporting Photos / Attachments

#### Return Validation

Ensure:

Actual Returned + Damaged + Missing = Expected Remaining.

Any variance must be explained and approved.

Only accepted physical returned quantities should be credited back to In-House Stock.

Damaged gifts must be recorded separately and must not become available inventory.

Missing gifts should be recorded as approved shortages or write-offs.

#### Return Workflow

Return Initiated → Physical Verification → Submitted → Approved → In-House Stock Updated → Campaign Stock Closed.

Allow partial returns when necessary.

Do not close campaign stock until all allocated gift quantities are reconciled.

---

### 11. STOCK LEDGER – MOST IMPORTANT

Develop a comprehensive inventory ledger that records every stock movement.

The ledger must be transaction-based, immutable and fully auditable.

#### Ledger Transaction Types

1. Opening Stock
2. Purchase Receipt
3. Purchase Reversal
4. Initial Campaign Allocation
5. Additional Campaign Allocation
6. Gift Distribution
7. Campaign Stock Return
8. Damaged Stock
9. Stock Adjustment
10. Stock Write-off
11. Transaction Reversal

#### Ledger Columns

- Transaction ID
- Transaction Date & Time
- Gift ID
- Gift Name
- Transaction Type
- Reference Number
- Campaign ID
- Campaign Name
- Quantity In
- Quantity Out
- Available Balance
- Allocated Balance
- Transaction Remarks
- Performed By
- Approved By
- Created Timestamp

#### Ledger Example

| Transaction | In | Out | Central Available |
|---|---:|---:|---:|
| Opening Stock | 100 | 0 | 100 |
| Bulk Purchase | 500 | 0 | 600 |
| Campaign A Allocation | 0 | 200 | 400 |
| Campaign B Allocation | 0 | 100 | 300 |
| Campaign A Return | 50 | 0 | 350 |

Distribution is a movement from allocated stock to distributed stock and must not deduct central inventory a second time.

Maintain separate central inventory and campaign inventory balances.

#### Ledger Features

- Gift-wise ledger.
- Campaign-wise ledger.
- Date-wise ledger.
- Transaction-type filters.
- User-wise transaction history.
- Search by transaction reference.
- Export to Excel.
- Export to PDF.
- Print-friendly ledger.
- Opening and closing balances for selected date ranges.
- Transaction drill-down to the original purchase, allocation, distribution or return.

Never allow direct editing or deletion of posted ledger entries.

Corrections must happen through reversal and replacement transactions.

---

### 12. INVENTORY DASHBOARD

Create a professional dashboard using the existing Big Day UI design system.

#### KPI Cards

1. Total Gift Categories
2. Total Gift Items
3. Total In-House Stock
4. Total Allocated Stock
5. Total Distributed Gifts
6. Total Returned Gifts
7. Damaged Stock
8. Low Stock Alerts

#### Dashboard Charts

- Gift-wise available stock.
- Campaign-wise gift allocation.
- Campaign-wise distribution.
- Purchase vs Distribution trends.
- Monthly gift procurement.
- Gift distribution trends.
- Stock utilization percentage.

#### Campaign Inventory Overview

Display:

| Campaign | Allocated | Distributed | Remaining | Status |
|---|---:|---:|---:|---|
| Campaign A | 400 | 280 | 120 | Active |
| Campaign B | 200 | 150 | 50 | Active |

Clicking a campaign should open its detailed stock allocation and distribution information.

---

### 13. DATABASE DESIGN

Design normalized relational database tables.

Suggested tables:

**gift_categories**
- id
- category_name
- description
- status
- created_at

**gift_master**
- id
- gift_code
- gift_name
- category_id
- description
- image_url
- unit_of_measurement
- standard_unit_cost
- minimum_stock
- status
- created_by
- created_at
- updated_at

**gift_suppliers**
- id
- supplier_name
- contact_person
- phone
- email
- address
- status

**gift_purchases**
- id
- purchase_number
- supplier_id
- invoice_number
- purchase_date
- invoice_date
- total_amount
- attachment_url
- status
- created_by
- approved_by
- created_at

**gift_purchase_items**
- id
- purchase_id
- gift_id
- ordered_quantity
- received_quantity
- accepted_quantity
- damaged_quantity
- unit_price
- tax_amount
- total_amount

**gift_campaign_allocations**
- id
- allocation_number
- campaign_id
- gift_id
- allocation_type
- quantity
- reason
- status
- allocated_by
- approved_by
- allocated_at

**gift_distributions**
- id
- distribution_number
- campaign_id
- gift_id
- recipient_name
- recipient_type
- recipient_reference
- distribution_date
- quantity
- distributed_by
- remarks
- status
- created_at

**gift_stock_returns**
- id
- return_number
- campaign_id
- return_date
- returned_by
- received_by
- status
- remarks
- approved_by
- created_at

**gift_stock_return_items**
- id
- return_id
- gift_id
- expected_quantity
- accepted_quantity
- damaged_quantity
- shortage_quantity
- remarks

**gift_stock_ledger**
- id
- transaction_number
- transaction_date
- gift_id
- transaction_type
- reference_type
- reference_id
- campaign_id
- quantity_in
- quantity_out
- central_balance_after
- allocated_balance_after
- remarks
- performed_by
- approved_by
- created_at

**gift_stock_adjustments**
- id
- adjustment_number
- gift_id
- adjustment_type
- quantity
- reason
- status
- requested_by
- approved_by
- created_at

**gift_stock_balances**
- gift_id
- central_available_quantity
- allocated_quantity
- distributed_quantity
- damaged_quantity
- updated_at

Use the existing Big Day campaign table and user table. Do not create duplicate campaign or user master tables.

Add appropriate foreign keys, unique constraints, indexes and audit fields.

Use the existing database technology, ORM and migration framework. Do not introduce an additional database or duplicate infrastructure.

---

### 14. STOCK CALCULATION ENGINE

Implement a reliable stock calculation engine.

**Central Available Stock**

Opening Stock + Accepted Purchase Receipts + Accepted Campaign Returns + Positive Adjustments − Campaign Allocations − Approved Write-offs − Negative Adjustments.

**Campaign Allocated Stock**

Initial Allocations + Additional Allocations − Distributed Quantity − Accepted Returns − Approved Write-offs − Approved Shortages.

**Distributed Stock**

Sum of confirmed gift distribution transactions.

**Damaged Stock**

Sum of confirmed damaged stock receipts and campaign returns, less authorized disposal or write-off movements, according to the selected inventory accounting policy.

Important:

- Avoid double deductions.
- Avoid double credits.
- Prevent negative inventory.
- Maintain consistent transaction balances.
- Reconcile balances against the ledger.
- Ensure concurrent allocations cannot oversell stock.

Implement stock movements inside database transactions with appropriate row-level locking or equivalent concurrency control.

Every stock movement must be atomic.

The ledger is the authoritative transaction history. Cached stock balances may be maintained for performance but must be reconcilable against the ledger.

---

### 15. ROLE-BASED ACCESS CONTROL

Integrate with the existing Big Day user and permission management system.

Suggested permissions:

**Super Admin**
- Full access.
- Manage permissions.
- Approve adjustments.
- Reverse transactions.
- View complete ledger.

**Branding Admin**
- Create gift masters.
- Record bulk purchases.
- Allocate campaign stock.
- Record distributions.
- Initiate stock returns.
- View inventory and reports.

**Branding User**
- View available inventory.
- Record permitted campaign distributions.
- Request additional stock.
- Initiate return entries.

**Inventory Manager**
- Verify physical stock.
- Approve purchase receipts.
- Receive campaign returns.
- Manage stock reconciliation.

**Management / HOD**
- View dashboards.
- View stock reports.
- Approve transactions where configured.
- Review discrepancies.

**General User**
- No access unless specifically granted.

Implement granular permissions for:

- View
- Create
- Edit Draft
- Submit
- Approve
- Reject
- Export
- Reverse
- View Financial Information

---

### 16. NOTIFICATIONS & ALERTS

Implement notifications for:

- New purchase submitted for approval.
- Purchase approved.
- Campaign allocation completed.
- Additional stock request submitted.
- Additional stock allocated.
- Campaign stock reaching a low balance.
- Campaign completed but stock not returned.
- Stock return pending verification.
- Stock discrepancy identified.
- Stock adjustment awaiting approval.
- Minimum stock level reached.

Use the existing Big Day notification infrastructure.

Avoid unnecessary duplicate notifications.

---

### 17. REPORTING & EXPORTS

Develop the following reports:

1. Current In-House Stock Report.
2. Gift-wise Stock Ledger.
3. Campaign-wise Allocation Report.
4. Campaign-wise Distribution Report.
5. Campaign-wise Return Report.
6. Gift Procurement Report.
7. Supplier-wise Purchase Report.
8. Damaged and Missing Stock Report.
9. Stock Adjustment Report.
10. Low Stock Report.
11. Monthly Inventory Movement Report.
12. Campaign Stock Reconciliation Report.
13. Gift Utilization Report.

All reports should support:

- Date range.
- Gift category.
- Gift name.
- Campaign.
- Transaction type.
- Status.
- Excel export.
- PDF export.

---

### 18. UI/UX DESIGN REQUIREMENTS

Follow the existing Big Day application's design language and component architecture.

Requirements:

- Premium, professional corporate interface.
- Consistent sidebar and navigation.
- Responsive desktop, tablet and mobile layout.
- Clear inventory KPI cards.
- Interactive data tables.
- Advanced filters.
- Search and sorting.
- Pagination.
- Loading states.
- Empty states.
- Error handling.
- Confirmation dialogs.
- Success notifications.
- Clear transaction status indicators.

Use color-coded stock indicators:

- Green: Healthy Stock.
- Yellow: Low Stock.
- Red: Out of Stock.
- Blue: Allocated.
- Grey: Inactive / Closed.

Provide a clean campaign-level inventory interface with separate tabs:

1. Allocation
2. Distribution
3. Additional Allocation
4. Stock Return
5. Reconciliation
6. Stock History

Avoid unnecessary complexity in day-to-day operations. The normal gift distribution process should require as few steps as possible.

---

### 19. VALIDATIONS & BUSINESS RULES

Implement all the following validations:

1. Cannot allocate more than central available stock.
2. Cannot distribute more than campaign remaining allocation.
3. Cannot return more than the expected remaining quantity.
4. Cannot return the same quantity twice.
5. Cannot approve the same transaction twice.
6. Cannot delete posted inventory transactions.
7. Cannot close campaign stock with unreconciled quantities.
8. Cannot use inactive gifts for new transactions.
9. Cannot submit a purchase with invalid or zero quantities.
10. Cannot approve a stock adjustment without a reason.
11. Cannot modify an approved purchase without a reversal or amendment workflow.
12. Cannot create duplicate transaction numbers.
13. Cannot create concurrent allocations that exceed available stock.
14. Cannot silently modify historical inventory balances.
15. Cannot issue a gift without a valid campaign allocation.
16. Cannot reopen closed inventory without appropriate permission and audit logging.

All monetary and quantity calculations must use appropriate decimal/integer data types. Use integer quantities for indivisible gift units.

---

### 20. AUDIT TRAIL & SECURITY

Maintain an audit trail for every critical action.

Record:

- User ID.
- Action performed.
- Module.
- Record ID.
- Previous value.
- New value.
- Timestamp.
- IP address where available.
- Approval details.
- Reason for modification or reversal.

Use the existing authentication and authorization architecture.

Implement server-side permission checks. Do not rely only on hiding buttons in the frontend.

Validate all input server-side.

Prevent unauthorized modification of ledger transactions.

---

### 21. TESTING REQUIREMENTS

Conduct complete functional, integration, security and regression testing.

#### Scenario 1 – Bulk Purchase

Purchase 1,000 gifts.

Expected:
- Central stock = 1,000.
- Ledger shows purchase receipt of 1,000.

#### Scenario 2 – Initial Campaign Allocation

Allocate 300 gifts to Campaign A.

Expected:
- Central available = 700.
- Campaign A allocation = 300.
- Ledger records allocation of 300.

#### Scenario 3 – Gift Distribution

Distribute 200 gifts.

Expected:
- Central available = 700.
- Campaign A remaining = 100.
- Distributed = 200.

#### Scenario 4 – Additional Allocation

Allocate another 100 gifts to Campaign A.

Expected:
- Central available = 600.
- Campaign A total allocation = 400.
- Campaign A remaining = 200.

#### Scenario 5 – Campaign Closure

Distribute another 150 gifts.

Expected:
- Total distributed = 350.
- Expected remaining = 50.

Return 45 acceptable gifts and identify 3 damaged and 2 missing.

Expected:
- Central available = 645.
- Campaign remaining = 0.
- Damaged = 3.
- Missing = 2.
- Campaign inventory reconciliation = completed.

#### Scenario 6 – Concurrent Allocation

Two users attempt to allocate the same remaining inventory simultaneously.

Expected:
- Only valid allocations are accepted.
- Inventory must never become negative.
- Rejected transaction must display a clear message.

#### Scenario 7 – Transaction Reversal

Reverse an incorrect distribution.

Expected:
- Original record remains in history.
- Reversal entry is generated.
- Campaign available quantity is restored.
- Complete audit history is maintained.

#### Scenario 8 – Ledger Reconciliation

Recalculate every gift's stock from the ledger.

Expected:
- Calculated balances match cached inventory balances.
- Any discrepancy is highlighted for investigation.

---

### 22. IMPLEMENTATION APPROACH

Before development:

1. Inspect the complete existing Big Day codebase.
2. Understand the existing campaign creation and campaign management workflows.
3. Identify the existing database structure.
4. Review the authentication and permission system.
5. Review the existing notification infrastructure.
6. Review existing UI components and design standards.
7. Identify reusable components and APIs.
8. Understand existing naming conventions and folder structures.

Then prepare the implementation plan.

Do not rewrite existing working modules.

Do not create duplicate functionality.

Do not change existing campaign workflows unnecessarily.

Implement the module using the existing technology stack.

Create proper database migrations and maintain backward compatibility.

---

### 23. FINAL ACCEPTANCE CRITERIA

The module will be considered complete only when:

- Branding can record bulk gift purchases.
- Purchased gifts are added to central inventory after receipt approval.
- Campaigns can allocate gifts from available inventory.
- Multiple gift types can be allocated to one campaign.
- Additional allocations are supported.
- Actual gift distributions are tracked.
- Distribution automatically updates campaign balances.
- Unused gifts can be returned after campaign completion.
- Damaged and missing gifts are separately recorded.
- Returned accepted gifts are credited to central inventory.
- Every transaction is reflected in the stock ledger.
- Historical transactions cannot be silently altered or deleted.
- Campaign-wise and gift-wise reconciliation works.
- Management can access inventory dashboards and reports.
- Role-based permissions work correctly.
- All calculations are accurate.
- All critical test scenarios pass.

### FINAL DEVELOPMENT INSTRUCTION

Build this as a production-ready Gift Stock Management and Inventory Ledger Module, not merely a collection of CRUD screens.

The primary objective is to establish complete inventory accountability from the moment Branding purchases a gift until the gift is distributed or physically returned to the central inventory.

Maintain a single source of truth for stock movements, ensure transaction integrity, prevent negative stock, and provide complete traceability for every gift purchased, allocated, distributed, returned, damaged or written off.

Prioritize data accuracy, operational simplicity, auditability, scalability and seamless integration with the existing Big Day Campaign Management module.
