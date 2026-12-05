# FEAT-08: Operational References (Job Files)

## Feature Information
- **Feature Name:** Operational References
- **Feature ID:** `FEAT-08`
- **Description:** Reference files (`REF-*`) that group the bookings, B/Ls, containers, voyages and financial documents of one job, with a reference file view showing shipments and P&L, close / reopen, linking of bookings with cascade to their documents, and manual commissions.
- **Business Purpose:** A reference is the job file a shipping agency or NVOCC uses to collect every revenue and cost of a consignment or contract so its profit can be measured and closed.
- **Target User / Actor:** `ops` and `admin` (Operations screen; the screen has no write guard, so `viewer` can also edit); the profit report is also reachable by finance (FEAT-15).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Operations** → **References** (`currentView === 'refs'`). References can also be created from **All categories** (FEAT-21) and automatically from a booking.
- **List:** search, status filter (open / closed / all), shipment and voyage columns, revenue, cost and profit.
- **Reference file (Open file):**
  - Edit details (client, name, type `liner` / `charter` / `nvocc` / `other`, other expenses in EGP, notes), **Close** / **Reopen**.
  - **Link booking:** adds a booking and copies the reference onto that booking's B/Ls, invoices, costs, container moves and ACIDs. **Sync documents** repeats the copy for everything already linked.
  - **Shipments under this reference:** per booking, B/Ls, containers, revenue, cost, gross profit and margin.
  - **Financial documents:** customer invoices, vendor bills and direct costs, plus reference-level documents not tied to a booking.
  - **Commissions:** add manual commissions to an agent, sales person, broker, customer (rebate) or other payee, as a fixed amount in any currency or a % of ocean freight, total revenue or gross profit, for the whole reference or one shipment; toggle accrued / paid. Employee commissions from HR (FEAT-20) appear here read-only (edit, approve or pay them under Admin › HR › Commissions).
- **Profit report** link opens FEAT-15.

## Technical Implementation
- **Source Files:** `src/views/ReferenceViews.tsx` (`ReferencesView`, `RefReportView`; re-exported from `OperationsViews.tsx`), `src/utils/refProfit.ts`, `src/services/db.ts` (`createNewReference`).
- **Key Functions (`src/utils/refProfit.ts`):** `refMatches` / `findRef` (documents may store the reference id or number; both are accepted), `getRefLinks`, `bookingContainers`, `linkBookingToRef`, `syncRefDocuments`, `computeRefProfit`, `commissionAmount`.
- **Data Model:** `ReferenceItem` (with `commissions: RefCommission[]`, `closed_on`, `notes`, `extra`); stored in `db.refs`.

## Feature Dependencies
- FEAT-03, FEAT-04, FEAT-09, FEAT-06, FEAT-11, FEAT-27, FEAT-13, FEAT-20, FEAT-15.

## Developer Notes
- Manual commissions on a reference are not posted to the ledger; employee commissions are (FEAT-20). Agent commissions payable to overseas agents should be settled through the agent's current account (`1320`) rather than left as report-only lines.
- **Domain gap:** no reference budget / quotation to compare estimated against actual P&L.
