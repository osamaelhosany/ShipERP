# WF-11: Month-End Close Checklist

## 1. Business Purpose
Close a month with the books in a state finance can sign off: FX rates in, depreciation run, banks reconciled, custodies and cheques reviewed, VAT figures checked, and statements produced.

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
    F --> G[Accrue and approve commissions<br/>HR > Commissions]
    G --> H[Trial balance must balance<br/>Chart of accounts > Trial balance]
    H --> I[VAT: output - input<br/>Tax reports + check 1510 / 2210]
    I --> J[Income statement, balance sheet, reference profitability<br/>Financial reports]
    J --> K[Print / CSV and file]
```

## 4. Detailed Steps & System Responses
1. **FX:** a rate for the last day keeps postings dated that day at the right rate. ShipERP does not revalue open foreign-currency balances; do it by manual journal if required.
2. **Depreciation** (`runDepreciation`): one entry at month end for all due assets.
3. **Bank reconciliation:** difference must be zero to lock.
4. **Trial balance** (`trialBalance`): debits equal credits by construction; review unusual balances in `4900 FX`, `1330`, `2120`, `1410`.
5. **VAT:** the tax report misses VAT on debit / credit notes and custody receipts (FEAT-28), so compare with the `1510` and `2210` balances.
6. **Statements:** use the trial balance as the control; the income statement and balance sheet are partly document-based (FEAT-28).

## 5. Known Limits
- No period lock: entries can still be posted into a closed month. Agree a cut-off date and check the journal list for back-dated entries before reporting.
- No year-end closing entry to retained earnings.
