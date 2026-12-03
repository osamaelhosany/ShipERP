# FEAT-08: Operational Shipment References

## Feature Information
- **Feature Name:** Operational Shipment References
- **Feature ID:** `FEAT-08`
- **Description:** Creation and registry of Operational Shipment Reference files (`REF-*`) that act as the parent job/dossier folder grouping bookings, B/Ls, invoices, and direct costs for profitability analysis.
- **Business Purpose:** Group all commercial revenue and vendor expenses for a customer consignment under a single job reference number.
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **References** (`currentView === 'refs'`).
- **Available Actions:**
  - Open a new Reference file with `Client / Shipper`, `Reference Name / Description`, and `Operation Category` (`liner`, `charter`, `nvocc`, `other`).
  - View linked booking count per reference.
  - Click **Profit Report** button to navigate directly to `RefReportView` (`refreport`).
- **Validation:** `Client / Shipper` and `Reference Name / Description` are HTML `required`.

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`ReferencesView`, lines 23–178), `src/services/db.ts` (`createNewReference`).
- **Key Functions:**
  - `handleCreate` (`OperationsViews.tsx:47`): Calls `seq(db, 'REF', branchCode)` and prepends a `ReferenceItem` (`status: 'open'`) to `db.refs`, logging `references.created`.
  - `createNewReference` (`db.ts:151`): Also called automatically when creating a booking in `BookingsView` without an explicit `refId`.
- **Data Model:** `ReferenceItem` (`src/types/erp.ts:199`) — `id`, `no`, `name`, `customer`, `type`, `status` (`open` | `closed`), `extra`, `branch_id`.

## Feature Dependencies
- Linked by `Booking.ref_id`, `BillOfLading.ref_id`, `Invoice.ref_id`, `CostRecord.ref_id`, `UcrItem.ref_id`.
- Feeds `RefReportView` (`FEAT-15`).

## Developer Notes
- **Unused State Inputs:** `ReferencesView` declares `extra` state (`setExtra`, line 34) and saves `fromMinor(toMinor(extra))` into `newRef.extra`, but does not render an `<input>` for `extra` in the JSX form.
- **Status Toggle Missing:** `ReferenceItem` defines `status: 'open' | 'closed'`, but `ReferencesView` provides no button to close or reopen a reference.
