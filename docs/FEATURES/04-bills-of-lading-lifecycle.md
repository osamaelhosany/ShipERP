# FEAT-04: Bills of Lading & Cargo Release Lifecycle

## Feature Information
- **Feature Name:** Bills of Lading & Cargo Release Lifecycle
- **Feature ID:** `FEAT-04`
- **Description:** Creation, editing, and strict 3-step maritime chain-of-custody workflow (`draft` -> `approved` -> `issued` -> `released`) for Bills of Lading and Sea Waybills, including payment-gated cargo release, non-negotiable copy issuance, and 2-page printable maritime B/L rendering.
- **Business Purpose:** Control title and custody transfer of ocean cargo, ensure client sign-off on draft particulars before official issuance, and prevent cargo release when freight remains unpaid.
- **Target User / Actor:** Operations (`ops`) and System Admin (`admin`) for write & workflow actions; all roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Bills of lading** (`currentView === 'bls'`).
- **3-Step Lifecycle Journey:**
  1. **Step 1 — Draft / Proforma (`status: 'draft'`):** B/L is auto-created upon liner booking confirmation or manually via the form. User selects `Draft BL` or `Proforma BL`, enters `Client confirmed by`, and clicks **Client confirmed** -> transitions to `approved`.
  2. **Step 2 — Issuance (`status: 'approved'`):** User selects issuance type (`Original (3/3)`, `Telex Release`, or `Sea Waybill`) and clicks **Issue B/L** -> transitions to `issued` (making the B/L eligible for `ManifestView`).
  3. **Step 3 — Cargo Release (`status: 'issued'`):**
     - If linked booking invoice is `paid` (or no linked invoice exists), button shows **Surrender and Release** / **Execute Telex Release** / **Release Cargo** -> transitions to `released`.
     - If linked booking invoice is `unpaid`, UI displays **Hold: Freight Unpaid** and `handleReleaseCargo` alerts and blocks transition.
- **Additional Actions:**
  - **Print Draft / Proforma / B/L:** Opens `BillOfLadingDoc` in `PrintModal`.
  - **Copy (N):** Issues an incremented non-negotiable copy (`copies[]`), logs audit, and opens watermarked copy print preview.
  - **Reprint Copy:** Reprints the latest copy number without incrementing.
  - **Amend fee:** Navigates to `FeesView`.
  - **Edit / 2-Step Armed Delete:** Clicking trash arms deletion for 3 seconds (`Confirm?`); second click deletes B/L.
- **Input Fields & Validation:**
  - Required: `Shipper *`, `Consignee *`, `Voyage No. *`, `Cargo Description *`, `Gross Weight (KG) *`, `Net Weight (KG) *`, `Volume (CBM) *`.
  - Optional: `Branch`, `Notify Party`, `POL`, `POD`, `Vessel`, `Container No.` (auto-uppercased), `Seal No.`, `Egyptian ACID No.` (`maxLength={19}`).
  - Validation: `parseFloat(netWeight) > parseFloat(grossWeight)` triggers an `alert` and aborts submission.

## Technical Implementation
- **Source Files:** `src/views/BlsView.tsx`, `src/components/documents/MaritimeDocuments.tsx` (`BillOfLadingDoc`), `src/services/db.ts`.
- **Key Functions:**
  - `handleFormSubmit` (`BlsView.tsx:141`): Creates (`seq(newDb, 'BL', bCode)`) or updates `BillOfLading`, validating net vs gross weight. Logs `bl.created` / `bl.edited`.
  - `handleClientConfirm` (`BlsView.tsx:247`): Sets `status = 'approved'`, `doc_kind`, `confirmed_by`, `confirmed_on`. Logs `bl.client_confirmed`.
  - `handleIssueBl` (`BlsView.tsx:266`): Sets `status = 'issued'`, `bl_type`. Logs `bl.issued`.
  - `handleReleaseCargo` (`BlsView.tsx:278`): Checks `db.invoices.find(i => i.booking_id === bl.booking_id)`; blocks if `inv.status !== 'paid'`. Otherwise sets `status = 'released'`. Logs `bl.released`.
  - `handleIssueCopy` (`BlsView.tsx:295`): Appends `{ no, at, by }` to `target.copies` and triggers `onPrintBl(target, 'copy', copyNo)`.
  - `handleDeleteBl` (`BlsView.tsx:313`): 3-second double-click confirmation before filtering `db.bls`.

## Feature Dependencies
- Linked to `Booking` via `booking_id` and `Invoice` via `booking_id` (payment hold check).
- Linked to `AcidRecord` (`acids` passed to `BillOfLadingDoc` to enrich ACID, importer tax, exporter VAT/CC).
- Linked to `UcrItem` (`ucr_id` resolved in `App.handlePrintBl`).

## Developer Notes
- **Manual B/L Form Fields vs Model:** `BillOfLading` in `src/types/erp.ts` defines 50+ fields (`tare_weight`, `packages`, `hs_code`, `dg`, `psn`, `imo_class`, `un_no`, `packing_group`, etc.) that are editable when editing an existing record or created from bookings, though the manual form UI only exposes a subset of inputs (DG fields and tare/packages/HS are not exposed as inputs on `BlsView` form, only preserved in state on edit).
- **Freight Payment Check Scope:** `db.invoices.find((i) => i.booking_id === bl.booking_id)` checks only the *first* matching invoice by `booking_id`, and returns `isPaid = true` if no invoice is linked (e.g., manually created B/Ls).
