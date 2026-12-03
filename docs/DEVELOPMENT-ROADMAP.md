# Development Roadmap

This prioritized roadmap addresses ShipERP's verified defects first, hardens security and financial consistency next, and prepares the application for backend multi-user production deployment.

---

## Phase 1: Immediate Stabilization & Bug Fixes (Sprint 1 — 1 Week)

**Goal:** Eliminate broken UI styling, fix verified logic/data bugs, and unblock clean iframe operation.

1. **Restore Missing Legacy CSS Rules (`CRIT-01`):**
   - Either add `.card`, `.b`, `.tw`, `.tag`, `.t-ok`, `.t-w`, `.t-r`, and `#toast` definitions to `src/index.css` using `--sf`, `--ln`, `--ac`, `--ok`, `--rd`, `--ac2` CSS variables, **or** migrate `OperationsViews`, `FinanceExtraViews`, `EntityViews`, `AdminViews`, `AccountingView`, and `#toast` to Tailwind utility classes.
2. **Fix Verified Logic & Data Bugs (`MED-01`..`MED-06`, `MED-10`):**
   - Fix operator precedence in `BookingsView.tsx:331`: `(agentRecord ? (i.agent_id === agentRecord.id && i.status === 'unpaid') : ...)`.
   - Replace hardcoded `'48.50'` in `BookingsView.tsx:375` with `String(getRateOf('USD', db.rates || []) || 48.50)`.
   - Match both `ref.id` and `ref.no` in `RefReportView` (`OperationsViews.tsx:266, 276`).
   - Pass `voyData={db.voy?.[voyageKey]}` in `App.tsx:172` (`handlePrintManifest`).
   - Spread existing `brand` (`{ ...db.brand, name, tag, ... }`) in `CompanyView.handleSave` (`AdminViews.tsx:45`).
   - Restore `localStorage['shiperp.font']` on startup in `App.tsx`.
   - Expose `creditLimit` input in `ClientsView` (`EntityViews.tsx`).
3. **Eliminate Native `alert()` / `confirm()` (`MED-07`):**
   - Replace browser blocking dialogs in `BookingsView`, `BlsView`, `AccountingView`, `OperationsViews`, and `AcidView` with in-app toast errors and accessible confirmation modals.
4. **Fix Print Dialog Styling (`LOW-01`):**
   - Ensure `@media print` resets `max-height: none; overflow: visible;` on modal containers and replace `dark:bg-zinc-900` with CSS variables.

---

## Phase 2: Complete Partial Features & Financial Integrity (Sprint 2 — 1–2 Weeks)

**Goal:** Finish stubbed views and ensure cross-module financial accuracy.

1. **Complete Receivables Aging (`HIGH-02`):** Implement real `31-60`, `61-90`, and `90+` day bucket calculation in `AccountingView.tsx` matching `StatementDoc.tsx`.
2. **Wire Statement Date Filtering (`HIGH-05`):** Filter `matchedInvoices` by `startDate` and `endDate` in `StatementsView.tsx`.
3. **Complete Fees & Navigation Context (`HIGH-04`):** Pass structured target selection state (`{ type, id }`) from `App.tsx` to `FeesView`, default fee amounts from `db.fees` (`FeeTariff`), and optionally generate a fee `Invoice` (`fee_type`).
4. **Build `AcidDetailsDoc` Print View (`HIGH-01`):** Replace the `onShowDetailsSheet` toast stub in `App.tsx:318` with a printable Nafeza ACID compliance summary inside `PrintModal`.
5. **Auto-Post Invoice Settlements & FX Consistency (`HIGH-06`, `HIGH-07`):**
   - Prompt/post a corresponding `JournalTransaction` (`dir: 'in'`, `invoice_id`) when an invoice is settled in `InvoicesView`.
   - Standardize `DashboardView`, `VendorsView`, and `AccountingView` receivables totals using `convertToEgp` (or group totals by currency) rather than summing mixed currencies with `$`.
6. **Complete HR KPI & Yard Audits (`HIGH-03`, `MED-09`, `MED-11`):**
   - Drive `HrView` KPI calculations from `db.kpi` and real per-employee activity metrics (Bookings/B/Ls/Invoices `created_by`), and expose `db.kpi` editing UI.
   - Add physical yard inventory count UI in `StorageView` writing `ContainerAuditRecord` (`db.audits`).
   - Wire `MastersView` to `db.m.*` with CRUD support.

---

## Phase 3: Backend Architecture, Security & Real Persistence (Sprints 3–4 — 3–4 Weeks)

**Goal:** Move from single-browser prototype to multi-user production ERP.

1. **Create Express Server (`server.ts`) & Persistent Database:**
   - Leverage the already-installed `express` and `dotenv` packages in `server.ts` (mounting `vite.middlewares` in dev), backed by PostgreSQL or Firestore (or Cloud SQL).
   - Remove plaintext password hashes and seed credentials from client memory (`src/services/db.ts`), replacing SHA-256 client hashing with server-side `argon2`/`bcrypt` + signed HTTP-only session cookies or JWTs.
2. **Enforce Server-Side & Complete Client-Side RBAC (`CRIT-02`):**
   - Enforce `user.role` and `user.branches` authorization on every backend route and consistently hide write controls across all 26 UI views for `viewer` and unauthorized roles.
3. **Immutable Audit & State Mutations (`MED-08`):**
   - Migrate to immutable state updates or TanStack Query mutations backed by backend audit logging without the 200-entry array cap.
4. **Optional AI & Customs Integrations:**
   - If utilizing `@google/genai` and `GEMINI_API_KEY` (declared in `metadata.json`), implement server-side `/api/*` endpoints (e.g., B/L cargo/HS-code extraction or document parsing) strictly behind authenticated backend routes.
   - Explore Nafeza ACI API integration to automate 19-digit ACID verification and manifest status sync.

---

## Phase 4: Testing Automation, Cleanup & CI/CD (Ongoing)

1. Add `"test": "node --test src/utils/calculations.test.ts"` to `package.json` and expand unit tests to cover `getRateOf`, `convertToEgp`, and `src/services/db.ts`.
2. Add Vitest + React Testing Library tests for `LoginScreen`, `BookingsView` (credit risk & invoicing), `BlsView` (cargo release gate), and `InvoicesView`.
3. Add ESLint configuration alongside `tsc --noEmit`.
4. Remove unused prototype file `/public/assets/aistudio/ShipERP_4_66db9365.html` and unused npm dependencies (`motion`, etc. if not adopted).
5. Add GitHub Actions / Cloud Build CI pipeline running `npm run lint`, `npm test`, and `npm run build`.
