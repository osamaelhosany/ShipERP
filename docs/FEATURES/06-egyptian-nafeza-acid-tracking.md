# FEAT-06: Egyptian Nafeza ACID Tracking

## Feature Information
- **Feature Name:** Egyptian Nafeza ACID Tracking
- **Feature ID:** `FEAT-06`
- **Description:** Compliance tracking for Egypt's Nafeza Advanced Cargo Information (ACI) system: 19-digit ACID registration, missing-ACID detection for Egyptian discharge ports (`EG*`), automatic 48h/72h manifest deadline countdowns, 8-stage lifecycle tracking with audit history, and bidirectional B/L enrichment.
- **Business Purpose:** Prevent customs rejection and port penalties on Egyptian import cargo by enforcing ACID registration and timely manifest filing prior to vessel arrival.
- **Target User / Actor:** Operations (`ops`) and System Admin (`admin`) for write actions; all roles read-only.
- **Implementation Status:** Partially Implemented (core CRUD, deadline math, history, and B/L sync work; **Print Details Sheet** button only triggers a toast notification).

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **ACID tracking** (`currentView === 'acid'`), or Dashboard -> **Egyptian Nafeza ACID**.
- **Available Actions:**
  - Open external Nafeza portal (`https://www.nafeza.gov.eg/en`) in a new tab.
  - Register or edit a 19-digit ACID linked to an existing B/L.
  - Expand/Collapse individual ACID cards or **Expand All Details** / **Collapse All**.
  - Advance status sequentially (`Advance to Next Step`), mark **Verified on Nafeza Today**, flag **Correction Needed**, **Edit**, or 2-click armed **Delete**.
  - Click **Print Details Sheet** (currently shows toast only).
- **Input Fields & Validation:**
  - `Linked Bill of Lading *` (`blId`)
  - `ACID (Exactly 19 Digits) *`: Input strips non-digits (`replace(/\D/g, '')`), enforces `pattern="\d{19}"` and `maxLength={19}`; JS validation rejects non-19-digit strings and duplicate ACID numbers.
  - `Egyptian Importer Tax No.`, `Foreign Exporter VAT / Reg No.`, `Exporter Country Code (2 Letters)`, `Foreign Exporter Legal Name`.
  - `Voyage Type`: `other` (72h prior to ETA) or `short` (48h prior to ETA).
  - `ETA at Egyptian Port` (`datetime-local`), `Current ACID Lifecycle Status` (8 statuses), `Manifest Submission Reference`, `Customs & Filing Notes`.
- **Alerts:**
  - Amber banner lists any B/L with `pod` matching `/^EG/` that lacks a matching `AcidRecord`.
  - Each card renders a color-coded deadline badge (`red` overdue, `amber` due <24h, `emerald` due >=24h) until status reaches `manifest_submitted`, `accepted`, or `cleared`.

## Technical Implementation
- **Source Files:** `src/views/AcidView.tsx`, `src/utils/calculations.ts` (`calculateAcidDeadline`), `src/components/documents/MaritimeDocuments.tsx`.
- **Key Functions:**
  - `handleSubmit` (`AcidView.tsx:106`): Validates `/^\d{19}$/`, prevents duplicates, creates/updates `AcidRecord` with `hist` entry, and on creation copies `acid_no`, `importer_tax`, `exporter_vat`, `exporter_cc` onto the linked `BillOfLading`. Logs `acid.created` / `acid.edited`.
  - `calculateAcidDeadline(eta, vtype, status)` (`calculations.ts:135`): Computes `deadlineMs = etaMs - (vtype === 'short' ? 48 : 72) * 3600 * 1000`.
  - `handleNextStatus`, `handleMarkVerifiedToday`, `handleMarkCorrection`, `handleDelete`.
- **Data Model:** `AcidRecord` (`src/types/erp.ts:218`) — `status` enum: `'requested' | 'issued' | 'verified' | 'on_bl' | 'manifest_submitted' | 'accepted' | 'correction' | 'cleared'`.

## Feature Dependencies
- Depends on `db.bls` for linking and `EG*` missing-ACID detection.
- `BillOfLadingDoc` reads `db.acids` to print ACID/Tax/VAT boxes on the B/L.

## Developer Notes
- **Incomplete Action:** `onShowDetailsSheet` in `App.tsx:318` only calls `notify(...)` instead of opening `PrintModal` with a printable ACID Details Sheet component.
- **Edit Sync Gap:** Creating an ACID copies tax/VAT/ACID fields onto `selectedBl`, whereas editing an ACID does **not** re-sync those fields back to `selectedBl`.
