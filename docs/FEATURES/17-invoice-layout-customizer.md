# FEAT-17: Invoice Layout Customizer

## Feature Information
- **Feature Name:** Invoice Layout Customizer
- **Feature ID:** `FEAT-17`
- **Description:** Configuration form allowing finance/admin users to customize remittance bank instructions, payment terms/notes, and visibility of the `"PAID IN FULL"` stamp on printed tax invoices.
- **Business Purpose:** Standardize legal remittance instructions and payment verification stamps across all printed commercial invoices.
- **Target User / Actor:** Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Implemented (exposes 3 settings out of the broader `InvoiceLayoutTpl` schema).

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **Invoice layout** (`currentView === 'invlayout'`).
- **Input Fields:**
  - `Bank Remittance Instructions Printed on Invoice` (`textarea`)
  - `Invoice Notes & Settlement Terms` (`text`)
  - `Include "PAID & RELEASED" Official Maritime Stamp on Settled Invoices` (`checkbox` mapped to `tpl.paid_stamp`)
- **Action:** Click **Save Invoice Layout** -> updates `db.tpl`, logs `invoice.layout_saved`, displays confirmation toast.

## Technical Implementation
- **Source Files:** `src/views/FinanceExtraViews.tsx` (`InvLayoutView`, lines 328–419), `src/components/documents/MaritimeDocuments.tsx` (`InvoiceDoc`).
- **Data Model:** `InvoiceLayoutTpl` (`src/types/erp.ts:386`) — persisted in `db.tpl`.

## Feature Dependencies
- Directly consumed by `InvoiceDoc` (`MaritimeDocuments.tsx:363`) when printing invoices from `InvoicesView`.

## Developer Notes
- **Schema vs UI:** `InvoiceLayoutTpl` defines additional fields (`company`, `title`, `tax_no`, `color`, `address`, `stamp_text`, `stamp_pos`, `stamp_color`, `paper`, `tstyle`, `fsize`, `show_tax`, `show_egp`, `cols.qty`, `cols.unit`, `L`) that `InvoiceDoc` respects, but `InvLayoutView` currently provides inputs only for `bank`, `notes`, and `paid_stamp`. Extending `InvLayoutView` with controls for those properties requires no changes to `InvoiceDoc`.

## Updates (December 2026)
- Invoices, receipt vouchers, debit / credit notes and cheque vouchers print on true A4 (210 × 297 mm, no browser margins) through `A4Sheet`, using this layout's header, colour, bank and notes (`FinanceDocs.tsx`).
- The invoice form chooses the printed title: *Invoice* (tax invoice) or *Statement* (`Invoice.doc_title`).
