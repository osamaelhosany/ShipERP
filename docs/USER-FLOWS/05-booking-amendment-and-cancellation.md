# WF-05: Booking Amendment, Amendment Fee and Cancellation

## 1. Business Purpose
Change a booking's particulars and keep the draft B/L and unpaid freight invoice in step; charge amendment, correction, switch B/L, telex release, late SI / VGM or cancellation fees from the tariff with approval for discounts and waivers; and cancel a booking without destroying its financial history.

## 2. Starting Point
An `ops` or `admin` user on **Operations → Bookings**, **Bills of lading** or **Manifest**, or directly in **Amend & cancel fees**.

## 3. Flow

```mermaid
flowchart TD
    A[Booking / B/L / voyage] --> B{Action}
    B -- Edit booking --> C[saveBooking: validate]
    C --> D[Cascade to draft B/Ls and unpaid non-fee invoices]
    D --> E[syncInvoices re-posts the changed invoice]
    B -- Amend fee / Cancel + fee --> F[Amend & cancel fees opens a new fee prefilled with the document]
    F --> G[Kind, field, old / new value, requester, reason; timing worked out from cut-off, manifest, sailing]
    G --> H[Price from Masters > Tariffs and charges, else fee defaults; override needs a reason; VAT at rate in force]
    H --> I{Discount, waiver or above limit?}
    I -- Yes --> J[Pending approval: admin / finance]
    I -- No --> K[Approved]
    J --> K
    K --> L[Create invoice with fee_type; fee locked for editing]
    G --> M{Booking cancellation?}
    M -- Yes, no issued B/L --> N[Booking status cancelled, cancelled_on, audit booking.cancelled]
    M -- Issued / released B/L exists --> O[Refused: collect and void the B/L first]
    B -- Cancel request on a requested booking --> P[confirm -> cancelled]
```

## 4. Detailed Steps & System Responses
1. **Edit:** `BookingsView.saveBooking` updates the booking, linked draft B/Ls (parties, routing, cargo) and unpaid freight invoices; the invoice is re-posted to the ledger on save.
2. **Fee kinds** (`FEE_KINDS` in `src/utils/fees.ts`): B/L amendment, corrections before / after manifest, manifest amendment after loading, booking amendment, booking cancellation, switch B/L, telex release, change of destination (COD), late SI, late VGM.
3. **Timing** (`feeTiming`): before cut-off, after cut-off, after manifest, after sailing.
4. **Pricing** (`tariffFor`, `feeTotals`): tariff, then defaults; VAT from Tax rates.
5. **Invoice** (`feeInvoice`, `feeState`): created from the fee with `fee_type`; once invoiced the fee is locked.
6. **Cancellation:** no longer deletes unpaid invoices; credit them with a credit note (FEAT-29) if the customer is not to be charged.

## 5. Error & Recovery Scenarios
- **Cancelling with an issued B/L:** refused until the B/L is collected and voided.
- **Finance approval:** finance opens Amend & cancel fees and approves or rejects pending fees (not its own unless admin), then raises the fee invoice (FEAT-10).
- **Switch B/L:** warned when the first original set is not issued and surrendered.

## Update (December 2026, PR 45)

Plain **Cancel** needs a reason, is blocked by an issued or released B/L, cancels the booking's open B/Ls and lists the unpaid invoices to credit (marked *Needs credit note*). **Cancel + fee** charges the fee once per booking and only once the booking is cancelled (cancelling it at invoicing if needed).
