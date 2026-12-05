# WF-11: Month-End Close Checklist

## 1. Business Purpose
Close a month with the books in a state finance can sign off: FX rates in, depreciation run, banks reconciled, custodies and cheques reviewed, VAT figures checked, statements produced, and the period locked.

## 2. Starting Point
A `finance` or `admin` user, on or after the last day of the month.

## 3. Flow

```mermaid
flowchart TD
    A[Record month-end FX rates<br/>Currencies & FX rates] --> B[Post legacy documents if any<br/>Client & agent reports / Bills & payments]
    B --> C[Run depreciation for the month<br/>Chart of accounts > Fixed assets]
    C --> D[Reconcile every bank account<br/>Bank reconciliation: post charges / interest, lock]
    D --> E[Review cheques due and in hand<br/>Cheques]
    E --> F[Review due custodies<br/>Employee custodies]
    F --> G[Accrue and approve commissions<br/>HR > Commissions; pay in Accounting > Employee commissions]
    G --> H[Trial balance must balance<br/>Chart of accounts > Trial balance]
    H --> I[VAT: output - input<br/>Tax reports + check 1510 / 2210]
    I --> J[Income statement, balance sheet, reference profitability<br/>Financial reports]
    J --> K[Print / CSV and file]
    K --> L[Close the period<br/>Chart of accounts > Period close]
```

## 4. Detailed Steps & System Responses
1. **FX:** a rate for the last day keeps postings dated that day at the right rate. ShipERP does not revalue open foreign-currency balances; do it by manual journal if required.
2. **Depreciation** (`runDepreciation`): one entry at month end for all due assets.
3. **Bank reconciliation:** difference must be zero to lock.
4. **Trial balance** (`trialBalance`): debits equal credits by construction; review unusual balances in `4900 FX`, `1330`, `2120`, `1410`.
5. **VAT:** the tax report is built from postings to `2210` and `1510`, so it includes invoices, debit and credit notes, vendor bills and custody expense receipts and ties to the account movements for the month (FEAT-28).
6. **Statements:** the income statement and balance sheet come from the ledger; the balance sheet banner must say *Balanced*. A difference means unbalanced opening balances or legacy movements: post it to `3900 Opening balance equity`.
7. **Close the period** (Accounting › Chart of accounts › **Period close**): pick the last day of the month and add a note (e.g. "November VAT return filed"). From then on every posting and reversal dated on or before that day is refused, and invoices and bills dated in it cannot be added, edited or deleted. Corrections go into the next month (a reversal of a closed-month entry posts in the open period). Finance or admin closes; only admin can reopen, with a reason; every close and reopen is in the audit log and in the close history.

## 5. Known Limits
- No year-end closing entry to retained earnings (the balance sheet closes earnings to equity for display only).
- No FX revaluation of open foreign-currency balances.
