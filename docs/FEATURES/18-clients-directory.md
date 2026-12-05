# FEAT-18: Commercial Clients & Shipping Agents Management

## Feature Information
- **Feature Name:** Commercial Clients & Shipping Agents Management
- **Feature ID:** `FEAT-18`
- **Description:** Unified three-tab management suite for commercial shipping clients and foreign/local shipping agents covering a searchable directory (`Clients & Agents List`), full create/edit/delete forms (`Create Client or Shipping Agent`), and analytical **Clients Reports**, **Agents Reports** (with accrued commission), and printable **Statement of Account** (`StatementDoc`).
- **Business Purpose:** Centralize customer credit terms/limits, agency commission agreements, live EGP receivables exposure, and formal account statements under Accounting.
- **Target User / Actor:** Operations (`ops`), Finance (`finance`), and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> *Clients & agents* -> **Clients & agents** (`currentView === 'clients'`).
- **Tabs & Actions:**
  1. **Clients & Agents List (`list`):**
     - Filter pills: `All`, `Clients`, `Agents`; live search by name, tax ID, or email.
     - Displays entity badge (`client` / `agent`), city/country, Tax ID, contact email/phone, terms (`credit` / `cash` + limit) or agent `commission %`, total **Invoiced (EGP)**, and **Unpaid Balance (EGP)**.
     - Row actions: `Statement` (jumps directly to that client/agent's Statement of Account), `Edit`, and 2-click armed `Delete` (`canWrite`).
  2. **Create Client or Shipping Agent (`create`):**
     - Toggle between **Client / Customer** and **Shipping Agent** (when creating new).
     - Client fields: `Client / Company Name *`, `Legal Entity Name`, `Tax ID / VAT Registration`, `Contact Person`, `Operations Email`, `Finance / Billing Email`, `Phone`, `Country`, `City`, `Payment Terms` (`credit` | `cash`), `Credit Days`, `Billing Currency` (from `db.rates`), `Credit Limit`.
     - Agent fields: `Agent Name *`, `Tax ID / VAT Registration`, `Contact Person`, `Operations Email`, `Phone`, `Agency Commission (%)`, `Billing Currency`, `Credit Limit`.
  3. **Clients & Agents Reports (`reports`):**
     - Date-range filters (`From`, `To`) and 3 report sub-views:
       - **Clients Report:** Per-client Bookings count, Invoices count, Total Billed (EGP), Collected (EGP), Outstanding (EGP), and quick-open Statement link.
       - **Agents Report:** Per-agent Tax ID, Commission %, Bookings count, Billed Freight (EGP), Accrued Commission (EGP), Net Receivable (EGP), and quick-open Statement link.
       - **Statement of Account:** Account type/entity selector + live `StatementDoc` preview + `Print Statement` (`PrintModal`).

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`ClientsView`, lines 43–959), `src/components/documents/StatementDoc.tsx`, `src/utils/calculations.ts` (`convertToEgp`, `toMinor`, `fromMinor`), `src/services/db.ts`.
- **Key Functions:**
  - `handleSaveEntity` (`EntityViews.tsx:123`): Creates or updates `MasterGenericItem` in `db.m.customers` or `db.m.agents`, logs `clients.added`/`updated` or `agents.added`/`updated`, saves DB.
  - `handleDelete` (`EntityViews.tsx:200`): 3-second armed delete for clients or agents.
  - `openEntityStatement` (`EntityViews.tsx:292`): Switches to `reports -> statement` pre-selected for that client or agent.
  - All monetary totals in the directory and reports convert invoice currency amounts to EGP minor units via `convertToEgp(i.amount, i.currency, i.rate, rates)`.

## Feature Dependencies
- Stored in `db.m.customers` and `db.m.agents` (`MasterGenericItem[]`).
- Read by `BookingsView` (customer datalist, agent dropdown, credit limit check), `InvoicesView` (customer datalist, agent dropdown), `DashboardView` (credit alerts), and `StatementsView`.

## Developer Notes
- **Standalone Statements Compatibility:** `StatementsView.tsx` (`stmt` / `agstmt` route keys) remains wired in `App.tsx`, though `Sidebar.tsx` surfaces client/agent statements directly inside `ClientsView` under **Accounting -> Clients & agents -> Clients & Agents Reports**.
- Ledger-based balances, aging and statements per client and agent are in **Client & agent reports** (FEAT-29). The totals on this screen still add up invoices directly, so they can differ from the ledger after receipts, credit notes or FX differences.
- Customers and agents are also a category in **All categories** (FEAT-21) and can be created from any customer / agent dropdown with “+ Add new”.
