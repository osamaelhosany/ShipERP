# System Architecture

## 1. Architectural Pattern
ShipERP is a **100% client-side, local-first Single Page Application (SPA)**. Although `package.json` includes `express`, `dotenv`, and `@google/genai`, there is currently **no backend server (`server.ts`), no REST/GraphQL API layer, and no runtime AI service calls**. All business logic, authentication hashing, document numbering, persistence, and print rendering execute directly inside the browser.

```mermaid
flowchart TB
    subgraph Browser["Browser Runtime (Client-Side SPA)"]
        Main["src/main.tsx\nMount <App />"]
        App["src/App.tsx\nRoot State, View Router, Print Orchestrator, Toast"]
        Auth["LoginScreen.tsx\nSHA-256 Auth & Password Reset"]
        Nav["Sidebar.tsx + Header.tsx\nRBAC Nav, Branch Filter, Theme Switcher"]
        Views["Feature Views\n(15 modules in src/views/*.tsx)"]
        Calc["src/utils/calculations.ts\nPure Financial & Deadline Math"]
        Docx["src/utils/docxHelper.ts\nOOXML .docx Generator & Parser (jszip)"]
        Docs["PrintModal.tsx + src/components/documents/*.tsx\nPrint-Ready Maritime & Accounting Docs"]
        DB["src/services/db.ts\nIn-Memory Cache + Pub/Sub + Seeding"]
        LS[("Browser localStorage\nshiperp.v1, shiperp.theme,\nshiperp.font, shiperp.dopen")]
        WebAPIs["Browser Web APIs\ncrypto.subtle, window.print,\nDOMParser, Blob"]
    end

    ExtNafeza["External Link:\nhttps://www.nafeza.gov.eg/en"]

    Main --> App
    App -->|unauthenticated| Auth
    App -->|authenticated| Nav
    App -->|active view| Views
    App -->|print trigger| Docs
    Views --> Calc
    Views --> Docx
    Views -->|onSaveDb(newDb)| App
    App -->|saveDatabase(db)| DB
    DB <-->|JSON serialize/parse| LS
    DB -->|subscribeToDb()| App
    Auth --> DB
    Docs --> WebAPIs
    Docx --> WebAPIs
    Views --> WebAPIs
    Views -.->|target=_blank link| ExtNafeza
```

---

## 2. Frontend Architecture
- **Root State Container (`src/App.tsx`):**
  - Holds `db: ShipERPDatabase | null`, `currentUser: User | null`, `currentView: ViewKey`, `selectedBranch: string`, `currentTheme: string`, `prefillSi: Partial<ShippingInstructionDoc> | null`, `toastMessage: string | null`, and `printDoc`.
  - Uses conditional state-based view switching (`currentView === 'dashboard'`, etc.) rather than URL-based routing (`react-router` is not installed).
  - Subscribes to `subscribeToDb()` from `src/services/db.ts` on mount so any `saveDatabase()` call triggers a shallow state refresh (`setDb({ ...updated })`).
- **Component Hierarchy:**
  - **Shell:** `Sidebar` (fixed left on `md+`, stacked on mobile) + `main` viewport containing `Header` and active `*View`.
  - **Views (`src/views/`):** Each view receives `db`, `user`, `selectedBranch` (most views), and `onSaveDb(newDb)` (plus view-specific callbacks like `onPrintBooking`, `onPrintVgm`, `onPrintBl`, `onPrintInvoice`, `onPrintBill`, `onPrintManifest`, `onPrintStatement`, `onUseForBooking`, `onNavigateToFee`, `onNotify`).
  - **Pure Utilities (`src/utils/calculations.ts` & `src/utils/docxHelper.ts`):** Stateless minor-unit integer arithmetic (`toMinor`/`fromMinor`), tariff/charter freight, TEU calculation, VAT totals, spot and date-by-date FX conversion (`getRateOfForDate`), net profit waterfall, Nafeza ACID deadlines, KPI bonus evaluation, and browser-based `.docx` OOXML generation & parsing via `jszip`.
  - **Print Subsystem (`src/components/PrintModal.tsx` & `src/components/documents/`):** Renders standardized HTML/Tailwind/CSS `.bl` document sheets (B/L, Invoice, Booking Advice, VGM Certificate, Vendor Bill, Manifest, Statement, Tax & Financial Reports) inside a modal and invokes `window.print()`, where `@media print` in `src/index.css` hides the app shell and prints `.print-dialog` exclusively.

---

## 3. Backend & Database Architecture
- **Backend Architecture:** **None implemented.** The Vite dev server (`npm run dev`) serves static frontend assets on port `3000`. There is no Express server file or `/api/*` endpoint.
- **Database Architecture (`src/services/db.ts`):**
  - Acts as a singleton document-store adapter over `localStorage` under key `shiperp.v1`.
  - Maintains a module-level `cachedDb: ShipERPDatabase | null` cache and a `Set<() => void>` listener registry (`subscribeToDb` / `notifyDbChanged`).
  - On first launch (or if `shiperp.v1` is missing/invalid/wrong `schema_version`), `createInitialDatabase()` seeds a complete relational-style JSON document containing branches (`ALY`, `DAM`), default admin user, ports, vessels, containers, tariffs, exchange rates & dated FX history (`rate_history`), service items, storage locations, DG goods, sample customers/agents/vendors, Chart of Accounts covering all 6 account types (`bank_boxes`, `accounts_receivable`, `accounts_payable`, `expenses`, `fixed_assets`, `equities`), a sample `VendorBill`, fee tariff, company branding, invoice template, and 1 complete end-to-end sample shipment (`REF`, `UCR`, `BKG`, `INV`, `BL`, `ContainerMove`). `loadDatabase()` also backfills `bills`, `rate_history`, and `shipping_instructions` when loading older persisted snapshots.
  - Document serial numbers are generated deterministically via `seq(db, prefix, branchCode)` formatted as `{CODE}-{BRANCH}-{YYYY}-{00001}` (`BKG`, `BL`, `INV`, `BILL`, `SI`, `SD`, `JV`, `PV`, `REF`, `UCR`, `EMP`).

---

## 4. External Integrations & AI Services
- **External Integrations:** No programmatic API integrations exist. `AcidView.tsx` includes a static external anchor link to `https://www.nafeza.gov.eg/en`.
- **AI Services:** **None implemented.** Although `metadata.json` declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`, `.env.example` documents `GEMINI_API_KEY`, and `package.json` includes `@google/genai`, zero files in `src/` import or invoke Gemini models.

---

## 5. Authentication & Authorization Flow
Authentication is **client-side only**:
1. On initial seed, `adminPass` is hashed via `hashPassword('Admin@123')` using Web Crypto `SHA-256` with static prefix `'shiperp:'` (falling back to a simple 32-bit integer hash if `crypto.subtle` is unavailable, e.g., non-HTTPS origins).
2. `LoginScreen.tsx` hashes user-entered password and compares against `user.pass` in `db.users` (also requiring `user.active === true`).
3. If `user.must_change === true` (default for newly created or password-reset users in `UsersView`), `LoginScreen` intercepts login and requires setting an 8+ character password, updating `db.users` via `onUpdateUserPassword`.
4. Session state (`currentUser`) lives strictly in React memory (`useState` in `App.tsx`); refreshing the browser logs the user out.
5. **Authorization (RBAC):** Checked at the UI layer:
   - `Sidebar.tsx` hides `adminOnly` items (`company`, `branches`, `users`, `audit`) unless `user.role === 'admin'`, and `hrOnly` (`hr`) unless `user.role` is `'admin'` or `'hr'`.
   - `BookingsView`, `BlsView`, `AcidView` compute `canWrite` (`admin` or `ops`); `InvoicesView` computes `canWrite` (`admin` or `finance`).
   - Branch access filters records via `user.branches` for non-admin users.

```mermaid
sequenceDiagram
    actor U as User
    participant L as LoginScreen
    participant DB as services/db.ts
    participant App as App.tsx

    U->>L: Enter email + password
    L->>DB: hashPassword(password) [SHA-256 "shiperp:" + p]
    DB-->>L: hex digest
    L->>L: Match db.users (email, active, pass)
    alt Invalid or inactive
        L-->>U: Show error message
    else must_change === true
        L-->>U: Prompt for new password (>= 8 chars)
        U->>L: Submit new password
        L->>DB: hashPassword(newPassword)
        L->>App: onUpdateUserPassword(userId, newHash)
        App->>DB: saveDatabase(nextDb)
        L->>App: onLoginSuccess(updatedUser)
    else Valid login
        L->>App: onLoginSuccess(user)
        App-->>U: Render Sidebar + Header + DashboardView
    end
```

---

## 6. Data Flow Between Components
ShipERP uses **unidirectional state updates over a shared mutable/shallow-cloned `ShipERPDatabase` snapshot**:
1. `App.tsx` loads `db` on mount via `loadDatabase()`.
2. Views read arrays (`db.bookings`, `db.bls`, `db.invoices`, etc.) directly from the `db` prop.
3. On user mutation (form submit, status transition, payment, reconciliation lock), the view constructs a new top-level `newDb` object (note: some views mutate nested objects in-place on `{ ...db }` before calling `onSaveDb(newDb)`), calls `logAudit(...)`, and invokes `onSaveDb(newDb)`.
4. `App.handleSaveDb` calls `setDb(newDb)` and `saveDatabase(newDb)`.
5. `saveDatabase` writes `JSON.stringify(db)` to `localStorage['shiperp.v1']` and triggers `notifyDbChanged()`, which causes `App.tsx` to re-fetch `cachedDb` and re-render all mounted components and badge counters.
