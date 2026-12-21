# FEAT-30: Employee Custodies (Cash Advances)

## Feature Information
- **Feature Name:** Employee Custodies
- **Feature ID:** `FEAT-30`
- **Description:** Issue cash advances (custodies, “عهدة”) to employees from a bank or cash box, settle them with one or more expense receipts, returned cash or an excess payment, and follow due and open custodies per employee.
- **Business Purpose:** Port captains, clearance and operations staff routinely carry cash for port dues, customs fees, stamps and haulage. The line needs to know who holds company cash, for how long, and how it was spent, with VAT input captured on each receipt.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → *Custodies* → **Employee custodies** (`currentView === 'custody'`). Open custodies also show on the dashboard's Financial tab.
- **Tabs:** `Open custodies`, `Due custodies` (past their settle-by date, with a red warning), `By employee` (balances per employee), `All`.
- **New custody:** employee (from Employees master data, with “+ Add new…”), date, purpose, optional reference, paying bank / cash box, currency, amount and settle-by date.
- **Settle:** one settlement can hold several expense receipts (expense account, amount, VAT, description, receipt number).
  - If the receipts exceed the custody, the **excess** is paid to the employee from a chosen cash box or bank.
  - If they are less and the custody is closed, the **rest is returned** into a chosen cash box or bank.
- **Void:** voiding a settlement line reverses the whole settlement; voiding a custody reverses its issue entry. A reason is required.

## Technical Implementation
- **Source Files:** `src/views/TreasuryViews.tsx` (`CustodyView`), `src/utils/custody.ts`, `src/utils/ledger.ts`.
- **Postings:**
  - Issue: Dr `1410 Employee custodies` (party = employee) / Cr bank or cash.
  - Expense receipt: Dr expense account (+ Dr `1510 VAT input`) / Cr `1410`.
  - Return: Dr cash box or bank / Cr `1410`.
  - Excess: Dr expense / Cr cash box or bank.
- **Key Functions:** `issueCustody`, `settleCustody`, `settleCustodyFull` (multi-receipt with excess / return), `voidSettlement`, `voidCustody`, `custodyOpen`, `custodySettled`, `isCustodyDue`, `custodyByEmployee`.
- **Data Model:** `Custody` and `CustodySettlement` in `src/types/erp.ts`; stored in `db.custodies`. Journal `source: 'custody'`.

## Feature Dependencies
- FEAT-14 (ledger), FEAT-20 (employees), FEAT-31 (cash boxes appear in the treasury day book), FEAT-02 (Financial tab “Employee custodies”).

## Developer Notes
- Custody amounts are tracked in EGP for balances (`CUSTODY_BASE = 'EGP'`); a foreign-currency custody is converted at its own rate.
- Rows that custodies post into a cash box show in the treasury day book but are locked there; change them from this screen.
- **Domain gap:** no custody limit per employee and no approval step before issue.

## Void reasons (December 2026, PR 45)

Voiding a custody or one of its settlements asks for a reason, kept on the reversal.
