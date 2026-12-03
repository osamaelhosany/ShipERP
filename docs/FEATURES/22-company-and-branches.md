# FEAT-22: Company Profile & Operational Branch Management

## Feature Information
- **Feature Name:** Company Profile & Operational Branch Management
- **Feature ID:** `FEAT-22`
- **Description:** Admin-only configuration for the shipping line's legal carrier identity (`CompanyView`) and port branch offices (`BranchesView`).
- **Business Purpose:** Control legal branding printed on Bills of Lading, Invoices, and Manifests, and partition operations/document serial sequences (`BKG-ALY-...`, `BKG-DAM-...`) by branch office.
- **Target User / Actor:** System Admin (`admin`) only (`adminOnly: true` in `Sidebar.tsx`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Sidebar -> **Admin** -> **Company profile** (`currentView === 'company'`).
  - Sidebar -> **Admin** -> **Branches** (`currentView === 'branches'`).
- **Company Profile Fields:** `Legal Company Name *`, `Tagline / Slogan`, `Headquarters Registered Maritime Address *`, `Operations Telephone`, `Corporate Invoicing Email`, `Egyptian Tax Registration Number`.
- **Branch Fields:** `Branch Code *` (max 4 chars, uppercased), `Branch Name *`, `City *`, `Port LOCODE *` (uppercased), `Local Currency` (defaults to `EGP` in state; no UI dropdown in `BranchesView`).

## Technical Implementation
- **Source Files:** `src/views/AdminViews.tsx` (`CompanyView` lines 21–139, `BranchesView` lines 144–268).
- **Key Functions:**
  - `CompanyView:handleSave`: Saves `CompanyBrand` to `db.brand`, logs `company.updated`. Note: omits `logo`, `logo_h`, `show_doc_logo` when constructing `nextBrand`, so existing `brand.logo` would be cleared on save if previously set.
  - `BranchesView:handleAddBranch`: Appends `Branch` (`active: true`) to `db.branches`, logs `branch.added`.

## Feature Dependencies
- `db.brand` feeds `LoginScreen`, `Sidebar`, `BillOfLadingDoc`, `InvoiceDoc`, `BookingConfirmationDoc`, `ManifestDoc`, `StatementDoc`.
- `db.branches` feeds `Header` branch switcher, `seq()` document prefixes, and branch filtering across views.

## Developer Notes
- **Logo Preservation Bug (`AdminViews.tsx:45-52`):** `nextBrand` should spread `...db.brand` so `logo`, `logo_h`, and `show_doc_logo` are not dropped when saving company profile text fields.
- **Branch Currency Input:** `currency` state exists (`useState('EGP')`) without an input/select in `BranchesView`, and there is no toggle to deactivate (`active: false`) a branch.
