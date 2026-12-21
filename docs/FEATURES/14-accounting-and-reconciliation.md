# FEAT-14: Chart of Accounts, Journal Entries & Trial Balance (General Ledger)

## Feature Information
- **Feature Name:** General Ledger
- **Feature ID:** `FEAT-14`
- **Description:** Hierarchical chart of accounts with 12 account types and system control accounts, a balanced multi-currency double-entry journal (functional currency EGP), manual journal vouchers with reversal, a trial balance, and the fixed-asset register (FEAT-33) as a tab.
- **Business Purpose:** Every operational and financial document posts to one ledger, so balances, statements and financial reports come from the same books and every correction leaves an audit trail.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → **Chart of accounts** (`currentView === 'accounting'`). Tabs: Chart of accounts, **Account ledger (debit / credit)** (any account or group for a period with running balance, printable; moved here from Treasury), Journal entries, Trial balance, Period close, Fixed assets & depreciation.
- **Tabs (`AccountingView`):**
  1. **Chart of accounts** (`ChartOfAccountsPanel`): create / edit / delete accounts with code (next free code in the type's range when left blank), name, type, parent account, group (header) flag, currency, opening balance, description, active flag, and bank details for bank accounts. The tree shows balances rolled up to parents and the service items posting to each account.
  2. **Fixed assets & depreciation** (FEAT-33).
  3. **Journal entries** (`JournalPanel`): list of all entries with source, number, date, memo and lines; manual multi-line journal vouchers; **Reverse** with a reason.
  4. **Trial balance** (`TrialBalancePanel`): debit / credit per account for a period, in EGP.
  5. **Period close** (`PeriodClosePanel`): close the books through a date (defaults to the last day of the previous month) with an optional note, see the pre-close checks (trial balance balanced, legacy invoices / bills not yet posted, bank reconciliation, depreciation, commissions, VAT return) and the history of earlier close dates. The tab label shows the current close date.
- **Account types** (`ACCOUNT_TYPES` in `src/utils/ledger.ts`, default numbering base in brackets): Accounts receivable (1300), Accounts payable (2100), Banks (1200), Cash boxes (1100), Expenses (6100), Fixed assets (1600), Equity (3100), Cost of goods sold (5100), Revenue (4100), Other liabilities (2200), Employee custodies (1400), Other current assets (1500). Legacy `bank_boxes` accounts are split into banks, cash boxes or custodies on load.
- **Delete rules:** blocked when the account has journal postings, legacy transactions, sub-accounts, vendor bills, service items posting to it, or is a system control account (`accountDeleteBlockers`). Changing a code keeps service-item links (`relinkServiceItems`).

## System control accounts (`SYSTEM_ACCOUNTS`, added on load, matched by `sys`)
| Code | Name | Key |
|---|---|---|
| 1310 | Trade receivables - clients | `ar` |
| 1320 | Agents current accounts | `agent_ar` |
| 1330 | Cheques under collection | `cheques_receivable` |
| 1410 | Employee custodies | `custody` |
| 1510 | VAT input (recoverable) | `vat_in` |
| 1690 | Accumulated depreciation | `accum_dep` |
| 2110 | Trade payables - vendors | `ap` |
| 2120 | Cheques payable | `cheques_payable` |
| 2210 | VAT output payable | `vat_out` |
| 2310 | Commissions payable - employees | `commission_payable` |
| 2410 | Container deposits held - import | `import_deposits` |
| 3900 | Opening balance equity | `opening_equity` |
| 4110 | Freight & shipping revenue | `revenue` |
| 4900 | FX gains / losses | `fx` |
| 4910 | Gain / loss on disposal of assets | `asset_disposal` |
| 5110 | Direct voyage costs | `cogs` |
| 6110 | General & administrative expenses | `expenses` |
| 6120 | Bank charges | `bank_charges` |
| 6130 | Sales & agency commissions | `commission_exp` |
| 6200 | Depreciation expense | `depreciation` |

## Posting rules
| Document | Journal |
|---|---|
| Invoice (FEAT-11) | Dr receivables (client `1310` or agent `1320`, per party) / Cr revenue (service item account, else `4110`) / Cr VAT output `2210` |
| Receipt (FEAT-29) | Dr bank or cash / Cr receivables at the invoice rate; FX difference to `4900` |
| Credit / debit note | Reverse / repeat the invoice pattern |
| Vendor bill (FEAT-27) | Dr service-item cost account, bill account, `5110` when tied to a reference, else `6110` / Dr VAT input `1510` / Cr payables `2110` (per vendor) |
| Bill payment | Dr payables at the bill rate / Cr bank or cash; FX difference to `4900` |
| Custody (FEAT-30) | Issue Dr `1410` / Cr bank; settle Dr expense (+ VAT) or cash / Cr `1410` |
| Treasury day book row (FEAT-31) | Cash box against the party's control account or a chosen account |
| Cheques (FEAT-32) | Received Dr `1330` / Cr receivables, collected Dr bank / Cr `1330`; issued Dr payables / Cr `2120`, paid Dr `2120` / Cr bank |
| Bank transaction | Deposits, withdrawals, transfers (with FX), charges (`6120`), interest |
| Employee commission (FEAT-20) | Accrue Dr `6130` / Cr `2310`; pay Dr `2310` / Cr bank or cash |
| Import container deposit (FEAT-35) | Received Dr bank or cash / Cr `2410`; refund sets off open import invoices (RV from `2410`), rest Dr `2410` / Cr bank or cash |
| Depreciation (FEAT-33) | Dr `6200` / Cr `1690`; disposal gain / loss to `4910` |

## Journal numbering
Entries are numbered `{PREFIX}-{YYYY}-{00001}` by source: `JV` manual, `SJ` invoice, `RV` receipt, `DN` debit note, `CN` credit note, `PJ` vendor bill, `PV` bill payment, `CU` custody, `TV` treasury day book, `BV` bank transaction, `CQ` cheque, `CM` commission, `FA` asset, `DP` depreciation, `ID` import deposit, `RJ` reversal.

## Technical Implementation
- **Source Files:** `src/views/AccountingView.tsx`, `src/views/LedgerPanels.tsx`, `src/utils/ledger.ts`.
- **Key Functions (`src/utils/ledger.ts`):** `ensureLedger` (adds system accounts, splits legacy accounts, seeds tax rates), `postEntry`, `reverseEntry`, `reverseBySource`, `buildLines`, `buildLinesWithFx`, `postings` (journal lines plus legacy single-sided `db.txns`), `accountBalance`, `accountTree`, `childAccounts`, `descendantIds`, `trialBalance`, `nextAccountCode`, `createAccount`, `createsCycle`, `fxRate`, `baseMinor`, `isDebitNormal`, `isMoneyAccount`, `lockedThrough`, `isLockedDate`, `assertOpenPeriod`, `setPeriodLock`.
- **Period lock:** `db.period_lock = { through, by, at, note, history[] }`. `postEntry` refuses any entry dated on or before `through`, and `reverseEntry` refuses a reversal dated in the closed period (reversing a closed-month entry with a date in the open period is allowed, which is how corrections are made). `setPeriodLock` lets finance or admin move the close date forward (not past today); moving it back or removing it is admin only and needs a reason. Audit actions `ledger.period_closed` / `ledger.period_reopened`. Invoices and vendor bills are posted on save, so `App.handleSaveDb` also refuses a save that adds, edits or deletes an invoice or bill dated in the closed period (`utils/periodLock.ts` `lockedDocumentChanges`; paid / unpaid status changes are allowed). Every other module (receipts, notes, custody, treasury, bank, cheques, commissions, depreciation, assets) posts through `postEntry` and shows the period-closed message. Tests: `periodLock.test.ts`.
- **Data Model:** `AccountItem`, `JournalEntry`, `JournalLine`, `JournalSource`, `SystemAccountKey` in `src/types/erp.ts`; stored in `db.acct` and `db.journals`. Legacy `db.txns` remain readable.
- **Line amounts:** `amount_fc` in the account currency, `debit` / `credit` in EGP at `fx_rate` (EGP per unit). Every entry must balance in EGP; `postEntry` throws `LedgerError` otherwise.

## Developer Notes
- Corrections are made by reversing entries, never by deleting them. Documents carry a `sig` snapshot so `syncInvoices` / `syncBills` can tell when a document changed and must be re-posted.
- `AccountingView` re-exports `ACCOUNT_TYPE_OPTIONS`, `normalizeAccountType` and `getAccountTypeMeta` for older imports.
- **Domain gaps:** no per-module lock dates (one lock covers the whole ledger), no cost centres or voyage dimension on journal lines beyond `ref_id`, and no year-end closing entry to retained earnings.
