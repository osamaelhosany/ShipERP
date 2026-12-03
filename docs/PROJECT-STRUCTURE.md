# Project Structure

## 1. Directory Tree

```text
/
├── .env.example                 # Template environment variables (GEMINI_API_KEY, APP_URL)
├── .gitignore                   # Git exclusions (node_modules, dist, .env*, logs)
├── bun.lock                     # Bun lockfile
├── index.html                   # SPA HTML entry point, title/meta tags, Google Fonts
├── metadata.json                # AI Studio applet metadata & declared capabilities
├── package.json                 # NPM scripts & dependencies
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
    │   ├── calculations.ts      # Pure financial, freight, TEU, FX, profit, ACID, KPI formulas
    │   └── calculations.test.ts # Node.js unit tests for calculations.ts
    ├── components/
    │   ├── Header.tsx           # Top bar: view title, branch switcher, theme switcher, sign out
    │   ├── Sidebar.tsx          # Collapsible departmental navigation & live badge counters
    │   ├── LoginScreen.tsx      # Authentication & forced first-login password change UI
    │   ├── PrintModal.tsx       # Modal wrapper with Print / Save PDF trigger
    │   └── documents/
    │       ├── MaritimeDocuments.tsx  # DocHeader, BillOfLadingDoc, InvoiceDoc
    │       ├── AdditionalDocs.tsx     # BookingConfirmationDoc, ManifestDoc
    │       └── StatementDoc.tsx       # Client & Agent Statement of Account document
    └── views/
        ├── DashboardView.tsx    # Operations control center, KPI cards, credit alerts, audit preview
        ├── BookingsView.tsx     # Liner & charter booking form, ledger, confirmation & cascade
        ├── BlsView.tsx          # B/L creation, 3-step custody workflow, copy issuance, release gate
        ├── ManifestView.tsx     # Sea & DG manifests grouped by vessel/voyage, JSON export
        ├── AcidView.tsx         # Egyptian Nafeza 19-digit ACID tracking & deadline badges
        ├── InvoicesView.tsx     # Multi-line VAT invoicing, FX rate sync, payment settlement
        ├── StatementsView.tsx   # Client & Agent statement selector and period wrapper
        ├── AccountingView.tsx   # Daily Journal, Cash/Bank/Custody accounts, Bank Reconciliation, Aging
        ├── OperationsViews.tsx  # ReferencesView, RefReportView, UcrView, StorageView, FeesView
        ├── FinanceExtraViews.tsx# CostsView, RatesView, InvLayoutView
        ├── EntityViews.tsx      # ClientsView, VendorsView, HrView, MastersView
        └── AdminViews.tsx       # CompanyView, BranchesView, UsersView, AuditView, AppearanceView
```

---

## 2. File-by-File Breakdown

### Root Configuration & Assets
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `index.html` | **Essential** | Mounts `#root` and loads `/src/main.tsx`. Loads Google Fonts (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`) used by `AppearanceView`. Syncs SEO/OG metadata with `metadata.json`. |
| `package.json` | **Essential** | Defines `dev`, `build`, `preview`, `clean`, and `lint` scripts. Lists React 19, Vite 8, Tailwind 4, Lucide icons, plus unused backend/AI packages (`express`, `dotenv`, `@google/genai`, `motion`). |
| `vite.config.ts` | **Essential** | Configures `@vitejs/plugin-react`, `@tailwindcss/vite`, `@` path alias, `DISABLE_HMR` toggle, and `copy-unbundled-src-assets` build plugin. |
| `tsconfig.json` | **Essential** | ES2022 target, `react-jsx`, `bundler` module resolution, `noEmit: true` (used by `npm run lint`). |
| `metadata.json` | **Essential (Platform)** | AI Studio manifest defining applet name, description, and `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`. |
| `.env.example` | **Optional / Reference** | Documents `GEMINI_API_KEY` and `APP_URL`. Neither variable is currently read by `src/`. |
| `.gitignore` | **Optional (Tooling)** | Excludes build artifacts, logs, `node_modules/`, and `.env*` files. |
| `bun.lock` | **Optional (Tooling)** | Lockfile if Bun is used; standard npm also works via `package.json`. |
| `public/assets/aistudio/ShipERP_4_66db9365.html` | **Optional (Legacy Reference)** | Monolithic single-file HTML/JS precursor to the React app. Explains the origin of unstyled legacy classes (`.card`, `.b`, `.tw`, `.tag`) still present in some React views. |

### Core Application Layer (`src/`)
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `src/main.tsx` | **Essential** | Entry point calling `createRoot(...).render(<App />)` and importing `src/index.css`. |
| `src/App.tsx` | **Essential** | Owns `db`, `currentUser`, `currentView`, `selectedBranch`, `currentTheme`, `toastMessage`, and `printDoc`. Routes `ViewKey` to the 26 views and supplies print callbacks (`handlePrintBooking`, `handlePrintBl`, `handlePrintInvoice`, `handlePrintManifest`, `handlePrintStatement`). |
| `src/index.css` | **Essential** | Imports Tailwind v4, defines CSS custom properties for `ocean` (default `:root`) and `harbor` themes, defines `.bl` maritime document table/watermark/stamp styles, and `@media print` isolation rules. |
| `src/types/erp.ts` | **Essential** | Central TypeScript contract for all domain entities (`User`, `Branch`, `Booking`, `BillOfLading`, `Invoice`, `CostRecord`, `ReferenceItem`, `UcrItem`, `AcidRecord`, `AccountItem`, `JournalTransaction`, `ReconciliationHistory`, `ContainerMove`, `FeeTariff`, `FeeLogItem`, `Employee`, `EmployeeDoc`, `CompanyBrand`, `InvoiceLayoutTpl`, `ExchangeRate`, `AuditEntry`, `ShipERPDatabase`). |
| `src/services/db.ts` | **Essential** | Data persistence & domain helpers: `loadDatabase`, `saveDatabase`, `resetDatabase`, `createInitialDatabase`, `subscribeToDb`, `seq`, `logAudit`, `hashPassword`, `createNewReference`, `createNewUcr`, and static master lists (`PORTS_LIST`, `VESSELS_LIST`, `IMDG_CLASSES`, `VENDOR_TYPES`). |
| `src/utils/calculations.ts` | **Essential** | Pure business math functions imported by `DashboardView`, `BookingsView`, `InvoicesView`, `AcidView`, `AccountingView`, `OperationsViews`, `FinanceExtraViews`, `EntityViews`, and document templates. |
| `src/utils/calculations.test.ts` | **Optional (QA)** | 8 unit tests covering `calculations.ts` using `node:test` and `node:assert/strict`. |

### UI Shell & Printable Document Components (`src/components/`)
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `src/components/LoginScreen.tsx` | **Essential** | Renders login form, validates SHA-256 credentials, enforces first-login password change when `must_change` is true, and exposes theme selection. |
| `src/components/Sidebar.tsx` | **Essential** | Exports `ViewKey` union type and renders collapsible `Operations`, `Accounting`, and `Admin` groups with RBAC filtering and dynamic badge counts. |
| `src/components/Header.tsx` | **Essential** | Exports `THEME_OPTIONS` (`ocean`, `harbor`) and renders branch selector, theme selector, active user/role badge, and sign-out trigger. |
| `src/components/PrintModal.tsx` | **Essential** | Modal viewport for previewing printable documents and calling `window.print()`. |
| `src/components/documents/MaritimeDocuments.tsx` | **Essential** | Renders `DocHeader`, 2-page `BillOfLadingDoc` (with dynamic watermarks and Nafeza ACID block), and customizable `InvoiceDoc`. |
| `src/components/documents/AdditionalDocs.tsx` | **Essential** | Renders `BookingConfirmationDoc` (with gate-in/cut-off milestones) and `ManifestDoc` (Sea Cargo & IMDG DG modes). |
| `src/components/documents/StatementDoc.tsx` | **Essential** | Renders multi-currency debit/credit `StatementDoc` with 4-bucket aging and optional agent commission calculation. |

### Feature Views (`src/views/`)
| File | Essential? | Views Exported |
|---|---|---|
| `src/views/DashboardView.tsx` | **Essential** | `DashboardView` — KPI cards, credit/overdue alerts, TEU volume, audit preview. |
| `src/views/BookingsView.tsx` | **Essential** | `BookingsView` — Booking CRUD, credit check, confirmation cascade (Ref/UCR/INV/BL). |
| `src/views/BlsView.tsx` | **Essential** | `BlsView` — B/L CRUD, 3-step custody lifecycle, payment hold, copy issuance. |
| `src/views/ManifestView.tsx` | **Essential** | `ManifestView` — Voyage-grouped Sea/DG manifests, voyage metadata, JSON export. |
| `src/views/AcidView.tsx` | **Essential** | `AcidView` — Egyptian Nafeza 19-digit ACID tracking, missing-ACID alerts, deadlines. |
| `src/views/InvoicesView.tsx` | **Essential** | `InvoicesView` — Multi-line tax invoicing, service item catalog picker, payment capture. |
| `src/views/StatementsView.tsx` | **Essential** | `StatementsView` — Shared wrapper for Client (`stmt`) and Agent (`agstmt`) statements. |
| `src/views/AccountingView.tsx` | **Essential** | `AccountingView` — Journal Vouchers, Cash/Bank/Custody accounts, Bank Reconciliation, Aging tab. |
| `src/views/OperationsViews.tsx` | **Essential** | `ReferencesView`, `RefReportView`, `UcrView`, `StorageView`, `FeesView`. |
| `src/views/FinanceExtraViews.tsx` | **Essential** | `CostsView`, `RatesView`, `InvLayoutView`. |
| `src/views/EntityViews.tsx` | **Essential** | `ClientsView`, `VendorsView`, `HrView`, `MastersView`. |
| `src/views/AdminViews.tsx` | **Essential** | `CompanyView`, `BranchesView`, `UsersView`, `AuditView`, `AppearanceView`. |
