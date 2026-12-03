# WF-04: Tax Invoicing, Payment Settlement & Bank Reconciliation

## 1. Business Purpose
Issue VAT-compliant multi-currency commercial invoices valued using date-by-date FX rates, review client and agent statements, post treasury cash/bank journal vouchers, and reconcile Bank & Boxes book balances against bank statements.

## 2. Starting Point
Finance user (`finance` or `admin`) opens **Accounting -> 4. Create & list invoices** (`InvoicesView.tsx`), **2. Clients & agents** (`ClientsView`), or **3. Chart of accounts** (`AccountingView.tsx`).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance User
    participant FX as RatesView
    participant INV as InvoicesView
    participant CLI as ClientsView / StatementsView
    participant ACC as AccountingView
    participant DB as services/db.ts

    opt Update Daily FX Rate
        Fin->>FX: Log rate for date in Exchange Rates (Date by Date)
        FX->>DB: Upsert ExchangeRateHistoryEntry + update spot db.rates
    end

    Fin->>INV: Pick Customer, set Invoice Date & Currency
    INV->>INV: getRateOfForDate(currency, invDate, rates, rate_history)
    Fin->>INV: Pick service_items, toggle VAT -> Issue Invoice
    INV->>INV: calculateInvoiceTotals(lines, taxable, taxRate)
    INV->>DB: Save Invoice (status: 'unpaid', created_at: invDate)
    Fin->>INV: Click 'Record Payment'
    INV->>DB: Invoice status='paid', paid_on=today

    Fin->>CLI: Open Clients & Agents Reports -> Statement of Account -> Print
    Note over INV,ACC: Note: Invoice payment does NOT auto-post a Journal Voucher (unlike Bill Pay)
    Fin->>ACC: Daily Journal -> Post JV (in/out) to Bank & Boxes account
    DB-->>ACC: Update Account Book Balance
    Fin->>ACC: Bank & Boxes Reconciliation -> Enter Statement Date & Balance
    Fin->>ACC: Check cleared transactions until Variance == 0.00
    Fin->>ACC: Click 'Lock Reconciliation'
    ACC->>DB: Save ReconciliationHistory + stamp rec/rec_on on txns
```

## 4. Detailed Steps & System Responses
1. **Date-Aware FX Setup (`RatesView` & `InvoicesView`):**
   - Selecting `Invoice Date` or `Currency` triggers `getRateOfForDate` against `db.rate_history` and `db.rates`.
   - Picking a predefined `service_item` converts its price from item currency to invoice currency and sets its `tx` (VAT) flag.
   - `calculateInvoiceTotals` computes subtotal, VAT (only on lines with `tx === true` when `taxable === true`), and total.
2. **Payment Settlement (`InvoicesView:handlePayInvoice`):** Sets `status = 'paid'` and `paid_on = YYYY-MM-DD`, updating client/agent statements (`StatementDoc` adds a Credit row) and unblocking B/L cargo release.
3. **Clients & Agents Reports / Statement Review (`ClientsView` / `StatementsView`):** Consolidates EGP billing, collection, and agency commission across clients/agents, and prints `StatementDoc` grouped by currency with 4-bucket aging (`0-30`, `31-60`, `61-90`, `90+` days).
4. **Chart of Accounts & Journal Voucher Posting (`AccountingView`):** Operators manage accounts across 6 standardized types (`accounts_payable`, `accounts_receivable`, `bank_boxes`, `expenses`, `fixed_assets`, `equities`) and record inflows (`in`) or outflows (`out`) with `JV-{BRANCH}-{YYYY}-{SEQ}` vouchers.
5. **Bank & Boxes Reconciliation (`AccountingView:handleLockReconciliation`):**
   - Computes `clearedBookBalance = opening + sum(cleared in) - sum(cleared out)`.
   - Computes `difference = statementBalance - clearedBookBalance`.
   - **Lock Reconciliation** remains disabled until `difference === 0`. Locking creates a `ReconciliationHistory` entry and locks checked transactions (`rec` populated) so they cannot be unchecked.

## 5. Error & Recovery Scenarios
- **Zero/Empty Invoice Line:** Form alerts `"Please add at least one line item with a price greater than zero."`.
- **Non-Zero Reconciliation Variance:** Clicking lock when variance != 0 alerts with exact variance amount and refuses lock.
- **Disconnection Note:** Marking an invoice `paid` in `InvoicesView` does not automatically create a `JournalTransaction` in `AccountingView`; finance must manually post the bank/cash inflow voucher when reconciling bank statements (in contrast to `BillsView`, where paying a Vendor Bill automatically posts a `PV-*` outflow voucher).
