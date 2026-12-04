# FEAT-14: Chart of Accounts, Journal & Bank Reconciliation

## Feature Information
- **Feature Name:** Chart of Accounts, Journal & Bank Reconciliation
- **Feature ID:** `FEAT-14`
- **Description:** Four-tab accounting suite providing full Chart of Accounts CRUD across 6 standardized account types (with inline type modification), Daily Journal Vouchers (`JV-*`), interactive Bank & Boxes Statement Reconciliation with locking, and an Accounts Receivable Aging summary.
- **Business Purpose:** Maintain a structured general ledger chart of accounts, track cash/bank/custody and nominal inflows/outflows, verify book balances against external bank statements, and review unpaid client receivables.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented (Receivables Aging tab sums mixed currencies without EGP conversion and displays `$`).

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **3. Chart of accounts** (`currentView === 'accounting'`).
- **Tabs & Actions:**
  1. **Chart of Accounts (`coa`):**
     - Create, Edit, and Delete (2-click armed) accounts with `Account Code`, `Account Name *`, `Account Type *`, `Currency` (from `db.rates`), `Opening Balance`, and `Description / Notes`.
     - Supported **Account Types** (`ACCOUNT_TYPE_OPTIONS`):
       - `Accounts Payable` (`accounts_payable`)
       - `Accounts Receivable` (`accounts_receivable`)
       - `Bank and Boxes` (`bank_boxes` — includes legacy `cash`, `bank`, `custody`)
       - `Expenses` (`expenses`)
       - `Fixed Assets` (`fixed_assets`)
       - `Equities` (`equities`)
     - Filter ledger table by All Types or any of the 6 account type pills.
     - Modify any account's type directly inline from the **Account Type (Modify)** dropdown in the table (`canWrite` users).
  2. **Daily Journal (`journal`):**
     - Post voucher (`JV-{BRANCH}-{YYYY}-{SEQ}` if voucher number blank) selecting `Account`, `Date`, `Movement Direction` (`in` Debit / `out` Credit), `Amount (> 0)`, `Category`, optional `Reference` (`db.refs`), and `Description / Memo`.
     - View branch-scoped Journal Entries Ledger (including `PV-*` vouchers posted by Vendor Bill payments).
  3. **Bank & Boxes Reconciliation (`reconciliation`):**
     - Select account (defaults to first `Bank and Boxes` account), enter `Statement Closing Date` & `Statement Ending Balance`, toggle cleared checkboxes on individual transactions, inspect `Unreconciled Variance`, and click **Lock Reconciliation** when `differenceMinor === 0`.
  4. **Receivables Aging (`aging`):**
     - Displays unpaid invoices grouped by customer across `Current (0-30d)`, `31 - 60 Days`, `61 - 90 Days`, and `90+ Days` brackets based on `inv.created_at`.

## Technical Implementation
- **Source Files:** `src/views/AccountingView.tsx`, `src/services/db.ts`, `src/utils/calculations.ts`.
- **Key Functions & Exports:**
  - `ACCOUNT_TYPE_OPTIONS`, `normalizeAccountType(type)`, `getAccountTypeMeta(type)` (`AccountingView.tsx:34-94`): Normalizes legacy `'cash' | 'bank' | 'custody'` types to `'bank_boxes'` so older LocalStorage databases remain compatible. Imported by `BillsView.tsx` and `FinancialReportsView.tsx`.
  - `handleSaveAccount` (`AccountingView.tsx:178`): Creates or updates `AccountItem` (auto-generating numeric code `1000 + (n + 1) * 10` if blank), logs `accounting.account_created` or `accounting.account_updated`.
  - `handleQuickTypeChange` (`AccountingView.tsx:236`): Updates `acc.type` inline and logs `accounting.account_type_modified`.
  - `handleDeleteAccount` (`AccountingView.tsx:252`): 3-second armed delete, logs `accounting.account_deleted`.
  - `handlePostTxn` (`AccountingView.tsx:267`): Validates `toMinor(amount) > 0`, assigns `JV` voucher via `seq()`, prepends `JournalTransaction`, logs `accounting.journal_post`.
  - `toggleCleared` (`AccountingView.tsx:306`) & `handleLockReconciliation` (`AccountingView.tsx:329`): Reconciles cleared transactions when `differenceMinor === 0`, appends `ReconciliationHistory`, stamps `rec` & `rec_on`, and logs `accounting.reconciled`.

## Feature Dependencies
- Reads/writes `db.acct`, `db.txns`, `db.recs`, `db.invoices`, `db.refs`, `db.rates`.
- Seeded in `db.ts` with 8 default COA accounts (`1010` Alexandria HQ Cash Box, `1020` CIB Marine Operations USD, `1030` Port Captain Petty Custody, `1110` Trade Accounts Receivable, `1510` Container & Yard Equipment, `2010` Terminal & Vendor Accounts Payable, `3010` Paid-Up Share Capital, `5010` Stevedoring & Port Dues Expense).
- Shared helpers consumed by `BillsView.tsx` (filtering `bank_boxes` and `expenses`/`accounts_payable`) and `FinancialReportsView.tsx` (Balance Sheet & Trial Balance grouping).

## Developer Notes
- **Aging Currency Precision:** In the `aging` tab (`AccountingView.tsx:1077-1097`), bracket buckets sum `toMinor(inv.amount)` directly without converting non-USD invoices via `convertToEgp()`, and render values prefixed with `$`.
- **Reconciliation Dropdown:** Although `reconAcctId` defaults to the first `bank_boxes` account (`bankBoxesAccounts`), the account `<select>` (`AccountingView.tsx:908`) renders all `accounts` rather than restricting strictly to `bankBoxesAccounts`.

---

## Accounting department structure (December 2026)

The sidebar groups the Accounting department as follows (labels carry no numbers):

| Group | Screens |
|---|---|
| General ledger | Chart of accounts (accounts, journal entries, trial balance) |
| Clients & agents | Clients & agents, Invoices, Receipts / debit / credit notes, Client statements, Agent statements, Client & agent reports |
| Vendors | Vendors, Bills & payments, Vendor reports |
| Custodies | Employee custodies |
| Treasury | Treasury general ledger |
| Banks | Banks, Bank reconciliation, Cheques, Deposits & withdrawals, Bank statements |
| Settings & reports | Currencies & FX rates, Tax reports, Financial reports, Invoice layout |

Every document posts a balanced double-entry journal (`src/utils/ledger.ts`) in EGP with the original currency and rate kept per line:

| Document | Journal |
|---|---|
| Invoice | Dr receivables (client or agent) / Cr revenue (service item GL or 4110) / Cr VAT output |
| Receipt | Dr bank or cash / Cr receivables at the invoice rate, FX difference to 4900 |
| Credit / debit note | Reverse / repeat the invoice pattern |
| Vendor bill | Dr expense or direct cost / Dr VAT input / Cr payables (vendor) |
| Bill payment | Dr payables at the bill rate / Cr bank or cash, FX difference to 4900 |
| Custody | Issue Dr custodies / Cr bank; settle Dr expense (+VAT) or cash / Cr custodies |
| Cheque received | Dr cheques under collection / Cr receivables; cleared Dr bank / Cr cheques under collection |
| Cheque issued | Dr payables / Cr cheques payable; presented Dr cheques payable / Cr bank |
| Bank transaction | Deposits, withdrawals, transfers (with FX), charges, interest |

System control accounts (`sys` key) are created on load and cannot be deleted. Documents created before the ledger existed are flagged `legacy_gl` and posted with "Post them to the ledger" on the client & agent and vendor reports pages. Corrections are made by reversing entries, never by deleting them.

## Round 2 additions

- **Fixed assets & depreciation** (Chart of accounts › Fixed assets & depreciation): asset register (FA-YYYY-0001), straight-line or double declining balance, monthly run posting one entry at month end (Dr 6200 Depreciation expense / Cr 1690 Accumulated depreciation), per-asset schedule, disposal with gain or loss to 4910.
- **Custody settlement**: one settlement holds several expense receipts. If the employee spent more than the custody, the excess is paid from a chosen cash box or bank; if less and the custody is closed, the rest is returned into a chosen cash box or bank. Voiding any line reverses the whole settlement.
- **Cheques, simplified**: one register for received and issued cheques with the essential fields only. Received: In hand → Collected (into a chosen bank) or Bounced. Issued: Issued → Paid by bank or Cancelled. Purposes: pay a vendor, cash withdrawal for the line (Dr cash box / Cr cheques payable), other payee. Cheque books per bank account give issued cheques their next serial; spoiled leaves and cancelled cheques stay in the register. Optional allocation to the oldest open invoices or bills. Printable cheque voucher with amount in words.
- **Printing**: invoices, receipt vouchers, debit / credit notes and cheque vouchers print on true A4 (210 × 297 mm, no browser margins). Invoices can print as "Invoice" (tax invoice title) or "Statement".
- **Receipts, debit & credit notes** follow the Invoices layout: form on top, searchable list with Print and Void.
- New documents show dates as dd/mm/yyyy.
