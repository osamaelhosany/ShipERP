# FEAT-18: Commercial Clients Directory

## Feature Information
- **Feature Name:** Commercial Clients Directory
- **Feature ID:** `FEAT-18`
- **Description:** Registry of shipping line customers displaying company name, tax ID, contact email/phone, credit limit, and live total booking count per customer.
- **Business Purpose:** Centralize commercial customer profiles used for credit risk alerts (`DashboardView`, `BookingsView`) and account statements (`StatementsView`).
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Implemented (create & list only; `creditLimit` state defaults to `'50000.00'` with no UI input field; no edit/delete).

## User Experience
- **Accessibility:** Sidebar -> **Admin** -> **Clients** (`currentView === 'clients'`).
- **Input Fields:** `Company Name` (`required`), `Tax ID / Commercial Reg`, `Email`, `Phone`.
- **Table Columns:** `Company Name`, `Tax ID`, `Email`, `Phone`, `Credit Limit`, `Total Bookings`.

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`ClientsView`, lines 21–153), `src/services/db.ts`.
- **Key Functions:**
  - `handleAddClient` (`EntityViews.tsx:35`): Prepends `MasterGenericItem` to `db.m.customers`, logs `clients.added`, saves DB.
  - Booking count is derived via case-insensitive match `b.customer.toLowerCase() === c.name.toLowerCase()`.

## Feature Dependencies
- Stored in `db.m.customers` (`MasterGenericItem[]`).
- Read by `DashboardView` (credit alerts), `BookingsView` (credit limit check), and `StatementsView` (`kind="client"`).

## Developer Notes
- **Missing Form Controls:** `creditLimit` (`useState('50000.00')`) and `credit_type` / `credit_days` / `currency` (used by `DashboardView` and `StatementsView`) are not editable in the `ClientsView` form. Adding those inputs and an Edit action will complete client credit administration.
