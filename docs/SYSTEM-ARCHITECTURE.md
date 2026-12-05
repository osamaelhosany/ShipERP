# System Architecture

*Last reviewed: 5 December 2026 (`main` at `60b0f0e`).*

## 1. Architectural Pattern
ShipERP is a **100% client-side, local-first Single Page Application (SPA)**. Although `package.json` includes `express`, `dotenv`, and `@google/genai`, there is **no backend server, no REST / GraphQL API and no AI calls**. Business logic, authentication hashing, document numbering, the double-entry ledger, persistence, PDF / Word generation and print rendering all run in the browser.

```mermaid
flowchart TB
    subgraph Browser["Browser runtime (client-side SPA)"]
        Main["src/main.tsx"]
        App["src/App.tsx\nroot state, view router, print host, toast,\nhandleSaveDb -> syncInvoices / syncBills"]
        Auth["LoginScreen.tsx\nSHA-256 sign-in, forced password change, demo sign-ins"]
        Nav["Sidebar.tsx + Header.tsx\ndepartment menus via utils/roles.ts"]
        Views["Feature views (src/views/*.tsx)\nOperations, Accounting, Admin / HR"]
        Domain["Domain modules (src/utils/*.ts)\nledger, receivables, payables, banking, treasury,\ncustody, assets, taxRates, hr, dashboard, refProfit,\nnafeza, ucr, manifest, fees, masterData, blLines, ..."]
        Files["siPdf.ts (pdf-lib), docxHelper.ts (jszip),\nsaveFile.ts (downloads)"]
        Docs["PrintModal.tsx + components/documents/*\nlayouts A/B/C, A4 finance documents"]
        DB["src/services/db.ts\ncache, pub/sub, seed, migrations"]
        LS[("localStorage\nshiperp.v1 (database), shiperp.theme,\nshiperp.font, shiperp.dopen, shiperp.dashtab")]
    end
    Host["Embedding host (optional)\nwindow.claude.use('downloads')"]
    ExtNafeza["Link only: nafeza.gov.eg"]

    Main --> App
    App -->|signed out| Auth
    App -->|signed in| Nav
    App -->|canSeeView(role, view)| Views
    App -->|print| Docs
    Views --> Domain
    Views --> Files
    Views -->|onSaveDb(newDb)| App
    App -->|saveDatabase| DB
    DB <-->|JSON| LS
    DB -->|subscribeToDb| App
    Files -.->|sandboxed viewer| Host
    Views -.-> ExtNafeza
```

---

## 2. Frontend Architecture
- **Root state (`src/App.tsx`):** `db`, `currentUser`, `currentView: ViewKey`, `selectedBranch` (fixed at `'all'` since the header branch selector was removed), `currentTheme`, `prefillSi`, `feePrefill`, `toastMessage`, `printDoc`.
- **Routing:** state-based (`currentView === '...'`), no URL router. A view is rendered only when `canSeeView(currentUser.role, currentView)`; otherwise the app falls back to the dashboard.
- **Save pipeline (`handleSaveDb`):** every save runs `syncInvoices` (`utils/receivables.ts`) and `syncBills` (`utils/payables.ts`) so invoices and vendor bills are posted, re-posted or reversed in the ledger and their paid status is derived; posting errors are shown in a toast; then `setDb` and `saveDatabase`.
- **Views (`src/views/`):** receive `db`, `user`, `selectedBranch`, `onSaveDb`, `onNotify` and view-specific callbacks (`onPrint*`, `onNavigate`, `onNavigateToFee`, `onUseForBooking`). Shared finance UI pieces live in `LedgerPanels.tsx` (input styles, `canWriteFinance`, `TypeBadge`, `accountLabel`) and `ReceivablesView.tsx` (`TabBar`, `PartySelect`).
- **Domain modules (`src/utils/`):** pure functions over `ShipERPDatabase`, each with a `*.test.ts` where it carries business rules (see Testing guide). They throw `LedgerError` for user-facing validation errors in the accounting modules.
- **Master data:** `utils/masterData.ts` describes every category (fields, storage, options, usage guards); `components/MasterForm.tsx` renders forms, the quick-add modal and `QuickSelect` (“+ Add new …” in any dropdown).
- **Printing (`PrintModal.tsx`, `components/documents/`):** booking, B/L and manifest in layout A / B / C (`printLayouts.ts`, `printLayouts.css`, `PrintLayoutDocs.tsx`, data mapping in `utils/printData.ts`); finance documents on true A4 (`FinanceDocs.tsx`, `A4Sheet.tsx`); statements, reports and certificates in `.bl` sheets. `@media print` hides the shell.
- **Files:** `saveFile` / `saveCsv` (`utils/saveFile.ts`) for every download; inside a sandboxed viewer that blocks downloads it asks the host's `downloads` capability (with a save confirmation), else it uses an `<a download>`.
- **Dates:** `utils/dates.ts` and `components/DateInput.tsx` show and accept dd/mm/yyyy; data is stored as ISO.

---

## 3. Backend & Database Architecture
- **Backend:** none. `npm run dev` serves the frontend on port 3000.
- **Database (`src/services/db.ts`):**
  - Document store over `localStorage['shiperp.v1']` with a module-level cache and listener set (`subscribeToDb`, `notifyDbChanged`).
  - `createInitialDatabase()` seeds two branches (`ALY` Alexandria HQ, `DAM` Damietta Terminal), the admin user, master data, rates and rate history, a chart of accounts, a sample shipment (reference, UCR, booking, invoice, B/L, container move) and a sample vendor bill, then runs `ensureLedger` and `seedDemoUsers` (demo build only).
  - `loadDatabase()` migrations on every load: backfill `bills`, `rate_history`, `shipping_instructions`; `ensureLedger` (system control accounts, split of legacy `bank_boxes` accounts, default tax rates); `migrateBlLines` (single-container B/Ls to container lines); `migrateMoveConditions` (container condition `sound` renamed to `normal`); `seedDemoUsers` (demo build only, once, flag `demo_users_seeded`).
  - Numbering: operational and commercial documents use `seq(db, CODE, branchCode)` → `{CODE}-{BRANCH}-{YYYY}-{00001}` (`BKG`, `BL`, `INV`, `BILL`, `REF`, `UCR`, `EMP`, `FEE`, plus `SI` / `SD`). Journal entries use `{PREFIX}-{YYYY}-{00001}` without branch, by source: `JV` manual, `SJ` invoice, `RV` receipt, `DN` / `CN` notes, `PJ` bill, `PV` bill payment, `CU` custody, `TV` treasury, `BV` bank, `CQ` cheque, `CM` commission, `FA` asset, `DP` depreciation, `RJ` reversal. Receipts, bill payments and custodies take the number of their journal entry. Other registers: fixed assets `FA-{YYYY}-0001`, cheques `CHQR-` / `CHQI-{YYYY}`, commissions `COM-{YYYY}`.
  - `saveDatabase` writes the whole JSON on every change; a quota error is only logged to the console.
- **Ledger (`src/utils/ledger.ts`):** balanced journal entries in EGP with per-line currency, foreign amount and rate; reversal instead of deletion; trial balance and balances computed on read from `db.journals` plus legacy `db.txns`; a period lock (`db.period_lock`) refuses postings and reversals in closed months. `src/utils/statements.ts` builds the P&L, balance sheet and VAT return from the same postings.

---

## 4. External Integrations & AI Services
- **External integrations:** none live. NAFEZA ACID records what staff see on Nafeza / CargoX and links to the Nafeza portal. No ETA e-invoice, bank, EDI or terminal connection.
- **Embedding host:** optional `downloads` capability through `window.claude.use('downloads')` (used by `saveFile` only).
- **AI services:** none, although `metadata.json`, `.env.example` and `@google/genai` suggest Gemini.

---

## 5. Authentication & Authorization
1. Passwords are hashed with SHA-256 over `'shiperp:' + password` (`hashPassword`), with a weak integer fallback when `crypto.subtle` is unavailable.
2. `LoginScreen` matches `db.users` by email, requires `active`, compares hashes and enforces `must_change`.
3. Session state lives in React memory; refresh signs out.
4. **Authorization** (`src/utils/roles.ts`):
   - `dashboardsFor(role)`: admin → Operations, Finance, HR; finance → Finance; hr → HR; ops / viewer → Operations.
   - `canSeeView(role, view)`: admin all; ops → `OPS_VIEWS` + `masters`; finance → `FINANCE_VIEWS` + `fees` + `masters`; hr → `hr`; viewer → everything except HR, `commissions` and `ADMIN_ONLY_VIEWS`; `dashboard` and `appearance` for all.
   - Applied by `Sidebar` (menus) and `App` (fallback to dashboard).
   - Write rights are checked inside views (`canWrite` per screen, `canWriteFinance`, `canEditHr`, `canPay`). Some screens have no write guard (see Project assessment).
   - Branch access: non-admin users see records of the branches in `user.branches`.

```mermaid
sequenceDiagram
    actor U as User
    participant L as LoginScreen
    participant DB as services/db.ts
    participant App as App.tsx
    participant R as utils/roles.ts

    U->>L: Email + password (or click a demo sign-in)
    L->>DB: hashPassword
    L->>L: Match db.users (email, active, hash)
    alt must_change
        L-->>U: New password (>= 8 chars)
        L->>App: onUpdateUserPassword
    end
    L->>App: onLoginSuccess(user)
    App->>R: dashboardsFor(role), canSeeView(role, view)
    App-->>U: Department dashboard + department menus
```

---

## 6. Data Flow Between Components
ShipERP uses **unidirectional state updates over a shared mutable/shallow-cloned `ShipERPDatabase` snapshot**:
1. `App.tsx` loads `db` on mount via `loadDatabase()`.
2. Views read arrays (`db.bookings`, `db.bls`, `db.invoices`, etc.) directly from the `db` prop.
3. On user mutation (form submit, status transition, payment, reconciliation lock), the view constructs a new top-level `newDb` object (note: some views mutate nested objects in-place on `{ ...db }` before calling `onSaveDb(newDb)`), calls `logAudit(...)`, and invokes `onSaveDb(newDb)`.
4. `App.handleSaveDb` runs `syncInvoices` and `syncBills` (ledger posting), then calls `setDb` and `saveDatabase`.
5. `saveDatabase` writes `JSON.stringify(db)` to `localStorage['shiperp.v1']` and triggers `notifyDbChanged()`, which causes `App.tsx` to re-fetch `cachedDb` and re-render all mounted components and badge counters.
