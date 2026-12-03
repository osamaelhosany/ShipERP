# Development Roadmap

This prioritized roadmap addresses ShipERP's remaining verified defects first, hardens security and cross-module financial consistency next, and prepares the application for backend multi-user production deployment.

---

## Phase 1: Immediate Stabilization & Bug Fixes (Sprint 1 — 1 Week)

**Goal:** Finish Tailwind CSS migration on remaining legacy views, fix verified logic/data bugs, and unblock clean iframe operation.

1. **Finish Legacy CSS Cleanup (`CRIT-01`):**
   - Migrate `src/views/OperationsViews.tsx`, `src/views/AdminViews.tsx`, and `#toast` in `src/App.tsx` from unstyled `.card`, `.b`, `.tw`, `.tag*`, and `#toast` rules to Tailwind utility classes + `--sf`/`--ln`/`--ac` CSS variables.
2. **Fix Remaining Verified Logic & Data Bugs (`MED-01`, `MED-03`..`MED-06`):**
   - Fix operator precedence in `BookingsView.tsx:721-722`: `(agentRecord ? (i.agent_id === agentRecord.id && i.status === 'unpaid') : ...)`.
   - Match both `ref.id` and `ref.no` in legacy `RefReportView` (`OperationsViews.tsx`), matching `FinancialReportsView.tsx`.
   - Pass `voyData={db.voy?.[voyageKey]}` in `App.tsx:224-230` (`handlePrintManifest`).
   - Spread existing `brand` (`{ ...db.brand, name, tag, ... }`) in `CompanyView.handleSave` (`AdminViews.tsx`).
   - Restore `localStorage['shiperp.font']` on startup in `App.tsx`.
3. **Eliminate Native `alert()` / `confirm()` (`MED-07`):**
   - Replace browser blocking dialogs across `BookingsView`, `BlsView`, `AccountingView`, `BillsView`, `ShippingInstructionView`, `InvoicesView`, `RatesView`, `OperationsViews`, and `AcidView` with in-app toast errors and accessible confirmation modals.
4. **Fix Print Dialog Styling (`LOW-01`):**
   - Ensure `@media print` resets `max-height: none; overflow: visible;` on modal containers and replace `dark:bg-zinc-900` with CSS variables.

---

## Phase 2: Complete Partial Features & Financial Integrity (Sprint 2 — 1–2 Weeks)

**Goal:** Finish remaining stubbed views and unify cross-module financial automation.

1. **Multi-Currency Consistency (`HIGH-07`, `LOW-05`):**
   - Standardize `DashboardView` open receivables KPI and `AccountingView` Receivables Aging tab (`toMinor(inv.amount)`) to convert foreign invoices to EGP via `convertToEgp` (or group totals by currency) instead of summing mixed currencies as `$`.
   - Use `getRateOfForDate` for Direct Costs and Journal Entries by transaction date.
2. **Auto-Post Sales Invoice Receipts (`HIGH-06`):**
   - Add a **Record Payment** modal on `InvoicesView` (mirroring `BillsView` **Pay Bill**) to select a `Bank and Boxes` account and automatically post a `RV-*` / `JV-*` inflow `JournalTransaction` (`dir: 'in'`).
3. **Wire Statement Date Filtering & Reconcile Duplicate Views (`HIGH-05`):**
   - Filter `matchedInvoices` by `startDate` and `endDate` inside `StatementDoc` / `StatementsView`.
4. **Complete Fees & Navigation Context (`HIGH-04`):**
   - Pass structured target selection state (`{ type, id }`) from `App.tsx` to `FeesView`, default fee amounts from `db.fees` (`FeeTariff`), and optionally generate a fee `Invoice` (`fee_type`).
5. **Build `AcidDetailsDoc` Print View (`HIGH-01`):**
   - Replace the commented-out `onShowDetailsSheet` handler in `App.tsx:451` with a printable Nafeza ACID compliance summary inside `PrintModal`.
6. **Complete HR KPI & Yard Audits (`HIGH-03`, `MED-09`, `MED-11`):**
   - Drive `HrView` KPI calculations from `db.kpi` and real per-employee activity metrics (`created_by`), and expose `db.kpi` editing UI.
   - Add physical yard inventory count UI in `StorageView` writing `ContainerAuditRecord` (`db.audits`).
   - Wire `MastersView` to `db.m.*` with CRUD support.

---

## Phase 3: Backend Architecture, Security & Real Persistence (Sprints 3–4 — 3–4 Weeks)

**Goal:** Move from single-browser prototype to multi-user production ERP.

1. **Create Express Server (`server.ts`) & Persistent Database:**
   - Leverage the installed `express` and `dotenv` packages in `server.ts` (mounting `vite.middlewares` in dev), backed by PostgreSQL or Cloud SQL / Firestore.
   - Remove plaintext password hashes and seed credentials from client memory (`src/services/db.ts`), replacing SHA-256 client hashing with server-side `argon2`/`bcrypt` + signed HTTP-only session cookies or JWTs.
2. **Enforce Server-Side & Complete Client-Side RBAC (`CRIT-02`):**
   - Enforce `user.role` and `user.branches` authorization on every backend route and hide write controls across legacy views (`OperationsViews`, `CostsView`, `InvLayoutView`, `HrView`) for `viewer` users.
3. **Immutable Audit & State Mutations (`MED-08`):**
   - Migrate to immutable state updates backed by backend audit logging without the 200-entry array cap.
4. **Optional AI & Customs Integrations:**
   - If utilizing `@google/genai` and `GEMINI_API_KEY` (declared in `metadata.json`), implement server-side `/api/*` endpoints (e.g., unstructured PDF/Word SI parsing or HS-code classification) strictly behind authenticated backend routes.
   - Explore Nafeza ACI API integration to automate 19-digit ACID verification and manifest status sync.

---

## Phase 4: Testing Automation, Cleanup & CI/CD (Ongoing)

1. Add `"test": "npx tsx --test src/utils/calculations.test.ts"` to `package.json` and expand unit tests to cover `getRateOfForDate`, `convertToEgp`, `docxHelper.ts` round-trip generation/parsing, and `src/services/db.ts`.
2. Add Vitest + React Testing Library tests for `ShippingInstructionView`, `BookingsView` (`.docx` upload, Submit/Approve, VGM modal), `BlsView` (cargo release gate), `InvoicesView`, `BillsView` (`PV-*` posting), and `FinancialReportsView`.
3. Add ESLint configuration alongside `tsc --noEmit`.
4. Remove unused prototype file `/public/assets/aistudio/ShipERP_4_66db9365.html` and unused npm dependencies (`motion`, etc. if not adopted).
5. Add GitHub Actions / Cloud Build CI pipeline running `npm run lint`, `npm test`, and `npm run build`.
