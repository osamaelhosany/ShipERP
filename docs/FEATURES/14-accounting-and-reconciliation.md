# FEAT-14: Accounting, Cash/Bank Accounts & Bank Reconciliation

## Feature Information
- **Feature Name:** Accounting, Cash/Bank Accounts & Bank Reconciliation
- **Feature ID:** `FEAT-14`
- **Description:** Four-tab treasury and accounting module covering Daily Journal Vouchers (`JV-*`), Cash/Bank/Employee Custody accounts with live book balances, interactive Bank Statement Reconciliation with variance locking, and an Accounts Receivable Aging summary.
- **Business Purpose:** Track cash and bank inflows/outflows, verify book balances against external bank statements, and monitor unpaid receivables.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`).
- **Implementation Status:** Partially Implemented (Daily Journal, Accounts, and Bank Reconciliation work; Receivables Aging tab in `AccountingView` hardcodes `$0.00` for `31-60`, `61-90`, and `90+` day buckets).

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **Accounting** (`currentView === 'accounting'`).
- **Tabs & Actions:**
  1. **Daily Journal:** Post voucher (`JV-{BRANCH}-{YYYY}-{SEQ}` if voucher number blank) selecting Account, Date, Direction (`in` Debit / `out` Credit), Amount (`> 0`), Category, and Description. View branch-scoped ledger.
  2. **Bank & Cash Accounts:** Create `cash`, `bank`, or `custody` accounts (`EGP`, `USD`, `EUR`) with opening balance; inspect live book balance (`opening + in - out`).
  3. **Bank Reconciliation:** Select account, enter Bank Statement Closing Date & Ending Balance, toggle cleared checkboxes on individual transactions, monitor live `Unreconciled Variance`, and click **Lock Reconciliation** (enabled only when `differenceMinor === 0`). Locked items become immutable (`disabled={!!t.rec}`).
  4. **Receivables Aging:** Displays unpaid invoices grouped by customer.

## Technical Implementation
- **Source Files:** `src/views/AccountingView.tsx`, `src/services/db.ts`, `src/utils/calculations.ts`.
- **Key Functions:**
  - `handlePostTxn` (`AccountingView.tsx:62`): Validates `toMinor(amount) > 0`, generates `JV` serial via `seq()`, prepends `JournalTransaction`, logs `accounting.journal_post`.
  - `handleCreateAccount` (`AccountingView.tsx:96`): Appends `AccountItem`, logs `accounting.account_created`.
  - `toggleCleared` (`AccountingView.tsx:119`): Flips `t.cleared` on `JournalTransaction` and saves DB.
  - `handleLockReconciliation` (`AccountingView.tsx:141`): Enforces `differenceMinor === 0`, appends `ReconciliationHistory` to `db.recs`, stamps `rec` and `rec_on` onto cleared transactions, logs `accounting.reconciled`.

## Feature Dependencies
- Reads/writes `db.acct`, `db.txns`, `db.recs`, `db.invoices`.
- Seeded with 3 accounts in `db.ts:375-405` (`Alexandria HQ Cash Box`, `CIB Marine Operations USD`, `Port Captain Petty Custody`).

## Developer Notes
- **Known Bugs & Gaps:**
  1. **Hardcoded Aging Brackets (`AccountingView.tsx:651-655`):** In the `aging` tab, all unpaid amounts are placed into `Current (0-30d)` and the `31-60`, `61-90`, and `90+` columns are hardcoded literal strings `$0.00` (whereas `StatementDoc.tsx` actually computes real date-based aging).
  2. **Unfiltered Accounts Tab:** `accounts` list in tab 2 and `reconTxns` in tab 3 are not filtered by `selectedBranch`.
  3. **Unused Journal Fields:** `refId` state (`AccountingView.tsx:35`) has no input field in the journal form.
