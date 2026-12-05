# Project Technical & Functional Assessment

This assessment lists verified defects, resolved items, incomplete features, architectural risks and shipping-industry gaps, checked against the current source. File and line references are to `src/` unless stated. Last reviewed with the accounting and release fixes of 5 December 2026 (CRIT-03, CRIT-04, HIGH-08 to HIGH-11 resolved).

---

## 1. Summary Scorecard

| Dimension | Current State | Risk Level |
|---|---|---|
| **Core maritime workflows** | SI (.docx and fillable PDF), liner/charter bookings, VGM, 7-section B/L with container lines, manifest, ACID with CargoX and delivery-order steps, references, storage, fees. | Low–Medium |
| **Financial integrity** | One double-entry EGP ledger. Invoices, receipts, notes, bills, payments, cheques, bank and treasury movements, custodies, commissions and depreciation all post journals. P&L, balance sheet and VAT return are built from the ledger, and a period lock closes past months. Remaining gap: direct costs are not posted. | Medium |
| **Access control** | Department access centralised in `utils/roles.ts`; most write screens guarded. Some screens have no write guard. Finance can approve fees and pay commissions. | Medium |
| **Security & persistence** | `localStorage` only, session in React state, no server. Demo users only in a demo build. | **Critical** for production |
| **Tests & tooling** | 29 unit-test files (147 tests) covering every domain module; no `test` script, no component/E2E tests, no CI; `npm install` fails without `--legacy-peer-deps`. | Medium |
| **Shipping-industry coverage** | Strong on Egyptian ACID tracking; missing e-invoicing, D&D, EDI messages and Nafeza file generation (section 6). | **High** for go-live in Egypt |

---

## 2. Critical Findings

### CRIT-01 (Resolved): Legacy CSS classes migrated to Tailwind 4
`OperationsViews.tsx`, `AdminViews.tsx` and the toast in `App.tsx` no longer use the undefined `.card`, `.b`, `.tw`, `.tag`, `.t-*` or `#toast` rules.

### CRIT-02: Client-side only authentication and storage
- Users and SHA-256 password hashes live in plain JSON in `localStorage['shiperp.v1']`; without `crypto.subtle` (plain HTTP) the hash falls back to a weak 32-bit value (`services/db.ts`).
- `currentUser` is React state only (`App.tsx:116`), so a refresh signs the user out.
- Anyone with DevTools can read or change every record, including posted journals.

### CRIT-03 (Resolved): Demo users and a known reset password in every install
`seedDemoUsers` runs only in a demo build (`VITE_DEMO=true`, `utils/demo.ts`); a normal install gets the single admin, who must change the password at first sign-in, and the login screen shows no credentials. Users › Reset password and new users get a random one-time password (`tempPassword`) with forced change. Databases that already hold the demo users keep them: disable them in Users.

### CRIT-04 (Resolved): Accounting period lock
Accounting › Chart of accounts › **Period close** sets `db.period_lock`. `postEntry` and `reverseEntry` refuse dates on or before the close date, and saving an invoice or bill dated in a closed period is refused (`utils/periodLock.ts`). Finance or admin closes; only admin reopens, with a reason; all changes are audited.

---

## 3. High-Severity Findings

### HIGH-01 (Resolved): ACID details sheet prints
The ACID screen now opens a printable details sheet instead of a toast.

### HIGH-02 (Resolved): Aging buckets are real
Aging is built from open documents with due dates (`receivables.ts` `AGING_BUCKETS`, `agingBucket`).

### HIGH-03 (Resolved): KPI bonus uses real settings
`HrView` scorecards use `hr.ts` (`kpiScore`, `scorecards`, `suggestKpiActual`) instead of hard-coded numbers.

### HIGH-04 (Resolved): Fees use tariffs and raise invoices
`fees.ts` reads the tariff (`tariffFor`), works out timing against manifest filing (`feeTiming`) and builds the fee invoice (`feeInvoice`).

### HIGH-05: Statements date filter is still cosmetic (`FEAT-12`)
`views/StatementsView.tsx:39-71` passes `startDate`/`endDate` to `StatementDoc` as header text but `matchedInvoices` is not filtered by date. The ledger-based `partyStatement` in `receivables.ts` supports a range; the standalone screen should use it.

### HIGH-06 (Resolved): Receipts post to the ledger
`recordReceipt` posts `RV` journals and allocates to invoices and debit notes; invoices post `SJ` through `syncInvoices`.

### HIGH-07 (Resolved): Dashboard and aging convert currencies
`dashboard.ts` and the receivables aging work in EGP at the document rate.

### HIGH-08 (Resolved): Financial statements are ledger-driven
`utils/statements.ts` builds the P&L from revenue, COGS and expense postings in the period and the balance sheet from asset, liability and equity balances at the end date, with earnings closed into equity. Any difference (unbalanced openings, legacy movements) is shown. Overhead allocation was removed from the statements (it stays in reference profitability).

### HIGH-09 (Resolved): VAT report from the VAT accounts
`vatReturn` reads every posting to 2210 and 1510 in the period, so invoices, debit and credit notes, bills, custody expense receipts, manual journals and reversals are all in the return and tie to the accounts.

### HIGH-10 (Resolved): Release gate covers every charge
`utils/release.ts` `releaseCheck` holds release while any invoice on the booking, any fee invoice linked to the B/L, or any debit note on those invoices has an open balance, and when no invoice exists at all. Admin can override with a reason, recorded on the B/L and in the audit log.

### HIGH-11 (Resolved): Finance can approve fees and pay commissions
Finance can open Amend & cancel fees (`FINANCE_SHARED_OPS_VIEWS`) and has an Accounting › **Employee commissions** screen with Pay / Undo payment. HR still accrues and approves commissions.

### HIGH-12: Direct costs are not posted to the ledger
Costs entered on the Direct costs screen feed reference profit but post no journal, so the ledger's cost of sales differs from the profit report. Either post them (accrual to 2110 or a cost accrual account) or derive reference costs from bills only.

---

## 4. Medium-Severity Findings

| ID | Location | Status & Issue |
|---|---|---|
| **MED-01** | `BookingsView.tsx` credit check | **Resolved.** Agent branch now counts only unpaid invoices. |
| **MED-02** | `BookingsView.tsx` approval FX | **Resolved.** Uses the dated USD rate. |
| **MED-03** | Reference profit matching | **Resolved.** `refProfit.ts` matches by id or number (`refMatches`). |
| **MED-04** | Manifest print | **Resolved.** Voyage data now reaches the print. |
| **MED-05** | `CompanyView` save | **Resolved.** Logo fields are kept. |
| **MED-06** | Font restore | **Resolved.** `App.tsx` restores `shiperp.font`. |
| **MED-07** | 30 `window.alert`/`confirm` calls | Open (the B/L release hold is now shown in the row instead of an alert). In `FinanceExtraViews`, `InvoicesView`, `BlsView`, `BillsView`, `BookingsView`, `AcidView`, `FeesView`. They block the page, fail in some sandboxed viewers and block automated tests. |
| **MED-08** | Older handlers in `App.tsx`, `BlsView`, `AcidView`, `InvoicesView`, `OperationsViews` | Open. Some mutate nested objects before `{ ...db }` (e.g. `BlsView.tsx:107-111`), risking aliasing with `cachedDb`. New domain modules are immutable. |
| **MED-09** | Container audits | Open. `ContainerAuditRecord` (`db.audits`) has no UI. |
| **MED-10** | Client credit fields | **Resolved.** |
| **MED-11** | Master data | **Resolved.** All categories (`masterData.ts`) edits every list, with "+ Add new" from forms. |
| **MED-12** | Balance sheet double count | **Resolved** with HIGH-08. |
| **MED-13** | No write guard | `UcrView`, `ReferenceViews`, `CostsView` and `InvLayoutView` show edit controls to read-only `viewer` users. |
| **MED-14** | Bank interest account | `banking.ts:54` posts interest to the FX gain/loss account (4900) when no counter account is chosen. Add a system account for interest income. |
| **MED-15** | Storage quota | `saveDatabase` only logs `QuotaExceededError`; the user is not told the save failed. Employee documents are stored base64 inside the database and fill the ~5 MB quota quickly. |
| **MED-16** | Booking freight | `calculateLinerFreight` uses the fixed `TARIFF` constant, not tariffs from master data. |
| **MED-17** | Viewer dashboard | `viewer` users get the Operations dashboard only, although they can open finance screens. |

---

## 5. Low-Severity & Tooling Observations

- **LOW-01:** `PrintModal.tsx:70` uses `dark:bg-zinc-900` (OS dark mode) instead of `[data-theme="harbor"]`, and the modal is `max-h-[92vh] overflow-hidden`, which can clip long prints in some browsers.
- **LOW-02:** `@google/genai`, `express`, `dotenv`, `motion`, `@types/express` are unused; `public/assets/aistudio/ShipERP_4_66db9365.html` is copied into `dist/`.
- **LOW-03:** The header branch selector was removed and `selectedBranch` is always `'all'`. Branch-scoped users still see every branch's data. Decide whether branch restriction (`user.branches`) should filter lists.
- **LOW-04:** No `test` script in `package.json`; `lint` is `tsc --noEmit` only; no CI workflow.
- **LOW-05:** `npm install` fails with `ERESOLVE` (Vite 8 wants `esbuild ^0.27/0.28`, repo pins `^0.25`). Bump esbuild or drop the pin.
- **LOW-06:** The main JS bundle is over 500 kB; split large views with `React.lazy`.
- **LOW-07:** Audit log keeps only the last 200 events, which is too short for a financial audit trail.

---

## 6. Shipping-Industry & Compliance Gaps

| Area | Gap | Why it matters |
|---|---|---|
| Egyptian tax | No ETA e-invoice / e-receipt submission (JSON, signing, UUID, QR). | Mandatory for B2B invoices in Egypt; invoices are not legally valid without ETA submission. |
| Egyptian tax | WHT rate is stored (`taxRates.ts`) but not applied on bills, payments or receipts; no Form 41 report. | Withholding on services is required and reported quarterly. |
| Customs | No Nafeza / CUSCAR manifest file or ACI data file is generated; filing is tracked manually. | Manual re-keying into Nafeza is where late-filing penalties come from. |
| Equipment | No demurrage & detention calculation (free days, tiered tariffs per container type, combined D&D). | D&D is a major revenue line for carriers and agents; also needed for the release gate. |
| Equipment | No per-diem for leased or SOC equipment, no off-hire tracking. | Leasing cost leaks without it. |
| EDI | No VERMAS (VGM), IFTMIN / IFTMBF (SI and booking), CODECO / COARRI (gate and load moves), BAPLIE. | Terminals and partner lines exchange these messages; manual entry is slow and error-prone. |
| Finance | No CBE rate feed and no month-end FX revaluation of open foreign-currency balances. | Unrealised FX on USD receivables and payables is required under EAS. |
| Finance | No payroll (salaries, social insurance, payroll tax). | HR exists but salaries are not processed or posted. |
| Finance | No bank statement import (MT940 / CSV) for reconciliation. | Reconciliation is fully manual today. |
| Commercial | No electronic B/L (eBL, DCSA standard). | Increasingly requested by shippers and banks. |
| Commercial | No voyage P&L or slot/allocation control and overbooking warnings. | Profit is tracked per reference, not per voyage or service. |
| Safety | IMDG segregation and stowage checks are not enforced on bookings. | DG bookings rely on manual review. |
