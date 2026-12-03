# Project Technical & Functional Assessment

This assessment documents verified defects, resolved items, incomplete features, architectural risks, and code quality gaps observed directly from ShipERP's current source files.

---

## 1. Summary Scorecard

| Dimension | Current State | Risk Level |
|---|---|---|
| **Core Maritime & Financial Workflows** | Pre-booking SI `.docx` round-trip, Liner/Charter bookings, SOLAS VGM collection, B/L release gate, invoicing, Vendor Bills (`PV-*`), COA, FX history, Tax & Financial statements are implemented cleanly. | Low–Medium |
| **UI Styling Consistency** | `AccountingView`, `EntityViews`, `FinanceExtraViews`, `BillsView`, `FinancialReportsView`, `ShippingInstructionView`, and core ops views use Tailwind CSS; `OperationsViews`, `AdminViews`, and `#toast` still reference missing legacy CSS classes. | **High** |
| **Security & Persistence** | `localStorage`-only storage, non-persistent in-memory auth session, plaintext DB JSON with password hashes, partial UI-only RBAC on older views. | **Critical** |
| **Financial Integrity** | Vendor Bill settlements auto-post `PV-*` vouchers, whereas Invoice settlements do not auto-post journal entries; `AccountingView` Aging & `DashboardView` sum raw invoice amounts without FX conversion. | **High** |
| **Test & Lint Rigor** | 8/8 calculation unit tests pass (`tsx --test`); 0 component/integration/E2E tests; `"lint"` only runs `tsc --noEmit`. | **High** |

---

## 2. Critical Findings

### CRIT-01: Missing Legacy CSS Rules Affect Remaining `OperationsViews`, `AdminViews` & Toast Banner
- **Status Update:** `AccountingView.tsx`, `EntityViews.tsx`, `FinanceExtraViews.tsx`, `BillsView.tsx`, `FinancialReportsView.tsx`, and `ShippingInstructionView.tsx` now use Tailwind utility classes cleanly.
- **Remaining Scope:** `src/views/OperationsViews.tsx`, `src/views/AdminViews.tsx`, and the toast banner (`<div id="toast">` in `src/App.tsx:356`) still rely on `.card`, `.b`, `.tw`, `.tag`, `.t-ok`, `.t-w`, `.t-r`, and `#toast` from the legacy prototype (`/public/assets/aistudio/ShipERP_4_66db9365.html`), which do not exist in `src/index.css`.
- **Impact:** Cards, buttons, scrollable tables, badges, and `#toast` positioning render unstyled on those remaining screens (`refs`, `refreport`, `ucr`, `storage`, `fees`, `company`, `branches`, `users`, `audit`, `appearance`) and toast popups.

### CRIT-02: Client-Side Only Authentication, Ephemeral Session & Partial RBAC Enforcement
- **Evidence:**
  - All user accounts and SHA-256 hashes (prefixed `'shiperp:'`, falling back to a weak 32-bit integer hash if `!crypto.subtle` in `src/services/db.ts`) are stored in plaintext JSON in `localStorage['shiperp.v1']`.
  - `currentUser` in `src/App.tsx` is stored only in React state; refreshing the browser immediately signs the user out.
  - UI write-guard checks (`canWrite`) are enforced across `ShippingInstructionView`, `BookingsView`, `BlsView`, `AcidView`, `InvoicesView`, `BillsView`, `AccountingView`, `RatesView`, `ClientsView`, and `VendorsView`, as well as `adminOnly`/`hrOnly` Sidebar links, **but** `OperationsViews`, `CostsView`, `InvLayoutView`, and `HrView` still render mutation forms to `'viewer'` role users.
  - Because there is no backend/session boundary, any user with browser DevTools access can read/modify all records in `localStorage`.

---

## 3. High-Severity Findings (Incomplete Features & Financial Bugs)

### HIGH-01: `AcidView` "Print Details Sheet" Is a Toast Stub (`FEAT-06`)
- **Evidence:** `src/App.tsx:451-453` passes an empty/commented-out `onShowDetailsSheet` handler to `AcidView` instead of opening `PrintModal` with a printable customs ACID details sheet.

### HIGH-02 (Resolved): `AccountingView` Receivables Aging Brackets Now Computed Dynamically
- **Resolution:** `src/views/AccountingView.tsx:1077-1086` now computes real `0-30`, `31-60`, `61-90`, and `90+` day buckets from `inv.created_at`. *(See `HIGH-07` below regarding multi-currency summation in the Aging tab.)*

### HIGH-03: `HrView` KPI Performance Bonus Uses Hardcoded Numbers (`FEAT-20`)
- **Evidence:** `src/views/EntityViews.tsx:1758` passes hardcoded `calculateKpiBonus(38, 40, toMinor('250.00'), 85, 30)` for every employee instead of reading `db.kpi` settings and per-employee transaction counts.

### HIGH-04: `FeesView` Ignores Tariff Defaults, Target Context & Fails to Bill Invoices (`FEAT-10`)
- **Evidence:**
  - `App.tsx:150-153` (`handleNavigateToFee`) switches view to `'fees'`, discarding `(type, id)` instead of pre-selecting the booking/B/L in `FeesView`.
  - `src/views/OperationsViews.tsx` initializes `feeAmount` to hardcoded `'75.00'` rather than reading `db.fees` (`FeeTariff`), and `handleApplyFee` writes `FeeLogItem` without generating a fee `Invoice` (`fee_type`).

### HIGH-05: Standalone `StatementsView` Date Range Filter Is Cosmetic Only (`FEAT-12`)
- **Evidence:** `src/views/StatementsView.tsx` passes `startDate` and `endDate` as display header strings to `StatementDoc` without filtering `matchedInvoices` by date. *(Note: `ClientsView` Reports tab `Clients Report` & `Agents Report` do filter invoices by `fromDate`/`toDate`, while its embedded Statement sub-tab passes `fromDate`/`toDate` as header bounds to `StatementDoc`.)*

### HIGH-06: Sales Invoice Settlement Does Not Auto-Post Accounting Journal Entries
- **Evidence:** Settling an invoice in `InvoicesView.tsx:213-222` updates `status = 'paid'` and `paid_on` only without posting a `JournalTransaction` to `db.txns` (whereas Vendor Bill settlement in `BillsView.tsx:255-313` **does** optionally post a `PV-*` outflow voucher).

### HIGH-07: Partial Multi-Currency Summation Without FX Conversion
- **Status Update:** `VendorsView`, `ClientsView`, `BillsView`, `TaxesReportView`, and `FinancialReportsView` now convert all totals to EGP via `convertToEgp`.
- **Remaining Locations:**
  - `src/views/DashboardView.tsx` sums raw `i.amount` across `openInvoices` regardless of `i.currency` and labels the sum `USD`.
  - `src/views/AccountingView.tsx:1081, 1091-1096` sums unpaid `inv.amount` in Receivables Aging without converting currencies via `convertToEgp` and displays `$`.

---

## 4. Medium-Severity Findings (Logic Bugs & UX Defects)

| ID | Location | Status & Issue |
|---|---|---|
| **MED-01** | `src/views/BookingsView.tsx:721-722` | Operator-precedence bug in credit risk filter: `agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name && i.status === 'unpaid'` omits `&& i.status === 'unpaid'` in the `agentRecord` branch, counting paid agent invoices toward credit exposure. |
| **MED-02** | `src/views/BookingsView.tsx:402-407` | **Resolved:** `executeApproveOnDb` now looks up today's USD FX rate via `getRateOfForDate('USD', ...)` (falling back to `'48.50'`). |
| **MED-03** | `src/views/OperationsViews.tsx` (`RefReportView`) | Legacy `RefReportView` matches `i.ref_id === ref.no` / `c.ref_id === ref.no`, whereas `InvoicesView` stores `ref.id` (UUID). *(Fixed in `FinancialReportsView.tsx` `refs` tab, which matches `r.id || r.no`.)* |
| **MED-04** | `src/App.tsx:224-230` | `handlePrintManifest` omits `voyData={db.voy?.[voyageKey]}` when rendering `<ManifestDoc />`, so custom voyage dates/IMO/master data entered in `ManifestView` do not appear in the print modal. |
| **MED-05** | `src/views/AdminViews.tsx` | `CompanyView.handleSave` creates a new `CompanyBrand` object without preserving `brand.logo`, `brand.logo_h`, or `brand.show_doc_logo`, wiping any uploaded/configured logo fields. |
| **MED-06** | `src/views/AdminViews.tsx` & `src/App.tsx` | `AppearanceView` saves selected typography font to `localStorage['shiperp.font']`, but `App.tsx` never reads or applies `shiperp.font` on startup. |
| **MED-07** | Multiple Views (`BookingsView`, `BlsView`, `AccountingView`, `BillsView`, `ShippingInstructionView`, `InvoicesView`, `RatesView`, `OperationsViews`, `AcidView`) | Native `window.alert()` / `window.confirm()` calls violate iFrame runtime constraints and block automated testing. |
| **MED-08** | `src/App.tsx`, `BlsView`, `AcidView`, `InvoicesView`, `OperationsViews` | Some handlers mutate nested objects/arrays inside `db` before shallow-cloning `{ ...db }`, risking React state aliasing with `cachedDb` in `src/services/db.ts`. |
| **MED-09** | `src/views/OperationsViews.tsx`, `src/types/erp.ts` | `ContainerAuditRecord` (`db.audits`) is defined in `erp.ts` and seeded as `[]` in `db.ts`, but `StorageView` (`FEAT-09`) has no UI for physical yard inventory audits. |
| **MED-10** | `src/views/EntityViews.tsx` (`ClientsView`) | **Resolved:** `ClientsView` now provides full Create/Edit inputs for `credit_type`, `credit_days`, `currency`, `credit_limit`, `legal`, `city`, `country`, `acc_email`, and agent `commission`. |
| **MED-11** | `src/views/EntityViews.tsx` (`MastersView`, `FEAT-21`) | Master catalogs view displays static `PORTS_LIST`, `VESSELS_LIST`, and `IMDG_CLASSES` constants rather than `db.m.ports`, `db.m.vessels`, `db.m.dg_goods`, and provides no CRUD editing. |
| **MED-12** | `src/views/FinancialReportsView.tsx:502, 514` | Balance Sheet sums COA `accounts_receivable` / `accounts_payable` balances *plus* unpaid sub-ledger `db.invoices` / `db.bills`; posting opening balances or JVs directly into AR/AP control accounts without reconciling against open sub-ledger items can double-count balances. |

---

## 5. Low-Severity & Tooling Observations

- **LOW-01 (Print Modal Overflow & Dark Class):** `src/components/PrintModal.tsx` applies Tailwind `dark:bg-zinc-900` (relying on OS/`.dark` class rather than `[data-theme="harbor"]`) and wraps `.print-dialog` inside `max-h-[92vh] overflow-hidden`, which can clip multi-page prints in certain browsers.
- **LOW-02 (Unused Dependencies & Prototype Artifact):** `@google/genai`, `express`, `dotenv`, `motion`, and `@types/express` are installed in `package.json` without being used; `/public/assets/aistudio/ShipERP_4_66db9365.html` sits in `public/` and gets bundled into `dist/`. (`jszip` and `tsx` are actively used.)
- **LOW-03 (Branch Scoping Inconsistency):** `AcidView`, `ManifestView`, `StorageView`, `FeesView`, `StatementsView`, `ShippingInstructionView`, `ClientsView`, `VendorsView`, and `HrView` operate globally regardless of `Header`'s `selectedBranch` selector.
- **LOW-04 (Lint vs Typecheck & Missing Test Script):** `package.json` maps `"lint"` to `tsc --noEmit` (no ESLint) and omits `"test": "npx tsx --test src/utils/calculations.test.ts"`.
- **LOW-05 (Spot vs Dated FX in Direct Costs & Trial Balance):** `CostsView`, `BillsView` Direct Costs tab, and `FinancialReportsView` `accountRows` convert foreign amounts using spot `db.rates` rather than historical `rate_history` entries for the transaction date.
