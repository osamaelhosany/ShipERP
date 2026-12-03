# FEAT-10: Amendment & Cancellation Fees

## Feature Information
- **Feature Name:** Amendment & Cancellation Fees
- **Feature ID:** `FEAT-10`
- **Description:** Interface to record amendment/cancellation penalty entries (`FeeLogItem`) against bookings and to cancel bookings while purging associated unpaid freight invoices.
- **Business Purpose:** Track penalty charges for late booking, B/L, or manifest amendments and clean up unpaid receivables when bookings are cancelled.
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Partially Implemented (logs `FeeLogItem` entries and cancels bookings; does not read `db.fees` tariff defaults, does not generate penalty `Invoice` records despite `Invoice.fee_type` existing, and does not receive pre-selected booking/B/L IDs from `App.handleNavigateToFee`).

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Amend & cancel fees** (`currentView === 'fees'`), or via `Amend fee` / `Cancel + fee` buttons on `BookingsView`, `BlsView`, and `ManifestView`.
- **Available Actions:**
  - Select target booking, fee type (`booking`, `bl`, `manifest`, `cancel`), fee amount (`USD`), and reason -> **Record Fee Entry**.
  - Click **Cancel Booking {no}** -> confirms via `window.confirm`, sets booking status to `'cancelled'`, and removes all `unpaid` invoices linked to that `booking_id`.

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`FeesView`, lines 590–765), `src/App.tsx` (`handleNavigateToFee`).
- **Key Functions:**
  - `handleApplyFee` (`OperationsViews.tsx:606`): Appends `FeeLogItem` (`waived: false`, `currency: 'USD'`) to `db.feelog` and logs `fees.applied`.
  - `handleCancelBooking` (`OperationsViews.tsx:629`): Marks `booking.status = 'cancelled'`, filters out `db.invoices` where `i.booking_id === currentBkg.id && i.status === 'unpaid'`, logs `booking.cancelled`.

## Feature Dependencies
- Reads `db.bookings`, `db.feelog`, `db.invoices`.
- Triggered from `BookingsView`, `BlsView`, `ManifestView` via `onNavigateToFee`.

## Developer Notes
- **Known Gaps:**
  1. `App.handleNavigateToFee(type, id)` (`App.tsx:98`) only calls `setCurrentView('fees')` and shows a toast; it discards `type` and `id` rather than passing them to `FeesView`.
  2. `db.fees` (`FeeTariff` seeded in `db.ts:407` with `amend_booking: '50.00'`, `amend_bl: '85.00'`, `amend_manifest: '120.00'`, `cancel_booking: '150.00'`) is ignored; `feeAmount` defaults to `'75.00'`.
  3. Recording a fee does **not** create an `Invoice` with `fee_type: 'amendment' | 'cancellation'`, even though `InvoiceDoc` and `StatementDoc` explicitly support `invoice.fee_type`.
