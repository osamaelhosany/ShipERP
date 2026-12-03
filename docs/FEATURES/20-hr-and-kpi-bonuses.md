# FEAT-20: HR Roster, Document Expiry & KPI Bonuses

## Feature Information
- **Feature Name:** HR Roster, Document Expiry & KPI Bonuses
- **Feature ID:** `FEAT-20`
- **Description:** Employee onboarding, employee number sequencing (`EMP-*`), monitored document expiry alerts (`<= 30` days), and KPI performance bonus calculation.
- **Business Purpose:** Track maritime staff records, prevent port security ID / pass expirations, and evaluate KPI bonus eligibility.
- **Target User / Actor:** HR & Personnel (`hr`) and System Admin (`admin`) — enforced via `hrOnly: true` in `Sidebar.tsx`.
- **Implementation Status:** Prototype / Partially Implemented (employee & document creation and expiry math are real; KPI bonus evaluation calls `calculateKpiBonus(38, 40, toMinor('250.00'), 85, 30)` with **hardcoded** counts and ignores `db.kpi`).

## User Experience
- **Accessibility:** Sidebar -> **Admin** -> **HR** (`currentView === 'hr'`, visible only to `admin` and `hr` roles).
- **Available Actions:**
  - Onboard Employee with `Employee Full Name` (`required`), `Department`, `Job Title` (`required`), `Monthly Salary (EGP)`, `Document Title`, `Document Expiry Date`.
  - Review roster table showing expiration warnings (`Expires in {N}d` when `daysLeft <= 30`) and KPI Performance Bonus.

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`HrView`, lines 279–480), `src/utils/calculations.ts` (`calculateKpiBonus`), `src/services/db.ts`.
- **Key Functions:**
  - `handleAddEmployee` (`EntityViews.tsx:301`): Generates `EMP-{BRANCH}-{YEAR}-{SEQ}`, creates both an `Employee` in `db.emps` and an `EmployeeDoc` in `db.empdocs`, logs `hr.employee_added`.
  - Expiry calculation (`EntityViews.tsx:436`): `daysLeft = Math.ceil((new Date(doc.expiry) - now) / 86400000)`.
  - `calculateKpiBonus(done, total, rateMinor, minPct, targetMin)` (`calculations.ts:176`): Qualifies if `total > 0 && done >= targetMin && pct >= minPct`.

## Feature Dependencies
- Uses `db.emps`, `db.empdocs` (and `db.kpi` exists in schema though unread by `HrView`).
- Gated in `Sidebar.tsx` via `hrOnly`.

## Developer Notes
- **Hardcoded KPI Input (`EntityViews.tsx:441-442`):** Every employee row evaluates `calculateKpiBonus(38, 40, toMinor('250.00'), 85, 30)`, always yielding `+EGP 9,500.00` instead of reading `db.kpi` settings and per-employee task/booking metrics (`emp.user_id` -> `created_by` on `bookings`/`bls`).
- **Direct URL Access:** `App.tsx` does not block rendering `HrView` if `currentView` is somehow set to `'hr'` by a non-HR role; protection is solely in `Sidebar.tsx`.
