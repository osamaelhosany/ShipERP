# WF-06: Pre-Booking Shipping Instruction (.docx) to Booking & Client VGM

## 1. Business Purpose
Allow shippers and operations teams to draft, export, edit offline in Microsoft Word (`.docx`), and re-import Shipping Instructions / Shipping Declarations directly into ShipERP Bookings without manual re-entry, complete booking submission or immediate approval, and then collect and certify SOLAS Verified Gross Mass (VGM) container weights from the client.

## 2. Starting Point
Authenticated `ops` or `admin` user opens **Operations -> Shipping instructions** (`ShippingInstructionView.tsx`) or **Operations -> Bookings** (`BookingsView.tsx`).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Client as Client / Shipper
    actor Ops as Operations (ops/admin)
    participant SI as ShippingInstructionView
    participant DOCX as utils/docxHelper.ts
    participant BKG as BookingsView
    participant BL as BlsView / db.bls
    participant PRN as PrintModal (VgmCertificateDoc)

    alt Offline .docx Round-Trip
        Ops->>SI: Fill SI / Declaration or click 'Blank .docx Template'
        SI->>DOCX: downloadShippingDocx(data, brand.name)
        DOCX-->>Client: Browser downloads .docx Word file
        Client-->>Ops: Returns completed .docx form
        Ops->>BKG: Click 'Upload SI / Declaration (.docx)'
        BKG->>DOCX: parseShippingDocx(file)
        DOCX-->>BKG: Returns matched fields & sets siBanner + extended particulars
    else Direct Form Transfer
        Ops->>SI: Fill form & click 'Create Booking from Form' (or 'To Booking')
        SI-->>BKG: Passes prefillSi via App.tsx state
    end

    Ops->>BKG: Review fields & click 'Submit Booking' or 'Submit & Approve Booking'
    BKG->>BL: Create Booking (and Invoice + Draft B/L if approved); mark SI 'used'

    Note over Ops,Client: After booking submission, client provides verified container weights
    Client-->>Ops: Submits container numbers, seals & Method 1/2 weights
    Ops->>BKG: Click 'VGM Form' on booking row
    BKG-->>Ops: Opens Client VGM Data Form modal (Method 1/2, rows, signatory)
    Ops->>BKG: Click 'Save VGM Submission'
    BKG->>BL: Save Booking.vgm + sync container_no, seal_no, tare/gross weight to Draft B/L
    Ops->>BKG: Click 'VGM Cert'
    BKG->>PRN: Render VgmCertificateDoc for print / Save PDF
```

## 4. Detailed Steps & System Responses
1. **Prepare or Export Pre-Booking Form (`ShippingInstructionView`):**
   - Choose `Shipping Instruction (SI)` (`SI-*`) or `Shipping Declaration` (`SD-*`), enter parties, routing, vessel/voyage, equipment, HS code, gross/net weights, and DG declaration details.
   - Click **Blank .docx Template** or **Export Filled Form as .docx** to generate an editable Word file (`generateShippingDocxBlob` via `jszip`), or **Save SI / Declaration** to persist the draft in `db.shipping_instructions`.
2. **Transfer or Upload into Bookings (`BookingsView`):**
   - **Direct path:** Click **Create Booking from Form** (or **To Booking** from the saved table), routing to `BookingsView` with `prefillSi`.
   - **`.docx` upload path:** In `BookingsView`, click **Upload SI / Declaration (`.docx`)** (`parseShippingDocx`) to extract fields from Word table rows (`<w:tr>`) or `Key: Value` paragraphs (`<w:p>`), match ports/vessels/IMDG classes, expand the extended particulars drawer, and store `si_doc` attachment metadata.
3. **Submit or Approve Booking (`BookingsView:saveBooking`):**
   - Click **Submit Booking** to create a `requested` booking, or **Submit & Approve Booking** to confirm immediately, issue the freight `Invoice`, and instantiate a `draft` `BillOfLading`. Linked saved SI records transition to `status = 'used'`.
4. **Collect Client VGM Data & Certify (`BookingsView:openVgmModal` / `handleSaveVgm`):**
   - Click **VGM Form** on any non-cancelled booking row.
   - Select SOLAS `Method 2` (auto-calculates `Cargo + Tare = VGM` per container) or `Method 1` (enter the weighed VGM directly), verify `Container No.`, carrier `Seal No.`, authorised signatory and date of weighing. VGM status (Complete / Pending) is derived from the rows.
   - Saving updates `booking.vgm`, displays the VGM status badge and total KG in the ledger, logs `booking.vgm_submitted`, and populates `container_no`, `seal_no`, `tare_weight`, and `gross_weight` onto linked B/Ls.
   - Click **VGM Cert** to print or Save PDF of `VgmCertificateDoc`.

## 5. Error & Recovery Scenarios
- **Unrecognized `.docx` Template:** If `parseShippingDocx` finds zero recognized labels or misses `word/document.xml`, `BookingsView` displays an inline error alert (`siError`) without clearing existing form inputs.
- **Invalid VGM Row:** Submitting the VGM modal with a blank `container_no` or `vgm_weight_kg <= 0` triggers a validation alert and keeps the modal open.
