# WF-07: Vendor Bills, Payment Vouchers, Taxes & Financial Statements

## 1. Business Purpose
Execute the Accounts Payable and Statutory Reporting cycle: register suppliers, record multi-currency Vendor Bills with date-specific FX rates and Input VAT, settle bills via Bank & Boxes Payment Vouchers (`PV-*`), reconcile Tax filings (Output VAT vs Input VAT), and generate consolidated EGP Financial Statements.

## 2. Starting Point
Finance user (`finance` or `admin`) opens Accounting modules **1. Vendors**, **5. Create & list bills**, **6. Currencies & FX rates**, **7. Taxes reports**, or **8. Financial reports**.

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance User
    participant VND as VendorsView
    participant BILL as BillsView
    participant ACC as AccountingView
    participant TAX as TaxesReportView
    participant FIN as FinancialReportsView
    participant DB as services/db.ts

    Fin->>VND: Create Vendor (category from VENDOR_TYPES, Tax ID, terms, IBAN)
    VND->>DB: Save vendor in db.m.vendors

    Fin->>BILL: Select Vendor, Bill Date, Currency & Reference
    BILL->>BILL: Lookup rate on Bill Date via getRateOfForDate()
    Fin->>BILL: Enter line items & Input VAT -> Save & Post Vendor Bill
    BILL->>DB: Save VendorBill (BILL-*, status: 'unpaid')

    Fin->>BILL: Click 'Pay Bill' -> Pick Bank / Box Account -> Confirm Payment
    BILL->>DB: Bill -> 'paid' + Post Payment Voucher (PV-*, dir: 'out') in db.txns
    DB-->>ACC: Reflect outflow in Chart of Accounts & Bank Reconciliation

    Fin->>TAX: Open 7. Taxes reports (filter date range)
    TAX-->>Fin: Output VAT (Invoices) - Input VAT (Bills) = Net VAT Payable + Est. Corp Tax

    Fin->>FIN: Open 8. Financial reports
    FIN-->>Fin: Income Statement (P&L), Balance Sheet, Trial Balance, Ref Profitability
```

## 4. Detailed Steps & System Responses
1. **Vendor Onboarding (`VendorsView`):** Create supplier profiles with `VENDOR_TYPES` category, Tax ID, contact details, default currency, credit/cash terms, and IBAN/bank details; inspect historical EGP spend and unpaid payables in **Vendors Reports**.
2. **Chart of Accounts & Dated FX Setup (`AccountingView` & `RatesView`):** Ensure `bank_boxes`, `expenses`, `accounts_payable`, `accounts_receivable`, `fixed_assets`, and `equities` accounts exist in COA, and daily currency rates are logged in `Exchange Rates (Date by Date)`.
3. **Vendor Bill Recording (`BillsView`):**
   - Selecting a vendor pre-fills name and currency; changing `Bill Date` or `Currency` automatically resolves `rate` via `getRateOfForDate`.
   - Line items compute Subtotal, Input VAT (`tax`), and Total (`amount`), persisted in `db.bills` (`BILL-{BRANCH}-{YYYY}-{SEQ}`).
4. **Bill Settlement & Automatic Payment Voucher (`BillsView:handleConfirmPayBill`):**
   - Clicking **Pay Bill** lets Finance select a `Bank and Boxes` account.
   - Confirming sets `status = 'paid'`, converts the bill total into the payment account's currency if different, and posts an outflow `JournalTransaction` (`PV-{BRANCH}-{YYYY}-{SEQ}`) to `db.txns` (`dir: 'out'`), immediately updating account book balances in `AccountingView` and Trial Balance.
5. **VAT & Corporate Tax Compliance (`TaxesReportView`):**
   - Aggregates `db.invoices` (Output VAT), `db.bills` (Input VAT), and `db.costs` in EGP across branch & date filters, computing `Net VAT Payable / (Credit)` and estimated corporate tax (`db.rpt.tax`).
   - **Print Tax Report** exports the register via `PrintModal`.
6. **Financial Statements (`FinancialReportsView`):**
   - **Income Statement (P&L):** Revenue minus Vendor Bills, Direct Costs, Expense account JVs, Overhead (`db.rpt.oh`), and Corporate Tax.
   - **Balance Sheet:** Bank & Boxes + AR (Open Invoices + AR control) + Fixed Assets vs AP (Unpaid Bills + AP control) + Equities + Net Profit.
   - **Trial Balance:** Consolidated EGP opening, debits, credits, and closing balance per COA account.
   - **Reference Profitability:** Per-file EGP margin combining invoices, bills, and direct costs.

## 5. Error & Recovery Scenarios
- **Cross-Currency Bill Payment:** If a USD Vendor Bill is settled from an EGP Bank Box, `handleConfirmPayBill` converts the USD bill EGP equivalent using today's account currency FX rate before posting the `PV-*` transaction.
- **No Journal Entry Option:** Selecting `-- Mark paid without journal entry --` marks the bill `paid` in `db.bills` without affecting cash/bank balances in `db.txns`.
