# FEAT-15: Reference Profitability Report

## Feature Information
- **Feature Name:** Reference Profitability Report
- **Feature ID:** `FEAT-15`
- **Description:** One report, available from Operations and from Financial reports, that computes revenue (net of VAT, split into ocean freight, surcharges, local charges and other), direct costs by cost group, commissions, other expenses, overhead, income tax and net profit per reference and per shipment, in EGP or USD.
- **Business Purpose:** Measure job and shipment profitability across currencies and catch loss-making references early.
- **Target User / Actor:** All roles that can open References (`ops`, `admin`, `viewer`) or Financial reports (`finance`, `admin`, `viewer`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Operations → **References** → profit report (`refreport`), and Accounting → **Financial reports** → tab **Reference profitability**.
- **Filters:** date range, customer, voyage, branch, status; currency EGP or USD; overhead % and income tax % (defaults from `db.rpt.oh` and the income tax rate in force, FEAT-34).
- **Output:** per reference and expandable per shipment: revenue buckets, cost groups (port & terminal, haulage & inland, agency & customs, equipment, bunkers & fuel, freight & slot cost, other), gross profit, commission, other expenses, overhead, tax, net profit and margin. **Print** and **CSV**.

## Technical Implementation
- **Source Files:** `src/views/ReferenceViews.tsx` (`RefReportView`), `src/views/FinancialReportsView.tsx` (`refs` tab), `src/utils/refProfit.ts`.
- **Calculation (`computeRefProfit`):**
  1. Links bookings, B/Ls, containers, invoices, vendor bills and direct costs to the reference (`getRefLinks`).
  2. Revenue: each invoice line net of VAT, classified by service item or description (`classifyRevenueLine`), converted to EGP at the document rate, or the rate on its date when the document has none (`docToEgp`).
  3. Costs: vendor bill lines and direct costs classified into cost groups (`classifyCost`).
  4. `gross = revenue − costs`; `contribution = gross − commission − other expenses`; `overhead = revenue × overhead %`; `preTax = contribution − overhead`; `tax = preTax > 0 ? preTax × tax % : 0`; `net = preTax − tax`.
- **Tests:** `src/utils/refProfit.test.ts`.

## Developer Notes
- The older defect where invoices linked by reference id were missed is fixed: `refMatches` accepts either the id or the number.
- Overhead is an allocation by % of revenue, not the actual G&A from the ledger.
- **Domain gaps:** no accrual of costs not yet billed by vendors (estimated costs per container / voyage), so references can look profitable before terminal and haulage bills arrive; no voyage P&L (vessel-level result across all references on a voyage).
