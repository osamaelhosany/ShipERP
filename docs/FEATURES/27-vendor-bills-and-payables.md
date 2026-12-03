# FEAT-27: Vendor Bills, Accounts Payable & Payment Vouchers

## Feature Information
- **Feature Name:** Vendor Bills, Accounts Payable & Payment Vouchers
- **Feature ID:** `FEAT-27`
- **Description:** Accounts Payable management module (`BillsView`) supporting multi-line **Vendor Bills** (`BILL-*`) with date-aware FX lookup, Input VAT tracking, operational reference linking, Expense/AP account assignment, Bill Settlement (**Pay Bill**) generating Payment Vouchers (`PV-*`) in the accounting ledger, printable Vendor Bill slips, and an integrated **Direct Operational Costs** tab.
- **Business Purpose:** Record and settle supplier payables (ports, terminals, haulage, container leasing, customs, bunkers), feed Input VAT into tax reports, allocate costs to shipment references, and record bank/cash outflows.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **5. Create & list bills** (`currentView === 'bills'`).
- **Tabs & Actions:**
  1. **Vendor Bills (`bills`):**
     - **Create / Edit Bill:**
       - Choose registered vendor from `db.m.vendors` (auto-fills `Vendor Name` and default `Currency`) or type a custom vendor.
       - Specify `Bill No.` (blank auto-generates `BILL-{BRANCH}-{YYYY}-{SEQ}`), `Branch`, `Bill Date`, `Due Date`, `Currency`, `Rate to EGP on {billDate}` (auto-synced via `getRateOfForDate`), `Expense / AP Account` (`db.acct`), `Operational Reference` (`db.refs`), and `Taxable (Input VAT)` + `VAT Rate (%)`.
       - Add/remove bill line items (`Category`, `Description *`, `Qty`, `Unit Cost`, per-line `VAT` checkbox) with live Subtotal, Input VAT, Grand Total, and EGP equivalent preview.
     - **Bills Ledger:** Filter by `All`, `Unpaid`, `Paid`; displays KPI banner `Total Unpaid Payables: EGP ...`.
     - **Row Actions:** `Print` (Vendor Bill / Payable modal via `PrintModal`), `Pay Bill` (opens settlement modal on `unpaid` bills), `Edit`, and 2-click armed `Delete` (`canWrite`).
     - **Pay Bill Modal:** Select a `Bank and Boxes` account (`bank_boxes`) to settle the bill and automatically post a `PV-{BRANCH}-{YYYY}-{SEQ}` credit/outflow `JournalTransaction` (converting bill total to the payment account's currency via EGP when currencies differ), or mark paid without a journal entry.
  2. **Direct Operational Costs (`costs`):**
     - Retained alongside Vendor Bills to log quick single-line direct operational expenses (`Vendor / Supplier`, `Cost Category`, `Amount`, `Currency`, `Reference No.`, `Description`) and display EGP equivalents.

## Technical Implementation
- **Source Files:** `src/views/BillsView.tsx`, `src/views/AccountingView.tsx` (`normalizeAccountType`), `src/utils/calculations.ts` (`calculateInvoiceTotals`, `getRateOfForDate`, `convertToEgp`, `toMinor`, `fromMinor`), `src/App.tsx` (`handlePrintBill`).
- **Key Functions:**
  - `useEffect` (`BillsView.tsx:103-108`): Syncs `rate` from `getRateOfForDate(currency, billDate, rates, rateHistory)` on new bills.
  - `handleSaveBill` (`BillsView.tsx:178`): Validates vendor name and >= 1 line with `toMinor(unit) > 0`, computes `subtotal`/`tax`/`amount` via `calculateInvoiceTotals`, saves `VendorBill` to `db.bills`, logs `bills.created` or `bills.updated`.
  - `handleConfirmPayBill` (`BillsView.tsx:255`): Marks `bill.status = 'paid'`, stamps `paid_on` and `paid_account_id`, optionally posts a `JournalTransaction` (`vno: seq(db, 'PV', bCode)`, `dir: 'out'`, `cat: 'Vendor Bill Settlement'`) into `db.txns`, and logs `bills.paid`.
  - `handleDeleteBill` (`BillsView.tsx:315`): 3-second armed delete, logs `bills.deleted`.
  - `handleAddCost` (`BillsView.tsx:328`): Appends `CostRecord` to `db.costs`, logs `costs.added`.

## Feature Dependencies
- Reads/writes `db.bills`, `db.costs`, `db.txns`, `db.m.vendors`, `db.acct`, `db.refs`, `db.rates`, `db.rate_history`.
- Feeds `VendorsView` (Vendors Reports), `TaxesReportView` (Input VAT Register), `FinancialReportsView` (P&L expenses, Balance Sheet AP, and Reference Profitability), and `RefReportView`.

## Developer Notes
- **Invoice vs Bill Payment Journal Behavior:** Paying a **Vendor Bill** with a selected Bank/Box account automatically posts a `PV-*` outflow `JournalTransaction` in `db.txns`, whereas clicking `Record Payment` on a sales **Invoice** in `InvoicesView` only updates `Invoice.status` without posting a `JV-*`/`RV-*` inflow.
- **Direct Costs Branch & Date Note:** Direct costs logged in the `costs` tab use spot `db.rates` in EGP conversion (`convertToEgp(c.amount, c.currency, undefined, rates)`).
