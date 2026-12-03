# FEAT-16: Exchange Rates & Instant FX Calculator

## Feature Information
- **Feature Name:** Exchange Rates & Instant FX Calculator
- **Feature ID:** `FEAT-16`
- **Description:** Editable table of commercial currency exchange rates against Egyptian Pounds (EGP) plus a live foreign-currency-to-EGP conversion calculator.
- **Business Purpose:** Maintain centralized FX rates used across invoicing, service item currency conversion, direct cost consolidation, and reference profitability reporting.
- **Target User / Actor:** Finance (`finance`), System Admin (`admin`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **Exchange rates** (`currentView === 'rates'`).
- **Available Actions:**
  - Edit rate-to-EGP inline for `EGP`, `USD`, `EUR`, `SAR`, `GBP` (updates on input `onBlur`, stamps today's date, logs audit, shows toast).
  - Enter `Foreign Amount` and choose `Currency` in the Instant Currency Calculator to view live EGP equivalent.

## Technical Implementation
- **Source Files:** `src/views/FinanceExtraViews.tsx` (`RatesView`, lines 210–323), `src/utils/calculations.ts` (`convertToEgp`, `getRateOf`), `src/services/db.ts`.
- **Key Functions:**
  - `handleUpdateRate(code, newRateStr)` (`FinanceExtraViews.tsx:221`): Maps `db.rates`, sets `rate` and `date`, calls `logAudit(db, 'rates.updated', ...)`, saves DB.
  - `convertToEgp(calcAmt, calcCurr, undefined, rates)`: Multiplies minor units by rate.

## Feature Dependencies
- Seeded in `db.ts:258-264` (`EGP=1`, `USD=48.50`, `EUR=52.20`, `SAR=12.92`, `GBP=61.80`).
- Used by `InvoicesView`, `CostsView`, `RefReportView`.

## Developer Notes
- **Validation:** Changing the `EGP` row input is not locked (`defaultValue={r.rate}`), though `getRateOf('EGP', ...)` and `convertToEgp(..., 'EGP', ...)` in `calculations.ts` always short-circuit to `1`.
- **No Add Currency Form:** Adding new currency codes requires updating `db.rates` in code or adding an insert form.
