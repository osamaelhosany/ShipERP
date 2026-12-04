# FEAT-05: Customs Sea Cargo & Dangerous Goods Manifest

## Feature Information
- **Feature Name:** Customs Sea Cargo & Dangerous Goods Manifest
- **Feature ID:** `FEAT-05`
- **Description:** Automatic aggregation of all `issued` and `released` Bills of Lading grouped by Vessel and Voyage Number, with editable voyage particulars, printable Sea Cargo Manifest and IMDG Dangerous Goods Manifests, and JSON manifest export to clipboard.
- **Business Purpose:** Provide port authorities and customs desks with consolidated voyage cargo declarations and segregated IMDG dangerous goods lists.
- **Target User / Actor:** Operations (`ops`), System Admin (`admin`), and read-only viewers.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Manifest** (`currentView === 'manifest'`).
- **Step-by-Step User Journey:**
  1. System automatically groups all `issued` and `released` B/Ls by `{vessel} / {voyage_no}`.
  2. For each voyage card, operator enters or updates ship particulars: `Departure Date`, `Arrival Date`, `Arrival Time`, `Master Name`, `Nationality`, `Net Tonnage`, `Gross Tonnage`.
  3. Changes auto-save immediately to `db.voy[voyageKey]` on input change.
  4. Operator reviews the embedded live `ManifestDoc` preview or clicks:
     - **Sea Cargo Manifest** -> opens full print preview modal.
     - **Dangerous Goods (N)** -> opens IMDG-filtered Dangerous Goods Manifest preview.
     - **Copy Manifest JSON** -> copies structured JSON payload to clipboard and displays `"JSON Copied!"` for 2.5 seconds.
     - **Amend fee** -> navigates to `FeesView`.
- **Empty State:** Displays guidance explaining that B/Ls appear once they reach `Issued` or `Released` stage.

## Technical Implementation
- **Source Files:** `src/views/ManifestView.tsx`, `src/components/documents/AdditionalDocs.tsx` (`ManifestDoc`), `src/App.tsx`.
- **Grouping & Filtering (`ManifestView.tsx:26-35`):**
  - Filters `db.bls` for `status === 'issued' || status === 'released'` (note: ignores `selectedBranch` prop).
  - Groups into `groups[k]` where `k = "${b.vessel} / ${b.voyage_no}"`.
- **JSON Export Structure (`handleCopyJson`, lines 47-73):**
  - Builds `{ schema_version: 1, voyage, generated_at, lines: [...] }` containing `bl_no`, `bl_type`, `shipper`, `consignee`, `pol` (5-char LOCODE), `pod` (5-char LOCODE), `cargo`, `container_no`, `seal_no`, `gross_weight_kg`, `net_weight_kg`, `cbm`, `acid_no`, `dg` (boolean), and calls `navigator.clipboard.writeText(...)`.
- **Data Model:** Persists voyage metadata in `db.voy[voyageKey]` (`Record<string, any>`).

## Feature Dependencies
- Reads `db.bls` (`issued` or `released`), `db.voy`, `db.brand`.
- Renders `ManifestDoc` (`src/components/documents/AdditionalDocs.tsx`).
- Uses `onPrintManifest` in `src/App.tsx` (note: `App.handlePrintManifest` does not pass `db.voy[voyageKey]` to `ManifestDoc`, whereas the inline preview in `ManifestView` does).

## Developer Notes
- **Known Discrepancy:** In `App.tsx:172`, `<ManifestDoc>` is rendered without `voyData={db.voy?.[voyageKey]}`, so the Print Modal preview falls back to defaults (`Capt. Ahmed Galal`, `Egypt (EG)`, `14,200 NT`, `28,500 GT`) even if edited in `ManifestView`. Adding `voyData={db.voy?.[voyageKey]}` in `App.tsx` fixes this.
- **Branch Scoping:** `ManifestView` accepts `selectedBranch` in props but does not filter `activeBls` by branch.

## Shipment selection, finalising and Manifest reports

- **Shipments on this manifest:** each voyage card lists every issued or released B/L for that vessel and voyage with a checkbox. All are included by default; untick B/Ls that are short-shipped or rolled to another voyage. The selection is stored in `db.voy[voyageKey].bl_ids`, and the printed Sea Cargo and DG manifests use only the selected B/Ls.
- **Mark as done:** (admin and ops) freezes the B/L list and ship particulars, sets `status: 'final'` with `finalised_at` / `finalised_by`, and writes a `manifest.finalised` audit entry. A final manifest keeps its B/Ls even if one is later amended. An admin can **Reopen** it (audited as `manifest.reopened`).
- The **JSON copy** button was removed.
- **Manifest reports** (Operations → Manifest reports) analyses final manifests (optionally drafts) by period, vessel and branch: B/Ls, containers, TEU (20' = 1, 40' = 2, 45' = 2.25), gross and net weight, CBM, prepaid / collect, DG and reefer counts, with breakdowns by container type, POL → POD lane and customer. It prints and exports CSV.
