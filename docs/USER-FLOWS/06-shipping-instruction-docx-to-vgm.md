# WF-06: Shipping Instruction (PDF / .docx) to Booking and SOLAS VGM

## 1. Business Purpose
Collect the shipper's documentation data before the SI cut-off in a form the customer can fill offline, read it back without re-keying, validate it, push it into the booking and the draft B/L, and record the SOLAS verified gross mass for every container before the VGM cut-off.

## 2. Starting Point
An `ops` or `admin` user. The booking must exist (Operations → Bookings).

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    actor Ops as Operations (ops/admin)
    actor Client as Shipper
    participant SI as Shipping instructions
    participant PDF as utils/siPdf.ts (pdf-lib)
    participant DOCX as utils/docxHelper.ts (jszip)
    participant CTR as Containers & VGM window
    participant BKG as Booking
    participant BL as Draft B/L

    Ops->>SI: New SI or Declaration, pick the booking
    SI-->>Ops: Vessel, routing, equipment, cut-offs (read-only); containers, seals, VGM pre-filled
    alt Customer fills offline
        Ops->>PDF: Download blank / pre-filled fillable PDF (saveFile)
        PDF-->>Client: AcroForm PDF (asks for the booking no.)
        Client-->>Ops: Returns the filled PDF
        Ops->>SI: Upload PDF -> parseSiPdf, booking linked automatically
    else Word
        Ops->>DOCX: Download .docx / Upload .docx -> parseShippingDocx
    else Typed by operations
        Ops->>SI: Fill sections directly
    end
    SI->>SI: validateSi: mandatory + conditional fields, HS code, ISO 6346, weights, dates
    alt Incomplete
        SI-->>Ops: Save as draft, list of missing fields
    else Complete
        SI->>BKG: Update booking
        SI->>BL: Update draft B/L (parties, cargo, containers, seals)
    end

    Ops->>CTR: Containers & VGM on the booking
    Ops->>CTR: Method 1 (weighed) or Method 2 (cargo + tare), signatory, date of weighing
    CTR->>BKG: booking.vgm (status Complete / Pending)
    CTR->>BL: Container nos, seals, VGM on the B/L lines
    Ops->>BKG: Print SOLAS VGM certificate
```

## 4. Detailed Steps & System Responses
1. **Booking link:** mandatory; one active SI per booking (an existing SI for the same booking is flagged).
2. **Sections:** booking reference, shipper / exporter, consignee, notify, B/L instructions, cargo, containers / seals / weights, Egyptian customs and commercial documents (export declaration, commercial invoice, certificate of origin, ACID, UCR), reefer & DG, shipper declaration.
3. **Files:** every download goes through `saveFile`, which uses the host's download capability inside a sandboxed preview and a normal download elsewhere; PDF errors are shown on screen.
4. **VGM:** entered only in the Containers & VGM window. The SI shows the booking's VGM read-only. A passed VGM cut-off is flagged.

## 5. Error & Recovery Scenarios
- **Unsupported upload:** anything other than `.pdf` or `.docx` is refused with a message.
- **PDF without recognisable fields:** the error is shown; the form is not cleared.
- **Invalid container number:** ISO 6346 check digit error; correct it before the SI can be complete.
