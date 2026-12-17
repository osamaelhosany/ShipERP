# FEAT-33: Fixed Assets & Depreciation

## Feature Information
- **Feature Name:** Fixed Assets & Depreciation
- **Feature ID:** `FEAT-33`
- **Description:** Asset register with straight-line or double-declining-balance depreciation, a monthly depreciation run that posts one entry at month end, a per-asset schedule, and disposal with gain or loss.
- **Business Purpose:** Track the line's own equipment (owned containers, chassis, reefer gensets, vehicles, office and IT equipment) and charge depreciation to the P&L each month.
- **Target User / Actor:** Finance and Admin write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Accounting** → **Chart of accounts** → tab **Fixed assets & depreciation** (`AccountingView`, tab `assets`).
- **Register:** number `FA-YYYY-0001`, name, category, location, serial, acquisition date, depreciation start, cost, salvage value, useful life (months), method (`straight_line` or `declining`), cost account (a *Fixed assets* account), currency, and depreciation already accumulated before registration.
- **Monthly run:** choose the month; every active asset due for depreciation is charged in one journal entry dated at month end.
- **Schedule:** month-by-month charge, accumulated depreciation and net book value, with posted months marked.
- **Dispose:** date, proceeds and the account receiving them; the gain or loss is posted.

## Technical Implementation
- **Source Files:** `src/views/FixedAssetsPanel.tsx`, `src/utils/assets.ts`, `src/utils/ledger.ts`.
- **Key Functions:** `registerAsset`, `runDepreciation`, `disposeAsset`, `schedule`, `depreciationDue`, `monthlyCharge`, `netBookValue`, `accumulated`, `addMonths`, `monthsBetween`.
- **Postings:** depreciation Dr `6200 Depreciation expense` / Cr `1690 Accumulated depreciation`; disposal clears cost and accumulated depreciation, books proceeds, and posts the difference to `4910 Gain / loss on disposal of assets`.
- **Data Model:** `FixedAsset` in `src/types/erp.ts`; stored in `db.assets`. Journal `source: 'asset'` and `'depreciation'`.

## Feature Dependencies
- FEAT-14 (ledger, fixed-asset accounts `16xx`).

## Developer Notes
- **Domain gaps:** no link between owned containers in master data (FEAT-21) and the asset register, no revaluation or impairment, and no separate tax depreciation book (Egyptian tax depreciation rates differ from accounting rates).

## Available balance (December 2026, PR 45)

Payout forms (bank withdrawals and transfers, cash vouchers, bill payments, asset purchases) show the paying account's available balance under the amount (`components/AvailableBalance.tsx`) and warn when the amount is more. A bank account can be set to **Allow overdraft** (`allow_overdraft`), which turns the warning into a note.
