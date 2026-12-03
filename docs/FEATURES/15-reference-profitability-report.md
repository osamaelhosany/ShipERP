# FEAT-15: Reference Profitability Report (EGP)

## Feature Information
- **Feature Name:** Reference Profitability Report (EGP)
- **Feature ID:** `FEAT-15`
- **Description:** Financial consolidation matrix converting all invoiced revenue and direct vendor costs into Egyptian Pounds (EGP) per Operational Reference (`REF-*`), applying configurable Overhead % and Corporate Income Tax % to compute Gross Margin, Net Profit, and Margin %.
- **Business Purpose:** Measure true job-level profitability across multi-currency shipping operations after overhead and taxes.
- **Target User / Actor:** Finance (`finance`), Management, System Admin (`admin`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **Reference report** (`currentView === 'refreport'`), or via **Profit Report** button in `ReferencesView`.
- **Available Actions:**
  - Adjust `Overhead % of Gross Revenue` (`0–50%`, default from `db.rpt.oh` or `5%`) and `Corporate Income Tax %` (`0–50%`, default from `db.rpt.tax` or `22.5%`); blurs auto-save to `db.rpt`.
  - Review profitability table with color-coded Margin % badges (`>=15%` green, `>=5%` amber, `<5%` red).

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`RefReportView`, lines 183–310), `src/utils/calculations.ts` (`convertToEgp`, `calculateNetProfit`).
- **Calculation Logic (`RefReportView:263-283`):**
  1. Finds bookings matching `b.ref_id === ref.no || b.ref_id === ref.id`.
  2. Finds invoices matching `bkIds.includes(i.booking_id || '') || i.ref_id === ref.no` and sums `convertToEgp(inv.amount, inv.currency, inv.rate, rates)`.
  3. Finds costs matching `bkIds.includes(c.booking_id || '') || c.ref_id === ref.no` and sums `convertToEgp(c.amount, c.currency, undefined, rates)`.
  4. Calls `calculateNetProfit(revEgpMinor, costEgpMinor, overheadPct, toMinor(ref.extra || '0'), taxPct)`:
     - `gross = rev - cost`
     - `oh = Math.round(rev * overheadPct / 100)`
     - `preTax = gross - oh - extra`
     - `tx = preTax > 0 ? Math.round(preTax * taxPct / 100) : 0`
     - `net = preTax - tx`

## Feature Dependencies
- Reads `db.refs`, `db.bookings`, `db.invoices`, `db.costs`, `db.rates`, `db.rpt`.

## Developer Notes
- **Reference Linking Subtlety:** `InvoicesView` stores `ref.id` (UUID) in `inv.ref_id`, while `RefReportView` line 266 checks `i.ref_id === ref.no` (not `ref.id`). Consequently, standalone invoices (with `booking_id: null`) linked to a Reference via `InvoicesView` will **not** be included in `RefReportView` unless `i.ref_id === ref.id` is also checked.
- **Note:** `handleUpdateDefaults` saves `db.rpt`, though `RefReportView` does not call `logAudit` on parameter change.
