# FEAT-28: Tax Reports & Financial Statements

## Feature Information
- **Feature Name:** Tax Reports & Financial Statements
- **Feature ID:** `FEAT-28`
- **Description:** VAT return worksheet built from the VAT accounts (output VAT `2210`, input VAT `1510`) and financial statements built from the general ledger (income statement, balance sheet, trial balance) plus reference profitability, in EGP, printable.
- **Business Purpose:** Prepare the monthly VAT return figures for the Egyptian Tax Authority and management financial statements that tie to the ledger.
- **Target User / Actor:** `finance`, `admin`, `viewer`.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → *Settings & reports* → **Tax reports** (`taxreports`) and **Financial reports** (`finreports`).
- **Tax reports (`TaxesReportView`):** date range and a period status line ("Period closed through …: figures are final" or "Period open"). Tiles: output VAT with taxable sales, input VAT with taxable purchases, net VAT payable / (credit carried forward), estimated corporate income tax on ledger profit before tax at the rate in force on the end date (FEAT-34). A **VAT by document type** panel splits each side by source (sales invoices, debit notes, credit notes, vendor bills, custody expense receipts, manual journals, reversals). The **output** and **input VAT registers** list every posting to `2210` / `1510` in the period with document no., date, type, party, journal no., taxable base and VAT. Credit notes and reversals show as negative lines. **Print** gives the VAT return worksheet.
- **Financial reports (`FinancialReportsView`):** date range and **Print**; tabs:
  1. **Income statement:** revenue accounts, less cost of sales (COGS accounts) = gross profit; less operating expenses (expense accounts, including depreciation, bank charges, commissions and custody expenses) = operating profit; plus other income / (expense) (FX gains / losses `4900`, gain / loss on disposal `4910`) = profit before tax; less estimated corporate income tax (not posted) = profit after estimated tax. One line per account.
  2. **Balance sheet at the end date:** assets grouped as cash and banks, receivables (incl. cheques under collection), employee custodies, other current assets (incl. VAT input) and fixed assets net of accumulated depreciation; liabilities as payables (incl. cheques payable) and other liabilities (VAT output, commissions payable); equity as capital and reserves, retained earnings before the period and profit for the period. A banner says **Balanced** or shows the difference.
  3. **Trial balance:** every account with opening, debits, credits and closing in EGP from ledger postings.
  4. **Reference profitability:** FEAT-15.
- **Notes under the statements** list what is outside the ledger: direct costs (FEAT-13) not posted, legacy invoices and bills not yet backfilled, the income tax estimate, and whether the period is closed.

## Technical Implementation
- **Source Files:** `src/views/FinancialReportsView.tsx`, `src/utils/statements.ts` (`profitAndLoss`, `balanceSheet`, `vatReturn`), `src/utils/ledger.ts` (`postings`, `lockedThrough`), `src/utils/taxRates.ts` (`incomeTaxRateOn`).
- **P&L:** sum of postings in the period per revenue / COGS / expense account (natural sign). Revenue-class system accounts `fx` and `asset_disposal` are shown as other income.
- **Balance sheet:** for asset, liability and equity accounts, opening balance plus all postings up to the end date. Revenue and expense accounts are closed into equity: postings before the start date and P&L openings → retained earnings; postings in the period → profit for the period. Because every journal entry balances, `difference = assets − liabilities − equity` is zero unless opening balances or legacy single-sided `txns` do not balance; the difference is shown, never hidden.
- **VAT return:** every posting to the `vat_out` and `vat_in` system accounts in the period. Output VAT is credit-positive, input VAT debit-positive. The taxable base of each row is the revenue lines (output) or expense / COGS / fixed asset lines (input) of the same journal entry. The totals equal the movement on `2210` / `1510` for the period.
- Branch filter: postings carry the journal's `branch_id`; postings without a branch are always included. Foreign-currency opening balances are converted at today's rate, as in the trial balance.
- Tests: `src/utils/statements.test.ts`.

## Developer Notes
- Income tax is an estimate and is not posted; the balance sheet uses profit before tax. Post the provision with a manual journal at year end.
- Direct costs (FEAT-13) do not post journals, so they are not in the statements; enter them as vendor bills (FEAT-27) to include them.
- **Domain gaps:** no Egyptian VAT return form layout (Form 10) or ETA e-invoice reconciliation, no VAT settlement journal that clears `2210` / `1510` to VAT payable, no cash-flow statement, no comparative period columns.

## Zero-rated and exempt sales (December 2026, PR 45)

The VAT return shows zero-rated and exempt sales for the period in EGP (`noVatSales` in `utils/statements.ts`), from invoice lines without VAT, split by their VAT code (FEAT-11).
