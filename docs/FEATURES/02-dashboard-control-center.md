# FEAT-02: Department Dashboards (Operations, Finance, HR)

## Feature Information
- **Feature Name:** Department Dashboards
- **Feature ID:** `FEAT-02`
- **Description:** Landing screen with one dashboard per department. Admin sees Operations, Import operations, Finance and HR as tabs; `ops` and `viewer` get Operations and Import operations; `finance` and `hr` see only their own. Every tile and chart links to the screen behind it when the user may open that screen.
- **Business Purpose:** Give each department the figures it acts on every day (cut-offs, documentation and customs alerts for operations; revenue, aging, cash and cheques for finance; headcount, expiring documents, KPIs and commissions for HR) and give management one control centre.
- **Target User / Actor:** All roles; content depends on role (`dashboardsFor` in `src/utils/roles.ts`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Default view after sign-in, and **Dashboard** at the top of the sidebar. The last tab opened is remembered in `localStorage['shiperp.dashtab']`.
- **Header:** greeting, weekday and date (dd/mm/yyyy), branch scope and role, plus department quick actions (Operations: Bookings, Shipping instructions, Bills of lading, NAFEZA ACID; Finance: Invoices, Receipts, Bills & payments, Treasury; HR: HR KPIs & commissions, Employee custodies).
- **Operations dashboard:**
  - Tiles: Bookings to confirm, Confirmed volume (TEU), SI pending, VGM pending (SOLAS), B/Ls draft / approved, Nafeza alerts (ACID and e-manifest).
  - Upcoming sailings (next 21 days by vessel / voyage with the earliest cut-offs and SI / VGM status).
  - SI / VGM vs cut-off (past cut-off and due within 48 hours).
  - Volume by month (TEU, by ETD, cancelled excluded).
  - Documentation status (B/L draft / approved / issued / released; booking requested / confirmed / cancelled).
  - Export containers by stage (from the booking Containers & VGM lists) and yard figures.
  - Nafeza ACID and e-manifest alerts; voyages pending manifest and manifests final.
- **Import operations dashboard** (`importDashboard` in `utils/imports.ts`, FEAT-35):
  - Tiles: open files, arrivals, D/O released, boxes in port / out, D&D, import receivables, deposits held.
  - Pipeline by stage chart, import alerts (late manifest, missing ACID, D&D running, D/O expired, holds), arrivals table and TEU by port.
- **Finance dashboard (EGP):**
  - Tiles: Revenue this month, Revenue year to date (invoices net of VAT), Receivables open, Payables due in 7 days, Unbilled amend fees, Cheques due (7 days).
  - Revenue by month (last 6 months), Receivables aging on open balance after receipts and credit notes, Cash and bank by currency (cash from the treasury day book, bank from the ledger), Payables due, Cheques due, Reference profitability (count, revenue, net, loss-making).
- **HR dashboard:**
  - Tiles: Headcount (on leave, probation), Joiners / leavers this month, Documents expiring, Average KPI score, Commissions unpaid, Custodies outstanding.
  - Headcount by department, KPI scores for the current period, Documents and contracts expiring in the next 60 days, Commissions by status and currency, Custodies outstanding, Monthly payroll (basic salary plus allowances).

## Technical Implementation
- **Source Files:** `src/views/DashboardView.tsx`, `src/utils/dashboard.ts`, `src/components/DashCharts.tsx`, `src/utils/roles.ts`.
- **Key Functions:**
  - `opsDashboard(db, scope)`, `financeDashboard(db, scope)`, `hrDashboard(db, scope)` in `src/utils/dashboard.ts`: pure functions returning all figures for a `Scope` (`branchIds`, `today`). Covered by `src/utils/dashboard.test.ts`.
  - `deadlineMs`, `dueLevel`, `lastMonths`, `monthLabel`, `hasSi`, `hasVgm` helpers.
  - `DashCharts.tsx`: `StatTile`, `ChartCard` (with an accessible data-table fallback), `ColumnChart`, `BarList`, `SegmentedBar`, `DataTable`, `StatusChip`, colour slots `--viz-*`.
- **Scope:** all active branches the user may see (`selectedBranch` is `'all'` since the header branch selector was removed).

## Feature Dependencies
- Reads bookings, B/Ls, shipping instructions, ACIDs, manifests (`db.voy`), container moves, invoices, receipts, notes, bills, journals, cheques, fee log, references, employees, KPIs, commissions and custodies.

## Developer Notes
- Navigation from a tile uses `canSeeView`; a tile for a screen the role cannot open is not clickable.
- To add a figure, extend the relevant `*Dashboard` function and its test, then render it with the DashCharts components so light and dark themes stay consistent.
