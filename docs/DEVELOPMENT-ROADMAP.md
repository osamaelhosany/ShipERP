# Development Roadmap

Priorities follow [PROJECT-ASSESSMENT.md](./PROJECT-ASSESSMENT.md): make the books trustworthy first, then close the access and control gaps, then add what an Egyptian shipping agency or line needs to go live, then move to a server. Items already done are listed at the end.

---

## Phase 1: Financial integrity (1–2 weeks)

**Goal:** every report ties to the ledger, and closed periods stay closed.

1. **Ledger-driven statements (`HIGH-08`):** Build P&L and balance sheet from `trialBalance()` grouped by `ACCOUNT_TYPES`, with a check that assets = liabilities + equity. Keep the invoice/bill views as drill-downs only.
2. **VAT report from the ledger (`HIGH-09`):** Report output VAT from postings to 2210 and input VAT from 1510 for the period, with document-level drill-down (invoices, notes, bills, custody receipts). Add a "VAT settlement" journal that clears both accounts to VAT payable.
3. **Period lock (`CRIT-04`):** Add `db.locked_until` (and per-module locks if needed). `postEntry` and `reverseEntry` refuse dates on or before it; only admin can move it, with an audit entry. Reversals of locked entries post in the open period.
4. **Direct costs (`HIGH-12`):** Either post direct costs as accruals (Dr 5110 / Cr cost accrual) that bills later clear, or retire the screen and take reference costs from bills.
5. **Interest income account (`MED-14`):** Add a system account (e.g. 4920 Interest income) and use it in `postBankTx`.
6. **Statements date range (`HIGH-05`):** Use `partyStatement` with from/to dates and an opening balance line.

## Phase 2: Controls and access (1 week)

1. **Release gate (`HIGH-10`):** Block release while any open document on the booking or B/L has a balance; require a freight invoice for prepaid B/Ls; allow a finance override with reason and audit.
2. **Approvals queue (`HIGH-11`):** A finance screen listing pending fee approvals and approved commissions to pay, so finance can act without opening Operations or HR screens.
3. **Write guards (`MED-13`):** Add `canWrite` to UCR, References, Direct costs and Invoice layout.
4. **Replace 31 `alert`/`confirm` calls (`MED-07`):** Inline error messages and a shared confirmation modal.
5. **Demo users (`CRIT-03`):** Seed them only when a demo flag is set; one-time reset passwords with forced change.
6. **Quota warning (`MED-15`):** Show a blocking message when a save fails; move employee documents out of the main database (IndexedDB) until a server exists.

## Phase 3: Egyptian compliance and shipping operations (3–6 weeks)

1. **ETA e-invoicing:** Map invoices, debit and credit notes to the ETA document schema (issuer, receiver, item codes GS1/EGS, tax types T1 VAT / T4 WHT), sign through a signing service or USB token bridge, submit, and store the ETA UUID, status and QR on the document. E-receipts for cash sales if needed.
2. **Withholding tax:** Apply the WHT rate from `taxRates.ts` on vendor payments and customer receipts, post to WHT payable / receivable, and produce the quarterly Form 41 report.
3. **Nafeza manifest file:** Generate the cargo manifest / ACI data in the format Nafeza accepts (CUSCAR-style or the portal's XML/Excel template), including ACID per B/L line, HS codes and container details, and record the submission reference.
4. **Demurrage & detention:** Tariff tables by container type, direction and port (free days, tiered daily rates, combined or separate D&D), calculated from gate-out / gate-in moves in Container storage, invoiced through the normal invoice flow and included in the release gate.
5. **EDI messages:** VERMAS for VGM, IFTMIN for SI, CODECO / COARRI from gate and load moves, BAPLIE import for bay plans. Start with file export/import; move to an EDI gateway later.
6. **FX revaluation and CBE rates:** Fetch CBE daily rates into `rate_history`; month-end revaluation journal for open foreign-currency receivables, payables and bank balances, reversed on day 1.
7. **IMDG checks:** Warn on segregation conflicts for DG bookings on the same voyage and require UN number, class, packing group and EmS on DG lines.

## Phase 4: Platform (6–10 weeks)

1. **Backend and multi-user:** Node/Express (already in `package.json`) or a hosted database with row-level security; server-side authentication and sessions, journal numbering, period lock and audit. Use the endpoints listed in [API-DOCUMENTATION.md](./API-DOCUMENTATION.md) section 7.
2. **Migration:** One-time import of an existing `shiperp.v1` JSON into the server.
3. **Payroll:** Salaries, allowances, social insurance and payroll tax, posted to the ledger.
4. **Bank statement import:** MT940 / CSV import with auto-matching in Bank reconciliation.
5. **Voyage P&L and allocation:** Profit per voyage and service, slot allocation per customer with overbooking warnings.
6. **eBL:** DCSA-standard electronic B/L through a provider.

## Tooling (ongoing)

- Add `"test": "tsx --test src/utils/*.test.ts"` to `package.json` and a CI workflow running `lint`, `test` and `build`.
- Fix the esbuild pin so `npm install` works (`LOW-05`).
- Code-split large views with `React.lazy` (`LOW-06`).
- Add Playwright smoke tests for the flows in [USER-FLOWS](./USER-FLOWS/README.md).
- Remove unused dependencies and the prototype HTML in `public/` (`LOW-02`).
- Keep more than 200 audit entries, or archive older ones (`LOW-07`).

---

## Done since the previous roadmap

- Legacy CSS migrated to Tailwind (`CRIT-01`).
- ACID details sheet prints (`HIGH-01`); KPI scorecards use real settings (`HIGH-03`); fees use tariffs and raise invoices (`HIGH-04`).
- Double-entry ledger with 19 system accounts; invoices, receipts, debit/credit notes, bills, payments, cheques, bank and treasury movements, custodies, commissions and depreciation post journals (`HIGH-06`).
- Dashboards and aging convert currencies (`HIGH-07`); department dashboards with charts.
- Credit-check bug, manifest print voyage data, company logo save and font restore fixed (`MED-01`, `MED-04`, `MED-05`, `MED-06`).
- All categories master-data catalogue with "+ Add new" (`MED-11`).
- Department access in `roles.ts`, including direct-URL protection for HR.
- B/L container lines, fillable PDF SI, Containers & VGM window, dd/mm/yyyy dates, A4 finance documents, print layouts A/B/C, downloads inside sandboxed viewers.
