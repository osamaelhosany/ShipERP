# FEAT-28: Tax Reports & Financial Statements

## Feature Information
- **Feature Name:** Tax Reports & Financial Statements
- **Feature ID:** `FEAT-28`
- **Description:** VAT report (output VAT on invoices, input VAT on bills, net VAT payable or credit, estimated corporate income tax at the rate in force) and financial statements (income statement, balance sheet, trial balance and reference profitability) in EGP, printable.
- **Business Purpose:** Prepare the monthly VAT return figures and management financial statements.
- **Target User / Actor:** `finance`, `admin`, `viewer`.
- **Implementation Status:** Implemented (see notes for limits of the statements).

## User Experience
- **Accessibility:** Sidebar → **Accounting** → *Settings & reports* → **Tax reports** (`taxreports`) and **Financial reports** (`finreports`).
- **Tax reports (`TaxesReportView`):** date range; tiles for output VAT and taxable sales, input VAT and taxable purchases, net VAT payable / (credit), and estimated corporate income tax using the income tax rate in force on the end date (FEAT-34); output and input VAT registers; **Print**.
- **Financial reports (`FinancialReportsView`):** date range and **Print**; tabs:
  1. **Income statement:** revenue (invoice subtotals in EGP) less vendor bills and direct costs = gross profit; less expense-account postings and overhead allocation (`db.rpt.oh`); less income tax = net profit.
  2. **Balance sheet:** banks, cash boxes and custodies; receivables (ledger control accounts plus any not-yet-posted legacy invoices); fixed assets; payables (ledger plus legacy bills); equity; current period net profit.
  3. **Trial balance:** every account with opening, debits, credits and closing in EGP from ledger postings.
  4. **Reference profitability:** FEAT-15.

## Technical Implementation
- **Source Files:** `src/views/FinancialReportsView.tsx`, `src/utils/ledger.ts` (`postings`, `isDebitNormal`), `src/utils/taxRates.ts` (`incomeTaxRateOn`), `src/utils/calculations.ts` (`convertToEgp`).
- Account balances come from ledger postings in EGP at their posting rate; documents are converted at their stored rate.

## Developer Notes
- **Statements are not fully ledger-driven.** The income statement is computed from documents (invoices, bills, direct costs) plus an overhead percentage rather than from revenue and expense account balances, and the balance sheet only groups banks / cash / custody, receivables, fixed assets, payables and equity. VAT input and output, cheques under collection and payable, commissions payable, other current assets and other liabilities are not shown, so the balance sheet will not balance once those accounts carry balances. The trial balance in Chart of accounts (FEAT-14) is the reliable check. Moving both statements onto `trialBalance` grouped by `ACCOUNT_TYPES.cls` is recommended (see roadmap).
- The VAT report reads invoices and vendor bills only, not the `2210` / `1510` account balances: VAT on debit and credit notes (FEAT-29) and on custody expense receipts (FEAT-30) is in the ledger but missing from the VAT report.
- **Domain gaps:** no VAT return form layout (Egyptian Form 10), no ETA e-invoice reconciliation, no cash-flow statement.
