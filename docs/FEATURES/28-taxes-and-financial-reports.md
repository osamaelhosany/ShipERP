# FEAT-28: Taxes Reports & Financial Statements

## Feature Information
- **Feature Name:** Taxes Reports & Financial Statements
- **Feature ID:** `FEAT-28`
- **Description:** Statutory tax compliance and executive financial reporting suite consisting of `TaxesReportView` (Output VAT, Input VAT, Net VAT Payable/Credit, and Corporate Tax estimation) and `FinancialReportsView` (4-tab Income Statement / P&L, Balance Sheet, Trial Balance, and Reference Profitability).
- **Business Purpose:** Consolidate multi-currency invoices, vendor bills, direct operational costs, and chart-of-accounts ledger movements into functional currency (EGP) tax filings and financial statements.
- **Target User / Actor:** Finance (`finance`), Operations (`ops`), and System Admin (`admin`); all roles can view and print.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Sidebar -> **Accounting** -> **7. Taxes reports** (`currentView === 'taxreports'`).
  - Sidebar -> **Accounting** -> **8. Financial reports** (`currentView === 'finreports'`).
- **Taxes Reports (`TaxesReportView`):**
  - Filter by `From Date` and `To Date` (plus global Header `Branch` selector).
  - 4 Summary KPI Cards (consolidated in EGP):
    - **Output VAT (Invoices)** + Taxable Sales base.
    - **Input VAT (Vendor Bills)** + Taxable Purchases base.
    - **Net VAT Payable / (Credit)** (`Output VAT - Input VAT`).
    - **Est. Corporate Income Tax (`db.rpt.tax`, default `22.5%`)** on `max(0, Total Revenue - Total Expenses)`.
  - **Output VAT Register — Sales Invoices** & **Input VAT Register — Vendor Bills** tables.
  - **Print Tax Report** -> opens white-paper `VAT & TAX COMPLIANCE REPORT` in `PrintModal`.
- **Financial Reports (`FinancialReportsView`):**
  - Filter by `From Date` / `To Date` (plus global Branch selector) and **Print Report** (`FINANCIAL STATEMENTS REPORT`).
  - 4 Report Tabs:
    1. **Income Statement (P&L) (`pnl`):** Operating Revenue (invoice subtotals in EGP), Less Vendor Bills Subtotal, Less Direct Operational Costs -> Gross Operating Profit -> Less Expense Accounts Journal Entries & Overhead Allocation (`db.rpt.oh`, default `5%`) -> Pre-Tax Operating Profit -> Less Corporate Tax (`22.5%`) -> Net Profit / (Loss).
    2. **Balance Sheet (`balance`):** Assets (`Bank and Boxes` + `Accounts Receivable [Open Invoices + AR Control]` + `Fixed Assets`) alongside Liabilities & Equities (`Accounts Payable [Unpaid Bills + AP Control]` + `Equities & Share Capital` + `Current Period Net Profit`).
    3. **Trial Balance (`trial`):** Every COA entry from `db.acct` grouped by normalized account type with `Opening (EGP)`, `Debits (EGP)`, `Credits (EGP)`, `Closing Balance (EGP)`, and summary Totals.
    4. **Reference Profitability (`refs`):** Configurable `Overhead %` & `Corporate Income Tax %` inputs persisted to `db.rpt`, and per-reference EGP P&L combining `db.invoices`, `db.bills`, and `db.costs` via `calculateNetProfit()`.

## Technical Implementation
- **Source Files:** `src/views/FinancialReportsView.tsx` (`TaxesReportView`, `FinancialReportsView`), `src/views/AccountingView.tsx` (`normalizeAccountType`, `getAccountTypeMeta`), `src/utils/calculations.ts` (`convertToEgp`, `calculateNetProfit`, `fromMinor`, `toMinor`).
- **Key Computations:**
  - All foreign-currency invoices and vendor bills convert using their stored `rate` (or fallback spot `db.rates`) via `convertToEgp`.
  - COA account balances aggregate `periodTxns` (`dateOk` + `branchOk`) on top of `acc.opening`.
  - Balance Sheet combines COA control accounts (`accounts_receivable`, `accounts_payable`) with unpaid `db.invoices` and unpaid `db.bills` to reflect sub-ledger AR/AP even before manual journal postings.

## Feature Dependencies
- Reads `db.invoices`, `db.bills`, `db.costs`, `db.acct`, `db.txns`, `db.refs`, `db.rates`, `db.branches`, `db.brand`, `db.rpt`.
- Writes `db.rpt` (`oh`, `tax`) on blur in the Reference Profitability tab.
- Shares `PrintModal` via `App.handlePrintStatement`.

## Developer Notes
- **Balance Sheet Double-Counting Caution:** If a user manually posts receivable or payable opening/journal amounts directly into an `accounts_receivable` or `accounts_payable` COA account *and* also has open sub-ledger `db.invoices` or `db.bills`, `totalArEgp = arControlEgp + unpaidReceivablesEgp` and `totalApEgp = apControlEgp + unpaidPayablesEgp` will add both together. In default seeded data, `1110 Trade Accounts Receivable` and `2010 Terminal & Vendor Accounts Payable` start at `0.00` opening balance so sub-ledger totals remain clean.
- **Account Currency Rate in Trial Balance:** `accountRows` converts `acc.opening` and `periodTxns` using spot `db.rates` (`convertToEgp(..., undefined, rates)`).
