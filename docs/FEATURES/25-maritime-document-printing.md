# FEAT-25: Maritime Document Printing & PDF Export

## Feature Information
- **Feature Name:** Maritime Document Printing & PDF Export
- **Feature ID:** `FEAT-25`
- **Description:** Unified modal document previewer and print isolation engine capable of rendering 5 standardized maritime and financial documents for physical printing or browser Save-to-PDF.
- **Business Purpose:** Produce formal, white-paper-formatted operational and commercial documents independent of the app's light/dark UI theme.
- **Target User / Actor:** All users.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Triggered from Bookings (`Advice`), Bills of Lading (`Print Draft`/`Proforma`/`B/L`, `Copy`, `Reprint Copy`), Manifest (`Sea Cargo Manifest`, `Dangerous Goods`), Invoices (`Print`), and Statements (`Print / Export Statement`).
- **Step-by-Step User Journey:**
  1. Clicking any print action opens `PrintModal` displaying the white-background `.bl` document sheet.
  2. User clicks **Print / Save PDF**, invoking `window.print()`.
  3. `@media print` CSS hides the sidebar/header/modal chrome (`.noprint`) and prints only `.print-dialog`.
  4. User clicks `X` to close preview.

## Technical Implementation
- **Source Files:** `src/components/PrintModal.tsx`, `src/App.tsx`, `src/index.css`, and `src/components/documents/`:
  - `MaritimeDocuments.tsx`: `DocHeader`, `BillOfLadingDoc` (2-page layout with Attached List, dynamic watermarks `ORIGINAL` / `DRAFT` / `PROFORMA` / `TELEX RELEASE` / `SEA WAYBILL` / `COPY No. N NON NEGOTIABLE`, DG warning banner, and Nafeza ACID/Tax block), `InvoiceDoc` (VAT breakdown, EGP equivalent, bank details, `PAID IN FULL` & custom stamps).
  - `AdditionalDocs.tsx`: `BookingConfirmationDoc` (parties, routing, vessel/voyage, gate-in & SOLAS VGM cut-off milestone table), `ManifestDoc` (vessel/voyage header totals + B/L list or IMDG DG declaration list).
  - `StatementDoc.tsx`: Currency-grouped debit/credit statement with 4-bucket aging and agent commission box.
- **Print Isolation (`src/index.css:164-231`):**
  - `.bl` forces `#ffffff` background and `#000000` ink even in Harbor Dark mode.
  - `@media print` sets `body > * { visibility: hidden; }` and `.print-dialog, .print-dialog * { visibility: visible; }`.

## Feature Dependencies
- Uses `db.brand`, `db.branches`, `db.ucrs`, `db.acids`, `db.tpl`.

## Developer Notes
- **Known Print Issues:**
  1. In `App.tsx`, `PrintModal` is rendered *outside* `<main>` as a direct child of the root `<div>`, and `.print-dialog` is nested inside `PrintModal`. Because `body > *` hides `#root` (which is inside `body`, not a direct match? Actually `#root` is `body > div`), `.print-dialog` inside `#root` is made `visibility: visible`, which works in CSS, though `position: absolute; top: 0; left: 0` on `.print-dialog` can cause multi-page clipping inside `max-h-[92vh] overflow-hidden` containers on some browsers during print.
  2. `InvoiceDoc` does not apply `tpl.paper`, `tpl.tstyle`, `tpl.fsize`, or `tpl.footer` even though `.bl.inv .ts-striped` / `.ts-plain` CSS rules exist in `src/index.css`.
