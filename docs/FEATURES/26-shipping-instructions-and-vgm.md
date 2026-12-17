# FEAT-26: Shipping Instructions / Declarations (PDF & .docx) and SOLAS VGM

## Feature Information
- **Feature Name:** Shipping Instructions & Declarations, Containers & VGM
- **Feature ID:** `FEAT-26`
- **Description:** Export **Shipping Instruction (SI)** and **Shipping Declaration** linked to a mandatory booking, with a full export data set (parties, B/L instructions, cargo, containers and seals, Egyptian customs documents, reefer and IMDG data), a fillable PDF form for customers that is read back field by field, `.docx` export / import, mandatory-field validation, and SOLAS VGM entered once in the booking's **Containers & VGM** window.
- **Business Purpose:** Collect the shipper's documentation data before the SI cut-off in a format customers can fill offline, validate it (HS code, ISO 6346, weights, dates) and push it into the booking and the draft B/L without re-keying; enforce SOLAS Chapter VI Regulation 2 (VGM) before loading.
- **Target User / Actor:** `ops` and `admin` write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - SI / Declaration: Sidebar → **Operations** → **Shipping instructions** (`currentView === 'shipping_inst'`).
  - VGM: Sidebar → **Operations** → **Bookings** → container icon on the booking row (**Containers & VGM**).
- **SI workflow (`ShippingInstructionView`):**
  - Choose **Shipping Instruction** (`SI-*`) or **Shipping Declaration** (`SD-*`) and the **booking** (mandatory). Vessel, routing, equipment, freight and cut-offs are shown read-only from the booking; containers, seals, commodity, reefer temperature and VGM are pre-filled from the booking's Containers & VGM list.
  - Sections (`SI_SECTIONS` in `src/utils/siFields.ts`): Booking reference; Shipper / Exporter (address, tax registration no., exporters register no.); Consignee (or `TO ORDER`); Notify party; Bill of lading instructions (originals, freight terms, Incoterms); Cargo particulars (description, HS code, packages, weights, CBM, marks); Containers, seals & weights (VGM shown read-only from the booking); Egyptian customs & commercial documents (export declaration, commercial invoice, certificate of origin, ACID, UCR); Reefer & dangerous goods; Shipper declaration.
  - **Validation:** mandatory and conditional fields (e.g. IMDG data when DG, reefer temperature when reefer) are checked before a record can be saved as complete; drafts can be saved incomplete. HS code format, ISO 6346 container check digit, weights and dates are validated (`validateSi`).
  - **Blank / filled PDF:** download a fillable AcroForm PDF for the customer (it asks for the booking number); **Upload** a filled PDF (or a `.docx` SI) to read it back field by field and link the booking automatically.
  - **Word:** download the SI as `.docx`.
  - Saving a **complete** SI updates the booking and its draft B/L (parties, cargo, containers, seals).
  - Saved list with Download as PDF, Download as Word, Edit / complete, Cancel and Delete.
  - Files are saved through `saveFile` (FEAT-25), which also works inside a sandboxed preview.
- **Containers & VGM window (`BookingContainersModal`):**
  - Empty release order: empty depot, release order no., valid until.
  - Container rows: container no. (ISO 6346 check), type, carrier seal, stage (`Empty released` → `Empty picked up` → `Full gated-in` → `Loaded on board`, with a *Set all to* shortcut), and VGM.
  - Choose `Method *`: **Method 2 (cargo + packing + tare)** shows Cargo KG and Tare KG per container and calculates VGM, or **Method 1 (weigh the packed container)** shows only the VGM KG column for the weighbridge reading.
    - The shipper (responsible party) is read from the booking. Enter `Authorised signatory (name, position) *` and `Date of weighing / declaration *`. The VGM status (Complete / Pending) is worked out from the container rows.
    - The Containers & VGM window is the only place VGM is entered. The SI no longer has VGM method / responsible fields or a tare column; it shows each container's VGM from the booking, read-only. Fields removed from the screen (shipper/customs seal, weighbridge ticket, weighing party, signatory title, VGM remarks, verification status) are kept in saved records and still print when present.
    - Saving updates `booking.vgm`, displays status & total KG in the Bookings ledger, and syncs `container_no`, `seal_no`, `tare_weight`, and `gross_weight` to linked Bills of Lading.
    - Click **VGM Cert** to preview/print `VgmCertificateDoc` in `PrintModal`.

## Technical Implementation
- **Source Files:** `src/views/ShippingInstructionView.tsx`, `src/utils/siFields.ts` (field catalogue, `validateSi`, `checkContainerNo`), `src/utils/siPdf.ts` (`generateSiPdf`, `downloadSiPdf`, `parseSiPdf` with `pdf-lib`), `src/utils/docxHelper.ts`, `src/components/BookingContainersModal.tsx`, `src/views/BookingsView.tsx`, `src/components/documents/AdditionalDocs.tsx` (`VgmCertificateDoc`), `src/utils/saveFile.ts`.
- **Key Functions:**
  - `generateShippingDocxBlob` & `downloadShippingDocx` (`src/utils/docxHelper.ts:98, 189`): Constructs OOXML `[Content_Types].xml`, `_rels/.rels`, and `word/document.xml` in memory with `JSZip` covering 45 mapped fields (`DOCX_FIELD_ROWS`), generating a standard `.docx` `Blob`.
  - `parseShippingDocx(file)` (`src/utils/docxHelper.ts:297`): Loads `.docx` ArrayBuffer via `JSZip.loadAsync`, parses `word/document.xml` via `DOMParser`, matches table cell labels and `Key: Value` paragraphs against `FIELD_ALIASES`, normalizes enums (`doc_type`, `service`, `freight_terms`, `cargo_mode`) and numeric counts (`qty`, `cbm`, `imo_haz`, `reefer`, `soc`).
  - `handleUpload` (`ShippingInstructionView.tsx`): PDF via `parseSiPdf`, `.docx` via `parseShippingDocx`; any other file is refused.
  - `bookingToSi`, `bookingContainers`, `bookingSummaryRows` (exported from `ShippingInstructionView.tsx`): booking data shown on and copied into the SI.
  - `containerProgress`, `STAGES` (`BookingContainersModal.tsx`): container stage counts shown on the bookings list and dashboard.
  - Tests: `src/utils/siForm.test.ts` (PDF round trip and validation).

## Feature Dependencies
- Depends on npm packages `jszip` and `pdf-lib`, and browser `DOMParser` / `Blob` APIs.
- Reads/writes `db.shipping_instructions`, `db.bookings`, `db.bls`, `db.audit`.
- Shares `App.tsx` state (`prefillSi`, `handlePrintVgm`).

## Developer Notes
- **Client-Side OOXML Engine:** Because `.docx` generation and parsing run 100% client-side with `jszip` + `DOMParser`, no server LibreOffice or conversion service is required; however, uploaded `.docx` files must store data in standard `<w:t>` elements inside a 2-column table or `Field: Value` paragraphs (`word/document.xml`).
- **Tare Defaults:** the Containers & VGM window uses `20GP: 2200 KG`, `40GP: 3700 KG`, and `40HC: 3900 KG` as initial tare weights when creating a new VGM submission.
- **Domain gaps:** no electronic VGM submission to the terminal or carrier (EDI VERMAS), no SI submission by EDI (IFTMIN) or portal, and no automatic check that the SI arrived before the SI cut-off beyond the dashboard alert.

## Container search (December 2026, PR 45)

The container no. field on an SI searches the container register (All categories › Containers) and fills the container type when it is empty.
