# WF-02: Liner Booking to Payment-Gated Cargo Release

## 1. Business Purpose
Run the core liner cycle: take the booking, release empties and collect container numbers, seals and SOLAS VGM, receive the shipper's SI, approve and issue the B/L, put it on the voyage manifest, invoice and collect freight, and release cargo only when every charge on the shipment is paid.

## 2. Starting Point
An `ops` or `admin` user opens **Operations → Bookings**. Finance steps happen in **Accounting**.

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Ops as Operations (ops/admin)
    actor Fin as Finance (finance/admin)
    participant BKG as Bookings
    participant CTR as Containers & VGM window
    participant SI as Shipping instructions
    participant BL as Bills of lading (BlForm)
    participant MAN as Manifest
    participant AR as Invoices / Receipts
    participant GL as Ledger (utils/ledger.ts)

    Ops->>BKG: Fill sections 1-4, Submit (requested) or Submit & approve
    BKG->>BKG: Validate (ports, cut-offs, haz / reefer, Nafeza UCR)
    BKG->>BKG: Create reference + UCR when "automatic"
    Ops->>BKG: Approve (credit check on unpaid invoices, 2-click override)
    BKG->>AR: Freight invoice (USD, unpaid)
    AR->>GL: syncInvoices: Dr 1310/1320, Cr revenue (+ VAT)
    BKG->>BL: Draft B/L (liner only)

    Ops->>CTR: Empty release order, container nos (ISO 6346), seals, stages
    Ops->>CTR: VGM Method 1 or 2, signatory, date
    CTR->>BL: Container and seal nos onto the draft B/L

    Ops->>SI: SI linked to the booking (PDF / .docx from shipper or typed)
    SI->>SI: validateSi (mandatory fields, HS, ISO 6346, weights)
    SI->>BKG: Complete SI updates booking
    SI->>BL: ...and the draft B/L (parties, cargo, containers)

    Ops->>BL: Review sections 1-7, Pull from booking / Reload containers
    Ops->>BL: Client confirmed (draft or proforma) -> approved
    Ops->>BL: Issue B/L (original / telex / sea waybill) -> issued
    Ops->>MAN: Tick B/Ls for the voyage, print, Mark as done

    Ops->>BL: Release cargo
    alt No invoice, or any invoice / debit note on the booking or B/L open
        BL-->>Ops: Hold: not invoiced / charges unpaid (list of open items)
        Fin->>AR: Receive payment (receipt allocated to each open item)
        AR->>GL: Dr bank / Cr 1310 at invoice rate, FX diff to 4900
        AR->>AR: Invoice status -> paid
    else Admin override (credit terms, bank guarantee, LOI)
        Ops->>BL: Override and release with a reason (audited)
    end
    Ops->>BL: Release cargo -> released
```

## 4. Detailed Steps & System Responses
1. **Booking** (`BookingsView.saveBooking`): number `BKG-{BRANCH}-{YYYY}-{SEQ}`; reference `REF-*` and UCR created when set to automatic; status `requested` or `confirmed`.
2. **Approval** (`handleConfirmBooking` → `executeApproveOnDb`): credit check against the customer's or agent's limit using unpaid invoices; creates the freight invoice (fixed liner rates, USD at the day's rate) and, for liner, a draft B/L.
3. **Containers & VGM** (`BookingContainersModal`): the only place VGM is entered. Container progress and VGM status show on the bookings list and the Operations dashboard; the VGM certificate prints from the booking.
4. **SI** (`ShippingInstructionView`): must be linked to the booking; customer PDF form can be downloaded and read back; a complete SI updates the booking and the draft B/L.
5. **B/L** (`BlForm`, `BlsView`): container lines with totals; Egyptian POD needs ACID and importer tax number (warnings) before the manifest gate in NAFEZA ACID (WF-03).
6. **Manifest** (`ManifestView`): choose the B/Ls on the voyage, print the cargo / DG manifest, **Mark as done**.
7. **Invoice & collection**: the freight invoice is already in the ledger; local charges are invoiced by hand (FEAT-11). Collection is a receipt (FEAT-29) or a received cheque (FEAT-32).
8. **Release** (`handleReleaseCargo`, `utils/release.ts` `releaseCheck`): allowed when at least one invoice exists and every invoice on the booking (freight, local charges, fees), every fee invoice linked to the B/L and every debit note on those invoices has no open balance. Otherwise the row lists what is open. An admin can override with a reason, kept on the B/L and in the audit log.

## 5. Alternative Paths & Error Recovery
- **Charter bookings:** the invoice is created but no B/L.
- **Manual B/L:** with no booking, only fee invoices linked to the B/L count; with none the release is held as *not invoiced* until an invoice is raised or an admin overrides.
- **Cheque collection:** a received cheque settles the invoice into *Cheques under collection*; if it bounces, the receipt is voided and the invoice is open again (but a B/L already released stays released).
- **Amendments after issue / cancellation:** WF-05.
