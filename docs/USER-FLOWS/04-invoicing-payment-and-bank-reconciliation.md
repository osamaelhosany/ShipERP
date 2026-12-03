# WF-04: Tax Invoicing, Payment Settlement & Bank Reconciliation

## 1. Business Purpose
Issue VAT-compliant multi-currency commercial invoices, settle customer payments, record treasury cash/bank journal vouchers, and reconcile book balances against bank statements.

## 2. Starting Point
Finance user (`finance` or `admin`) opens **Invoices** (`InvoicesView.tsx`) or **Accounting** (`AccountingView.tsx`).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance User
    participant INV as InvoicesView
    participant STM as StatementsView
    participant ACC as AccountingView
    participant DB as services/db.ts

    Fin->>INV: Create Invoice (pick service_items, set VAT, FX rate)
    INV->>INV: calculateInvoiceTotals(lines, taxable, taxRate)
    INV->>DB: Save Invoice (status: 'unpaid')
    Fin->>INV: Click 'Record Payment'
    INV->>DB: Invoice status='paid', paid_on=today
    Fin->>STM: Open Client/Agent Statement -> Print Statement
    Note over INV,ACC: Note: Invoice payment does NOT auto-post a Journal Voucher
    Fin->>ACC: Daily Journal -> Post JV (in/out) to Bank/Cash account
    DB-->>ACC: Update Account Book Balance
    Fin->>ACC: Bank Reconciliation -> Enter Statement Date & Balance
    Fin->>ACC: Check cleared transactions until Variance == 0.00
    Fin->>ACC: Click 'Lock Reconciliation'
    ACC->>DB: Save ReconciliationHistory + stamp rec/rec_on on txns
```

## 4. Detailed Steps & System Responses
1. **Invoice Creation (`InvoicesView`):**
   - Selecting `Currency` auto-loads its EGP rate from `db.rates`.
   - Picking a predefined `service_item` converts its price from item currency to invoice currency and sets its `tx` (VAT) flag.
   - `calculateInvoiceTotals` computes subtotal, VAT (only on lines with `tx === true` when `taxable === true`), and total.
2. **Payment Settlement (`InvoicesView:handlePayInvoice`):** Sets `status = 'paid'` and `paid_on = YYYY-MM-DD`, updating client/agent statements (`StatementDoc` adds a Credit row) and unblocking B/L cargo release.
3. **Statement Review (`StatementsView`):** Groups invoices by currency, calculates running balances and 4-bucket aging (`0-30`, `31-60`, `61-90`, `90+` days), and displays agent commission if applicable.
4. **Journal Voucher Posting (`AccountingView:handlePostTxn`):** Operator records cash/bank inflow (`in`) or outflow (`out`) against an `AccountItem`, generating `JV-{BRANCH}-{YYYY}-{SEQ}`.
5. **Bank Reconciliation (`AccountingView:handleLockReconciliation`):**
   - Computes `clearedBookBalance = opening + sum(cleared in) - sum(cleared out)`.
   - Computes `difference = statementBalance - clearedBookBalance`.
   - **Lock Reconciliation** button remains disabled until `difference === 0`. Locking creates a `ReconciliationHistory` entry and locks checked transactions (`rec` populated) so they cannot be unchecked.

## 5. Error & Recovery Scenarios
- **Zero/Empty Invoice Line:** Form alerts `"Please add at least one line item with a price greater than zero."`.
- **Non-Zero Reconciliation Variance:** Clicking lock when variance != 0 alerts with exact variance amount and refuses lock.
- **Disconnection Note:** Remember that marking an invoice `paid` in `InvoicesView` does not automatically create a `JournalTransaction` in `AccountingView`; finance must manually post the corresponding bank/cash inflow voucher if reconciling bank statements.
