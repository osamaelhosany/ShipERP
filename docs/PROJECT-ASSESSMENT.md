# Project Technical & Functional Assessment

This assessment documents verified defects, incomplete features, architectural risks, and code quality gaps discovered directly from inspecting ShipERP's current source files.

---

## 1. Summary Scorecard

| Dimension | Current State | Risk Level |
|---|---|---|
| **Core Maritime Workflows** | Liner/charter bookings, B/L release gate, invoicing, ACID tracking, and print templates are functionally rich and cleanly modeled. | Low–Medium |
| **UI Styling Consistency** | Tailwind views look polished, while views using legacy `.card`/`.b`/`.tw`/`.tag` classes lack CSS rules in `src/index.css`. | **Critical** |
| **Security & Persistence** | `localStorage`-only storage, non-persistent in-memory auth session, plaintext DB JSON with password hashes, partial UI-only RBAC. | **Critical** |
| **Financial Integrity** | Invoice payments do not auto-post journal entries; multi-currency totals sometimes sum raw numbers; aging tab hardcodes `$0.00`. | **High** |
| **Test & Lint Rigor** | 8/8 calculation unit tests pass; 0 component/integration/E2E tests; `"lint"` only runs `tsc --noEmit`. | **High** |

---

## 2. Critical Findings

### CRIT-01: Missing Legacy CSS Rules Break Layout & Styling Across 5 View Modules + Toast Banner
- **Evidence:** `src/views/OperationsViews.tsx`, `src/views/FinanceExtraViews.tsx`, `src/views/EntityViews.tsx`, `src/views/AdminViews.tsx`, `src/views/AccountingView.tsx`, and the toast banner (`<div id="toast">` in `src/App.tsx:241`) rely on `.card`, `.b`, `.tw`, `.tag`, `.t-ok`, `.t-w`, `.t-r`, and `#toast` carried over from the legacy HTML prototype (`/public/assets/aistudio/ShipERP_4_66db9365.html`).
- **Root Cause:** `src/index.css` contains only Tailwind v4 import, `:root[data-theme]` tokens, `body`, `.bl*` document print styles, and `@media print`. None of the legacy `.card`/`.b`/`.tw`/`.tag*`/`#toast` rules exist in `src/index.css`.
- **Impact:** Primary submit buttons (`.b`), cards (`.card`), scrollable tables (`.tw`), status badges (`.tag*`), and `#toast` notifications render without card surfaces, button styling, or toast positioning on those 17 views.

### CRIT-02: Client-Side Only Authentication, Ephemeral Session & Partial RBAC Enforcement
- **Evidence:**
  - All user accounts and SHA-256 hashes (prefixed `'shiperp:'`, falling back to a weak 32-bit integer hash if `!crypto.subtle` in `src/services/db.ts:81-98`) are stored in plaintext JSON in `localStorage['shiperp.v1']`.
  - `currentUser` in `src/App.tsx:39` is stored only in React state; refreshing the browser immediately signs the user out.
  - Role permissions are enforced only in UI visibility (`Sidebar.tsx:178-182` hides `adminOnly`/`hrOnly` items) and inside four views (`BookingsView`, `BlsView`, `AcidView`, `InvoicesView` check `canWrite`). Views such as `OperationsViews`, `FinanceExtraViews`, `AccountingView`, and `EntityViews` expose mutation forms even to `'viewer'` role users.
  - Because `loadDatabase()` has no multi-user backend or session boundary, any user with browser DevTools access can read/modify all records and password hashes.

---

## 3. High-Severity Findings (Incomplete Features & Financial Bugs)

### HIGH-01: `AcidView` "Print Details Sheet" Is a Toast Stub (`FEAT-06`)
- **Evidence:** `src/App.tsx:318-320` passes `onShowDetailsSheet={(acid) => notify(...)}` to `AcidView`. Clicking the action displays a toast notification instead of opening `PrintModal` with a printable customs ACID details sheet.

### HIGH-02: `AccountingView` Receivables Aging Hardcodes `$0.00` for Overdue Brackets (`FEAT-14`)
- **Evidence:** `src/views/AccountingView.tsx:647-656` places `100%` of every customer's unpaid invoice total into `Current (0-30d)` and hardcodes `$0.00` into `31 - 60 Days`, `61 - 90 Days`, and `90+ Days` (whereas `src/components/documents/StatementDoc.tsx` computes age brackets dynamically from `created_at`).

### HIGH-03: `HrView` KPI Performance Bonus Uses Hardcoded Numbers (`FEAT-20`)
- **Evidence:** `src/views/EntityViews.tsx:441-442` passes hardcoded `calculateKpiBonus(38, 40, toMinor('250.00'), 85, 30)` for every employee instead of reading `db.kpi` settings and per-employee transaction counts.

### HIGH-04: `FeesView` Ignores Tariff Defaults, Target Context & Fails to Bill Invoices (`FEAT-10`)
- **Evidence:**
  - `App.tsx:101-104` (`handleNavigateToFee`) switches view to `'fees'` and shows a toast, discarding `(type, id)` instead of pre-selecting the booking/B/L in `FeesView`.
  - `src/views/OperationsViews.tsx:597-601` initializes `feeAmount` to hardcoded `'75.00'` rather than reading `db.fees` (`FeeTariff`), and `handleApplyFee` writes `FeeLogItem` without generating a fee `Invoice` (`fee_type`).

### HIGH-05: `StatementsView` Date Range Filter Is Cosmetic Only (`FEAT-12`)
- **Evidence:** `src/views/StatementsView.tsx:38-48` captures `startDate` and `endDate` and passes them as display header strings to `StatementDoc`, but `matchedInvoices` never filters `i.created_at` against `startDate`/`endDate`.

### HIGH-06: Invoice Settlement Does Not Auto-Post Accounting Journal Entries
- **Evidence:** Settling an invoice in `InvoicesView.tsx` sets `status = 'paid'` and `paid_on`, while `AccountingView` (`db.txns`) maintains manual cash/bank journal vouchers independently without automatic debit/credit reconciliation.

### HIGH-07: Multi-Currency Amounts Summed Without FX Conversion & Mislabeled as USD
- **Evidence:**
  - `src/views/DashboardView.tsx:35, 205, 219` sums raw `i.amount` across all `openInvoices` regardless of `i.currency` and labels the sum `USD`.
  - `src/views/EntityViews.tsx:258, 264` sums `db.costs` amounts per vendor without converting currencies and displays `$`.
  - `src/views/AccountingView.tsx:647, 651` sums unpaid invoices with `$` prefix without currency grouping or FX conversion.

---

## 4. Medium-Severity Findings (Logic Bugs & UX Defects)

| ID | Location | Issue |
|---|---|---|
| **MED-01** | `src/views/BookingsView.tsx:331` | Operator-precedence bug in credit risk filter: `agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name && i.status === 'unpaid'` omits `&& i.status === 'unpaid'` in the `agentRecord` branch, counting already-paid agent invoices toward credit exposure. |
| **MED-02** | `src/views/BookingsView.tsx:375` | Confirming a booking hardcodes invoice FX `rate: '48.50'` instead of reading `getRateOf('USD', db.rates)`. |
| **MED-03** | `src/views/OperationsViews.tsx:266, 276` | `RefReportView` matches invoices/costs via `i.ref_id === ref.no` / `c.ref_id === ref.no`, whereas `InvoicesView` stores `ref.id` (UUID) in `ref_id`. Direct invoices/costs linked via UUID only match if also linked through `booking_id`. |
| **MED-04** | `src/App.tsx:172-180` | `handlePrintManifest` omits `voyData={db.voy?.[voyageKey]}` when rendering `<ManifestDoc />`, so custom voyage dates/IMO/master data entered in `ManifestView` do not appear in the print modal. |
| **MED-05** | `src/views/AdminViews.tsx:45-52` | `CompanyView.handleSave` creates a new `CompanyBrand` object without preserving `brand.logo`, `brand.logo_h`, or `brand.show_doc_logo`, wiping any uploaded/configured logo fields. |
| **MED-06** | `src/views/AdminViews.tsx:507-519` & `src/App.tsx` | `AppearanceView` saves selected typography font to `localStorage['shiperp.font']`, but `App.tsx` never reads or applies `shiperp.font` on startup. |
| **MED-07** | `BookingsView`, `BlsView`, `AccountingView`, `OperationsViews`, `AcidView` | Native `window.alert()` / `window.confirm()` calls violate iFrame runtime constraints and block automated testing. |
| **MED-08** | `src/App.tsx`, `BookingsView`, `BlsView`, `AcidView`, `InvoicesView` | Views sometimes mutate nested objects/arrays inside `db` before shallow-cloning `{ ...db }`, risking React state aliasing with `cachedDb` in `src/services/db.ts`. |
| **MED-09** | `src/views/OperationsViews.tsx`, `src/types/erp.ts` | `ContainerAuditRecord` (`db.audits`) is defined in `erp.ts` and seeded as `[]` in `db.ts`, but `StorageView` (`FEAT-09`) has no UI for physical yard inventory audits. |
| **MED-10** | `src/views/EntityViews.tsx:31, 66-112` | `ClientsView` initializes `creditLimit` state (`'50000.00'`) and saves it on add, but omits an input field for `creditLimit` in the form JSX. |
| **MED-11** | `src/views/EntityViews.tsx` (`MastersView`, `FEAT-21`) | Master catalogs tab (`MastersView`) displays static `PORTS_LIST`, `VESSELS_LIST`, and `IMDG_CLASSES` constants rather than `db.m.ports`, `db.m.vessels`, `db.m.dg_goods`, and provides no CRUD editing. |

---

## 5. Low-Severity & Tooling Observations

- **LOW-01 (Print Modal Overflow & Dark Class):** `src/components/PrintModal.tsx:21, 47` applies Tailwind `dark:bg-zinc-900` (which relies on OS/`.dark` class rather than `[data-theme="harbor"]`) and wraps `.print-dialog` inside `max-h-[92vh] overflow-hidden`, which can clip multi-page prints in certain browsers.
- **LOW-02 (Unused Dependencies & Prototype Artifact):** `@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, and `tsx` are installed in `package.json` without being used; `/public/assets/aistudio/ShipERP_4_66db9365.html` sits in `public/` and gets bundled into `dist/`.
- **LOW-03 (Branch Scoping Inconsistency):** `AcidView`, `ManifestView`, `StorageView`, `FeesView`, `StatementsView`, `ClientsView`, `VendorsView`, and `HrView` display global records regardless of `Header`'s `selectedBranch` selector.
- **LOW-04 (Lint vs Typecheck & Missing Test Script):** `package.json` maps `"lint"` to `tsc --noEmit` (no ESLint) and omits `"test": "node --test src/utils/calculations.test.ts"`.
