# Project Structure

*Last reviewed: 5 December 2026.*

## 1. Directory Tree

```text
/
├── .env.example, .gitignore, bun.lock, index.html, metadata.json, package.json, tsconfig.json, vite.config.ts
├── public/assets/aistudio/ShipERP_4_66db9365.html   # legacy single-file prototype (reference only)
├── docs/                                            # this documentation (FEATURES/, USER-FLOWS/)
└── src/
    ├── main.tsx                 # React root
    ├── App.tsx                  # shell state, view router (canSeeView), save pipeline (ledger sync), print host
    ├── index.css                # Tailwind 4, Ocean Light / Harbor Dark tokens, chart colours, print CSS
    ├── types/erp.ts             # every domain type and the ShipERPDatabase schema
    ├── services/db.ts           # localStorage store, seed data, migrations, seq(), logAudit(), demo users
    ├── components/
    │   ├── Header.tsx, Sidebar.tsx, LoginScreen.tsx, PrintModal.tsx
    │   ├── BlForm.tsx                 # sectioned B/L form with container lines
    │   ├── BookingContainersModal.tsx # empty release, containers, seals, stages, SOLAS VGM
    │   ├── DashCharts.tsx             # stat tiles, chart cards, column / bar / segmented charts
    │   ├── DateInput.tsx              # dd/mm/yyyy input
    │   ├── MasterForm.tsx             # master-data fields, quick-add modal, MasterSelect, QuickSelect
    │   └── documents/
    │       ├── MaritimeDocuments.tsx  # DocHeader, BillOfLadingDoc, InvoiceDoc
    │       ├── AdditionalDocs.tsx     # BookingConfirmationDoc, ManifestDoc, VgmCertificateDoc
    │       ├── PrintLayoutDocs.tsx    # booking / B/L / manifest in layout A, B or C
    │       ├── printLayouts.ts, printLayouts.css
    │       ├── FinanceDocs.tsx        # A4 receipt voucher, debit / credit note, cheque voucher
    │       ├── A4Sheet.tsx            # true A4 page wrapper
    │       └── StatementDoc.tsx       # client / agent statement (older screens)
    ├── utils/                   # pure domain modules, most with a *.test.ts next to them
    │   ├── ledger.ts            # chart of accounts types, system accounts, postEntry, reversals, balances, trial balance
    │   ├── receivables.ts       # invoice posting (syncInvoices), receipts, notes, aging, statements
    │   ├── payables.ts          # bill posting (syncBills), bill payments, vendor aging / statements
    │   ├── banking.ts           # bank transactions, cheque books, cheques, reconciliation
    │   ├── treasury.ts          # treasury day book posting, edit / delete, CSV
    │   ├── custody.ts           # employee custodies
    │   ├── assets.ts            # fixed assets and depreciation
    │   ├── taxRates.ts          # tax rates with effective dates
    │   ├── hr.ts                # employees, KPI library and scoring, commissions
    │   ├── dashboard.ts         # Export / Financial / Admin (system + HR) dashboard figures
    │   ├── roles.ts             # department access (canSeeView, dashboardsFor)
    │   ├── statements.ts        # ledger-driven P&L, balance sheet and VAT return
    │   ├── release.ts           # B/L cargo release check (all invoices and debit notes)
    │   ├── periodLock.ts        # blocks invoice / bill changes in a closed period
    │   ├── demo.ts              # demo build switch (VITE_DEMO), one-time passwords
    │   ├── masterData.ts        # All categories catalogue
    │   ├── refProfit.ts         # reference links and profitability
    │   ├── fees.ts              # amendment / cancellation fee rules
    │   ├── nafeza.ts, ucr.ts, manifest.ts, containerMoves.ts, blLines.ts, iso6346.ts
    │   ├── siFields.ts, siPdf.ts, docxHelper.ts   # SI field catalogue, fillable PDF, .docx
    │   ├── printData.ts         # print layout data mapping
    │   ├── calculations.ts      # money in minor units, freight, TEU, VAT totals, FX lookup
    │   ├── dates.ts, words.ts, appearance.ts, saveFile.ts
    └── views/
        ├── DashboardView.tsx
        ├── ShippingInstructionView.tsx, BookingsView.tsx, BlsView.tsx
        ├── ManifestView.tsx, ManifestReportsView.tsx, AcidView.tsx, UcrView.tsx, ImportView.tsx
        ├── ReferenceViews.tsx (References, Reference profit report), OperationsViews.tsx (Storage; re-exports), FeesView.tsx
        ├── AccountingView.tsx, LedgerPanels.tsx, AccountLedgerPanel.tsx, FixedAssetsPanel.tsx
        ├── InvoicesView.tsx, ReceivablesView.tsx
        ├── BillsView.tsx, PayablesView.tsx
        ├── TreasuryViews.tsx (Custodies, Treasury), TreasuryDayBook.tsx, BankingView.tsx
        ├── FinanceExtraViews.tsx (Costs, Currencies & FX, Invoice layout), TaxRatesView.tsx, FinancialReportsView.tsx
        ├── EntityViews.tsx (Clients & agents, Vendors; re-exports HrView), HrView.tsx
        ├── MastersView.tsx
        └── AdminViews.tsx (Company, Branches, Users, Audit log, Appearance)
```

---

## 2. File-by-File Breakdown

### Root Configuration & Assets
| File | Essential? | Responsibility & Module Relationships |
|---|---|---|
| `index.html` | **Essential** | Mounts `#root` and loads `/src/main.tsx`. Loads Google Fonts (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`) used by `AppearanceView`. Syncs SEO/OG metadata with `metadata.json`. |
| `package.json` | **Essential** | Defines `dev`, `build`, `preview`, `clean`, and `lint` scripts (no `test` script). Lists React 19, Vite 8, Tailwind 4, `lucide-react`, `jszip`, `pdf-lib`, plus unused backend/AI packages (`express`, `dotenv`, `@google/genai`, `motion`). |
| `bun.lock` | **Essential (Tooling)** | Lockfile. `bun install` resolves cleanly; `npm install` currently stops on a peer-dependency conflict (see Developer onboarding). |
| `vite.config.ts` | **Essential** | Configures `@vitejs/plugin-react`, `@tailwindcss/vite`, `@` path alias, `host: '0.0.0.0'`, `port: 3000`, `allowedHosts: true`, `DISABLE_HMR` toggle, and `copy-unbundled-src-assets` build plugin. |
| `tsconfig.json` | **Essential** | ES2022 target, `react-jsx`, `bundler` module resolution, `noEmit: true` (used by `npm run lint`). |
| `metadata.json` | **Essential (Platform)** | AI Studio manifest defining applet name, description, and `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`. |
| `.env.example` | **Optional / Reference** | Documents `GEMINI_API_KEY`. |
| `.gitignore` | **Optional (Tooling)** | Excludes build artifacts, logs, `node_modules/`, and `.env*` files. |
| `public/assets/aistudio/ShipERP_4_66db9365.html` | **Optional (Legacy Reference)** | Monolithic single-file HTML/JS precursor to the React app. |


### Application core
| File | Responsibility |
|---|---|
| `src/App.tsx` | Owns `db`, `currentUser`, `currentView`, `selectedBranch` (`'all'`), `prefillSi`, `feePrefill`, `toastMessage`, `printDoc`. Routes `ViewKey` to views only when `canSeeView` allows it. `handleSaveDb` refuses invoice / bill changes in a closed period (`lockedDocumentChanges`), then runs `syncInvoices` and `syncBills` before saving. Print handlers for booking, VGM, B/L, invoice, bill, manifest and statements. |
| `src/types/erp.ts` | All domain types (operations, ledger, receivables, payables, banking, custody, tax, assets, HR, master data) and `ShipERPDatabase`. |
| `src/services/db.ts` | `loadDatabase` (migrations), `saveDatabase`, `resetDatabase`, `createInitialDatabase`, `subscribeToDb`, `seq`, `logAudit` (200 entries), `hashPassword`, `createNewReference`, `createNewUcr`, `DEMO_USERS`, `seedDemoUsers`, seed lists. |
| `src/index.css` | Theme tokens, chart colour slots (`--viz-*`), `.bl` document styles, print isolation. |

### Shell & shared components
| File | Responsibility |
|---|---|
| `Sidebar.tsx` | `ViewKey` union; Operations / Accounting (grouped: General ledger, Clients & agents, Vendors, Custodies, Treasury, Banks, Settings & reports) / Admin menus filtered by `canSeeView`; badges. |
| `Header.tsx` | View title, user and role, sign out (branch and theme selectors removed). |
| `LoginScreen.tsx` | Sign-in, forced password change, demo sign-ins. |
| `BlForm.tsx` | Seven-section B/L form with container lines and Nafeza checks. |
| `BookingContainersModal.tsx` | Containers & VGM window. |
| `MasterForm.tsx` | Master-data form fields, quick-add modal, `MasterSelect`, `QuickAddButton`, `QuickSelect`. |
| `DashCharts.tsx` | Dashboard building blocks. |
| `DateInput.tsx` | dd/mm/yyyy date input. |
| `PrintModal.tsx` + `documents/*` | Print preview and every printable document. |

### Views
| File | Screens |
|---|---|
| `DashboardView.tsx` | Main dashboard: Export, Import, Financial and Admin tabs. |
| `ShippingInstructionView.tsx` | SI / Declaration with PDF and .docx. |
| `BookingsView.tsx` | Bookings. |
| `BlsView.tsx` | B/L list and lifecycle (form in `BlForm.tsx`). |
| `ManifestView.tsx`, `ManifestReportsView.tsx` | Voyage manifests and manifest reports. |
| `AcidView.tsx`, `UcrView.tsx` | NAFEZA ACID, UCR tracking. |
| `ImportView.tsx` | Import department: import files, delivery orders, demurrage & detention, import dashboard (FEAT-35). Logic in `utils/imports.ts`, ledger links in `utils/importLedger.ts`, prints in `components/documents/ImportDocs.tsx`. |
| `ReferenceViews.tsx` | References and reference profit report. |
| `OperationsViews.tsx` | Container storage; re-exports References, Reference report and Fees. |
| `FeesView.tsx` | Amend & cancel fees. |
| `AccountingView.tsx`, `LedgerPanels.tsx`, `AccountLedgerPanel.tsx`, `FixedAssetsPanel.tsx` | Chart of accounts, account ledger (debit / credit), journal entries, trial balance, fixed assets. |
| `InvoicesView.tsx` | Invoices. |
| `ReceivablesView.tsx` | Receipts, debit & credit notes; client & agent reports. |
| `BillsView.tsx`, `PayablesView.tsx` | Bills, payments, direct costs; vendor reports. |
| `TreasuryViews.tsx`, `TreasuryDayBook.tsx` | Employee custodies; treasury day book (debit / credit) and cash & bank summary. |
| `BankingView.tsx` | Bank transactions (debit / credit register, cheques, bank accounts), bank statements, bank reconciliation. |
| `FinanceExtraViews.tsx` | Direct costs (standalone), currencies & FX rates, invoice layout. |
| `TaxRatesView.tsx`, `FinancialReportsView.tsx` | Tax rates; VAT return and ledger-driven financial statements. |
| `PeriodClosePanel.tsx` | Accounting › Period close tab: close / reopen the books, pre-close checks, history. |
| `EntityViews.tsx`, `HrView.tsx` | Clients & agents, vendors; HR (employees, KPIs, commissions). |
| `MastersView.tsx` | All categories. |
| `AdminViews.tsx` | Company profile, branches, users, audit log, appearance (themes, fonts, print layouts). |

### Tests
29 `*.test.ts` files next to their modules in `src/utils/` (see [Testing Guide](./TESTING-GUIDE.md)).
