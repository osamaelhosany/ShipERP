# FEAT-31: Treasury General Ledger & Day Book

## Feature Information
- **Feature Name:** Treasury General Ledger & Treasury Day Book
- **Feature ID:** `FEAT-31`
- **Description:** Cash management for the line's cash boxes and banks: an Excel-like per-currency cash register (day book) with inline posting, editing and deletion; and a summary of every bank and cash box. (The account ledger moved to Chart of accounts › Account ledger; the cash receipt / payment voucher tab was removed in the accounting restructure because the day book posts the same movements.)
- **Business Purpose:** Cashiers record petty cash movements quickly (port dues, stamps, driver advances, client cash payments) while every row is still a balanced journal entry tied to the employee, client / agent, vendor, reference, booking and B/L it concerns.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → **Treasury (debit / credit)** (`currentView === 'treasury'`). Tabs: **Daily transactions (debit / credit)** and **Cash & bank summary**. Finance dashboard → **Treasury**.
- **Tabs (`TreasuryView`):**
  1. **Treasury day book** (default, `TreasuryDayBook`): one register per currency (EGP first) with opening balance and running balance. Columns: date, employee, client / agent, vendor, account type, description, reference, booking no., B/L no., debit, credit, balance, currency. Daily totals, filters for cash box, dates and free text, **Print** and **CSV**.
     - Typing in the last row and pressing post creates a balanced entry against the chosen cash box. The counter account defaults to the party's control account (client → `1310`, agent → `1320`, vendor → `2110`, employee → `1410`) or can be picked.
     - **Edit** (pencil) changes a row in place; **Delete** (bin) asks for an inline confirmation. Both reverse the old entry on its own date (and repost the corrected one for an edit), so the ledger keeps the full trail. Audit actions `treasury.edited`, `treasury.deleted`.
     - Edited and deleted pairs are hidden unless **Show edited and deleted rows** is ticked.
     - Rows posted from other screens (receipts, bill payments, custodies, cheques) and bank-reconciled rows are locked, with the reason shown.
  2. **Cash & bank summary:** every bank and cash box for a period with opening, debit, credit, closing and EGP equivalent.
  Sundry cash income and expenses are typed in the day book with the account type set to the income or expense account. Bank-side sundry movements go through Bank transactions.

## Technical Implementation
- **Source Files:** `src/views/TreasuryViews.tsx` (`TreasuryView`, `AccountOptions`), `src/views/TreasuryDayBook.tsx`, `src/utils/treasury.ts`, `src/utils/ledger.ts`.
- **Key Functions (`src/utils/treasury.ts`):** `treasuryCurrencies`, `postTreasuryRow`, `treasuryDayBook`, `treasuryRowBlocker`, `treasuryRowInput`, `editTreasuryRow`, `deleteTreasuryRow`, `dayBookCsv`, `isCashBox`.
- **Data:** rows are `JournalEntry` records with `source: 'treasury'`, plus `booking_id`, `bl_id` and `parties[]` so the day book can show who and what each movement concerns.
- **Validation:** cash box required, ISO date, either a debit or a credit (not both, not negative), description required.
- **Export:** CSV through `saveCsv` (UTF-8 with BOM, opens correctly in Excel with Arabic text).

## Feature Dependencies
- FEAT-14 (ledger, cash box accounts `11xx`), FEAT-21 (employees, clients, agents, vendors, references), FEAT-02 (Finance dashboard cash by currency reads the day book).

## Developer Notes
- The day book reads the ledger; it does not keep its own table. Anything that posts to a cash box appears here.
- **Domain gaps:** no daily cash count / till closing with variance posting, and no cash-limit alert per box.

## Available balance (December 2026, PR 45)

Payout forms (bank withdrawals and transfers, cash vouchers, bill payments, asset purchases) show the paying account's available balance under the amount (`components/AvailableBalance.tsx`) and warn when the amount is more. A bank account can be set to **Allow overdraft** (`allow_overdraft`), which turns the warning into a note.

The treasury day book fits the screen width without sideways scrolling.
