# Project Structure

## 1. Directory Tree

```text
/
├── .env.example                 # Template environment variables (GEMINI_API_KEY)
├── .gitignore                   # Git exclusions (node_modules, dist, .env*, logs)
├── index.html                   # SPA HTML entry point, title/meta tags, Google Fonts
├── metadata.json                # AI Studio applet metadata & declared capabilities
├── package.json                 # NPM scripts & dependencies (incl. jszip)
├── tsconfig.json                # TypeScript compiler configuration
├── vite.config.ts               # Vite + React + Tailwind v4 configuration & asset copier
├── public/
│   └── assets/
│       └── aistudio/
│           └── ShipERP_4_66db9365.html  # Legacy single-file HTML/JS prototype reference
├── docs/                        # Developer handover documentation (this package)
└── src/
    ├── main.tsx                 # React 19 DOM root mount
    ├── App.tsx                  # Root shell, state management, view router, print modal host
    ├── index.css                # Tailwind v4 import, Ocean Light / Harbor Dark tokens, print CSS
    ├── types/
    │   └── erp.ts               # All TypeScript domain interfaces and ShipERPDatabase schema
    ├── services/
    │   └── db.ts                # localStorage persistence, seeding, sequencing, audit & crypto
    ├── utils/
    │   ├── calculations.ts      # Pure financial, freight, TEU, FX (spot & dated), profit, ACID, KPI math
    │   ├── calculations.test.ts # Node.js unit tests for calculations.ts
    │   └── docxHelper.ts        # OOXML .docx generator and parser for Shipping Instructions/Declarations
    ├── components/
    │   ├── Header.tsx           # Top bar: view title, branch switcher, theme switcher, sign out
    │   ├── Sidebar.tsx          # Collapsible departmental navigation & live badge counters
    │   ├── LoginScreen.tsx      # Authentication & forced first-login password change UI
    │   ├── PrintModal.tsx       # Modal wrapper with Print / Save PDF trigger
    │   └── documents/
    │       ├── MaritimeDocuments.tsx  # DocHeader, BillOfLadingDoc, InvoiceDoc
    │       ├── AdditionalDocs.tsx     # BookingConfirmationDoc, ManifestDoc, VgmCertificateDoc
    │       └── StatementDoc.tsx       # Client & Agent Statement of Account document
    └── views/
        ├── DashboardView.tsx            # Operations control center, KPI cards, credit alerts, audit preview
        ├── ShippingInstructionView.tsx  # Pre-booking Shipping Instruction / Declaration .docx form
        ├── BookingsView.tsx             # Booking form (.docx upload, Submit/Approve), ledger, VGM data modal
        ├── BlsView.tsx                  # B/L creation, 3-step custody workflow, copy issuance, release gate
        ├── ManifestView.tsx             # Sea & DG manifests grouped by vessel/voyage, JSON export
        ├── AcidView.tsx                 # Egyptian Nafeza 19-digit ACID tracking & deadline badges
        ├── InvoicesView.tsx             # Multi-line VAT invoicing, dated FX rate lookup, payment settlement
        ├── BillsView.tsx                # Vendor Bills (AP) CRUD, payment vouchers, Direct Costs tab
        ├── StatementsView.tsx           # Client & Agent statement selector and period wrapper
        ├── AccountingView.tsx           # Chart of Accounts (6 types), Daily Journal, Bank & Boxes Rec, Aging
        ├── FinancialReportsView.tsx     # TaxesReportView (VAT & Corp Tax) & FinancialReportsView (P&L/BS/TB)
        ├── OperationsViews.tsx          # ReferencesView, RefReportView, UcrView, StorageView, FeesView
        ├── FinanceExtraViews.tsx        # CostsView, RatesView (Currencies & Date-by-Date FX), InvLayoutView
        ├── EntityViews.tsx              # ClientsView (Clients & Agents + Reports), VendorsView (+ Reports), HrView, MastersView
        └── AdminViews.tsx               # CompanyView, BranchesView, UsersView, AuditView, AppearanceView
```

---

## 2. File-by-File Breakdown

### Root Configuration & Assets
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `index.html` | **Essential** | Mounts `#root` and loads `/src/main.tsx`. Loads Google Fonts (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`) used by `AppearanceView`. Syncs SEO/OG metadata with `metadata.json`. |
| `package.json` | **Essential** | Defines `dev`, `build`, `preview`, `clean`, and `lint` scripts. Lists React 19, Vite 8, Tailwind 4, `lucide-react`, `jszip`, plus unused backend/AI packages (`express`, `dotenv`, `@google/genai`, `motion`). |
| `vite.config.ts` | **Essential** | Configures `@vitejs/plugin-react`, `@tailwindcss/vite`, `@` path alias, `host: '0.0.0.0'`, `port: 3000`, `allowedHosts: true`, `DISABLE_HMR` toggle, and `copy-unbundled-src-assets` build plugin. |
| `tsconfig.json` | **Essential** | ES2022 target, `react-jsx`, `bundler` module resolution, `noEmit: true` (used by `npm run lint`). |
| `metadata.json` | **Essential (Platform)** | AI Studio manifest defining applet name, description, and `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`. |
| `.env.example` | **Optional / Reference** | Documents `GEMINI_API_KEY`. |
| `.gitignore` | **Optional (Tooling)** | Excludes build artifacts, logs, `node_modules/`, and `.env*` files. |
| `public/assets/aistudio/ShipERP_4_66db9365.html` | **Optional (Legacy Reference)** | Monolithic single-file HTML/JS precursor to the React app. |

### Core Application Layer (`src/`)
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `src/main.tsx` | **Essential** | Entry point calling `createRoot(...).render(<App />)` and importing `src/index.css`. |
| `src/App.tsx` | **Essential** | Owns `db`, `currentUser`, `currentView`, `selectedBranch`, `currentTheme`, `prefillSi`, `toastMessage`, and `printDoc`. Routes `ViewKey` to all active views and supplies print callbacks (`handlePrintBooking`, `handlePrintVgm`, `handlePrintBl`, `handlePrintInvoice`, `handlePrintBill`, `handlePrintManifest`, `handlePrintStatement`). |
| `src/index.css` | **Essential** | Imports Tailwind v4, defines CSS custom properties for `ocean` (default `:root`) and `harbor` themes, defines `.bl` maritime document table/watermark/stamp styles, and `@media print` isolation rules. |
| `src/types/erp.ts` | **Essential** | Central TypeScript contract for all domain entities including `ShippingInstructionDoc`, `VgmSubmission`, `VgmContainerEntry`, `ChartAccountType`, `VendorBill`, `VendorBillLine`, `ExchangeRateHistoryEntry`, `Booking`, `BillOfLading`, `Invoice`, `AccountItem`, `JournalTransaction`, `ShipERPDatabase`. |
| `src/services/db.ts` | **Essential** | Data persistence & domain helpers: `loadDatabase` (with migration backfill for `bills`, `rate_history`, `shipping_instructions`), `saveDatabase`, `resetDatabase`, `createInitialDatabase`, `subscribeToDb`, `seq`, `logAudit`, `hashPassword`, `createNewReference`, `createNewUcr`, and static master lists. |
| `src/utils/calculations.ts` | **Essential** | Pure business math functions including `getRateOfForDate` for historical FX lookup, `toMinor`/`fromMinor`, freight, TEU, VAT totals, FX conversion, net profit, ACID deadlines, and KPI formulas. |
| `src/utils/calculations.test.ts` | **Optional (QA)** | 8 unit tests covering `calculations.ts` using `node:test` and `node:assert/strict`. |
| `src/utils/docxHelper.ts` | **Essential** | Generates valid OOXML `.docx` files (`generateShippingDocxBlob`, `downloadShippingDocx`) and parses uploaded `.docx` tables/paragraphs (`parseShippingDocx`) using `jszip` and `DOMParser`. |

### UI Shell & Printable Document Components (`src/components/`)
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `src/components/LoginScreen.tsx` | **Essential** | Renders login form, validates SHA-256 credentials, enforces first-login password change when `must_change` is true, and exposes theme selection. |
| `src/components/Sidebar.tsx` | **Essential** | Exports `ViewKey` union type and renders collapsible `Operations`, `Accounting` (8 core modules + Invoice Layout), and `Admin` groups with RBAC filtering and dynamic badge counts. |
| `src/components/Header.tsx` | **Essential** | Exports `THEME_OPTIONS` (`ocean`, `harbor`) and renders view title, branch selector, theme selector, active user/role badge, and sign-out trigger. |
| `src/components/PrintModal.tsx` | **Essential** | Modal viewport for previewing printable documents and calling `window.print()`. |
| `src/components/documents/MaritimeDocuments.tsx` | **Essential** | Renders `DocHeader`, 2-page `BillOfLadingDoc`, and customizable `InvoiceDoc`. |
| `src/components/documents/AdditionalDocs.tsx` | **Essential** | Renders `BookingConfirmationDoc`, `ManifestDoc`, and `VgmCertificateDoc`. |
| `src/components/documents/StatementDoc.tsx` | **Essential** | Renders multi-currency debit/credit `StatementDoc` with 4-bucket aging and optional agent commission calculation. |

### Feature Views (`src/views/`)
| File | Essential? | Views Exported |
|---|---|---|
| `src/views/DashboardView.tsx` | **Essential** | `DashboardView` — KPI cards, credit/overdue alerts, TEU volume, audit preview. |
| `src/views/ShippingInstructionView.tsx` | **Essential** | `ShippingInstructionView` — Pre-booking SI/Shipping Declaration form, `.docx` template/filled export, saved drafts, direct transfer to `BookingsView`. |
| `src/views/BookingsView.tsx` | **Essential** | `BookingsView` — Booking CRUD, `.docx` SI/Declaration upload & auto-fill, dual Submit / Submit & Approve actions, client VGM Data Form modal, VGM certificate print. |
| `src/views/BlsView.tsx` | **Essential** | `BlsView` — B/L CRUD, 3-step custody lifecycle, payment hold, copy issuance. |
| `src/views/ManifestView.tsx` | **Essential** | `ManifestView` — Voyage-grouped Sea/DG manifests, voyage metadata, JSON export. |
| `src/views/AcidView.tsx` | **Essential** | `AcidView` — Egyptian Nafeza 19-digit ACID tracking, missing-ACID alerts, deadlines. |
| `src/views/InvoicesView.tsx` | **Essential** | `InvoicesView` — Multi-line VAT invoicing, date-aware FX rate lookup, service item picker, payment capture. |
| `src/views/BillsView.tsx` | **Essential** | `BillsView` — Vendor Bills (AP) CRUD, Input VAT calculation, Pay Bill modal posting Payment Vouchers (`PV-*`), printable bill slip, Direct Costs tab. |
| `src/views/StatementsView.tsx` | **Essential** | `StatementsView` — Shared standalone wrapper for Client (`stmt`) and Agent (`agstmt`) statements. |
| `src/views/AccountingView.tsx` | **Essential** | `AccountingView` — Chart of Accounts (CRUD + 6 account types), Daily Journal Vouchers, Bank & Boxes Reconciliation, Receivables Aging. |
| `src/views/FinancialReportsView.tsx` | **Essential** | `TaxesReportView` (Output VAT, Input VAT, Net VAT, Corp Tax) and `FinancialReportsView` (Income Statement P&L, Balance Sheet, Trial Balance, Reference Profitability). |
| `src/views/OperationsViews.tsx` | **Essential** | `ReferencesView`, `RefReportView`, `UcrView`, `StorageView`, `FeesView`. |
| `src/views/FinanceExtraViews.tsx` | **Essential** | `CostsView`, `RatesView` (Currencies List + Date-by-Date Exchange Rates + Historical FX Calculator), `InvLayoutView`. |
| `src/views/EntityViews.tsx` | **Essential** | `ClientsView` (List, Create/Edit Client or Agent, Clients & Agents Reports + Statement), `VendorsView` (List, Create/Edit Vendor, Vendors Reports), `HrView`, `MastersView`. |
| `src/views/AdminViews.tsx` | **Essential** | `CompanyView`, `BranchesView`, `UsersView`, `AuditView`, `AppearanceView`. |
