# WF-02: End-to-End Liner Booking to Payment-Gated Cargo Release

## 1. Business Purpose
Execute the core shipping line revenue-and-custody cycle: capture a customer's Shipping Instruction / Declaration (or direct booking request), confirm capacity with credit risk checks, auto-generate operational tracking & billing documents, collect client SOLAS VGM container weights, progress the Bill of Lading through client approval and issuance, settle the freight invoice, and release cargo.

## 2. Starting Point
Authenticated `ops` or `admin` user opens **Shipping instructions** (`ShippingInstructionView.tsx`) or **Bookings** (`BookingsView.tsx`).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Ops as Operations (ops/admin)
    actor Fin as Finance (finance/admin)
    participant SI as ShippingInstructionView
    participant BKG as BookingsView
    participant BL as BlsView
    participant INV as InvoicesView
    participant DB as services/db.ts (localStorage)

    opt Pre-Booking Shipping Instruction / Declaration (.docx)
        Ops->>SI: Fill SI / Declaration or export/upload .docx
        SI-->>BKG: Send form via prefillSi or upload .docx in Bookings
    end

    alt Submit Booking (Pending Approval)
        Ops->>BKG: 1a. Click 'Submit Booking'
        BKG->>DB: seq('BKG') + Reference + UCR -> status: 'requested'
        Ops->>BKG: 2. Click 'Approve'
        BKG->>BKG: Check customer/agent credit limit
        alt Over credit limit (1st click)
            BKG-->>Ops: Alert + switch button to 'Approve anyway'
            Ops->>BKG: Click 'Approve anyway'
        end
        BKG->>DB: Booking -> 'confirmed', auto-create Invoice ('unpaid') + Draft BL ('draft')
    else Submit & Approve Immediately
        Ops->>BKG: 1b. Click 'Submit & Approve Booking'
        BKG->>DB: Booking ('confirmed') + Reference + UCR + Invoice ('unpaid') + Draft BL ('draft')
    end

    Ops->>BKG: 3. Open 'VGM Form' -> collect client container/seal/weights
    BKG->>DB: Save Booking.vgm + sync container/seal/gross_weight to Draft BL

    Ops->>BL: 4. Enter 'Client confirmed by' & click 'Client confirmed'
    BL->>DB: BL -> 'approved' (draft/proforma confirmed)

    Ops->>BL: 5. Select Original/Telex/Seaway & click 'Issue B/L'
    BL->>DB: BL -> 'issued' (now visible in ManifestView)

    Ops->>BL: 6. Attempt Cargo Release
    alt Linked Invoice is 'unpaid'
        BL-->>Ops: Blocked ('Hold: Freight Unpaid' / Alert)
        Fin->>INV: 7. Click 'Record Payment' on Invoice
        INV->>DB: Invoice -> 'paid' (paid_on = today)
    end
    Ops->>BL: 8. Click Surrender/Telex/Release Cargo
    BL->>DB: BL -> 'released', logAudit('bl.released')
```

## 4. Detailed Steps & System Responses
1. **Optional SI / Declaration Intake (`ShippingInstructionView` / `.docx` Upload):** Operators may prepare a Shipping Instruction (`SI-*`) or Shipping Declaration (`SD-*`), export `.docx` for client completion, upload the `.docx` via **Upload SI / Declaration (`.docx`)**, or transfer form fields directly into `BookingsView`.
2. **Booking Submission (`BookingsView:saveBooking`):**
   - **Submit Booking (`approveImmediately = false`):** Creates `BKG-{BRANCH}-{YYYY}-{SEQ}`, auto-creates a `ReferenceItem` (`REF-*`) if none was provided, auto-creates a `UcrItem` (`UCR-*`), marks any linked SI as `'used'`, and saves the booking with `status = 'requested'`.
   - **Submit & Approve Booking (`approveImmediately = true`):** Immediately calls `executeApproveOnDb()` in the same transaction.
3. **Booking Approval (`BookingsView:handleConfirmBooking` / `executeApproveOnDb`):**
   - When approving a pending booking from the ledger, checks unpaid invoices against `credit_limit`. If exceeded, first click alerts and arms `confirmWarnId`; second click proceeds.
   - Updates `status = 'confirmed'`, computes freight (`20GP: $950`, `40GP: $1,600`, `40HC: $1,750`, `LCL: $85/CBM`, or Charter `dailyRate * days`), looks up today's USD rate via `getRateOfForDate`, and auto-creates an `unpaid` USD `Invoice` and (for `liner` bookings) a `draft` `BillOfLading`.
4. **Client SOLAS VGM Data Collection (`BookingsView:handleSaveVgm`):** After booking submission (either before or after approval), operations clicks **VGM Form** to record Method 1 or Method 2 container numbers, seals, cargo/tare/VGM weights, and signatory details, automatically syncing first container/seal/weights onto linked B/Ls and enabling `VgmCertificateDoc` printing.
5. **Draft Approval (`BlsView:handleClientConfirm`):** Captures `doc_kind` (`draft` or `proforma`) and `confirmed_by`; transitions `status` from `'draft'` to `'approved'`.
6. **B/L Issuance (`BlsView:handleIssueBl`):** Assigns `bl_type` (`original`, `telex_release`, or `seaway_bill`) and transitions `status` to `'issued'`. Issued B/Ls immediately appear in `ManifestView` and can generate numbered non-negotiable copies (`handleIssueCopy`).
7. **Payment Gate & Cargo Release (`InvoicesView:handlePayInvoice` + `BlsView:handleReleaseCargo`):**
   - While the linked invoice (`booking_id === bl.booking_id`) is `unpaid`, `BlsView` hides the release button behind `Hold: Freight Unpaid` and blocks `handleReleaseCargo`.
   - Once Finance clicks **Record Payment** in `InvoicesView`, `BlsView` unlocks **Surrender and Release** / **Execute Telex Release** / **Release Cargo**, transitioning the B/L to `'released'`.

## 5. Alternative Paths & Error Recovery
- **Charter Bookings:** Confirming a `charter` booking generates the `Invoice` but skips auto-creating a `BillOfLading`.
- **Manual B/L:** Creating a B/L manually in `BlsView` sets `booking_id: null`, bypassing the freight payment hold check (`isPaid === true`).
