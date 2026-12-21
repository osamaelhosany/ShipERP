# FEAT-02: Main Dashboard (Export, Import, Financial, Admin)

## Feature Information
- **Feature Name:** Main Dashboard
- **Feature ID:** `FEAT-02`
- **Description:** Landing screen split into four tabs, always in this order: **Export**, **Import**, **Financial**, **Admin**. Admin sees all four; `ops` and `viewer` get Export and Import; `finance` gets Financial; `hr` gets Admin with only its HR & personnel section. Every tile and chart links to the screen behind it when the user may open that screen.
- **Business Purpose:** Give each desk the figures it acts on every day (cut-offs and documentation for export; arrivals, D/O, D&D and Egyptian customs for import; revenue, collections, payments, cash and custodies for finance; accounts, access, problem reports, activity and personnel for admin) and give management one control centre.
- **Target User / Actor:** All roles; tabs depend on role (`dashboardsFor` in `src/utils/roles.ts`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Default view after sign-in, and **Dashboard** at the top of the sidebar. The last tab opened is remembered in `localStorage['shiperp.dashtab']`.
- **Header:** greeting, weekday and date (dd/mm/yyyy), branch scope and role, plus quick actions for the open tab (Export: Bookings, Shipping instructions, Bills of lading, Manifest; Import: Import files, Delivery orders, Demurrage & detention, NAFEZA ACID; Financial: Invoices, Receipts, Bills & payments, Treasury; Admin: Users, Roles & permissions, Audit log, HR & KPIs). A user with one tab sees "<role> dashboard" instead of "Management control centre".
- **Order inside each tab:** tiles in workflow order, then the time-critical lists (what is due or overdue), then status breakdowns and trends.
- **Export** (booking to sailing):
  - Tiles: Bookings to confirm, Confirmed volume (TEU), SI pending, VGM pending (SOLAS), B/Ls draft / approved, Manifests pending (voyages with issued B/Ls, manifest not final).
  - Upcoming sailings (next 21 days by vessel / voyage with the earliest cut-offs and SI / VGM status) and SI / VGM vs cut-off.
  - Volume by month (TEU, by ETD, cancelled excluded), Documentation status (B/L and booking statuses), Export containers by stage and yard figures.
- **Import** (`importDashboard` in `utils/imports.ts`, FEAT-35; `nafezaAlerts` in `utils/dashboard.ts`):
  - Tiles: open files, arrivals in 7 days, awaiting D/O, boxes in port / out, D&D over free time, import receivables.
  - Arrivals (ETA in 7 days) and Action needed (import alerts).
  - **Egypt customs: NAFEZA ACID and e-manifest** (moved here from the old Operations tab, because ACID and the Egyptian e-manifest are import formalities): Egypt-bound B/Ls blocked by the ACID loading gate, ACIDs expired or expiring within 14 days, e-manifest filings due 48 hours before berthing.
  - Import pipeline by stage and TEU by discharge port.
- **Financial (EGP):**
  - Period-close chip: "Books closed through dd/mm/yyyy" and how many full months before this one are still open (links to the chart of accounts for admin and finance).
  - Tiles: Revenue this month, Revenue year to date (invoices net of VAT), Receivables open, Payables due in 7 days, Cheques due (7 days), Unbilled amend fees.
  - Cash and bank by currency (cash from the treasury day book, bank from the ledger), Payables due, Cheques due.
  - Revenue by month (last 6 months), Receivables aging on open balance after receipts and credit notes.
  - Reference profitability, and **Employee custodies** outstanding (moved here from HR: custodies are cash advances posted on the ledger and managed by finance).
- **Admin:** two sections, each shown only when the role can open its screens.
  - **System administration** (admin screens): tiles Active users, Password change pending, Roles (built-in / custom), Branches, Open problem reports (critical / high), Activity in the last 7 days; Open problem reports (most severe first), Users by role, Recent activity (audit log), Most active users (last 30 days).
  - **HR & personnel:** tiles Headcount, Joiners / leavers, Documents expiring, Average KPI score, Commissions unpaid; Documents and contracts expiring (next 60 days, expired first), Headcount by department, KPI scores, Commissions by status and currency, Monthly payroll.

## Technical Implementation
- **Source Files:** `src/views/DashboardView.tsx`, `src/utils/dashboard.ts`, `src/components/DashCharts.tsx`, `src/utils/roles.ts`.
- **Key Functions:**
  - `exportDashboard`, `nafezaAlerts`, `financeDashboard`, `hrDashboard`, `adminDashboard` (`db`, `scope`) in `src/utils/dashboard.ts`: pure functions returning all figures for a `Scope` (`branchIds`, `today`). `openMonthsSince(through, today)` counts the months left open after the period lock. Covered by `src/utils/dashboard.test.ts`.
  - `dashboardsFor(role)` returns `Department[]` = `'export' | 'import' | 'finance' | 'admin'`, labels in `DEPARTMENT_LABELS`. A custom role gets Export for any screen in `EXPORT_VIEWS`, Import for `IMPORT_VIEWS` (import screens and NAFEZA ACID), Financial for `FINANCE_VIEWS`, Admin for HR or admin screens. Covered by `src/utils/roles.test.ts`.
  - `deadlineMs`, `dueLevel`, `lastMonths`, `monthLabel`, `hasSi`, `hasVgm` helpers.
  - `DashCharts.tsx`: `StatTile`, `ChartCard` (with an accessible data-table fallback), `ColumnChart`, `BarList`, `SegmentedBar`, `DataTable`, `StatusChip`, colour slots `--viz-*`.
- **Scope:** all active branches the user may see (`selectedBranch` is `'all'` since the header branch selector was removed). System administration figures are company-wide.

## Feature Dependencies
- Reads bookings, B/Ls, shipping instructions, ACIDs, manifests (`db.voy`), container moves, import files, invoices, receipts, notes, bills, journals, cheques, fee log, references, custodies, period lock, employees, KPIs, commissions, users, roles, branches, problem reports and the audit log.

## Developer Notes
- Navigation from a tile uses `canSeeView`; a tile for a screen the role cannot open is not clickable.
- A tab saved in `shiperp.dashtab` under an old name (`ops`, `hr`) falls back to the user's first tab.
- To add a figure, extend the relevant `*Dashboard` function and its test, then render it with the DashCharts components so light and dark themes stay consistent. Put it on the tab of the desk that acts on it.
