# Project Overview

## 1. Project Identity
- **Project Name:** ShipERP (`Remix ShipERP - Shipping Line Suite` in `metadata.json`; `ShipERP - Shipping Line Suite` in `index.html`)
- **Package Name:** `react-example` (version `0.0.0`, private ESM module in `package.json`)
- **Application Type:** Client-side Single Page Application (SPA)

---

## 2. Project Purpose & Business Objectives
**ShipERP** is a maritime shipping line and NVOCC/charter operations Enterprise Resource Planning (ERP) suite. It unifies commercial booking intake, Bill of Lading (B/L) chain-of-custody lifecycle, customs cargo manifesting, Egyptian Nafeza Advanced Cargo Information (ACI/ACID) compliance, container depot tracking, commercial invoicing, multi-currency accounting, and carrier administration into a single browser-based workstation.

### Business Objectives
1. **Unify Shipment Lifecycle:** Connect Booking -> Operational Reference -> UCR -> Bill of Lading -> Customs Manifest -> Freight Invoice -> Cargo Release in a single data graph.
2. **Enforce Operational & Financial Controls:** Block cargo release (`BlsView`) if the linked freight invoice remains unpaid; alert operators when clients exceed credit limits (`BookingsView`, `DashboardView`).
3. **Ensure Egyptian Customs (Nafeza) Compliance:** Track 19-digit ACID numbers, flag Egyptian-bound shipments missing ACID filings, and compute 48-hour (short-sea) or 72-hour (deep-sea) manifest submission deadlines.
4. **Produce Print-Ready Maritime Documents:** Render standardized, print-ready Booking Confirmations, Bills of Lading / Sea Waybills (Draft, Proforma, Original, Telex Release, Non-Negotiable Copy), Commercial Tax Invoices, Sea/DG Manifests, and Statements of Account.
5. **Track Shipment-Level Profitability:** Consolidate multi-currency revenue and vendor costs into base Egyptian Pounds (EGP) per Operational Reference file (`RefReportView`).

---

## 3. Target Users (Actors & Roles)
Role-based visibility is defined in `src/types/erp.ts` (`UserRole`) and enforced in `src/components/Sidebar.tsx` and individual views:

| Role | Label in UI | Primary Responsibilities & Access |
|---|---|---|
| `admin` | System Admin | Full unrestricted access across all branches, Operations, Accounting, HR, Company Profile, Branches, Users, and Audit Log. |
| `ops` | Operations | Create/edit/confirm/cancel bookings, manage B/Ls (draft -> approve -> issue -> release), Nafeza ACIDs, UCRs, References, Container Moves, and Fees. |
| `finance` | Finance & Accounts | Create/edit/pay Invoices, manage Cash/Bank Accounts, post Journal Vouchers, perform Bank Reconciliation, record Direct Costs, update FX Rates, and customize Invoice Layout. |
| `hr` | HR & Personnel | Access HR Employee Roster, document expiry tracking, and KPI bonus calculations (alongside Operations/Accounting/Admin directory tabs visible to non-restricted roles). |
| `viewer` | Viewer (Read-Only) | View operational and financial tables without write controls on Bookings, B/Ls, ACIDs, or Invoices (`canWrite === false`). |

---

## 4. Main Problems Solved
1. **Fragmented Maritime Documentation:** Eliminates re-keying data across bookings, draft/final B/Ls, customs manifests, and freight invoices through automatic entity generation and cascading edits (`BookingsView.tsx`).
2. **Premature Cargo Release Risk:** Prevents release of cargo at destination when freight invoices are still `unpaid` (`BlsView.tsx:handleReleaseCargo`).
3. **Nafeza ACI Penalties:** Surfaces missing 19-digit ACID numbers on `EG*` discharge ports and calculates lead-time countdowns before vessel ETA (`AcidView.tsx`, `calculations.ts:calculateAcidDeadline`).
4. **Multi-Currency Margin Blindness:** Converts USD/EUR/SAR/GBP invoices and vendor costs into EGP to calculate gross margin, overhead allocation, corporate tax, and net profit per shipment reference (`RefReportView`).
5. **Branch Isolation:** Filters operational and financial views by active branch (`selectedBranch` in `App.tsx`) or aggregates across user-authorized branches.

---

## 5. Core Capabilities
- **Operations Management:** Liner (FCL/LCL) & Charter booking requests, B/L 3-step custody workflow, Sea Cargo & IMDG Dangerous Goods Manifests + JSON export, Nafeza 19-digit ACID tracking, WCO UCR lifecycle, Shipment References, Container Yard/Depot Gate Moves, and Amendment/Cancellation Fee logging.
- **Finance & Accounting:** Automated & manual multi-line VAT Tax Invoices, Client & Agent Statements of Account with aging buckets (0-30, 31-60, 61-90, 90+ days), Direct Vendor Costs, Daily Journal Vouchers, Bank/Cash/Custody Accounts, Bank Statement Reconciliation locking, Reference Profitability Matrix (EGP), Live Currency Exchange Rates & Calculator, and Invoice Layout customization.
- **Administration & HR:** Client & Vendor directories, Employee onboarding with document expiry alerts & KPI bonus calculations, Port/Vessel/IMDG master catalogs, Multi-branch configuration, User & RBAC management, Immutable Audit Log (200-entry ring buffer), and Ocean Light / Harbor Dark theming with 5 typography options.

---

## 6. Supported Platforms
- **Web Browsers (Desktop & Mobile Responsive):** Modern Chromium, Firefox, and Safari browsers supporting ES2022, `localStorage`, `crypto.subtle` (with non-crypto fallback in `db.ts`), `navigator.clipboard`, and CSS `@media print`.
- **iFrame / AI Studio Runtime:** Configured for port `3000` with `viewport-fit=cover` and HMR disabled via `DISABLE_HMR` in `vite.config.ts`.
- **Native Mobile / Desktop Apps:** Not implemented (web SPA only).

---

## 7. Technology Stack

| Layer | Technology | Version (from `package.json`) | Usage Status |
|---|---|---|---|
| UI Framework | React & React DOM | `^19.0.1` | Active in all components and views |
| Language | TypeScript | `^7.0.2` (dev) | Active across entire `src/` |
| Build Tool & Dev Server | Vite + `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Active (`vite.config.ts`) |
| Styling | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` | Active (`@import "tailwindcss";` in `src/index.css`) |
| Icons | `lucide-react` | `^0.546.0` | Active across Sidebar, Header, Views |
| Persistence | Browser `localStorage` | Web Storage API | Active (`KEY = 'shiperp.v1'` in `src/services/db.ts`) |
| Unit Testing | Node.js Test Runner (`node:test`, `node:assert/strict`) | Built-in Node 22 | Active in `src/utils/calculations.test.ts` |
| Installed but Unused | `@google/genai`, `express`, `dotenv`, `motion`, `tsx`, `autoprefixer` | `^2.4.0`, `^4.21.2`, `^17.2.3`, `^12.23.24` | Present in `package.json`; **no imports or usage in `src/`** |
