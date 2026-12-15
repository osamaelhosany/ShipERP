# FEAT-21: Master Data — All Categories & “+ Add new” Everywhere

## Feature Information
- **Feature Name:** Master Data Catalogue (All categories)
- **Feature ID:** `FEAT-21`
- **Description:** One schema-driven screen to add, edit, activate / deactivate and (when unused) delete every master-data category, with shipping-line field sets and validation. Every dropdown that reads master data offers “+ Add new …”, which opens the same form and selects the new item.
- **Business Purpose:** Keep ports, vessels, equipment, dangerous goods, tariffs, parties, service items and accounting set-up consistent across bookings, B/Ls, invoices, bills and the ledger, without leaving the form you are working in.
- **Target User / Actor:** All roles that can open the screen (`admin`, `ops`, `finance`, `viewer`); `viewer` is read-only and gets no “+ Add new” entries.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Admin** → **All categories** (`currentView === 'masters'`), plus “+ Add new …” inside dropdowns across the app.
- **Groups:** Operations, Import, Accounting and Admin departments. Every list sorts by clicking a column header.
- **Screen:** grouped category picker, search, list with status, add / edit form, **Activate / Deactivate**, and **Delete** that is refused while the item is referenced elsewhere (the blocking records are listed).
- **Categories (`MASTER_CATEGORIES` in `src/utils/masterData.ts`):**

| Group | Category | Stored in | Notable fields / checks |
|---|---|---|---|
| Operations | Containers | `db.m.containers` | ISO 6346 check digit, size / type, owner (SOC / COC / leased), lessor, tare, max gross, CSC / ACEP due, status, location |
| Operations | Container types (ISO 6346) | `db.m.container_types` | short code (`40HC`), ISO size-type (`45G1`), length, TEU factor, tare, max gross, CBM, reefer |
| Operations | Storage locations | `db.m.storage_locations` | code, type, port, operator, capacity (TEU), customs bonded, free storage days |
| Operations | Dangerous goods (IMDG list) | `db.m.dg_goods` | UN no. (4 digits), proper shipping name, class, subsidiary risk, packing group, flash point, marine pollutant, EmS, stowage, segregation group, limited quantity |
| Operations | Ports | `db.m.ports` | UN/LOCODE format check, country, port type, terminals, customs office code, time zone |
| Operations | Vessels | `db.m.vessels` | IMO number check digit, call sign, MMSI, flag, type, TEU, reefer plugs, DWT, GT, NT, LOA, built, class society, ownership, service |
| Operations | Tariffs and charges | `db.m.tariffs` | charge (service item), POL, POD, equipment, basis, amount, currency, validity |
| Operations | Charter parties | `db.m.charters` | C/P reference, type (voyage, time, trip time, bareboat, COA), C/P form and date, vessel, charterer, owner, broker, laycan, load / discharge, rate basis, freight or hire, laytime (SHINC/SHEX), demurrage / despatch, address commission and brokerage |
| Import | Import rates (local charges, D&D, deposits) | `db.m.import_rates` | code, description, type (per container, per B/L, demurrage tier, detention tier, free days, deposit), 20' / 40' dry and reefer rates, currency, VAT, tier length, free days apply to; also edited in Import › Import rates; read by every import invoice, D&D and print (FEAT-35) |
| Operations | References (job files) | `db.refs` | numbered automatically |
| Accounting | Service items (invoices & bills) | `db.m.service_items` | used on (invoices, bills, both), default price / cost, revenue account and cost account (required by *used on*, must exist in the chart of accounts, “+ New account” from the form) |
| Accounting | Chart of accounts | `db.acct` | next free code in the type's range |
| Accounting | Currencies and exchange rates | `db.rates` | rate changes are logged in `db.rate_history` |
| Accounting | Tax rates | `db.taxrates` | see FEAT-34 |
| Accounting | Bank accounts | `db.acct` (type Banks) | bank, IBAN, SWIFT, currency |
| Admin | Customers | `db.m.customers` | credit terms, limit, tax ID |
| Admin | Agents (client agents) | `db.m.agents` | commission, credit limit |
| Admin | Vendors | `db.m.vendors` | category, payment terms, bank details |
| Admin | Employees | `db.emps` | numbered automatically; full record in FEAT-20 |
| Admin | Departments | `db.m.departments` | feeds HR department lists |

- **“+ Add new” wiring:** bookings, B/Ls (party blocks fill from customers or agents), shipping instructions, invoices, bills, receipts and notes, bill payments, journal entries, chart of accounts, fixed assets, tax rates, banks, cheques, deposits / withdrawals, bank statements, custodies, treasury day book, HR (department, manager, currency, KPIs, commissions), reference commissions, amend fees, container moves and the Containers & VGM window.

## Technical Implementation
- **Source Files:** `src/views/MastersView.tsx`, `src/components/MasterForm.tsx` (`MasterFields`, `MasterWarnings`, `QuickAddModal`, `MasterSelect`, `QuickAddButton`, `QuickSelect`), `src/utils/masterData.ts`, `src/utils/iso6346.ts`.
- **Category contract (`MasterCategory`):** `key`, `label`, `singular`, `group`, `fields`, `unique`, `get` / `put` (where rows live), `optionValue` / `optionLabel` (what other screens store), `validate`, `fixed`, `usage` (who references the item), `prepare` (numbers, codes, side effects), `selectable` (hide inactive, closed or terminated items in dropdowns).
- **Key Functions:** `getCategory`, `masterOptions`, `fieldOptions`, `emptyDraft`, `draftFrom`, `validateDraft`, `finaliseDraft`, `saveDraft`, `upsertItem`, `removeItem`, `checkImoNumber`, `isUnLocode`, `isUnNumber`, `getContainerTypes`, `getDepartments`, `departmentNames`, `serviceItemsFor`, `currencyOptions`, `portOptions`, `accountCodeOptions`.
- **`QuickSelect`:** a drop-in `<select>` that keeps the screen's own options and appends one “+ Add new …” entry per `QuickAddSpec`; choosing it opens `QuickAddModal` and selects the created item.
- **Tests:** `src/utils/masterData.test.ts` (validation, usage guards, options, bank-account storage).

## Developer Notes
- To add a category, add one `MasterCategory` entry; the screen, quick-add modal and dropdown options follow from it.
- Static lists `PORTS_LIST`, `VESSELS_LIST`, `IMDG_CLASSES` in `src/services/db.ts` remain only as seed / fallback data.
- **Domain gaps:** no import from the UN/LOCODE or IMO GISIS registers, no container lease contracts (on-hire / off-hire, per-diem), and tariffs are not yet used by the booking freight calculation (FEAT-03 still uses fixed rates).
