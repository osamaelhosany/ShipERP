# FEAT-29: Receipts, Debit & Credit Notes and Client / Agent Reports

## Feature Information
- **Feature Name:** Receipts, Debit & Credit Notes, Client & Agent Reports
- **Feature ID:** `FEAT-29`
- **Description:** Accounts receivable sub-ledger on top of the double-entry general ledger: cash / transfer / cheque receipts allocated to open invoices and debit notes, client advances, debit and credit notes with VAT, and ledger-based balances, aging and statements of account per client or agent.
- **Business Purpose:** Record collections against freight and local-charge invoices at the correct exchange rate, book realised FX differences, adjust invoices without deleting them, and give finance an auditable open-item view per client and per agent.
- **Target User / Actor:** Finance (`finance`) and System Admin (`admin`) write; `viewer` read-only; hidden from `ops` and `hr`.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Sidebar → **Accounting** → *Clients & agents* → **Receipts, debit & credit notes** (`currentView === 'receipts'`).
  - Sidebar → **Accounting** → *Clients & agents* → **Client & agent reports** (`currentView === 'arreports'`).
  - Dashboard (Finance) → **Receipts** quick action.
- **Receipts, debit & credit notes** (laid out like Invoices: form on top, searchable list below, with Print and Void):
  - **Receipts tab:** pick client or agent (`PartySelect`, with “+ Add new…”), receiving bank or cash box, date, amount and method (`cash`, `transfer`, `cheque`). Open invoices and debit notes of that party are listed for allocation; any amount not allocated stays on account as an advance. A cheque receipt books the cheque into *Cheques under collection* (see FEAT-32).
  - **Debit notes / Credit notes tabs:** party, optional original invoice, reference, currency, rate, service-item lines, VAT (rate in force on the note date, FEAT-34) and a mandatory reason. A credit note against an invoice cannot exceed that invoice's open balance.
  - After posting, a **Print receipt voucher / Print debit note / Print credit note** button opens an A4 document. The receipt voucher prints in the layout chosen in Admin › Appearance (A classic voucher, B modern, C two copies per page with a cut line; `voucherLayouts.ts`, data in `utils/vouchers.ts`): party with tax ID and address, amount and amount in words, method and receiving account (or cheque, with "valid once the cheque is collected"), each settled invoice / debit note with its amount, settled before, this voucher and balance after, money on account, journal number and branch. Debit and credit notes print as `ArNoteDoc`. Each list row has **Print**.
  - **Void** asks for a reason and posts a reversal; nothing is deleted.
- **Client & agent reports** (`ArReportsView`), three tabs:
  - **Balances:** ledger balance per party and currency, with a shortcut to the statement.
  - **Aging:** open items by due date (invoice date + client credit days) in buckets `Not due`, `1-30`, `31-60`, `61-90`, `90+`.
  - **Statement of account:** period statement per currency or converted to EGP, printable.
  - A banner (`LegacyBackfillBanner`) offers **Post them to the ledger** for invoices created before the ledger existed (`legacy_gl`); invoices already marked paid get a receipt into a chosen account.

## Technical Implementation
- **Source Files:** `src/views/ReceivablesView.tsx` (`ReceivablesView`, `ReceiptForm`, `ArReportsView`, `PartySelect`, `TabBar`, `LegacyBackfillBanner`), `src/utils/receivables.ts`, `src/utils/ledger.ts`, `src/components/documents/FinanceDocs.tsx`.
- **Key Functions (`src/utils/receivables.ts`):**
  - `recordReceipt(db, input, user)`: validates allocations, posts Dr bank / cash (or cheques under collection) and Cr the party's control account at the **invoice rate**; the difference against the receipt-date rate goes to `4900 FX gains / losses`.
  - `voidReceipt`, `voidNote`: reverse the journal through `reverseEntry` and set `status: 'void'` with the reason.
  - `issueNote(db, input, user)`: debit note repeats the invoice pattern (Dr receivables / Cr revenue / Cr VAT output); credit note reverses it.
  - `invoiceOpen`, `debitNoteOpen`, `allocatedTo`, `creditedTo`, `openDocs`: open-item maths used by allocation and aging.
  - `syncInvoices(db, user)`: called from `App.handleSaveDb` on every save. Posts new invoices, re-posts edited ones (detected by `invoiceSig`), reverses deleted ones and derives `paid` / `unpaid` from receipts and credit notes.
  - `backfillInvoices`, `partyPostings`, `partyStatement`, `partyBalances`, `agingBucket`, `AGING_BUCKETS`.
- **Data Model:** `Receipt`, `Allocation`, `ArNote` in `src/types/erp.ts`; stored in `db.receipts`, `db.arnotes`. Journals in `db.journals` with `source` `receipt`, `debit_note`, `credit_note`.
- **Control accounts:** `1310 Trade receivables - clients` (`sys: 'ar'`), `1320 Agents current accounts` (`sys: 'agent_ar'`), `1330 Cheques under collection`, `2210 VAT output payable`, `4900 FX gains / losses`.
- **Audit:** every post and void is written to `db.audit`.

## Feature Dependencies
- FEAT-11 (invoices), FEAT-14 (ledger), FEAT-16 (dated FX rates), FEAT-32 (cheques), FEAT-34 (tax rates), FEAT-21 (service items, customers, agents).

## Developer Notes
- Invoices that have receipts allocated cannot be deleted or reduced below the allocated amount; correct them with a credit note.
- The older statement screens (`stmt`, `agstmt`, FEAT-12) still read invoices directly; the ledger-based statement in **Client & agent reports** is the one that matches the books.
- **Domain gaps:** no withholding-tax deduction on receipts (Egyptian WHT 1/3/5% is set up in Tax rates but not applied at collection), no dunning letters, and no ETA e-receipt (Egyptian Tax Authority) submission.

## Void reasons (December 2026, PR 45)

Voiding a receipt or note needs a reason; an empty one is refused (also for bill payments, FEAT-27, and custodies and their settlements, FEAT-30).
