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
2. **Enforce Operational & Financial Controls:** Block cargo release (`BlsView`, `utils/release.ts`) until every invoice and debit note on the shipment is paid and at least one invoice is raised; alert operators when clients exceed credit limits (`BookingsView`, `DashboardView`).
3. **Ensure Egyptian Customs (Nafeza) Compliance:** Track 19-digit ACID numbers, flag Egyptian-bound shipments missing ACID filings, and compute 48-hour (short-sea) or 72-hour (deep-sea) manifest submission deadlines.
4. **Produce Print-Ready Maritime Documents:** Render standardized, print-ready Booking Confirmations, Bills of Lading / Sea Waybills (Draft, Proforma, Original, Telex Release, Non-Negotiable Copy), Commercial Tax Invoices, Sea/DG Manifests, and Statements of Account.
5. **Track Shipment-Level Profitability:** Consolidate multi-currency revenue and vendor costs into base Egyptian Pounds (EGP) per Operational Reference file (`RefReportView`).

---

## 3. Target Users (Departments & Roles)
Roles are defined in `src/types/erp.ts` (`UserRole`). Which screens each role can open is decided in one place, `src/utils/roles.ts` (`canSeeView`, `dashboardsFor`); the sidebar hides the rest and `App.tsx` sends a user back to the dashboard if they open a screen outside their department. Write buttons are further guarded inside each view.

| Role | Label in UI | Dashboard | Screens & responsibilities | Demo sign-in (demo build only) |
|---|---|---|---|---|
| `admin` | System Admin | Operations, Finance and HR tabs | Everything, including Company, Branches, Users and Audit log; can override a release hold with a reason and reopen a closed period. | `admin@shiperp.local` / `Admin@123` |
| `ops` | Operations | Operations | Shipping instructions, bookings, B/Ls, manifest, ACID, UCR, references, container storage, fees, All categories. | `ops@shiperp.local` / `Ops@123` |
| `finance` | Finance & Accounts | Finance | Chart of accounts and journals, clients and agents, invoices, receipts and notes, statements, vendors and bills, custodies, treasury, banks and cheques, FX and tax rates, tax and financial reports, invoice layout, direct costs, reference profit, period close, fee approval (Amend & cancel fees), paying employee commissions, All categories. | `finance@shiperp.local` / `Finance@123` |
| `hr` | HR & Personnel | HR | Employees and documents, KPI scorecards, commissions. | `hr@shiperp.local` / `Hr@123` |
| `viewer` | Viewer (Read-Only) | Operations | Every screen except HR, employee commissions and admin screens, without write controls. | — |

---

## 4. Main Problems Solved
1. **Fragmented Maritime Documentation:** One shipment record flows from shipping instruction to booking, B/L (with per-container lines), manifest and invoice without re-keying (`BookingsView.tsx`, `blLines.ts`).
2. **Premature Cargo Release Risk:** B/L release is held while any invoice or debit note on the booking or B/L is open, or nothing has been invoiced; an admin override needs a reason and is audited.
3. **Nafeza ACI Penalties:** Surfaces missing 19-digit ACIDs on `EG*` discharge ports, tracks CargoX documents and counts down to the 48h / 72h manifest deadline (`AcidView.tsx`, `nafeza.ts`).
4. **Unreliable finance figures:** Invoices, receipts, notes, bills, payments, cheques, bank movements, treasury rows, custodies, commissions and depreciation all post balanced journals to one EGP ledger (`ledger.ts`), so statements, aging and the trial balance come from the same data.
5. **Multi-Currency Margin Blindness:** Converts USD/EUR/SAR/GBP revenue and costs into EGP at dated rates to show profit per shipment reference (`refProfit.ts`).
6. **Uncontrolled cash in employees' hands:** Custodies are issued, settled with receipts and tracked per employee until closed (`custody.ts`).

---

## 5. Core Capabilities
- **Operations:** Shipping instructions and declarations (`.docx` and fillable PDF export and import, Containers & VGM window), liner (FCL/LCL) and charter bookings with Submit / Submit & Approve, SOLAS VGM, B/L 7-section form with container lines and draft → approved → issued → released workflow, cargo and IMDG manifests, Nafeza ACID with CargoX and delivery-order steps, WCO UCR, shipment references, container storage moves (ISO 6346), amendment and cancellation fees.
- **Finance (double-entry ledger in EGP):**
  1. Chart of accounts with 12 account types and 19 system accounts, manual journals, reversals, trial balance.
  2. Clients & agents: invoices, receipts allocated to invoices, debit and credit notes, statements, aging.
  3. Vendors: bills, payments, vendor statements and balances.
  4. Employee custodies: issue, settle with expenses (with VAT), return, close.
  5. Treasury general ledger: cash-box day book per currency.
  6. Banks: accounts, deposits and withdrawals, bank charges and interest, cheque books and the cheque life cycle, reconciliation with lock.
  7. Fixed assets: register, monthly straight-line depreciation, disposal.
  8. Settings & reports: dated FX rates, dated tax rates (VAT, income tax, WHT), tax report, P&L, balance sheet, reference profitability, invoice layout.
- **HR:** Employees with Egyptian national ID parsing and document expiry alerts, KPI scorecards with suggested actuals, sales commissions accrued and paid through the ledger.
- **Administration:** All categories (one catalogue for every master-data list, with "+ Add new" from any form), company, branches, users and roles, audit log (last 200 events), Ocean Light / Harbor Dark themes and 5 fonts.
- **Documents:** Booking confirmation, B/L and manifest in layouts A, B or C; A4 invoices, receipt vouchers, debit/credit notes, cheque vouchers and statements; dd/mm/yyyy dates; English only.

---

## 6. Supported Platforms
- **Web Browsers (Desktop & Mobile Responsive):** Modern Chromium, Firefox, and Safari supporting ES2022, `localStorage`, `crypto.subtle` (with non-crypto fallback in `db.ts`), `Blob`/`DOMParser` for `.docx` handling, and CSS `@media print`.
- **Sandboxed preview:** The app also runs as a published single-page preview; downloads then go through the host's `downloads` capability (`saveFile.ts`).
- **iFrame / AI Studio Runtime:** Configured for port `3000` with `viewport-fit=cover` and HMR disabled via `DISABLE_HMR` in `vite.config.ts`.
- **Native Mobile / Desktop Apps:** Not implemented (web SPA only).

---

## 7. Technology Stack

| Layer | Technology | Version (from `package.json`) | Usage Status |
|---|---|---|---|
| UI Framework | React & React DOM | `^19.0.1` | Active in all components and views |
| Language | TypeScript | `^7.0.2` (dev) | Active across entire `src/` |
| Build Tool & Dev Server | Vite + `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Active (`vite.config.ts`) |
| Package install | Bun (or npm with `--legacy-peer-deps`) | — | Plain `npm install` fails on the esbuild peer range |
| Styling | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` | Active (`@import "tailwindcss";` in `src/index.css`) |
| Icons | `lucide-react` | `^0.546.0` | Active across Sidebar, Header, Views |
| Word (.docx) Engine | `jszip` | `^3.10.2` | Active in `src/utils/docxHelper.ts` |
| PDF forms | `pdf-lib` | `^1.17.1` | Active in `src/utils/siPdf.ts` (fillable SI PDF) |
| Persistence | Browser `localStorage` | Web Storage API | Active (`KEY = 'shiperp.v1'` in `src/services/db.ts`) |
| Unit Testing | Node.js Test Runner (`node:test`) + `tsx` | Node 22 + `tsx ^4.21.0` | 29 test files in `src/utils/*.test.ts` (147 tests) |
| Installed but Unused | `@google/genai`, `express`, `dotenv`, `motion` | `^2.4.0`, `^4.21.2`, `^17.2.3`, `^12.23.24` | Present in `package.json`; **no imports in `src/`** |
