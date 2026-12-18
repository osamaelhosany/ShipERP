# FEAT-32: Banks, Cheques, Deposits & Withdrawals, Reconciliation and Statements

## Feature Information
- **Feature Name:** Banking
- **Feature ID:** `FEAT-32`
- **Description:** Bank accounts as ledger accounts, bank reconciliation over ledger postings, one cheque register for received and issued cheques with cheque books, deposits / withdrawals / transfers / charges / interest, and printable bank statements.
- **Business Purpose:** Egyptian shipping agencies settle much of their local business by post-dated cheque and hold USD, EUR and EGP accounts. The line needs cheques under collection and cheques payable on the balance sheet, serial-controlled cheque books, and a monthly reconciliation that matches the bank statement.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting**: **Bank transactions** (`banktx`, tabs *Debit / credit transactions*, *Cheques* `cheques`, *Bank accounts* `banks`), **Bank statements** (`bankstmt`), **Bank reconciliation** (`bankrec`). Statements and reconciliation open on their own, without the old five-tab bar. The `banks` and `cheques` keys still route to Bank transactions on that tab and keep their own permissions.
- **Banks:** add / edit bank accounts (bank, branch, IBAN with Egyptian 29-character length check, SWIFT, currency, opening balance). Each is a *Banks* account in the chart of accounts. The list shows book balance and last reconciliation.
- **Bank reconciliation:** pick the account and statement date, tick cleared items (ledger postings and legacy movements), enter the statement balance and see the difference. Bank charges or interest found on the statement can be posted from here. **Lock** when the difference is zero; **Undo** the last reconciliation.
- **Cheques** (one register):
  - *Received:* `In hand` → `Collected` (into a chosen bank) or `Bounced`. Bouncing voids the related receipt so the invoice is open again.
  - *Issued:* `Issued` → `Paid by bank` or `Cancelled`. Purposes: pay a vendor, cash withdrawal for the line (Dr cash box / Cr cheques payable), or other payee.
  - **Cheque books** per bank account give issued cheques their next serial; spoiled leaves and cancelled cheques stay in the register.
  - Optional allocation to the oldest open invoices or bills. Cheques due soon are highlighted.
  - Printable **cheque voucher** with the amount in words (`ChequeVoucherDoc`).
- **Debit / credit transactions:** post a deposit, withdrawal, transfer between accounts (with FX when currencies differ), bank charges or interest. Below the form, a register of bank movements for one bank or all, by period, with **Debit (in)** and **Credit (out)** columns, the other account, status and per-currency totals; *Include receipts, bill payments and cheques* widens it to every movement on the banks.
- **Bank statements:** printable statement with running balance and reconciled marks.

## Technical Implementation
- **Source Files:** `src/views/BankingView.tsx` (`BankingView`, `BankTab`), `src/utils/banking.ts`, `src/utils/ledger.ts`, `src/components/documents/FinanceDocs.tsx`, `src/utils/words.ts` (amount in words).
- **Key Functions (`src/utils/banking.ts`):** `postBankTx`, `addChequeBook`, `nextChequeSerial`, `leavesLeft`, `setChequeBookActive`, `receiveCheque`, `issueCheque`, `depositCheque`, `clearCheque`, `bounceCheque`, `cancelCheque`, `spoilChequeLeaf`, `reconPostings`, `toggleCleared`, `clearedBalance`, `lockReconciliation`, `undoReconciliation`.
- **Postings:**
  - Cheque received: Dr `1330 Cheques under collection` / Cr receivables; collected: Dr bank / Cr `1330`.
  - Cheque issued: Dr payables (or cash box for a withdrawal) / Cr `2120 Cheques payable`; paid by bank: Dr `2120` / Cr bank.
  - Charges: Dr `6120 Bank charges` / Cr bank.
- **Data Model:** `Cheque`, `ChequeBook`, `ReconciliationHistory`, `JournalLine.cleared / rec / rec_on`; stored in `db.cheques`, `db.chequebooks`, `db.recs`.

## Feature Dependencies
- FEAT-14 (ledger), FEAT-29 (receipts), FEAT-27 (bill payments), FEAT-31 (cash boxes), FEAT-16 (FX for transfers).

## Developer Notes
- The old reconciliation tab inside Chart of accounts was removed; reconciliation now works on ledger lines.
- **Check:** `postBankTx` posts *interest* to the FX gains / losses account (`4900`) when no counter account is chosen. A dedicated interest income account would be more correct.
- **Domain gaps:** no bank statement import (CSV / MT940 / CAMT.053) for automatic matching, and no letters of guarantee or bank facilities register.

## Available balance (December 2026, PR 45)

Payout forms (bank withdrawals and transfers, cash vouchers, bill payments, asset purchases) show the paying account's available balance under the amount (`components/AvailableBalance.tsx`) and warn when the amount is more. A bank account can be set to **Allow overdraft** (`allow_overdraft`), which turns the warning into a note.
