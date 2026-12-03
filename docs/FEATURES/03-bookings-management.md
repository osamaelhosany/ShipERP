# FEAT-03: Liner & Charter Bookings Management

## Feature Information
- **Feature Name:** Liner & Charter Bookings Management
- **Feature ID:** `FEAT-03`
- **Description:** Full lifecycle management for maritime bookings supporting Liner (FCL/LCL) and Charter (Voyage/Time) services, credit-limit checks on confirmation, automatic downstream entity instantiation (Reference, UCR, Invoice, Draft B/L), cascading edits, and printable Booking Confirmation Advice.
- **Business Purpose:** Serve as the primary commercial intake point that drives documentation, container tracking, and freight billing.
- **Target User / Actor:** Operations (`ops`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Bookings** (`currentView === 'bookings'`), or Dashboard -> **New Booking**.
- **Available Actions:**
  - Create Booking Request (`status = 'requested'`).
  - Edit non-cancelled booking (cascades party/route/cargo updates to linked B/Ls and unpaid non-fee freight invoices).
  - Confirm Booking (with 2-click credit-limit override warning if exceeded).
  - Cancel Requested Booking (`window.confirm` prompt).
  - Print Booking Confirmation Advice (`Advice` button -> `PrintModal`).
  - Trigger `Amend fee` or `Cancel + fee` navigation to `FeesView`.
- **Input Fields:**
  - Core: `Service Type` (`liner` | `charter`), `Operating Branch`, `Client / Merchant *`, `Consignee *`, `POL`, `POD`, `Vessel`, `Voyage No. *`.
  - Liner-specific: `Cargo Mode` (`fcl` | `lcl`), `Container Type` (`20GP`, `40GP`, `40HC`), `Quantity`, or `Volume (CBM)`.
  - Charter-specific: `Charter Type` (`voyage` | `time`), `Daily Rate (USD)`, `Days`.
  - Terms & Equipment: `Freight Payment Terms` (`prepaid` | `collect`), `Freight Payable At`, `Booking Agent`, `IMO / Haz Containers`, `IMO Class`, `Gate-in Terminal / Depot`, `Dry Cut-Off`, `VGM (SOLAS) Cut-Off`.
- **Validation & Error States:**
  - Required: `customer` and `consignee` (shows browser `alert('Please fill in Customer and Consignee.')` if blank).
  - Empty ledger shows branch-scoped guidance row.

## Technical Implementation
- **Source Files:** `src/views/BookingsView.tsx`, `src/components/documents/AdditionalDocs.tsx` (`BookingConfirmationDoc`), `src/services/db.ts`, `src/utils/calculations.ts`.
- **Key Functions:**
  - `handleSubmit` (`BookingsView.tsx:150`):
    - On **Edit**: Updates `db.bookings[idx]`, cascades `pol`, `pod`, `vessel`, `voyage_no`, `consignee`, `shipper`, `cargo` to matching `db.bls`, and recalculates `amount` + `lines` on unpaid non-fee `db.invoices`. Logs `booking.edited`.
    - On **Create**: Generates `BKG-{BRANCH}-{YEAR}-{SEQ}` via `seq()`, creates a `ReferenceItem` via `createNewReference()` if `refId` is empty, creates a `UcrItem` via `createNewUcr()`, prepends to `db.bookings`, and logs `booking.created`.
  - `handleConfirmBooking` (`BookingsView.tsx:321`):
    - Checks unpaid invoices against `credit_limit` of `customer` or `agent`; if exceeded, sets `confirmWarnId` and alerts user to click **Confirm anyway**.
    - Sets `bkg.status = 'confirmed'`.
    - Calculates freight via `calculateLinerFreight` (`20GP: $950`, `40GP: $1,600`, `40HC: $1,750`, `LCL: $85/CBM min 1`) or `calculateCharterFreight` (`dailyRate * days`).
    - Auto-creates an `unpaid` USD `Invoice` (`rate: '48.50'`, `taxable: false`).
    - If `service === 'liner'`, auto-creates a `draft` `BillOfLading` linked via `booking_id`.
    - Logs `booking.confirmed`.
  - `handleCancelBooking` (`BookingsView.tsx:433`): Sets `status = 'cancelled'` and `cancelled_on`, logs `booking.cancelled`.

## Feature Dependencies
- Depends on `PORTS_LIST`, `VESSELS_LIST`, `IMDG_CLASSES`, `seq`, `createNewReference`, `createNewUcr`, `logAudit` (`src/services/db.ts`).
- Depends on `calculateLinerFreight`, `calculateCharterFreight`, `toMinor` (`src/utils/calculations.ts`).
- Shares `PrintModal` via `App.handlePrintBooking`.

## Developer Notes
- **Note on Confirmation Invoice Rate:** `handleConfirmBooking` hardcodes `rate: '48.50'` (`BookingsView.tsx:375`) rather than reading `getRateOf('USD', db.rates)`.
- **Note on Credit Check Bug:** Line 331 writes `agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name && i.status === 'unpaid'` — due to operator precedence (`&&` binds tighter than `?:`), when `agentRecord` is truthy it matches paid *and* unpaid invoices for that agent, and `MasterGenericItem` on agents may not have `credit_limit` populated.
- **Note on `onNavigateToFee`:** Clicking `Amend fee` or `Cancel + fee` switches `currentView` to `'fees'` and shows a toast, but `App.tsx` does not pre-select the booking in `FeesView`.
