# Testing Guide

## 1. Current Test Inventory

ShipERP currently contains **one unit test suite** covering the pure calculation module, and **zero** React component, integration, or end-to-end tests.

| File | Framework | Scope | Status |
|---|---|---|---|
| [`src/utils/calculations.test.ts`](../src/utils/calculations.test.ts) | Node.js test runner via `tsx --test` + `node:assert/strict` | Pure financial, TEU, FX, profitability, ACID deadline, and KPI functions in `src/utils/calculations.ts` | **Passing (8/8 tests)** |
| `src/utils/docxHelper.ts` | — | Client-side `.docx` OOXML generation (`jszip`) and parsing (`DOMParser`) | **Untested automatically** |
| `src/services/db.ts` | — | Database seeding, `seq()`, schema backfill, `localStorage` | **Untested automatically** |
| `src/components/*` & `src/views/*` | — | UI interactions, forms, routing, print templates | **Untested automatically** |

> Note: `package.json` does **not** currently define a `"test"` npm script.

---

## 2. Verified Build, Type-Check & Test Execution

Verified against the current codebase:

```bash
# 1. Static TypeScript verification
npm run lint
# Executes: tsc --noEmit (exits 0)

# 2. Production Vite bundle check
npm run build
# Executes: vite build

# 3. Pure calculation unit tests (via tsx test runner)
npx tsx --test src/utils/calculations.test.ts
# Output: 8 tests, 8 passed, 0 failed
```

*(Running with `npx tsx --test` ensures TypeScript imports like `./calculations.ts` execute reliably across Node runtimes, or `node --test src/utils/calculations.test.ts` on Node v22+ with native type-stripping.)*

---

## 3. Documented Unit Test Cases (`src/utils/calculations.test.ts`)

1. **`toMinor and fromMinor conversions handle currency precision`** — verifies `'1950.50'` -> `195050`, `'0.05'` -> `5`, `''` -> `0`, and inverse formatting.
2. **`calculateLinerFreight computes FCL container tariff and LCL CBM correctly`** — verifies `20GP` (`950.00`), `2 x 40HC` (`3500.00`), `5 CBM LCL` (`425.00`), and minimum `1 CBM` floor (`85.00`).
3. **`calculateCharterFreight computes daily rate * days`** — verifies `'12000.00'` * `10` = `'120000.00'`.
4. **`calculateTeu computes TEU capacity for 20ft and 40ft units`** — verifies `20GP` (`1x`), `40HC` (`2x`), and `lcl` (`0`).
5. **`calculateInvoiceTotals calculates subtotal, tax on marked lines, and grand total`** — verifies selective line taxation (`tx: true` vs `tx: false`) at 14% VAT (`sub: 25000`, `tax: 2800`, `total: 27800`).
6. **`calculateNetProfit correctly calculates gross profit, overhead, other expenses and tax`** — verifies gross profit, overhead %, pre-tax deductions, income tax %, and net profit in minor units.
7. **`calculateAcidDeadline computes short-sea (48h) and standard (72h) lead times`** — verifies future due vs overdue deadlines and null suppression when status is `'cleared'`.
8. **`calculateKpiBonus evaluates targets and percentage thresholds`** — verifies qualified payout vs target-count failure vs percentage-threshold failure.

---

## 4. Recommended Manual Smoke Checklist (Until Automated E2E Exists)

1. **Auth & First Login:** Sign in as `admin@shiperp.local` / `Admin@123`, create a new user with `must_change`, sign out, log in as the new user, and verify forced password change (`>=8` chars).
2. **Pre-Booking SI (`.docx`) & Booking Dual Submit/Approve:**
   - Open **Operations -> Shipping instructions**, fill a Shipping Instruction or Shipping Declaration, click **Export Filled Form as `.docx`**, verify download.
   - Open **Bookings**, click **Upload SI / Declaration (`.docx`)**, upload the `.docx`, verify green confirmation banner and auto-filled fields.
   - Test both **Submit Booking** (`requested`) -> **Approve** and **Submit & Approve Booking** (`confirmed` + Draft B/L + USD Invoice).
3. **Client VGM Data Form & B/L Release Gate:**
   - Click **VGM Form** on a booking, enter container/seal/weights, save, verify **VGM Cert** opens `VgmCertificateDoc` and syncs container/weights to Draft B/L.
   - Progress B/L from `draft` -> `approved` -> `issued`; verify cargo release is held until the linked invoice is marked `paid`.
4. **Accounting 8-Module Flow:**
   - **1. Vendors:** Create a vendor, verify in list & Vendors Reports.
   - **2. Clients & agents:** Create a client and an agent with credit limit / commission %, verify Clients Report, Agents Report, and Statement of Account print.
   - **3. Chart of accounts:** Create an account, modify its type inline across all 6 types, delete with 2-click confirm.
   - **6. Currencies & FX rates:** Add a dated exchange rate in `Exchange Rates (Date by Date)` and a currency in `Currencies List`.
   - **4. Invoices & 5. Bills:** Create an Invoice and a Vendor Bill on that date, verify `getRateOfForDate` auto-populates the FX rate; click **Pay Bill** to post a `PV-*` voucher in Daily Journal.
   - **7. Taxes & 8. Financial Reports:** Verify Output VAT, Input VAT, Net VAT, Income Statement, Balance Sheet, Trial Balance, Reference Profitability, and Print previews.
5. **Customs ACID & Theming Persistence:** Record a 19-digit ACID, toggle `Ocean Light` <-> `Harbor Dark`, refresh browser, confirm theme and records survive reload.

---

## 5. Gaps to Address Next

- Add `"test": "npx tsx --test src/utils/calculations.test.ts"` to `package.json`.
- Add unit tests for `getRateOfForDate`, `convertToEgp`, and `docxHelper.ts` (`generateShippingDocxBlob` + `parseShippingDocx` round-trip).
- Introduce Vitest + React Testing Library for `db.ts` (mocking `localStorage` & `crypto.subtle`) and critical stateful views (`ShippingInstructionView`, `BookingsView`, `BlsView`, `InvoicesView`, `BillsView`, `FinancialReportsView`), plus Playwright for end-to-end print and `.docx` flows.
