# WF-02: End-to-End Liner Booking to Payment-Gated Cargo Release

## 1. Business Purpose
Execute the core shipping line revenue-and-custody cycle: intake a customer's booking request, confirm capacity with credit risk checks, auto-generate operational tracking & billing documents, progress the Bill of Lading through client approval and issuance, settle the freight invoice, and release cargo.

## 2. Starting Point
Authenticated `ops` or `admin` user opens **Bookings** (`BookingsView.tsx`).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Ops as Operations (ops/admin)
    actor Fin as Finance (finance/admin)
    participant BKG as BookingsView
    participant BL as BlsView
    participant INV as InvoicesView
    participant DB as services/db.ts (localStorage)

    Ops->>BKG: 1. Submit Booking Request
    BKG->>DB: seq('BKG') + createNewReference() + createNewUcr()
    DB-->>BKG: Booking (status: 'requested')

    Ops->>BKG: 2. Click 'Confirm'
    BKG->>BKG: Check customer/agent credit limit
    alt Over credit limit (1st click)
        BKG-->>Ops: Alert + switch button to 'Confirm anyway'
        Ops->>BKG: Click 'Confirm anyway'
    end
    BKG->>DB: Booking -> 'confirmed', auto-create Invoice ('unpaid') + Draft BL ('draft')

    Ops->>BL: 3. Enter 'Client confirmed by' & click 'Client confirmed'
    BL->>DB: BL -> 'approved' (draft/proforma confirmed)

    Ops->>BL: 4. Select Original/Telex/Seaway & click 'Issue B/L'
    BL->>DB: BL -> 'issued' (now visible in ManifestView)

    Ops->>BL: 5. Attempt Cargo Release
    alt Linked Invoice is 'unpaid'
        BL-->>Ops: Blocked ('Hold: Freight Unpaid' / Alert)
        Fin->>INV: 6. Click 'Record Payment' on Invoice
        INV->>DB: Invoice -> 'paid' (paid_on = today)
    end
    Ops->>BL: 7. Click Surrender/Telex/Release Cargo
    BL->>DB: BL -> 'released', logAudit('bl.released')
```

## 4. Detailed Steps & System Responses
1. **Booking Creation (`BookingsView:handleSubmit`):** Creates `BKG-{BRANCH}-{YYYY}-{SEQ}`, auto-creates a `ReferenceItem` (`REF-*`) if none was provided, auto-creates a `UcrItem` (`UCR-*`), and saves booking with `status = 'requested'`.
2. **Booking Confirmation (`BookingsView:handleConfirmBooking`):**
   - Checks unpaid invoices against `credit_limit`. If exceeded, first click alerts and arms `confirmWarnId`; second click proceeds.
   - Updates `status = 'confirmed'`.
   - Computes freight (`20GP: $950`, `40GP: $1,600`, `40HC: $1,750`, `LCL: $85/CBM`, or Charter `dailyRate * days`).
   - Auto-creates an `unpaid` USD `Invoice` and (for `liner` bookings) a `draft` `BillOfLading`.
3. **Draft Approval (`BlsView:handleClientConfirm`):** Captures `doc_kind` (`draft` or `proforma`) and `confirmed_by`; transitions `status` from `'draft'` to `'approved'`.
4. **B/L Issuance (`BlsView:handleIssueBl`):** Assigns `bl_type` (`original`, `telex_release`, or `seaway_bill`) and transitions `status` to `'issued'`. Issued B/Ls immediately appear in `ManifestView` and can generate numbered non-negotiable copies (`handleIssueCopy`).
5. **Payment Gate & Cargo Release (`InvoicesView:handlePayInvoice` + `BlsView:handleReleaseCargo`):**
   - While the linked invoice (`booking_id === bl.booking_id`) is `unpaid`, `BlsView` hides the release button behind `Hold: Freight Unpaid` and blocks `handleReleaseCargo`.
   - Once Finance clicks **Record Payment** in `InvoicesView`, `BlsView` unlocks **Surrender and Release** / **Execute Telex Release** / **Release Cargo**, transitioning the B/L to `'released'`.

## 5. Alternative Paths & Error Recovery
- **Charter Bookings:** Confirming a `charter` booking generates the `Invoice` but skips auto-creating a `BillOfLading`.
- **Manual B/L:** Creating a B/L manually in `BlsView` sets `booking_id: null`, bypassing the freight payment hold check (`isPaid === true`).
