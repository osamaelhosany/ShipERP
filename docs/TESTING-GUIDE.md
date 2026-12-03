# Testing Guide

## 1. Current Test Inventory

ShipERP currently contains **one unit test suite** covering the pure calculation module, and **zero** React component, integration, or end-to-end tests.

| File | Framework | Scope | Status |
|---|---|---|---|
| [`src/utils/calculations.test.ts`](../src/utils/calculations.test.ts) | Built-in Node.js `node:test` + `node:assert/strict` | Pure financial, TEU, FX, profitability, ACID deadline, and KPI functions in `src/utils/calculations.ts` | **Passing (8/8 tests)** |
| `src/services/db.ts` | — | Database seeding, `seq()`, `localStorage` | **Untested automatically** |
| `src/components/*` & `src/views/*` | — | UI interactions, forms, routing, print templates | **Untested automatically** |

> Note: `package.json` does **not** currently define a `"test"` npm script.

---

## 2. Verified Test & Type-Check Execution

Verified directly against Node.js `v22.23.5` and TypeScript `^7.0.2`:

```bash
# 1. Static TypeScript verification
npm run lint
# Executes: tsc --noEmit (exits 0)

# 2. Pure calculation unit tests
node --test src/utils/calculations.test.ts
# Output: 8 tests, 8 passed, 0 failed
```

*(Note: Running `calculations.test.ts` directly without flags relies on Node.js v22 native TypeScript type-stripping support because `calculations.test.ts` imports `./calculations.ts` with the `.ts` extension.)*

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
2. **Order-to-Cash Flow:** Create a booking -> Confirm booking -> Verify Reference, UCR, and unpaid USD Invoice auto-creation -> Verify B/L creation linked to booking.
3. **Cargo Release Gate:** Attempt to issue/release B/L while freight invoice is `unpaid` -> Settle invoice in Invoices -> Re-attempt B/L Issue & Cargo Release -> Verify printable B/L & Tax Invoice open cleanly.
4. **Customs ACID Flow:** Record a 19-digit ACID against a B/L -> Verify invalid digits are rejected -> Advance status from `requested` -> `cleared` -> Verify manifest deadline badge disappears.
5. **Theming & Persistence:** Toggle `Ocean Light` <-> `Harbor Dark`, refresh browser, confirm theme and newly created records survive reload (while noting `currentUser` requires re-authentication on reload).

---

## 5. Gaps to Address Next

- Add `"test": "node --test src/utils/calculations.test.ts"` to `package.json`.
- Add unit tests for `getRateOf` and `convertToEgp` (currently uncovered in `calculations.test.ts`).
- Introduce Vitest + React Testing Library for `db.ts` (mocking `localStorage` & `crypto.subtle`) and critical stateful views (`BookingsView`, `BlsView`, `InvoicesView`, `AcidView`), plus Playwright for end-to-end print and persistence flows.
