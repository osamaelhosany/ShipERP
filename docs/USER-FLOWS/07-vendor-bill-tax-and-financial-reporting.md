# WF-07: Vendor Bills, Payments, VAT and Financial Statements

## 1. Business Purpose
Record vendor invoices (terminal, stevedoring, haulage, slot, agency, overheads) against the right cost accounts and references, pay vendors, and produce the monthly VAT figures and management statements.

## 2. Starting Point
A `finance` or `admin` user. Screens: **Accounting → Bills & payments**, **Cheques**, **Vendor reports**, **Tax rates**, **Tax reports**, **Financial reports**.

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance (finance/admin)
    participant BILL as Bills & payments
    participant CHQ as Cheques
    participant AP as Vendor reports
    participant TAX as Tax reports
    participant FS as Financial reports
    participant GL as Ledger

    Fin->>BILL: Vendor, bill date, due date, currency, reference
    Fin->>BILL: Lines from service items (cost account), VAT at rate in force
    BILL->>GL: syncBills: Dr cost accounts + Dr 1510 VAT input / Cr 2110 (vendor)

    alt Transfer or cash
        Fin->>BILL: Payments tab: bank / cash, allocate to bills
        BILL->>GL: Dr 2110 at bill rate / Cr bank, FX diff to 4900
    else Cheque
        Fin->>CHQ: Issue cheque (next serial from cheque book), allocate to bills
        CHQ->>GL: Dr 2110 / Cr 2120 cheques payable
        Fin->>CHQ: Paid by bank
        CHQ->>GL: Dr 2120 / Cr bank
    end

    Fin->>AP: Balances, aging by due date, vendor statement
    Fin->>TAX: Period: postings to 2210 - postings to 1510 = net VAT payable
    Fin->>FS: Income statement, balance sheet, trial balance, reference profitability
```

## 4. Detailed Steps & System Responses
1. **Bill:** each line posts to its service item's cost account; without one, to the bill account, `5110 Direct voyage costs` when the bill has a reference, else `6110 G&A`. Edits re-post, deletes reverse.
2. **Payment:** `recordBillPayment` with allocation; unallocated amounts are vendor advances. **Void** reverses with a reason.
3. **Cheques issued:** `issueCheque` takes the next serial from the bank account's active cheque book; spoiled leaves are recorded with `spoilChequeLeaf`.
4. **Tax report:** built from the VAT accounts, so invoices, debit and credit notes, bills and custody expense receipts are all included, split by document type, with output and input registers. VAT rate per document comes from Tax rates (FEAT-34); the income tax estimate uses the income tax rate in force on the period end and ledger profit before tax.
5. **Statements:** income statement and balance sheet come from the ledger and must show *Balanced*. Close the period once the VAT return is filed (WF-11).

## 5. Error & Recovery Scenarios
- **Bill with payments:** reduce it with care; payments stay allocated. Void the payment first if the bill is wrong.
- **Legacy bills:** post them from the banner on Bills & payments › Payments; their old single-sided bank movement is replaced by the payment.
- **Bill in a closed month:** saving is refused; enter it in the open period or ask an admin to reopen the month.
- **Direct costs** (FEAT-13) are not in the ledger; enter vendor invoices as bills so they reach the statements and the VAT return.
