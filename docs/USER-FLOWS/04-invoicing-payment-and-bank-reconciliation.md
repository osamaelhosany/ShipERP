# WF-04: Invoicing, Collection (Receipts & Cheques) and Bank Reconciliation

## 1. Business Purpose
Bill clients and agents at the right exchange rate and VAT, collect by transfer, cash or post-dated cheque, keep receivables and FX differences correct in the ledger, and reconcile the bank account to the statement at month end.

## 2. Starting Point
A `finance` or `admin` user. Screens: **Accounting → Currencies & FX rates**, **Invoices**, **Receipts, debit & credit notes**, **Cheques**, **Bank reconciliation**, **Client & agent reports**.

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance (finance/admin)
    participant FX as Currencies & FX rates
    participant INV as Invoices
    participant RCP as Receipts / notes
    participant CHQ as Cheques
    participant REC as Bank reconciliation
    participant RPT as Client & agent reports
    participant GL as Ledger

    Fin->>FX: Record the day's rate (e.g. CBE closing)
    Fin->>INV: Customer / agent, date, currency, service-item lines, VAT (rate in force)
    INV->>GL: syncInvoices: Dr 1310 or 1320 / Cr revenue / Cr 2210 VAT output

    alt Transfer or cash
        Fin->>RCP: Receipt: party, bank / cash box, amount, allocate to invoice
        RCP->>GL: Dr bank / Cr receivables at invoice rate, FX diff to 4900
    else Post-dated cheque
        Fin->>CHQ: Cheque received (in hand), allocate to invoice
        CHQ->>GL: Dr 1330 cheques under collection / Cr receivables
        Fin->>CHQ: Collected into bank on due date
        CHQ->>GL: Dr bank / Cr 1330
        opt Cheque bounces
            Fin->>CHQ: Bounce (reason)
            CHQ->>GL: Receipt voided, invoice open again
        end
    end
    INV->>INV: Status paid when fully allocated / credited

    opt Adjustment
        Fin->>RCP: Credit note against the invoice (<= open balance) or debit note
        RCP->>GL: Reverse / repeat invoice pattern
    end

    Fin->>REC: Account + statement date, tick cleared postings
    Fin->>REC: Post bank charges / interest found on the statement
    REC->>REC: Difference = statement balance - cleared balance
    Fin->>REC: Lock when difference = 0
    Fin->>RPT: Aging by due date, statement of account, print
```

## 4. Detailed Steps & System Responses
1. **FX:** `getRateOfForDate` picks the rate for the invoice date (exact date, else the latest earlier rate). Every journal line stores its rate.
2. **Invoice:** saved with `created_at` = invoice date; `syncInvoices` posts on save and re-posts on edit. Printing offers *Invoice* or *Statement* on A4.
3. **Receipt:** `recordReceipt` books receivables off at the invoice rate, so a rate change between invoice and receipt goes to `4900 FX gains / losses`. Unallocated amounts stay as an advance on the party.
4. **Cheques:** `receiveCheque` → `depositCheque` / `clearCheque` / `bounceCheque`. Cheques due within 7 days show on the Finance dashboard.
5. **Reconciliation:** `reconPostings`, `toggleCleared`, `clearedBalance`, `lockReconciliation`, `undoReconciliation` over ledger lines (and legacy movements).
6. **Reports:** balances, aging buckets `Not due`, `1-30`, `31-60`, `61-90`, `90+` by due date (invoice date + credit days), ledger statement per currency or in EGP.

## 5. Error & Recovery Scenarios
- **Line without price:** the invoice is refused.
- **Invoice with receipts:** cannot be deleted or reduced; issue a credit note.
- **Legacy invoice (created before the ledger):** post it first from Client & agent reports (**Post them to the ledger**).
- **Wrong receipt:** void it with a reason (reversal entry), then post the correct one.
- **Reconciliation difference not zero:** lock is refused; look for unposted charges, interest or deposits in transit.
