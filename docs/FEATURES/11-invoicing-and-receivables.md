# FEAT-11: Customer Invoices (Tax Invoices)

## Feature Information
- **Feature Name:** Customer & Agent Invoices
- **Feature ID:** `FEAT-11`
- **Description:** Multi-line invoices in any active currency with dated FX rate, service-item lines, VAT at the rate in force on the invoice date, reference / agent / UCR links, automatic posting to the general ledger on every save, payment through receipts, and A4 printing as *Invoice* or *Statement*.
- **Business Purpose:** Bill ocean freight, surcharges and local charges to shippers, consignees and agents, keep receivables and VAT output correct in the ledger, and gate cargo release on payment.
- **Target User / Actor:** `finance` and `admin` write; `viewer` read-only; hidden from `ops` and `hr`.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → *Clients & agents* → **Invoices** (`currentView === 'invoices'`); Finance dashboard. Freight invoices are also created automatically when a booking is confirmed (FEAT-03) and fee invoices from Amend & cancel fees (FEAT-10).
- **Form:**
  - Invoice no. (blank = `INV-{BRANCH}-{YYYY}-{SEQ}`), customer, agent (optional: the invoice then posts to the agent's current account), reference, invoice date (dd/mm/yyyy).
  - Currency from active currencies; the rate to EGP is fetched for the invoice date (`getRateOfForDate`) and can be overridden.
  - Lines: pick a **service item** (only items used on invoices; “+ Add new service item”), description, quantity, unit price, VAT flag per line.
  - VAT: taxable toggle and rate, defaulting to the VAT rate in force on the invoice date (FEAT-34).
  - **Printed title:** *Invoice* (tax invoice) or *Statement*.
- **List:** search, status, **Receive payment** (opens the receipt form, FEAT-29, pre-filled with this invoice), **Print** (A4 `InvoiceDoc`), a receipt icon that prints the latest receipt voucher of the invoice (FEAT-29), **Edit**, two-click **Delete**.
- **Rules:**
  - Customer required; at least one line with a description and a positive price.
  - An invoice with receipts or credit notes cannot be deleted or reduced below what is already settled; issue a credit note instead.
  - Invoices created before the ledger existed (`legacy_gl`) must be posted first from Client & agent reports before they can receive a payment.

## Technical Implementation
- **Source Files:** `src/views/InvoicesView.tsx`, `src/utils/receivables.ts` (`syncInvoices`, `invoiceOpen`, `allocatedTo`, `creditedTo`), `src/utils/calculations.ts` (`calculateInvoiceTotals`, `getRateOfForDate`), `src/utils/taxRates.ts` (`vatRateOn`), `src/utils/masterData.ts` (`serviceItemsFor`), `src/components/documents/MaritimeDocuments.tsx` (`InvoiceDoc`).
- **Posting:** `App.handleSaveDb` runs `syncInvoices` after every save: new invoices post Dr receivables (client `1310` or agent `1320`, party on the line) / Cr revenue (the service item's revenue account, else `4110`) / Cr VAT output `2210`; changed invoices (by `invoiceSig`) are reversed and re-posted; deleted invoices are reversed; `status` (`paid` / `unpaid`) is derived from receipts and credit notes. Posting problems are shown in a toast.
- **Totals:** `calculateInvoiceTotals(lines, taxable, taxRate)` sums all lines and taxes only lines with `tx`.
- **Data Model:** `Invoice`, `InvoiceLine` in `src/types/erp.ts` (`doc_title`, `legacy_gl`, `fee_type`, `ucr_id`, `agent_id`); stored in `db.invoices`.

## Feature Dependencies
- FEAT-14 (ledger), FEAT-29 (receipts, notes, aging, statements), FEAT-16 (rates), FEAT-34 (VAT), FEAT-21 (customers, agents, service items), FEAT-17 (layout), FEAT-04 (release gate).

## Developer Notes
- Picking a service item converts its price with spot rates (`getRateOf`), not the rate on the invoice date.
- Several validation messages still use `window.alert`.
- **Domain gaps:** no Egyptian Tax Authority (ETA) e-invoice submission (mandatory for B2B invoices in Egypt) and no UUID / QR on the printed invoice; no automatic local-charges invoice (THC, B/L fee, seal, documentation) from the tariff when a booking is confirmed.

## Updates (8 December 2026)

- **Excel export** (`src/utils/xlsxExport.ts`): each invoice row downloads that invoice as .xlsx, and *Export* downloads the filtered list as two sheets, invoices and charge lines.
- Invoices print with the active invoice design when one is set (FEAT-17).

## VAT codes and cancelled bookings (December 2026, PR 45)

- New invoices default to **Taxable**; a Non-Taxable invoice shows a warning.
- A line without VAT carries a VAT code: **0% zero-rated** (default: exports, international transport) or **Exempt** (`no_vat`). The VAT report shows those sales (FEAT-28).
- An unpaid invoice of a cancelled booking is marked **Needs credit note**.
