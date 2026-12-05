# FEAT-34: Tax Rates with Effective Dates

## Feature Information
- **Feature Name:** Tax Rates
- **Feature ID:** `FEAT-34`
- **Description:** The line maintains its own tax rates (VAT, corporate income tax, withholding tax, stamp, other), each valid from a date and optionally until a date. Documents pick the rate in force on their own date.
- **Business Purpose:** Rates change by law (Egyptian VAT has been 14% since 2017; withholding rates 1%, 3% and 5% by service type). Historic documents must keep the rate that applied when they were issued.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → *Settings & reports* → **Tax rates** (`currentView === 'taxrates'`). Also a category in **All categories** (FEAT-21).
- **Actions:** create and edit rates by type with `from` / `until` dates, optional ledger account code, default flag and notes. Making a new rate the default ends the previous default of the same kind on the day before.
- **Seeded rates:** VAT 14%, corporate income tax 22.5%, WHT 1%, 3% and 5%.
- **Where the rate is used:** invoices, vendor bills, debit and credit notes and amendment / cancellation fees default to the VAT rate in force on their date; the reference profitability report and financial reports use the income tax rate in force.

## Technical Implementation
- **Source Files:** `src/views/TaxRatesView.tsx`, `src/utils/taxRates.ts`.
- **Key Functions:** `TAX_KINDS`, `defaultTaxRates`, `ensureTaxRates` (adds the defaults to older databases), `ratesOn`, `taxRateOn`, `vatRateOn` (fallback 14), `incomeTaxRateOn` (fallback `db.rpt.tax` or 22.5), `checkTaxRate` (overlap and date checks).
- **Data Model:** `TaxRate` in `src/types/erp.ts`; stored in `db.taxrates`.

## Feature Dependencies
- FEAT-11, FEAT-27, FEAT-29, FEAT-10, FEAT-15, FEAT-28.

## Developer Notes
- **Domain gaps:** withholding tax rates are stored but not yet deducted on receipts or bill payments, and there is no WHT certificate (Form 41) output. Table tax and stamp duty are not computed on documents.
