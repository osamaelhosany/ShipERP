# WF-05: Booking Editing Cascade, Amendment Fee & Cancellation

## 1. Business Purpose
Keep operational documents synchronized when booking particulars change after intake, record amendment/cancellation penalty fees, and cleanly cancel bookings along with unpaid freight invoices.

## 2. Starting Point
User operates on an existing booking in `BookingsView.tsx` or `FeesView.tsx`.

## 3. Flow Diagram

```mermaid
flowchart TD
    A[Existing Booking] --> B{Action Type}
    B -- Edit in BookingsView --> C[Update Booking record]
    C --> D[Cascade pol/pod/vessel/voyage/parties/cargo to linked BLs]
    D --> E[Recalculate amount & line item on unpaid non-fee Invoices]
    B -- Click 'Amend fee' / 'Cancel + fee' --> F[Navigate to FeesView]
    F --> G[Select Booking, Fee Type, Amount -> Record Fee Entry]
    G --> H[Append FeeLogItem to db.feelog]
    B -- Cancel in BookingsView --> I[window.confirm -> booking.status='cancelled']
    B -- Cancel in FeesView --> J[window.confirm -> booking.status='cancelled' & purge unpaid Invoices]
```

## 4. Step-by-Step Mechanics
1. **Booking Edit Cascade (`BookingsView.tsx:208-248`):**
   - Editing a non-cancelled booking updates `db.bookings[idx]`.
   - **B/L Cascade:** Every `BillOfLading` with `l.booking_id === updated.id` receives updated `pol`, `pod`, `vessel`, `voyage_no`, `consignee`, `shipper`, and `cargo`.
   - **Invoice Cascade:** Every `Invoice` with `inv.booking_id === updated.id && inv.status === 'unpaid' && !inv.fee_type` recalculates freight amount and replaces `inv.lines`.
2. **Recording Amendment / Cancellation Fee (`FeesView:handleApplyFee`):**
   - Logs a `FeeLogItem` (`type`, `target: booking.no`, `reason`, `fee`, `currency: 'USD'`, `waived: false`, `by`) into `db.feelog`.
3. **Cancellation Paths (Important Difference):**
   - **Path A (`BookingsView:handleCancelBooking`, line 433):** Sets `status = 'cancelled'` and `cancelled_on`, leaving linked unpaid invoices untouched.
   - **Path B (`FeesView:handleCancelBooking`, line 629):** Sets `status = 'cancelled'`, `cancelled_on`, **and deletes all `unpaid` invoices** matching `i.booking_id === currentBkg.id`.

## 5. Developer Notes
- Paid invoices are preserved in both cancellation paths.
- Cascading edits in `BookingsView` apply to *all* linked B/Ls regardless of whether a B/L is already `issued` or `released`—consider restricting cascade to `draft` B/Ls if post-issuance immutability is required.
