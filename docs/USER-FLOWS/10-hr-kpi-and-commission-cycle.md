# WF-10: KPI Scorecards and Commission Accrual to Payment

## 1. Business Purpose
Set monthly or quarterly KPIs for staff and departments, score them against targets (with *lower is better* for measures such as DSO), and run sales / operations commissions through accrual, approval and payment so the cost is in the books when earned and deducted once in the reference profit report.

## 2. Starting Point
An `hr` or `admin` user opens **Admin → HR, KPIs & commissions**. A `finance` or `admin` user pays approved commissions from **Accounting → Employee commissions**.

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor HR as HR (hr/admin)
    actor Pay as Payer (finance/admin)
    participant KPI as KPIs tab
    participant COM as Commissions tab
    participant REF as Reference profit
    participant GL as Ledger

    HR->>KPI: New KPI from library (owner, period, target, unit, weight, direction)
    opt Countable KPI (bookings, TEU, B/Ls, invoices)
        HR->>KPI: Count -> actual from ShipERP records via the employee's linked user
    end
    KPI-->>HR: Score (capped 150%) and weighted scorecard

    HR->>COM: New commission: employee, basis (fixed / % freight / % revenue / % profit), reference or booking
    COM->>GL: Accrue: Dr 6130 / Cr 2310 (employee)
    COM->>REF: Mirror into the reference's commissions (read-only)
    HR->>COM: Approve
    Pay->>COM: Pay: date, bank / cash box
    COM->>GL: Dr 2310 / Cr bank or cash
    opt Mistake
        Pay->>COM: Undo payment (reverses the payment entry)
    end
```

## 4. Detailed Steps & System Responses
1. **KPI** (`validateKpi`, `kpiScore`, `scorecards`, `suggestKpiActual`): duplicate a KPI to the current period with the copy button.
2. **Commission amount** (`calcCommission`): % bases read the reference profit engine (freight, revenue, gross profit) or a manual base amount.
3. **Status:** `accrued` → `approved` → `paid`; edit and delete only before payment.
4. **Dashboards:** HR dashboard shows average KPI score, commissions unpaid, and commissions by status.

## 5. Error & Recovery Scenarios
- **Employee without a linked user:** *Count* cannot attribute records; link the ShipERP user on the employee record.
- **Commission deleted after accrual:** the accrual is reversed.
