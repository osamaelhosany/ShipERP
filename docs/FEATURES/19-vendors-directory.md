# FEAT-19: Maritime Vendors Directory

## Feature Information
- **Feature Name:** Maritime Vendors Directory
- **Feature ID:** `FEAT-19`
- **Description:** Registry of port, terminal, haulage, storage, container leasing, bunker, and customs vendors displaying vendor category, tax ID, and aggregated incurred direct costs.
- **Business Purpose:** Maintain approved maritime suppliers and summarize total direct spend per vendor.
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Implemented (add & list only; no edit/delete).

## User Experience
- **Accessibility:** Sidebar -> **Admin** -> **Vendors** (`currentView === 'vendors'`).
- **Input Fields:** `Vendor Name` (`required`), `Service Category` (7 options), `Tax ID`.
- **Table Columns:** `Vendor Name`, `Category`, `Tax ID`, `Incurred Direct Costs`.

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`VendorsView`, lines 158–274), `src/services/db.ts`.
- **Key Functions:**
  - `handleAddVendor` (`EntityViews.tsx:170`): Prepends `MasterGenericItem` to `db.m.vendors`, logs `vendors.added`, saves DB.
  - Spend aggregation (`EntityViews.tsx:257`): Matches `db.costs` via `c.vendor.toLowerCase().includes(v.name.toLowerCase())` and sums `toMinor(c.amount)` directly (displaying `$`).

## Feature Dependencies
- Stored in `db.m.vendors`.
- Aggregates against `db.costs`.

## Developer Notes
- **Category List Mismatch:** `db.ts` exports `VENDOR_TYPES` (12 categories including `Shipping line (liner)`, `Agent`, `Insurance`, `Other`), whereas `VendorsView` hardcodes 7 `<option>` entries.
- **Currency Aggregation Caveat:** Line 258 sums `c.amount` without converting currencies via `convertToEgp`, labeling the result `$`.
