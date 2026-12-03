# FEAT-02: Operations Control Center Dashboard

## Feature Information
- **Feature Name:** Operations Control Center Dashboard
- **Feature ID:** `FEAT-02`
- **Description:** Executive operational overview displaying branch-scoped KPIs, credit risk and overdue invoice alerts, liner TEU capacity, and recent audit trail entries with quick navigation triggers.
- **Business Purpose:** Give managers and operators an immediate pulse on pending bookings, B/L pipeline bottlenecks, cargo on manifest, open receivables, and customer credit exposure.
- **Target User / Actor:** All authenticated roles (`admin`, `ops`, `finance`, `hr`, `viewer`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Default landing view after login (`currentView === 'dashboard'`), or via **Dashboard** at the top of `Sidebar.tsx`.
- **Available Actions:**
  - Hero quick actions: **New Booking** (`bookings`), **Bills of Lading** (`bls`), **Invoices** (`invoices`).
  - Clickable KPI cards navigating to `bookings`, `bls`, `manifest`, and `invoices`.
  - Operational Highlights buttons: **Container Yard Status** (`storage`) and **Egyptian Nafeza ACID** (`acid`).
- **States:**
  - *Credit Alert Banner:* Shown conditionally when `creditAlerts.length > 0` (displays up to 4 alerts via `creditAlerts.slice(0, 4)`).
  - *Empty Audit State:* Displays `"No recent activity recorded yet. Create a booking to start the cycle."` when `db.audit.length === 0`.

## Technical Implementation
- **Source Files:** `src/views/DashboardView.tsx`, `src/utils/calculations.ts`.
- **Branch Filtering (`DashboardView.tsx:20-29`):**
  - When `selectedBranch === 'all'`, `allowedBranchIds` includes all active branches (for `admin`) or active branches in `user.branches`.
  - Filters `db.bookings`, `db.bls`, and `db.invoices` by `branch_id`.
- **KPI Calculations:**
  - `pendingBookings`: `bookings.filter(b => b.status === 'requested').length`.
  - `inProgressBls`: `bls.filter(b => b.status !== 'released').length`.
  - `manifestBls`: `bls.filter(b => b.status === 'issued' || b.status === 'released').length`.
  - `openReceivablesMinor`: Sum of `toMinor(i.amount)` for `invoices` with `status === 'unpaid'` (displayed in USD without FX conversion).
  - `confirmedTeu`: Sum of `calculateTeu(b.cargo_mode, b.container_type || '20GP', b.qty)` for confirmed liner bookings.
- **Credit Risk Evaluation (`DashboardView.tsx:46-74`):**
  - Loops over `db.m.customers`: sums unpaid non-agent invoices; checks `totalOutstanding > limitMinor` and whether `(now - created_at) > creditDays` (`0` if `credit_type !== 'credit'`).
  - Loops over `db.m.agents`: flags any agent with unpaid invoices (`i.agent_id === a.id && i.status === 'unpaid'`).

## Feature Dependencies
- Uses `toMinor`, `fromMinor`, `calculateTeu` from `src/utils/calculations.ts`.
- Reads `db.branches`, `db.bookings`, `db.bls`, `db.invoices`, `db.m.customers`, `db.m.agents`, `db.audit`.
- Navigates via `onNavigate(view: ViewKey)` from `src/App.tsx`.

## Developer Notes
- **Multi-Currency Caveat:** `openReceivablesMinor` in `DashboardView.tsx:35` sums `i.amount` directly and labels the total `USD` regardless of each invoice's `currency` field. If multi-currency totals are needed, convert each invoice via `convertToEgp` or target FX rate using `db.rates`.
- **Adding KPIs:** Add new cards to the 4-column grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`) and wire `onNavigate` to the corresponding `ViewKey`.
