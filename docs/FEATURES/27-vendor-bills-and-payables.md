# FEAT-27: Vendor Bills, Bill Payments & Vendor Reports (Accounts Payable)

## Feature Information
- **Feature Name:** Vendor Bills & Payables
- **Feature ID:** `FEAT-27`
- **Description:** Vendor bills with service-item lines that post to each item's cost account, VAT input at the rate in force, automatic ledger posting on every save, bill payments with allocation, vendor advances and FX difference, a direct-costs register, and vendor balances, aging and statements.
- **Business Purpose:** Record terminal, stevedoring, haulage, slot, agency and overhead invoices from vendors, keep payables and VAT input correct, and pay vendors from the right bank or cash box with a clear audit trail.
- **Target User / Actor:** `finance` and `admin` write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Sidebar → **Accounting** → *Vendors* → **Bills & payments** (`currentView === 'bills'`).
  - Sidebar → **Accounting** → *Vendors* → **Vendor reports** (`currentView === 'apreports'`).
- **Bills & payments, three tabs:**
  1. **Bills:** vendor (master data, “+ Add new”), bill no. (blank = `BILL-{BRANCH}-{YYYY}-{SEQ}`), branch, bill date, due date, currency and rate to EGP on the bill date, account, reference, VAT (default: rate in force on the bill date). Lines pick a **service item** used on bills (“+ Add new service item”) with description, quantity, unit cost and VAT flag. Live subtotal, VAT input, total and EGP equivalent. List with filters `All` / `Unpaid` / `Paid`, **Print**, **Pay** (opens the payment form for this bill), **Edit**, two-click **Delete**.
  2. **Payments:** bill payment form (vendor, paying bank or cash box, date, amount, method cash / transfer / cheque, allocation to open bills; anything unallocated is a vendor advance) and the payments list with **Print** and **Void** (reason required). After posting, **Print payment voucher** opens the A4 payment voucher in the layout chosen in Admin › Appearance (A classic, B modern, C two copies per page): vendor with tax ID and bank details, amount in words, paying account, each bill with its amount, settled before, this voucher and balance after, any advance, journal number and three signatures (`voucherLayouts.ts`, `utils/vouchers.ts`).
  3. **Direct costs:** quick single-line cost register (FEAT-13).
- **Vendor reports (`ApReportsView`):** **Balances**, **Aging** by due date, **Vendor statement** (printable).
- Bills created before the ledger existed can be posted in one action from the banner on the Payments tab; their old single-sided bank movement is replaced by the payment.

## Technical Implementation
- **Source Files:** `src/views/BillsView.tsx`, `src/views/PayablesView.tsx` (`VendorSelect`, `BillPaymentForm`, `BillPaymentsList`, `ApReportsView`), `src/utils/payables.ts`, `src/utils/ledger.ts`.
- **Posting:** `App.handleSaveDb` runs `syncBills` after every save. Each bill line posts Dr the service item's cost account (else the bill account, else `5110 Direct voyage costs` when tied to a reference, else `6110 G&A`) / Dr `1510 VAT input` / Cr `2110 Trade payables` (party = vendor). Edits re-post, deletes reverse; `paid` / `unpaid` comes from payments.
- **Payment:** `recordBillPayment` posts Dr payables at the bill rate / Cr bank or cash; the FX difference goes to `4900`. `voidBillPayment` reverses it.
- **Key Functions (`src/utils/payables.ts`):** `billVendor`, `vendorList`, `apAccount`, `billExpenseAccount`, `serviceCostAccount`, `billSig`, `billAllocated`, `billOpen`, `syncBills`, `recordBillPayment`, `voidBillPayment`, `backfillBills`, `vendorPostings`, `vendorBalances`, `vendorStatement`, `openBills`.
- **Data Model:** `VendorBill`, `VendorBillLine` (`item`), `BillPayment`, `Allocation`; stored in `db.bills`, `db.billpays`.
- **Tests:** `src/utils/payables.test.ts`.

## Feature Dependencies
- FEAT-14, FEAT-19 (vendors), FEAT-21 (service items with cost accounts), FEAT-32 (issued cheques), FEAT-34 (VAT), FEAT-15 (reference costs), FEAT-28 (tax report).

## Developer Notes
- Some validation messages still use `window.alert`.
- **Domain gaps:** no withholding tax deducted on vendor payments (Egyptian WHT on services), no purchase orders / three-way match, and no recurring vendor accruals (e.g. monthly slot or terminal charges) for month-end.

## Available balance (December 2026, PR 45)

Payout forms (bank withdrawals and transfers, cash vouchers, bill payments, asset purchases) show the paying account's available balance under the amount (`components/AvailableBalance.tsx`) and warn when the amount is more. A bank account can be set to **Allow overdraft** (`allow_overdraft`), which turns the warning into a note.
