# FEAT-12: Client & Agent Statements of Account

> **Removed (accounting restructure, Dec 2026).** These screens listed invoices only, so receipts, debit and credit notes never reached the statement. Use **Customers & agents › Reports › Statement of account** (FEAT-29), which reads the ledger. Saved roles holding `stmt.view` / `agstmt.view` are read as `arreports.view`. The text below describes the removed screens.

## Feature Information
- **Feature Name:** Client & Agent Statements of Account
- **Feature ID:** `FEAT-12`
- **Description:** Multi-currency account ledger statements for direct commercial clients (`stmt`) and booking agents (`agstmt`), including debit/credit transaction rows, running balances, 4-bucket aging summary, credit terms display, agent commission calculation, and print export.
- **Business Purpose:** Reconcile open balances with customers and compute commission payable to maritime booking agents.
- **Target User / Actor:** Finance (`finance`), Operations (`ops`), System Admin (`admin`).
- **Implementation Status:** Partially Implemented (ledger, aging, commission, and printing work; `From Date` and `To Date` inputs are displayed in the statement header but do **not** filter `matchedInvoices`).

## User Experience
- **Accessibility:**
  - Client Statements: Sidebar -> **Accounting** -> **Client statements** (`currentView === 'stmt'`).
  - Agent Statements: Sidebar -> **Accounting** -> **Agent statements** (`currentView === 'agstmt'`).
- **Step-by-Step User Journey:**
  1. Select Client or Agent from the dropdown.
  2. Optionally set `From Date` / `To Date` period labels.
  3. Review live inline `StatementDoc` showing currency-grouped tables, running balances, aging buckets (`0-30`, `31-60`, `61-90`, `90+` days), and agent commission box (for agents with `commission > 0`).
  4. Click **Print / Export Statement** to open `PrintModal`.

## Technical Implementation
- **Source Files:** `src/views/StatementsView.tsx`, `src/components/documents/StatementDoc.tsx`.
- **Entity Discovery (`StatementsView.tsx:22-35`):**
  - `kind === 'agent'`: Uses `db.m.agents`.
  - `kind === 'client'`: Merges unique non-agent invoice `customer` names with `db.m.customers`.
- **Ledger Generation (`StatementDoc.tsx:58-115`):**
  - Groups `invoices` by `currency`.
  - Emits a Debit row on `created_at.slice(0, 10)` for every invoice, and a Credit row on `paid_on || invDate` for every `paid` invoice, sorted chronologically.
  - Computes aging across `unpaid` invoices using `(Date.now() - created_at) / 86400000`.
  - For agents, computes `Math.round((totalDebit * agentCommissionPct) / 100)` as commission payable.

## Feature Dependencies
- Reads `db.invoices`, `db.m.customers`, `db.m.agents`, `db.brand`.
- Renders inside `PrintModal` via `App.handlePrintStatement`.

## Developer Notes
- **Known Bug / Incomplete Filter:** `startDate` and `endDate` state in `StatementsView.tsx:38-39` are passed to `StatementDoc` solely for header text display (`{startDate || 'All records'} -> {endDate}`); `matchedInvoices` is never filtered by date range.
- **Client vs Agent Separation:** Client statements filter `!i.agent_id`, so invoices billed to a client *via an agent* appear only on the Agent statement.

## Status (December 2026)
- These two screens (`stmt`, `agstmt`) still read invoices directly and the date range is still display-only. The ledger-based **Statement of account** in **Accounting → Client & agent reports** (FEAT-29) includes receipts, debit and credit notes, FX differences and opening balances, and filters by date. Prefer it; these screens can be retired or rebuilt on `partyStatement`.
