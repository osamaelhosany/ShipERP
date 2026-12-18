# Testing Guide

*Last reviewed: 15 December 2026, at `adcf208`: 149 tests in 30 files (new `imports.test.ts`: D&D tier split and dates, ISO 6346 demo containers, D/O release checks, collect freight); `siForm.test.ts` needs `pdf-lib` installed. Earlier verification (5 December 2026): `npm run lint` (tsc) is clean, `npm run build` succeeds.*

## 1. Current Test Inventory

ShipERP has unit tests for its pure domain modules in `src/utils/`, run with Node's built-in test runner through `tsx`. There are **no** React component, integration or end-to-end tests.

| File | Covers |
|---|---|
| `appearance.test.ts` | Font id → CSS font stack, fallback. |
| `assets.test.ts` | Straight-line runs without double charge, declining balance floor at salvage, disposal gain / loss. |
| `banking.test.ts` | Deposits, withdrawals, FX transfers; received cheque under collection / cleared / bounced; issued cheque presented / cancelled; cheque books; reconciliation. |
| `blLines.test.ts` | Legacy single-container B/L migration, splitting legacy lists, totals and legacy sync, validation. |
| `calculations.test.ts` | Minor units, liner and charter freight, TEU, invoice totals, net profit, ACID deadline, KPI bonus helper. |
| `containerMoves.test.ts` | ISO 6346, dates, location; gate-out after gate-in; billing links block delete. |
| `custody.test.ts` | Issue, expense and return; excess paid and rest returned; voiding a combined settlement. |
| `dashboard.test.ts` | Due levels and months; Export, Nafeza, Financial (with custodies and period close), HR and Admin dashboard figures and branch scope. |
| `demo.test.ts` | No demo users outside a demo build; one-time password format. |
| `dates.test.ts` | dd/mm/yyyy display and parsing, ISO conversion, past-day check. |
| `fees.test.ts` | Legacy fee kinds, timing (cut-off, manifest, sailing), tariff precedence, totals. |
| `hr.test.ts` | Egyptian national ID, periods and KPI scores, auto-count through linked user, commissions. |
| `ledger.test.ts` | Legacy account split, system accounts once, balanced entries, reversals, balances, trial balance. |
| `manifest.test.ts` | TEU factor by ISO size code, reefer detection, container lists, manifest selection. |
| `masterData.test.ts` | Category definitions, IMO check digit, UN/LOCODE and UN number, usage guards, options, bank accounts. |
| `nafeza.test.ts` | ECA ACI formats, ACID validity, loading gate, e-manifest deadline. |
| `periodLock.test.ts` | Closed period refuses postings and reversals; only admin reopens with a reason; invoices in a closed month cannot be added, edited or deleted. |
| `payables.test.ts` | Bill posting (cost, VAT input, AP), payment with FX, vendor statement, legacy backfill. |
| `printData.test.ts` | Layout fallback, formatting, containers from the booking list first. |
| `receivables.test.ts` | Invoice post / re-post / reverse, receipt FX gain, over-allocation refused, advances, notes. |
| `release.test.ts` | Release held with no invoice, while any invoice on the booking is open, for an open debit note, and for fee invoices linked to the B/L. |
| `refProfit.test.ts` | Reference links, profit net of VAT at document rates, per-shipment split, commissions. |
| `roles.test.ts` | Dashboards per role, menus per department, finance access to fees and commissions. |
| `siForm.test.ts` | ISO 6346, mandatory and conditional SI fields, formats and weights, PDF round trip (needs `pdf-lib`). |
| `statements.test.ts` | Ledger P&L with notes and custody expenses; balance sheet balances and closes profit into equity; unbalanced openings shown; VAT return includes notes and custody receipts. |
| `taxRates.test.ts` | Documents take the tax rate in force on their date. |
| `treasury.test.ts` | One book per currency, balanced day book rows with running balance, validation, edit / delete reversal. |
| `ucr.test.ts` | UCR formats, WCO builder, Egyptian defaults, stage, compliance checks. |
| `words.test.ts` | Amount in words (cheque voucher). |

> `package.json` still has no `"test"` script.

---

## 2. Running the Checks

```bash
# install (npm currently fails on a peer conflict, see Developer onboarding)
bun install

# all unit tests
npx tsx --test src/utils/*.test.ts
# -> tests 135, pass 135, fail 0

# one module while working on it
npx tsx --test src/utils/ledger.test.ts

# type check
npm run lint          # tsc --noEmit

# production bundle
npm run build         # vite build (warns that the main chunk is above 500 kB)
```

`siForm.test.ts` imports `pdf-lib`; if dependencies were not installed it fails with `ERR_MODULE_NOT_FOUND` while every other file passes.

---

## 3. Manual Smoke Checklist (until end-to-end tests exist)

1. **Sign-in and departments:** in a demo build (`VITE_DEMO=true npm run dev`) sign in with each demo user (`admin`, `ops`, `finance`, `hr`); check the dashboard tabs and menus match the role and that an Operations user cannot reach Accounting screens.
2. **Booking → B/L:** create and approve a liner booking; open **Containers & VGM**, enter two containers with valid ISO 6346 numbers and VGM; check the draft B/L got the container lines; confirm, issue, and try to release (held while any invoice or debit note on the booking is unpaid; with no invoice it says *not invoiced*).
3. **SI:** create an SI for the booking, download the PDF, upload it back, complete it, and check the booking and draft B/L were updated.
4. **Receivables:** receive payment on the freight invoice at a different USD rate; check the invoice turns paid, the FX difference lands in `4900`, and the B/L can now be released.
5. **Cheques & bank:** receive a post-dated cheque, collect it into a bank, then reconcile that bank and lock.
6. **Payables:** create a vendor bill with service-item lines, pay it by issued cheque from a cheque book, mark it paid by bank.
7. **Treasury day book:** post, edit and delete a row; tick *Show edited and deleted rows* and check the reversal pairs.
8. **Custody:** issue a custody, settle with two receipts that exceed it, and check the excess payment.
9. **HR:** add an employee with an Egyptian national ID, a KPI with *Count*, and a commission; accrue and approve it as HR, then pay it as finance in Accounting › Employee commissions.
10. **Month end:** run depreciation, open the trial balance (debits = credits), the tax report (VAT ties to 2210 / 1510) and the financial reports (balance sheet says *Balanced*); print each; close the period and check that a back-dated journal or invoice edit is refused.
11. **Master data:** add a port and a vessel from a booking dropdown with “+ Add new”, then try to delete them in All categories (blocked while used).
12. **Downloads in the preview:** inside the published preview, download a blank SI PDF and a CSV; the host should ask to confirm the save.

---

## 4. Gaps to Address Next

- Add `"test": "tsx --test src/utils/*.test.ts"` to `package.json` and run it in CI with `npm run lint` and `npm run build`.
- Tests for `services/db.ts` migrations (`loadDatabase` on an old snapshot: ledger, demo users, B/L lines), with a `localStorage` stub.
- Tests that `FinancialReportsView`'s balance sheet balances (it does not today, see FEAT-28) once it is moved onto `trialBalance`.
- Component tests (Vitest + React Testing Library) for the forms with the most rules: `BlForm`, `BookingsView`, `ReceiptForm`, `BillPaymentForm`, `TreasuryDayBook`.
- Playwright end-to-end for the smoke checklist above (Chromium is available in CI images; pass `--trace off` unless debugging).
