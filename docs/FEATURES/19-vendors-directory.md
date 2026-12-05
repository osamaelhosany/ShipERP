# FEAT-19: Maritime Vendors Management & Reports

## Feature Information
- **Feature Name:** Maritime Vendors Management & Reports
- **Feature ID:** `FEAT-19`
- **Description:** Three-tab supplier management module under Accounting covering a searchable **Vendors List** (with live EGP spend & unpaid payables), **Create / Edit Vendor** profile management using all 12 maritime supplier categories, and **Vendors Reports** consolidating Vendor Bills (`db.bills`) and Direct Operational Costs (`db.costs`) in EGP with printable PDF/paper output.
- **Business Purpose:** Maintain approved maritime vendors with tax, credit terms, and bank/IBAN remittance details, and monitor total supplier spend and outstanding Accounts Payable balances.
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> *Vendors* -> **Vendors** (`currentView === 'vendors'`).
- **Tabs & Actions:**
  1. **Vendors List (`list`):**
     - Searchable by vendor name, category, or Tax ID.
     - Displays `Vendor Name` + bank/IBAN snippet, `Category` pill, `Tax ID`, `Contact` (person + email/phone), `Terms` (`credit` + days or `cash`), `Bills & Costs (EGP)`, and `Payable Balance (EGP)`.
     - Row actions: `Edit` and 2-click armed `Delete` (`canWrite`).
  2. **Create / Edit Vendor (`create`):**
     - Fields: `Vendor / Supplier Legal Name *`, `Service Category` (all 12 `VENDOR_TYPES`), `Tax ID / VAT No.`, `Contact Person`, `Phone`, `Billing Email`, `Default Currency` (from `db.rates`), `Payment Terms` (`credit` | `cash`), `Payment Days`, and `Bank / IBAN Remittance Details`.
  3. **Vendors Reports (`reports`):**
     - `From Date` / `To Date` filters over bill dates and direct cost dates.
     - 4 KPI cards: `Registered Vendors`, `Total Billed & Costs` (EGP), `Settled / Paid` (EGP), `Accounts Payable Due` (EGP).
     - Detailed `Vendor Payables & Spend Breakdown (EGP)` table + `Print Vendor Report` button opening `PrintModal`.

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`VendorsView`, lines 964–1578), `src/services/db.ts` (`VENDOR_TYPES`), `src/utils/calculations.ts` (`convertToEgp`, `fromMinor`).
- **Key Functions:**
  - `handleSaveVendor` (`EntityViews.tsx:1027`): Creates or updates `MasterGenericItem` in `db.m.vendors`, logs `vendors.added` or `vendors.updated`, saves DB.
  - `handleDeleteVendor` (`EntityViews.tsx:1065`): 3-second armed delete, logs `vendors.deleted`.
  - `vendorMetrics` (`EntityViews.tsx:1089`): Matches both `db.bills` (by `vendor_id` or case-insensitive vendor name) and `db.costs` (by vendor name), converting all amounts to EGP via `convertToEgp`.

## Feature Dependencies
- Uses `VENDOR_TYPES` from `src/services/db.ts`.
- Stored in `db.m.vendors`.
- Consumed by `BillsView` (vendor dropdown auto-filling vendor name and default currency).

## Developer Notes
- Ledger-based vendor balances, aging and statements are in **Vendor reports** (FEAT-27). The totals on this screen add up bills and direct costs directly.
- Vendors are also a category in **All categories** (FEAT-21) with “+ Add new” from vendor dropdowns.
