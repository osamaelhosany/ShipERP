# FEAT-11: Tax Invoicing & Payment Settlement

## Feature Information
- **Feature Name:** Tax Invoicing & Payment Settlement
- **Feature ID:** `FEAT-11`
- **Description:** Multi-line commercial tax invoice creation, editing, VAT calculation, predefined service item catalog pricing with FX conversion, date-by-date historical exchange rate lookup, live EGP equivalent preview, payment settlement (`Record Payment`), and printable invoice rendering.
- **Business Purpose:** Bill customers and agents for ocean freight, THC, documentation, and ancillary services, track open receivables, and unlock B/L cargo release upon payment.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Accounting** -> **4. Create & list invoices** (`currentView === 'invoices'`), or Dashboard -> **Invoices**.
- **Available Actions:**
  - Create or edit multi-line invoice (manual invoice number or auto-generated `INV-{BRANCH}-{YYYY}-{SEQ}`).
  - Pick customer via free-text input with autocomplete (`<datalist id="shiperp-customers-list">` from `db.m.customers`).
  - Set `Invoice Date (FX Lookup)` (`invDate`); changing `Invoice Date` or `Currency` automatically fetches the matching historical/spot FX rate into `Rate to EGP`.
  - Select from active currencies in `db.rates`.
  - Add/remove line items; pick from predefined `db.m.service_items` (automatically converts unit price to invoice currency using `db.rates` and sets per-line VAT flag `tx`).
  - Toggle `Taxable Status` and set `VAT Rate (%)` (default `14%`); mark individual lines taxable via `VAT` checkbox.
  - Link to `Reference` (`db.refs`) and `Agent` (`db.m.agents`).
  - **Record Payment** on unpaid invoices -> marks `status: 'paid'` and sets `paid_on` to today.
  - **Print** -> opens `InvoiceDoc` in `PrintModal`.
  - **Edit** or 2-step armed **Delete** (3-second timeout).
- **Validation Rules:**
  - `Customer / Billed Party *` is required.
  - At least one line item must have non-empty `desc` and `toMinor(unit) > 0`.

## Technical Implementation
- **Source Files:** `src/views/InvoicesView.tsx`, `src/utils/calculations.ts` (`calculateInvoiceTotals`, `getRateOf`, `getRateOfForDate`, `toMinor`, `fromMinor`), `src/components/documents/MaritimeDocuments.tsx` (`InvoiceDoc`).
- **Key Functions:**
  - `useEffect` (`InvoicesView.tsx:61-71`): When creating a new invoice (`if (editingId) return;`), syncs `rate` via `getRateOfForDate(currency, invDate, db.rates || [], db.rate_history || [])` (`'1'` for `EGP`).
  - `handlePickServiceItem(index, itemId)` (`InvoicesView.tsx:117`): Converts `item.price` from `item.currency` to active `currency` via `(price * itemRate) / curRate`.
  - `calculateInvoiceTotals(lines, taxable, taxRate)` (`calculations.ts`): Sums all line amounts into `sub`; sums only lines where `line.tx === true` into `taxableBase`; computes `tax = isTaxable ? Math.round((taxableBase * ratePct) / 100) : 0`.
  - `handlePayInvoice` (`InvoicesView.tsx:213`): Sets `status = 'paid'`, `paid_on = nowIso().slice(0, 10)`, logs `invoice.paid`.

## Feature Dependencies
- Reads `db.rates`, `db.rate_history`, `db.refs`, `db.m.customers`, `db.m.agents`, `db.m.service_items`, `db.tpl`, `db.brand`.
- Controls cargo release gating in `BlsView.tsx:handleReleaseCargo`.
- Feeds `DashboardView`, `ClientsView`, `StatementsView`, `TaxesReportView`, `FinancialReportsView`, `RefReportView`, and `AccountingView` Aging tab.

## Developer Notes
- **Invoice Payment vs Accounting Journal:** Marking an invoice `paid` in `InvoicesView` updates `Invoice.status` only; it does **not** automatically post a cash/bank inflow `JournalTransaction` in `AccountingView` (unlike Vendor Bills **Pay Bill**, which optionally posts a `PV-*` outflow).
- **Line Item Currency Conversion:** `handlePickServiceItem` uses spot `getRateOf` rather than `getRateOfForDate`.
- **Edit Date Persistence:** `handleEditClick` populates `invDate` from `inv.created_at.slice(0, 10)`, though `handleSubmit` on edit preserves the original `created_at` timestamp while saving edited `rate` and amounts.
