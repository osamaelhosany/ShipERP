# WF-08: Employee Custody — Cash Advance to Settlement

## 1. Business Purpose
Give a port captain, clearance clerk or driver cash for port dues, customs fees, stamps or haulage; settle it with the receipts they bring back; pay any overspend or take back the unspent cash; and see who still holds company cash.

## 2. Starting Point
A `finance` or `admin` user opens **Accounting → Employee custodies**. The employee must exist (Admin › HR or “+ Add new employee” in the form).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Fin as Finance (finance/admin)
    actor Emp as Employee
    participant CUS as Employee custodies
    participant GL as Ledger
    participant DB as Treasury day book

    Fin->>CUS: New custody: employee, purpose, reference, paid from, amount, settle-by date
    CUS->>GL: Dr 1410 Employee custodies (employee) / Cr cash box or bank
    GL-->>DB: Row shows in the cash box register (locked there)
    Emp-->>Fin: Returns with receipts (port dues, customs, stamps...)
    Fin->>CUS: Settle: one line per receipt (expense account, amount, VAT, receipt no.)
    CUS->>GL: Dr expense + Dr 1510 VAT input / Cr 1410
    alt Spent more than the custody
        CUS->>GL: Excess paid: Dr expense / Cr cash box or bank
    else Spent less and custody closed
        CUS->>GL: Rest returned: Dr cash box or bank / Cr 1410
    end
    CUS->>CUS: Status settled when the open balance is zero
```

## 4. Detailed Steps & System Responses
1. **Issue** (`issueCustody`): number assigned, journal `source: 'custody'`, party = employee.
2. **Follow-up:** *Due custodies* lists custodies past their settle-by date; *By employee* totals open amounts; the dashboard's Financial tab shows *Employee custodies*.
3. **Settle** (`settleCustodyFull`): several receipts in one settlement, with automatic excess or return.
4. **Void** (`voidSettlement`, `voidCustody`): reverses the whole settlement or the issue; a reason is required.

## 5. Error & Recovery Scenarios
- **Wrong expense account on a receipt:** void the settlement and enter it again.
- **Employee leaves with an open custody:** the employee cannot be deleted while custody records exist (`employeeDeleteBlockers`); settle or write off the balance first.
