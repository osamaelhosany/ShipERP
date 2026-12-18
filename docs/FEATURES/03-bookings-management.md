# FEAT-03: Liner & Charter Bookings

## Feature Information
- **Feature Name:** Liner & Charter Bookings
- **Feature ID:** `FEAT-03`
- **Description:** Sectioned booking form for liner (FCL / LCL) and charter (voyage / time) business, with reference and UCR linking, credit-limit check on approval, automatic freight invoice and draft B/L on confirmation, a post-booking **Containers & VGM** window (empty release, container numbers, seals, stages, SOLAS VGM), and printable booking confirmation and VGM certificate.
- **Business Purpose:** The booking is the commercial and operational start of a shipment. It allocates space on a vessel / voyage, sets the cut-offs the shipper must meet, and drives everything downstream (reference file, UCR, SI, B/L, invoice, manifest, Nafeza filings).
- **Target User / Actor:** `ops` and `admin` write; `viewer` read-only; hidden from `finance` and `hr`.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Operations** → **Bookings** (`currentView === 'bookings'`). Operations dashboard tiles and quick actions.
- **Form sections (`BkSection`):**
  1. **Booking party & commercial terms:** service (liner / charter), branch, customer (master data, “+ Add new”), consignee, shipper if different, booking requestor, agent, reference (or *New reference (automatic)*), UCR (or *New UCR (automatic)*), Nafeza UCR and exporter tax ID (stored on the UCR), service contract ref., EDI transaction no., customer reference no., purchase order no., freight terms (prepaid / collect) and payable at.
  2. **Vessel, routing & schedule:** vessel, voyage, place of origin, POL, POD, ETA / ETD at POL, transhipment ports 1 and 2, connecting vessel, terminal of discharge, ETA at POD, final destination.
  3. **Equipment & cargo:** FCL (container type and quantity) or LCL (CBM); charter type, daily rate and days for charter; commodity; est. cargo weight per container; IMO / haz containers and class; reefer containers and set temperature; S.O.C. containers; remarks.
  4. **Terminal & cut-offs:** gate-in terminal / depot, first receiving, cut-off dry, reefer, haz / IMO, SI and VGM (SOLAS).
- **Validation:** customer, consignee, vessel, voyage and commodity required; POD ≠ POL; IMO class when haz > 0; reefer temperature when reefer > 0; haz / reefer / SOC counts not above the container quantity; Nafeza UCR and exporter tax ID formats when loading in Egypt; ETD ≥ ETA at POL and ETA at POD ≥ ETD.
- **Actions:**
  - **Submit** (status `requested`) or **Submit & approve** (status `confirmed`).
  - **Approve** a requested booking: checks unpaid invoices of the customer or agent against its credit limit, with a two-click override.
  - **Containers & VGM** (see FEAT-26): empty release order, container numbers with ISO 6346 check, carrier seal, stage and VGM. The bookings list shows container progress and VGM status; draft B/Ls receive container and seal numbers.
  - **Print** booking confirmation (layout A / B / C) and the SOLAS VGM certificate.
  - **Edit**: changes cascade to linked draft B/Ls and unpaid, non-fee invoices.
  - **Amend fee** and **Cancel + fee** open Amend & cancel fees (FEAT-10) pre-filled with this booking. Cancelling through a fee no longer deletes unpaid invoices and is refused while a B/L is issued. **Cancel request** cancels a booking that is still requested.
- **SI hand-off:** an SI can pre-fill a new booking (`prefillSi`); SI upload was moved out of the booking form into Shipping instructions (FEAT-26).

## Technical Implementation
- **Source Files:** `src/views/BookingsView.tsx`, `src/components/BookingContainersModal.tsx`, `src/services/db.ts` (`createNewReference`, `createNewUcr`, `seq`), `src/utils/calculations.ts`, `src/utils/nafeza.ts`, `src/utils/ucr.ts`.
- **Key Functions:**
  - `saveBooking(approveImmediately)`: validates, numbers `BKG-{BRANCH}-{YYYY}-{SEQ}`, creates the reference and UCR when needed, links the source SI, logs `booking.created` / `booking.edited`, and approves when asked.
  - `executeApproveOnDb(db, bookingId)`: sets `confirmed`, creates an unpaid USD freight invoice at the day's USD rate (`getRateOfForDate`, fallback 48.50) and, for liner, a draft B/L with parties, routing, cargo summary, DG flag and weights.
  - `handleConfirmBooking`: credit check (unpaid invoices only, for both customers and agents) then approve.
  - `handleCancelBooking`: cancels a requested booking, logs `booking.cancelled`.
- **Data Model:** `Booking`, `EmptyRelease`, `ContainerStage`, `VgmSubmission`, `VgmContainerEntry` in `src/types/erp.ts`. The carrier-haulage and depot-contact inputs were removed from the form; existing values stay stored.

## Feature Dependencies
- FEAT-21 (customers, agents, ports, vessels, container types, DG list), FEAT-08 (references), FEAT-07 (UCR), FEAT-26 (SI and VGM), FEAT-04 (draft B/L), FEAT-11 (freight invoice), FEAT-10 (fees), FEAT-02 (Operations dashboard).

## Developer Notes
- **Freight on approval:** `calculateLinerFreight` uses fixed rates (20GP $950, 40GP $1,600, 40HC $1,750, LCL $85 / CBM, minimum 1) and the invoice is created non-taxable in USD. Tariffs in master data (FEAT-21) are not used yet; ocean freight on exports is generally zero-rated for Egyptian VAT, but local charges are not, so a second, taxable local-charges invoice still has to be raised by hand.
- `handleCancelBooking` uses `window.confirm`.
- **Domain gaps:** no space / allocation control per voyage (no overbooking check against vessel TEU or slot allocation), no rollover of a booking to another voyage, no EDI booking messages (IFTMBF / IFTMBC), and no demurrage & detention free-time terms on the booking.

## Cancellation (December 2026, PR 45)

- **Cancel** asks for a reason and lists what it does (`utils/bookingCancel.ts`): it is refused while any B/L of the booking is issued or released; it cancels the booking's draft / approved B/Ls with it; it names the unpaid invoices that stay on the client's account so a credit note can be issued. The audit entry carries the reason and the cancelled B/Ls.
- To charge for cancelling, use **Cancel + fee** (FEAT-10).
