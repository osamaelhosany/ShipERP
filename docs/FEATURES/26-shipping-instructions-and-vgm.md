# FEAT-26: Pre-Booking Shipping Instructions (.docx) & Client VGM

## Feature Information
- **Feature Name:** Pre-Booking Shipping Instructions (.docx) & Client VGM
- **Feature ID:** `FEAT-26`
- **Description:** Pre-booking **Shipping Instruction (SI)** and **Shipping Declaration** workspace (`ShippingInstructionView`) with client-side Microsoft Word `.docx` generation and parsing (`docxHelper.ts`), one-click form handoff into `BookingsView` (`prefillSi`), `.docx` upload auto-fill inside `BookingsView`, and post-submission **SOLAS Verified Gross Mass (VGM)** client data collection modal with printable `VgmCertificateDoc`.
- **Business Purpose:** Standardize shipper cargo particulars intake prior to booking creation using editable offline `.docx` forms, eliminate manual re-keying on booking submission/approval, and enforce SOLAS Chapter VI Reg 2 container weight verification after booking submission.
- **Target User / Actor:** Operations (`ops`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Pre-booking forms: Sidebar -> **Operations** -> **Shipping instructions** (`currentView === 'shipping_inst'`).
  - Upload & VGM collection: Sidebar -> **Operations** -> **Bookings** (`currentView === 'bookings'`).
- **Pre-Booking Workflow (`ShippingInstructionView`):**
  - Toggle document mode: **Shipping Instruction (SI)** (`SI-*`) or **Shipping Declaration** (`SD-*`).
  - Fill 4 structured sections:
    1. **Parties & Commercial References:** `Service Type`, `Operating Branch`, `Client / Merchant *`, `Shipper Name`, `Consignee *`, `Notify Party`, `Requestor / Contact Person`, `Service Contract / PO No.`.
    2. **Routing, Vessel & Freight Terms:** `POL`, `POD`, `Vessel`, `Voyage No.`, `Place of Origin`, `Final Destination`, `Freight Terms`, `Payable At`.
    3. **Cargo Particulars, Equipment & Dangerous Goods:** `Cargo Mode` (`FCL`/`LCL`), `Container Type & Qty`, `Cargo Description`, `HS Code & Packages`, `Gross Weight (KG) / Net (KG)`, `Volume (CBM) & Marks`, `IMO / Haz Count & Class`, `UN No. / PG`.
    4. **Cut-Offs & Notes:** `Gate-In Terminal`, `Dry Cut-Off`, `VGM (SOLAS) Cut-Off`, `Declaration / Special Notes`.
  - Actions:
    - **Blank `.docx` Template** or **Export Filled Form as `.docx`** / **Download `.docx`** (downloads a styled Word document containing a 2-column field table via `jszip`).
    - **Save SI / Declaration** (stores `ShippingInstructionDoc` in `db.shipping_instructions`).
    - **Create Booking from Form** / **To Booking** (navigates to `bookings` and auto-fills all booking fields via `prefillSi`).
    - Edit or delete saved drafts in the `Saved Shipping Instructions & Declarations` table.
- **Booking Upload & VGM Workflow (`BookingsView`):**
  - Upload any filled `.docx` file via `Upload SI / Declaration (.docx)`; parses Word XML table rows (`<w:tr>`) and `Key: Value` paragraphs (`<w:p>`), shows a green banner with matched field count, expands extended particulars, and lets the user click **Submit Booking** or **Submit & Approve Booking**.
  - On any non-cancelled booking row, click **VGM Form** to open the **Client VGM (SOLAS Verified Gross Mass) Data Form** modal:
    - Choose `Method *`: **Method 2 (cargo + packing + tare)** shows Cargo KG and Tare KG per container and calculates VGM, or **Method 1 (weigh the packed container)** shows only the VGM KG column for the weighbridge reading.
    - The shipper (responsible party) is read from the booking. Enter `Authorised signatory (name, position) *` and `Date of weighing / declaration *`. The VGM status (Complete / Pending) is worked out from the container rows.
    - The Containers & VGM window is the only place VGM is entered. The SI no longer has VGM method / responsible fields or a tare column; it shows each container's VGM from the booking, read-only. Fields removed from the screen (shipper/customs seal, weighbridge ticket, weighing party, signatory title, VGM remarks, verification status) are kept in saved records and still print when present.
    - Add/remove container rows (`Container No. *`, `Type`, `Seal No.`, `Cargo (KG)`, `Tare (KG)`, `VGM Weight (KG) *`, `Ticket / Cert No.`).
    - Saving updates `booking.vgm`, displays status & total KG in the Bookings ledger, and syncs `container_no`, `seal_no`, `tare_weight`, and `gross_weight` to linked Bills of Lading.
    - Click **VGM Cert** to preview/print `VgmCertificateDoc` in `PrintModal`.

## Technical Implementation
- **Source Files:** `src/views/ShippingInstructionView.tsx`, `src/utils/docxHelper.ts`, `src/views/BookingsView.tsx`, `src/components/documents/AdditionalDocs.tsx` (`VgmCertificateDoc`), `src/types/erp.ts`.
- **Key Functions:**
  - `generateShippingDocxBlob` & `downloadShippingDocx` (`src/utils/docxHelper.ts:98, 189`): Constructs OOXML `[Content_Types].xml`, `_rels/.rels`, and `word/document.xml` in memory with `JSZip` covering 45 mapped fields (`DOCX_FIELD_ROWS`), generating a standard `.docx` `Blob`.
  - `parseShippingDocx(file)` (`src/utils/docxHelper.ts:297`): Loads `.docx` ArrayBuffer via `JSZip.loadAsync`, parses `word/document.xml` via `DOMParser`, matches table cell labels and `Key: Value` paragraphs against `FIELD_ALIASES`, normalizes enums (`doc_type`, `service`, `freight_terms`, `cargo_mode`) and numeric counts (`qty`, `cbm`, `imo_haz`, `reefer`, `soc`).
  - `handleSave` & `handleDownloadDocx` (`ShippingInstructionView.tsx:151, 175`).
  - `handleUploadSiDocx`, `openVgmModal`, `handleSaveVgm` (`BookingsView.tsx:234, 764, 842`).

## Feature Dependencies
- Depends on npm package `jszip` (`^3.10.1`) and browser `DOMParser` / `Blob` APIs.
- Reads/writes `db.shipping_instructions`, `db.bookings`, `db.bls`, `db.audit`.
- Shares `App.tsx` state (`prefillSi`, `handlePrintVgm`).

## Developer Notes
- **Client-Side OOXML Engine:** Because `.docx` generation and parsing run 100% client-side with `jszip` + `DOMParser`, no server LibreOffice or conversion service is required; however, uploaded `.docx` files must store data in standard `<w:t>` elements inside a 2-column table or `Field: Value` paragraphs (`word/document.xml`).
- **Tare Defaults:** `openVgmModal` uses `20GP: 2200 KG`, `40GP: 3700 KG`, and `40HC: 3900 KG` as initial tare weights when creating a new VGM submission.
