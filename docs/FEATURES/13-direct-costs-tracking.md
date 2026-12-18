# FEAT-13: Direct Operational Costs Tracking

## Feature Information
- **Feature Name:** Direct Operational Costs Tracking
- **Feature ID:** `FEAT-13`
- **Description:** Ledger for recording direct shipment/vendor expenses (stevedoring, port dues, feeder haulage, equipment lease, customs escort, bunkers) in USD/EGP/EUR with automatic EGP equivalent consolidation.
- **Business Purpose:** Capture direct variable costs per vendor and shipment reference to determine net job profitability.
- **Target User / Actor:** Finance (`finance`), Operations (`ops`), System Admin (`admin`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Vendors → **Bills & pay bills** → tab **Direct costs**. The stand-alone `costs` screen (`CostsView`, unguarded, not in the sidebar, with hard-coded sample defaults) was removed in the accounting restructure.
- **Available Actions:**
  - Record direct cost with `Vendor / Supplier` (`required`), `Cost Category`, `Amount` (`min="0.01"`, `required`), `Currency` (`USD`, `EGP`, `EUR`), `Reference No. (Optional)`, and `Description / Memo`.
  - View consolidated EGP total and branch-filtered direct cost table.

## Technical Implementation
- **Source Files:** `src/views/FinanceExtraViews.tsx` (`CostsView`, lines 21–205), `src/utils/calculations.ts` (`convertToEgp`).
- **Key Functions:**
  - `handleAddCost` (`FinanceExtraViews.tsx:42`): Creates `CostRecord`, logs `costs.added`, prepends to `db.costs`, saves DB.
  - `convertToEgp(c.amount, c.currency, undefined, rates)` (`calculations.ts:92`): Converts each cost to EGP minor units using `db.rates`.

## Feature Dependencies
- Reads `db.costs`, `db.rates`.
- Consumed by `RefReportView` (`FEAT-15`) and `VendorsView` (`FEAT-19`).

## Developer Notes
- **Reference Matching Quirk:** `CostsView` offers a free-text `Reference No.` input (`placeholder="REF-..."`) and saves it into `cost.ref_id`. `RefReportView` matches `c.ref_id === ref.no` or `bkIds.includes(c.booking_id || '')`, while `CostsView` does not expose a `booking_id` selector or a `<select>` of existing `db.refs`.
- **RBAC:** No `canWrite` check is applied; `viewer` users see the creation form.
- Direct costs are **not posted to the ledger**; they feed the reference profit report and the income statement only. For anything paid, use a vendor bill (FEAT-27) or a treasury day book row (FEAT-31) so cash and payables stay right.
