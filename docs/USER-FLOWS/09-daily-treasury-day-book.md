# WF-09: Daily Cash Register in the Treasury Day Book

## 1. Business Purpose
Let the cashier record each day's petty-cash movements in a spreadsheet-like register per currency (client cash payments, port dues, stamps, small vendor payments), tied to the employee, client / agent, vendor, reference, booking and B/L, while every row stays a balanced journal entry.

## 2. Starting Point
A `finance` or `admin` user opens **Accounting → Treasury general ledger** (tab **Treasury day book** opens by default).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Cash as Cashier (finance/admin)
    participant TDB as Treasury day book
    participant GL as Ledger

    Cash->>TDB: Pick currency register (EGP first) and cash box, date range
    TDB-->>Cash: Opening balance, rows, running balance, daily totals
    Cash->>TDB: Type in the last row: date, employee / client / vendor, description, ref, booking, B/L, debit or credit
    TDB->>GL: postTreasuryRow: cash box vs party control account (or chosen account)
    opt Correct a row
        Cash->>TDB: Pencil: edit in place
        TDB->>GL: Reverse old entry on its date + post corrected entry (treasury.edited)
    end
    opt Remove a row
        Cash->>TDB: Bin + inline confirm
        TDB->>GL: Reverse entry (treasury.deleted)
    end
    Cash->>TDB: Print or CSV at day end
```

## 4. Detailed Steps & System Responses
1. Counter account defaults: client → `1310`, agent → `1320`, vendor → `2110`, employee → `1410`; any other account can be chosen.
2. Validation: cash box, date, description, and either debit or credit (not both).
3. Edited and deleted pairs are hidden unless **Show edited and deleted rows** is ticked.
4. Rows from receipts, bill payments, custodies and cheques, and rows already reconciled, are locked with the reason shown; change them on their own screens.
5. The Finance dashboard's *Cash and bank by currency* reads cash from this register.

## 5. Error & Recovery Scenarios
- **Wrong amount after posting:** edit the row; the ledger keeps both the reversal and the corrected entry.
- **Cash count differs from the register:** there is no till-closing step yet; post the difference as a row to a cash over / short expense account and note the count.
