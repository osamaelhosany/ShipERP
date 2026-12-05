# Project Technical & Functional Assessment

This assessment lists verified defects, resolved items, incomplete features, architectural risks and shipping-industry gaps, checked against the current source. File and line references are to `src/` unless stated. Last reviewed with the documentation update that added FEAT-29 to FEAT-34.

---

## 1. Summary Scorecard

| Dimension | Current State | Risk Level |
|---|---|---|
| **Core maritime workflows** | SI (.docx and fillable PDF), liner/charter bookings, VGM, 7-section B/L with container lines, manifest, ACID with CargoX and delivery-order steps, references, storage, fees. | Low–Medium |
| **Financial integrity** | One double-entry EGP ledger. Invoices, receipts, notes, bills, payments, cheques, bank and treasury movements, custodies, commissions and depreciation all post journals. Gaps remain: statements not fully ledger-driven, direct costs not posted, no period lock. | **High** |
| **Access control** | Department access centralised in `utils/roles.ts`; most write screens guarded. Some screens have no write guard, and two approvals point at a department that can't open the screen. | Medium |
| **Security & persistence** | `localStorage` only, session in React state, demo users seeded, no server. | **Critical** for production |
| **Tests & tooling** | 25 unit-test files covering every domain module; no `test` script, no component/E2E tests, no CI; `npm install` fails without `--legacy-peer-deps`. | Medium |
| **Shipping-industry coverage** | Strong on Egyptian ACID tracking; missing e-invoicing, D&D, EDI messages and Nafeza file generation (section 6). | **High** for go-live in Egypt |

---

## 2. Critical Findings

### CRIT-01 (Resolved): Legacy CSS classes migrated to Tailwind 4
`OperationsViews.tsx`, `AdminViews.tsx` and the toast in `App.tsx` no longer use the undefined `.card`, `.b`, `.tw`, `.tag`, `.t-*` or `#toast` rules.

### CRIT-02: Client-side only authentication and storage
- Users and SHA-256 password hashes live in plain JSON in `localStorage['shiperp.v1']`; without `crypto.subtle` (plain HTTP) the hash falls back to a weak 32-bit value (`services/db.ts`).
- `currentUser` is React state only (`App.tsx:116`), so a refresh signs the user out.
- Anyone with DevTools can read or change every record, including posted journals.

### CRIT-03: Demo users and a known reset password in every install
- `seedDemoUsers` (`services/db.ts`) adds `ops@`, `finance@` and `hr@shiperp.local` with published passwords to every database once, including existing ones on load.
- Users › Reset password sets `Admin@123`.
- **Fix:** seed demo users only in a demo build or behind a setting, and generate a one-time password on reset with forced change.

### CRIT-04: No accounting period lock
Any finance user can post, reverse or delete-by-reversal into a closed month or year. Bank reconciliation has its own lock, but the ledger has none. VAT returns already filed can be changed silently.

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

### HIGH-08: Financial statements are not fully ledger-driven
`views/FinancialReportsView.tsx:433-510` builds revenue and receivables from `db.invoices` and bills rather than account balances. Once VAT (1510/2210), cheques under collection (1330), cheques payable (2120), custodies (1410) or commission payable (2310) carry balances, the balance sheet will not balance and the P&L will miss notes, custody expenses, bank charges and depreciation. **Fix:** build P&L and balance sheet from `trialBalance()` by account type.

### HIGH-09: VAT report misses some VAT
The tax report reads only invoices and bills. VAT on debit/credit notes and on custody expense receipts (posted to 1510) is not in the return, so the report will not tie to the VAT accounts. **Fix:** build it from postings to 1510 and 2210 for the period.

### HIGH-10: Release gate checks only one invoice
`views/BlsView.tsx:122-127` finds the **first** invoice for the booking. If there is no invoice the release goes ahead, and a second unpaid invoice (local charges, D&D, fees) is ignored. **Fix:** block while any open document for the booking or B/L has an open balance (`openDocs`), and require a freight invoice for prepaid B/Ls.

### HIGH-11: Two approvals point at a department that can't open the screen
- **Fees:** `FeesView.tsx:182` lets `admin` or `finance` approve, but `fees` is not in `FINANCE_VIEWS`, so only admin can approve.
- **HR commissions:** `HrView.tsx:54` lets `admin` or `finance` pay, but finance can't open `hr`, so only admin can pay.
**Fix:** move approval and payment into a finance screen (an "Approvals" queue), or add a read-and-approve view for finance.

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
| **MED-07** | 31 `window.alert`/`confirm` calls | Open. In `FinanceExtraViews`, `InvoicesView`, `BlsView`, `BillsView`, `BookingsView`, `AcidView`, `FeesView`. They block the page, fail in some sandboxed viewers and block automated tests. |
| **MED-08** | Older handlers in `App.tsx`, `BlsView`, `AcidView`, `InvoicesView`, `OperationsViews` | Open. Some mutate nested objects before `{ ...db }` (e.g. `BlsView.tsx:107-111`), risking aliasing with `cachedDb`. New domain modules are immutable. |
| **MED-09** | Container audits | Open. `ContainerAuditRecord` (`db.audits`) has no UI. |
| **MED-10** | Client credit fields | **Resolved.** |
| **MED-11** | Master data | **Resolved.** All categories (`masterData.ts`) edits every list, with "+ Add new" from forms. |
| **MED-12** | Balance sheet double count | Superseded by HIGH-08. |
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
