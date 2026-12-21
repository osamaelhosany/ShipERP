# FEAT-20: HR — Employees, KPIs & Commissions

## Feature Information
- **Feature Name:** HR, KPIs & Commissions
- **Feature ID:** `FEAT-20`
- **Description:** Employee records with documents and expiry alerts, a shipping-line KPI library with weighted scorecards, and an employee commission register that accrues, approves and pays commissions through the ledger.
- **Business Purpose:** Keep staff files current (port security permits, customs broker licences, contracts), measure departments and people on shipping-line KPIs (bookings, TEU, B/Ls, DSO, cut-off compliance), and pay sales / operations commissions with a proper accrual.
- **Target User / Actor:** `hr` and `admin` accrue and approve; `finance` and `admin` pay from **Accounting › Employee commissions**.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Admin** → **HR, KPIs & commissions** (`currentView === 'hr'`), visible to `admin` and `hr` only. Quick action on the dashboard's Admin tab (HR & personnel section).
- **Tabs:**
  1. **Employees:** search and status filter; form with sections *Personal* (name, national ID, birth date, gender, nationality, marital status), *Contact* (mobile, phone, email, address, emergency contact), *Employment* (department from the Departments master, title, manager, hire date, employment type, status, contract end, end date, linked ShipERP user) and *Pay & statutory* (salary, allowances, currency, pay method, bank and IBAN, social insurance no., tax no.). Several documents per employee with type and expiry; documents due within 30 days are flagged. Number `EMP-...` is assigned automatically.
     - Entering a 14-digit **Egyptian national ID** validates it and fills birth date and gender (`parseEgyptianNationalId`).
     - Delete is blocked while the employee has custody records, commissions or journal postings (`employeeDeleteBlockers`).
  2. **KPIs:** add / edit / delete KPI lines for an employee or a department and a period (month, quarter, year) with target, actual, unit, weight and direction (*higher is better*, or *lower is better* for DSO, turn time, rejections). Pick from the **KPI library** (`KPI_TEMPLATES`, 19 shipping-line KPIs). For bookings, TEU, B/Ls issued and invoices issued the **Count** button fills the actual from ShipERP records through the employee's linked user. Scores are capped at 150%; scorecards show the weighted score per owner. A KPI can be copied to the current period.
  3. **Commissions:** add / edit / delete commissions with basis `fixed`, `% of freight`, `% of revenue` or `% of profit`, optional reference and booking (or a manual base amount). Status flow `accrued` → `approved` → `paid`, with **Undo payment**. A table shows unpaid commissions by employee.

## Technical Implementation
- **Source Files:** `src/views/HrView.tsx` (re-exported from `src/views/EntityViews.tsx`), `src/utils/hr.ts`.
- **Key Functions (`src/utils/hr.ts`):** `validateEmployee`, `employeeDeleteBlockers`, `parseEgyptianNationalId`, `monthlyGross`, `KPI_TEMPLATES`, `currentPeriod`, `periodRange`, `periodLabel`, `kpiScore`, `scoreBand`, `scorecards`, `validateKpi`, `suggestKpiActual`, `calcCommission`, `saveCommission`, `approveCommission`, `payCommission`, `unpayCommission`, `deleteCommission`, `commissionOutstanding`.
- **Postings:** accrual Dr `6130 Sales & agency commissions` / Cr `2310 Commissions payable - employees` (party = employee); payment Dr `2310` / Cr bank or cash. Undo payment reverses the payment entry.
- **Reference link:** a commission tied to a reference is mirrored read-only into that reference's commissions (`RefCommission.hr_id`) so the reference profit report deducts it once.
- **Data Model:** `Employee`, `EmployeeDoc`, `KpiRecord`, `EmpCommission` in `src/types/erp.ts`; stored in `db.emps`, `db.empdocs`, `db.kpis`, `db.commissions`. Department names come from the **Departments** master-data category (`departmentNames`).

## Feature Dependencies
- FEAT-14 (ledger), FEAT-15 (reference profit), FEAT-21 (departments, employees category), FEAT-23 (linked users), FEAT-02 (Admin tab, HR & personnel).

## Developer Notes
- The old hard-coded KPI bonus column was removed.
- **Access:** the commission register is also an Accounting screen, **Employee commissions** (`commissions` view, under Custodies in the sidebar), that renders the same `CommissionsPanel`. Finance sees every commission and the unpaid-by-employee table and can **Pay** approved commissions and **Undo payment**; it cannot add, edit, approve or delete (HR's job), which keeps accrual / approval and payment with different people. `viewer` cannot open it (pay data).
- **Domain gaps:** no payroll run (salary, social insurance and income tax per Egyptian Law 91/2005 and the Social Insurance Law 148/2019 are not calculated or posted; the dashboard's HR & personnel section shows a payroll total only), no leave balances or attendance.

## Checks (December 2026, PR 45)

Salary and allowances cannot be negative. An employee whose hire date is in the future is marked *Not started yet*.
