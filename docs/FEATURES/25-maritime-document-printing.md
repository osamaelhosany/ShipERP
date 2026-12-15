# FEAT-25: Maritime & Financial Document Printing & PDF Export

## Feature Information
- **Feature Name:** Maritime & Financial Document Printing & PDF Export
- **Feature ID:** `FEAT-25`
- **Description:** Unified modal document previewer and print isolation engine rendering formal white-paper maritime, compliance, vendor, and financial reports for physical printing or browser Save-to-PDF (alongside `.docx` Word form generation handled separately in `docxHelper.ts`).
- **Business Purpose:** Produce standardized, white-paper-formatted operational, customs, payable, and accounting documents independent of the app's Ocean Light / Harbor Dark UI theme.
- **Target User / Actor:** All users.
- **Implementation Status:** Implemented.

## Font
Since 13 December 2026 every printed document (booking, B/L, manifest, SI / declaration copies, invoice designs, statements, vouchers and the import documents) prints in **Arial**.

## Import documents
Job sheet, arrival notice, deposit receipt, delivery order (three copies), gate pass and EIR per container, D&D statement and deposit refund voucher: see [FEAT-35](./35-import-operations.md#prints-srccomponentsdocumentsimportdocstsx).

## User Experience
- **Accessibility:** Triggered from:
  - **Bookings:** `Advice` (`BookingConfirmationDoc`) and `VGM Cert` (`VgmCertificateDoc`).
  - **Bills of Lading:** `Print Draft`, `Print Proforma`, `Print B/L`, `Copy`, `Reprint Copy` (`BillOfLadingDoc`).
  - **Manifest:** `Sea Cargo Manifest` and `Dangerous Goods` (`ManifestDoc`).
  - **Invoices:** `Print` (`InvoiceDoc`).
  - **Vendor Bills:** `Print` (Vendor Bill / Payable slip in `App.tsx`).
  - **Clients & Agents / Statements:** `Print Statement` (`StatementDoc`).
  - **Vendors Reports:** `Print Vendor Report` (Vendors Payables & Spend Report).
  - **Taxes Reports:** `Print Tax Report` (VAT & Tax Compliance Report).
  - **Financial Reports:** `Print Report` (Income Statement & Balance Sheet Summary).
- **Step-by-Step User Journey:**
  1. Clicking any print action opens `PrintModal` displaying the white-background `.bl` document sheet.
  2. User clicks **Print / Save PDF**, invoking `window.print()`.
  3. `@media print` CSS hides the sidebar/header/modal chrome (`.noprint`) and prints only `.print-dialog`.
  4. User clicks `X` to close preview.

## Technical Implementation
- **Source Files:** `src/components/PrintModal.tsx`, `src/App.tsx`, `src/index.css`, `src/components/documents/`, and report print builders in `EntityViews.tsx` and `FinancialReportsView.tsx`:
  - `MaritimeDocuments.tsx`: `DocHeader`, `BillOfLadingDoc` (2-page layout with Attached List, dynamic watermarks `ORIGINAL` / `DRAFT` / `PROFORMA` / `TELEX RELEASE` / `SEA WAYBILL` / `COPY No. N NON NEGOTIABLE`, DG warning banner, and Nafeza ACID/Tax block), `InvoiceDoc` (VAT breakdown, EGP equivalent, bank details, `PAID IN FULL` & custom stamps).
  - `AdditionalDocs.tsx`: `BookingConfirmationDoc` (parties, routing, vessel/voyage, gate-in & SOLAS VGM cut-off milestone table), `ManifestDoc` (vessel/voyage header totals + B/L list or IMDG DG declaration list), `VgmCertificateDoc` (SOLAS Chapter VI Reg 2 VGM table with Method 1/2, container/seal, cargo, tare, and verified gross mass weights).
  - `StatementDoc.tsx`: Currency-grouped debit/credit statement with 4-bucket aging and agent commission box.
  - Inline `.bl` printable sheets in `App.tsx` (`handlePrintBill`), `EntityViews.tsx` (Vendors Report), and `FinancialReportsView.tsx` (Tax Report & Financial Statements).
- **Print Isolation (`src/index.css:164-231`):**
  - `.bl` forces `#ffffff` background and `#000000` ink even in Harbor Dark mode.
  - `@media print` sets `body > * { visibility: hidden; }` and `.print-dialog, .print-dialog * { visibility: visible; }`.

## Feature Dependencies
- Uses `db.brand`, `db.branches`, `db.ucrs`, `db.acids`, `db.tpl`.
- Note: Editable Word `.docx` pre-booking forms are generated client-side via `src/utils/docxHelper.ts` (`FEAT-26`) rather than `PrintModal`.

## Developer Notes
- **Known Print Issues:**
  1. In `App.tsx`, `PrintModal` is rendered outside `<main>` inside `#root`. `.print-dialog` uses `position: absolute; top: 0; left: 0`, which can clip multi-page printouts on some browsers if parent containers enforce `overflow-hidden` / `max-h-[92vh]`.
  2. `InvoiceDoc` does not apply `tpl.paper`, `tpl.tstyle`, `tpl.fsize`, or `tpl.footer` even though `.bl.inv .ts-striped` / `.ts-plain` CSS rules exist in `src/index.css`.

## Updates (December 2026)
- **Selectable layouts:** booking confirmation, B/L and manifest print in layout A, B or C chosen in Admin › Appearance (`BookingLayoutDoc`, `BlLayoutDoc`, `ManifestLayoutDoc`). They print every container, seal and VGM from the booking's container list or the B/L's container lines, and are English only.
- **A4 finance documents:** invoices (titled *Invoice* or *Statement*), receipt vouchers, debit / credit notes and cheque vouchers (amount in words) print on true A4 through `A4Sheet` (`src/components/documents/FinanceDocs.tsx`).
- **More printable reports:** treasury day book and account ledger (FEAT-31), bank statement (FEAT-32), client / agent and vendor statements (FEAT-29, FEAT-27), manifest reports (FEAT-05), reference profitability (FEAT-15).
- **Downloads (`src/utils/saveFile.ts`):** blank and filled SI / Declaration PDFs, `.docx` files and CSV exports go through one `saveFile()` helper. Inside a sandboxed viewer that blocks direct downloads (such as the published preview) it uses the host's `downloads` capability, which asks the user to confirm the save; elsewhere it is a normal browser download. `saveCsv` adds a UTF-8 BOM so Excel opens Arabic text correctly. PDF errors are shown instead of failing silently.

## Updates (8 December 2026)

- The booking, B/L and manifest prints and the SI / declaration PDFs (`siPdf.ts`, logo as PNG or JPEG) carry the company letterhead set in Admin › Appearance › Document headers (FEAT-24). A document with no saved header prints as before.
