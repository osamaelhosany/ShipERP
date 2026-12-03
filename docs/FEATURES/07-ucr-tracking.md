# FEAT-07: Unique Consignment Reference (UCR) Tracking

## Feature Information
- **Feature Name:** Unique Consignment Reference (UCR) Tracking
- **Feature ID:** `FEAT-07`
- **Description:** Lifecycle viewer and status controller for World Customs Organization (WCO) Unique Consignment Reference (`UCR-*`) records automatically generated per booking.
- **Business Purpose:** Maintain a unique customs consignment identifier linking booking, B/L, and invoice across import/export clearance until shipment closure.
- **Target User / Actor:** Operations (`ops`), System Admin (`admin`), and viewers.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **UCR tracking** (`currentView === 'ucr'`).
- **Available Actions:**
  - Filter UCR list by status: `all`, `open`, `closed`.
  - Toggle UCR status between `ACTIVE` (`closed: false`) and `CLOSED` (`closed: true`) via **Close UCR** / **Reopen**.
- **States:** Empty table displays `"No UCR records found."`.

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`UcrView`, lines 315–425), `src/services/db.ts` (`createNewUcr`).
- **Key Functions:**
  - `createNewUcr(db, booking, userEmail)` (`db.ts:175`): Automatically invoked when a booking is created (`BookingsView.tsx:312`) and during initial DB seeding (`db.ts:574`). Assigns `UCR-{BRANCH}-{YEAR}-{SEQ}`.
  - `toggleCloseUcr(ucr)` (`OperationsViews.tsx:332`): Flips `u.closed`, logs `ucr.status_changed`, saves DB, and shows toast.
- **Data Model:** `UcrItem` (`src/types/erp.ts:208`) — `id`, `no`, `ref_id`, `desc`, `shipper`, `consignee`, `notes`, `closed`, `branch_id`.

## Feature Dependencies
- Auto-populated by `BookingsView` and `createInitialDatabase`.
- Referenced by `BillOfLadingDoc` (`App.handlePrintBl` resolves `db.ucrs` by `bl.ucr_id` to print `UCR` number on B/Ls) and `InvoiceDoc`.

## Developer Notes
- **Manual Creation:** There is no manual "Create UCR" form in `UcrView`; UCRs are exclusively generated via booking creation.
- **Display Quirk:** `UcrView` renders `{u.ref_id || '—'}` in the `Reference No.` column (`OperationsViews.tsx:398`), which displays the UUID of the `ReferenceItem` rather than `ref.no` (`REF-ALY-...`).
