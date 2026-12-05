# FEAT-16: Currencies List & Date-by-Date Exchange Rates

## Feature Information
- **Feature Name:** Currencies List & Date-by-Date Exchange Rates
- **Feature ID:** `FEAT-16`
- **Description:** Two-tab foreign exchange management module covering a **Date-by-Date Exchange Rates** ledger (`db.rate_history`), date-aware currency converter (`getRateOfForDate`), latest spot-rate strip, and a **Currencies List** directory (`db.rates`) supporting adding new ISO currencies, toggling active/inactive status, and deleting non-base currencies.
- **Business Purpose:** Maintain exact historical exchange rates by effective date so sales invoices, vendor bills, tax compliance reports, and financial statements value foreign-currency transactions accurately to EGP on their document dates.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> *Settings & reports* -> **Currencies & FX rates** (`currentView === 'rates'`).
- **Tabs & Actions:**
  1. **Exchange Rates (Date by Date) (`daily`):**
     - **Record Rate for Date:** Select foreign `Currency`, pick `Effective Date`, enter `Exchange Rate (1 Unit = ? EGP)` (4 decimal precision supported), and optional `Source / Note` (e.g., `CBE Official Closing Rate`). Upserts `(code, date)` in `db.rate_history` and updates the currency's spot rate in `db.rates` with the newest dated entry.
     - **Date-Aware Currency Calculator:** Enter `Foreign Amount`, `Currency`, and `Valuation Date` to compute the EGP equivalent using `getRateOfForDate`.
     - **Latest Spot Rates Strip:** Summary cards showing current spot rate and effective date per non-base currency.
     - **Date-by-Date Exchange Rate History Table:** Filterable by Currency (`ALL` or specific code) and From/To Date range; allows deleting individual historical rate entries (`canWrite`).
  2. **Currencies List (`currencies`):**
     - **Add Currency:** Create a new ISO currency (`Code`, `Currency Name`, `Symbol`, `Initial Rate to EGP`), which also logs an initial `rate_history` entry for today.
     - **Manage Currencies:** Toggle `Active` / `Inactive` status (base currency `EGP` is locked as `BASE` and active) and delete non-base currencies.

## Technical Implementation
- **Source Files:** `src/views/FinanceExtraViews.tsx` (`RatesView`, lines 243–799), `src/utils/calculations.ts` (`getRateOfForDate`, `convertToEgp`, `getRateOf`), `src/services/db.ts`.
- **Key Functions:**
  - `handleSaveDailyRate` (`FinanceExtraViews.tsx:276`): Upserts `ExchangeRateHistoryEntry` for `(rateCode, rateDate)` in `db.rate_history`, selects the chronologically latest entry for `rateCode` to sync `db.rates`, logs `rates.dated_updated`, and saves DB.
  - `handleAddCurrency` (`FinanceExtraViews.tsx:338`): Validates unique currency code, appends `ExchangeRate` to `db.rates` and initial `ExchangeRateHistoryEntry` to `db.rate_history`, logs `currencies.added`.
  - `handleToggleCurrency` & `handleDeleteCurrency` (`FinanceExtraViews.tsx:378, 385`): Protects `is_base` / `EGP` from deactivation or removal.
  - `getRateOfForDate(code, dateStr, rates, rateHistory)` (`calculations.ts`): Returns `1` for `EGP`; otherwise checks `rate_history` for an exact date match, falls back to the latest entry with `entry.date <= dateStr`, then earliest history entry if all are newer, and finally `getRateOf(code, rates)`.

## Feature Dependencies
- Seeded in `db.ts`: `db.rates` (`EGP=1` base, `USD=48.50`, `EUR=52.20`, `SAR=12.92`, `GBP=61.80`) and `db.rate_history` historical entries (`loadDatabase()` also backfills `rate_history` from `db.rates` when missing in older LocalStorage data).
- Consumed by `InvoicesView`, `BillsView`, `BookingsView` (approval FX), the ledger (`fxRate` in `src/utils/ledger.ts` for every journal line), receipts and payments (FX difference), `TaxesReportView` and `FinancialReportsView`.

## Developer Notes
- **Direct Costs & Dated History:** `CostsView` and `BillsView`'s Direct Costs tab still call `convertToEgp(c.amount, c.currency, undefined, rates)` (spot `db.rates`) rather than `getRateOfForDate` for `c.date`, whereas `InvoicesView`, `BillsView` bills, and `BookingsView` record explicit dated rates onto each document.
- Currencies are also a category in **All categories** (FEAT-21); a rate changed there is logged in `db.rate_history` the same way.
- **Domain gap:** no automatic download of Central Bank of Egypt (CBE) rates and no month-end revaluation of open foreign-currency balances (unrealised FX).
