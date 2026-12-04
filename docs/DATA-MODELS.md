# Data Models & Schema Documentation

All domain entities and the persisted root database schema are strictly typed in [`src/types/erp.ts`](../src/types/erp.ts) and instantiated/stored as JSON in `localStorage['shiperp.v1']` via [`src/services/db.ts`](../src/services/db.ts).

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    ShipERPDatabase ||--o{ Branch : contains
    ShipERPDatabase ||--o{ User : contains
    ShipERPDatabase ||--o{ ShippingInstructionDoc : contains
    ShipERPDatabase ||--o{ Booking : contains
    ShipERPDatabase ||--o{ BillOfLading : contains
    ShipERPDatabase ||--o{ Invoice : contains
    ShipERPDatabase ||--o{ VendorBill : contains
    ShipERPDatabase ||--o{ ReferenceItem : contains
    ShipERPDatabase ||--o{ UcrItem : contains
    ShipERPDatabase ||--o{ AcidRecord : contains
    ShipERPDatabase ||--o{ CostRecord : contains
    ShipERPDatabase ||--o{ AccountItem : contains
    ShipERPDatabase ||--o{ JournalTransaction : contains
    ShipERPDatabase ||--o{ ReconciliationHistory : contains
    ShipERPDatabase ||--o{ ExchangeRate : contains
    ShipERPDatabase ||--o{ ExchangeRateHistoryEntry : contains
    ShipERPDatabase ||--o{ ContainerMove : contains
    ShipERPDatabase ||--o{ FeeLogItem : contains
    ShipERPDatabase ||--o{ Employee : contains
    ShipERPDatabase ||--o{ EmployeeDoc : contains
    ShipERPDatabase ||--o{ AuditEntry : logs

    Branch ||--o{ Booking : scopes
    Branch ||--o{ BillOfLading : scopes
    Branch ||--o{ Invoice : scopes
    Branch ||--o{ VendorBill : scopes
    ShippingInstructionDoc ||--o| Booking : prefills
    Booking ||--o| VgmSubmission : collects
    VgmSubmission ||--|{ VgmContainerEntry : weighs
    ReferenceItem ||--o{ Booking : groups
    ReferenceItem ||--o{ UcrItem : groups
    ReferenceItem ||--o{ CostRecord : aggregates
    ReferenceItem ||--o{ VendorBill : links
    UcrItem ||--o{ Booking : tracks
    UcrItem ||--o{ BillOfLading : tracks
    Booking ||--o{ BillOfLading : spawns
    Booking ||--o{ Invoice : bills
    BillOfLading ||--o{ AcidRecord : declares
    Invoice ||--|{ InvoiceLine : contains
    VendorBill ||--|{ VendorBillLine : contains
    AccountItem ||--o{ JournalTransaction : records
    AccountItem ||--o{ VendorBill : settles
    Employee ||--o{ EmployeeDoc : owns
```

---

## 2. Shared Base Types (`src/types/erp.ts`)

### `UserRole`
`'admin' | 'ops' | 'finance' | 'hr' | 'viewer'`

### `BaseEntity`
Common metadata inherited by most operational, financial, and admin models:

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | `string` | Yes | UUID (`crypto.randomUUID()` or fallback ID). |
| `created_at` | `string` | Yes | ISO-8601 UTC timestamp. |
| `created_by` | `string` | No | Email of creator (or `'system'`). |
| `branch_id` | `string` | No | Owning `Branch.id`. |

---

## 3. Root Database Container: `ShipERPDatabase`

| Property | Type | Required | Default / Purpose |
|---|---|---|---|
| `schema_version` | `number` | Yes | Currently `1`. Validated on `loadDatabase()` with automatic field backfill for newly added collections. |
| `seq` | `Record<string, number>` | Yes | Auto-increment counters keyed by `${CODE}-${BRANCH_CODE}` (`BKG`, `BL`, `INV`, `BILL`, `SI`, `SD`, `JV`, `PV`, `REF`, `UCR`, `EMP`). |
| `branches` | `Branch[]` | Yes | Active and inactive port offices. |
| `users` | `User[]` | Yes | Registered workstation accounts. |
| `shipping_instructions` | `ShippingInstructionDoc[]` | No | Saved pre-booking Shipping Instructions & Shipping Declarations (`.docx` exportable). |
| `bookings` | `Booking[]` | Yes | Liner and charter shipment bookings (including optional `si_doc` and `vgm`). |
| `bls` | `BillOfLading[]` | Yes | Maritime Bills of Lading. |
| `invoices` | `Invoice[]` | Yes | Commercial & freight tax invoices. |
| `bills` | `VendorBill[]` | No | Vendor bills / accounts payable invoices with Input VAT. |
| `costs` | `CostRecord[]` | No | Direct operational vendor costs. |
| `refs` | `ReferenceItem[]` | No | Operational shipment reference files. |
| `ucrs` | `UcrItem[]` | No | WCO Unique Consignment References. |
| `acids` | `AcidRecord[]` | No | Egyptian Nafeza ACID customs records. |
| `acct` | `AccountItem[]` | No | Chart of Accounts (6 core account types). |
| `txns` | `JournalTransaction[]` | No | Cash/bank debit (`in`) & credit (`out`) vouchers (`JV-*`, `PV-*`). |
| `recs` | `ReconciliationHistory[]` | No | Completed bank statement reconciliations. |
| `cmoves` | `ContainerMove[]` | No | Container gate/vessel/yard events. |
| `audits` | `ContainerAuditRecord[]` | No | Yard physical count audits (model defined; unused by UI). |
| `feelog` | `FeeLogItem[]` | No | Amendment & cancellation fee log. |
| `fees` | `Partial<FeeTariff>` | No | Default tariff schedule for amendment/cancel fees. |
| `emps` | `Employee[]` | No | HR employee roster. |
| `empdocs` | `EmployeeDoc[]` | No | Employee compliance & security documents. |
| `kpi` | `Partial<KpiSettings>` | No | Global KPI bonus configuration. |
| `rates` | `ExchangeRate[]` | No | Supported currencies & latest FX spot rates relative to `EGP` (`1`). |
| `rate_history` | `ExchangeRateHistoryEntry[]` | No | Date-by-date historical exchange rate log. |
| `brand` | `Partial<CompanyBrand>` | No | Carrier legal branding used in UI and printed documents. |
| `tpl` | `Partial<InvoiceLayoutTpl>` | No | Printable invoice layout and label dictionary (`L`). |
| `rpt` | `{ oh?: string \| number; tax?: string \| number }` | No | Reference profitability & financial report overhead % and corporate tax % defaults. |
| `voy` | `Record<string, any>` | No | Per-voyage manifest metadata keyed by `"${vessel} / ${voyage_no}"`. |
| `m` | `Record<string, MasterGenericItem[]>` | Yes | Master directories (`ports`, `vessels`, `containers`, `tariffs`, `charters`, `vendor_bills`, `bank_accounts`, `dg_goods`, `service_items`, `agents`, `storage_locations`, `customers`, `vendors`). |
| `audit` | `AuditEntry[]` | Yes | Reverse-chronological audit log (capped at 200 entries). |
| `seeded_items` | `number` | No | Seed flag (`1`). |

---

## 4. Core Operational, SI/VGM & Customs Models

### 4.1 `ShippingInstructionDoc` (extends `BaseEntity`)
- `no` (`SI-...` or `SD-...`), `doc_type` (`'shipping_instruction' | 'shipping_declaration'`), `status` (`'draft' | 'used'`), `booking_id?`.
- Parties & Refs: `service`, `customer`, `shipper_name?`, `consignee`, `notify_party?`, `requestor?`, `service_contract?`, `edi_ref?`, `customer_ref?`, `po_no?`.
- Routing & Cargo: `freight_terms`, `payable_at?`, `place_origin?`, `haulage_pol?`, `gate_in?`, `gate_contact?`, `pol`, `pod`, `final_dest?`, `vessel`, `voyage_no`, `cargo_mode`, `container_type?`, `qty`, `cbm`, `cargo_desc?`, `packages?`, `hs_code?`, `gross_weight?`, `net_weight?`, `marks?`.
- DG & Cut-offs: `imo_haz?`, `imo_class?`, `un_no?`, `packing_group?`, `flash_point?`, `reefer?`, `soc?`, `first_receiving?`, `cutoff_dry?`, `si_cutoff?`, `vgm_cutoff?`, `notes?`.

### 4.2 `Booking` (extends `BaseEntity`) & `VgmSubmission`
- **Identity & Status:** `no` (`BKG-...`), `service` (`'liner' | 'charter'`), `status` (`'requested' | 'confirmed' | 'cancelled'`), `cancelled_on?`.
- **Parties & Terms:** `customer`, `consignee`, `shipper_name?`, `notify_party?`, `requestor?`, `service_contract?`, `edi_ref?`, `freight_terms` (`'prepaid' | 'collect'`), `payable_at?`, `customer_ref?`, `po_no?`, `agent_id?`, `notes?`.
- **Routing & Vessel:** `place_origin?`, `haulage_pol?`, `pol`, `pod`, `vessel`, `voyage_no`, `eta_pol?`, `etd_pol?`, `tr1?`, `cv1?`, `tr2?`, `terminal_pod?`, `final_dest?`, `eta_pod?`, `gate_in?`, `gate_contact?`.
- **Cargo & Equipment:** `cargo_mode` (`'fcl' | 'lcl'`), `container_type?`, `qty` (`number`), `cbm` (`number`), `cargo_desc?`, `packages?`, `hs_code?`, `gross_weight?`, `net_weight?`, `charter_type?` (`'voyage' | 'time'`), `daily_rate?`, `days` (`number`), `imo_haz?`, `imo_class?`, `reefer?`, `soc?`.
- **Cutoffs, Documents & Links:** `first_receiving?`, `cutoff_dry?`, `cutoff_reefer?`, `si_cutoff?`, `haz_cutoff?`, `vgm_cutoff?`, `ref_id?`, `ref_none?`, `ucr_id?`, `ucr_none?`, `si_doc?: { name, doc_type, uploaded_at, si_id? }`, `vgm?: VgmSubmission`.
- **`VgmSubmission`:** `method` (`'method_1' | 'method_2'`), `containers: VgmContainerEntry[]`, `authorized_person`, `authorized_title?`, `declaration_date`, `status` (`'submitted' | 'verified'`), `notes?`, `submitted_at`, `submitted_by?`. Only `method`, `containers`, `authorized_person` (name and position in one field) and `declaration_date` are edited in the UI; `authorized_title`, `weighing_party`, `status` and `notes` are legacy and preserved on save.
- **`VgmContainerEntry`:** `id`, `container_no`, `container_type`, `seal_no?`, `cargo_weight_kg`, `tare_weight_kg`, `vgm_weight_kg`, `weighbridge_ticket?` (legacy), `shipper_seal?` / `customs_seal?` (legacy), `stage?`, `picked_up_at?` / `gated_in_at?` / `loaded_at?` (auto-stamped from `stage`). This is the single source of VGM; the SI, B/L and VGM certificate read from it.

### 4.3 `BillOfLading` (extends `BaseEntity`)
- **Identity & Lifecycle:** `no` (`BL-...`), `booking_id` (`string | null`), `booking_no?`, `status` (`'draft' | 'approved' | 'issued' | 'released'`), `bl_type` (`'original' | 'telex_release' | 'seaway_bill' | null`), `doc_kind?` (`'draft' | 'proforma'`), `confirmed_by?`, `confirmed_on?`, `copies?: Array<{ no: number; at: string; by: string }>`.
- **Parties & References:** `shipper`, `consignee`, `notify?`, `also_notify?`, `carrier_name?`, `export_refs?`, `fwd_refs?`, `ref_id?`, `ucr_id?`.
- **Customs & Nafeza:** `hs_code?`, `importer_tax?`, `exporter_vat?`, `exporter_cc?`, `acid_no?`, `mbl_no?`, `movement?` (`'import' | 'transit' | 'transhipment'`).
- **Voyage & Equipment:** `pol`, `pod`, `vessel`, `voyage_no`, `place_receipt?`, `place_delivery?`, `delivery_status?`, `precarried?`, `onward?`, `origin?`, `on_board_date?`, `container_no?`, `container_type?`, `seal_no?`, `tare_weight?`, `packages?`, `cargo`, `marks?`, `gross_weight?`, `net_weight?`, `cbm?`.
- **Dangerous Goods:** `dg?` (`'no' | 'yes'`), `psn?`, `imo_class?`, `un_no?`, `packing_group?`, `flash_point?`, `marine_pollutant?` (`'no' | 'yes'`), `stowage?`.
- **Freight & Originals:** `freight_terms` (`'prepaid' | 'collect'`), `declared_value?`, `charges?`, `prepaid?`, `collect?`, `rate_exchange?`, `total?`, `payable_at?`, `originals?`.

### 4.4 `AcidRecord` (extends `BaseEntity`)
- `bl_id` (`string`, FK to `BillOfLading.id`), `acid` (19-digit string), `importer_tax?`, `exporter_vat?`, `exporter_cc?`, `exporter_name?`.
- `requested_on?`, `issued_on?`, `verified_on?`, `vtype?` (`'short' | 'other'`), `eta?`.
- `status`: `'requested' | 'issued' | 'verified' | 'on_bl' | 'manifest_submitted' | 'accepted' | 'correction' | 'cleared'`.
- `manifest_ref?`, `manifest_on?`, `notes?`, `ref_id?`, `hist?: Array<{ at: string; user: string; s: string }>`.

### 4.5 Operations Supporting Models (extends `BaseEntity`)
- **`ReferenceItem`**: `no` (`REF-...`), `name`, `customer`, `type` (`'liner' | 'charter' | 'nvocc' | 'other'`), `status` (`'open' | 'closed'`), `extra?` (EGP string).
- **`UcrItem`**: `no` (`UCR-...`), `ref_id?`, `desc?`, `shipper?`, `consignee?`, `notes?`, `closed?`.
- **`ContainerMove`**: `cno`, `ctype?`, `event` (`'gate_in' | 'transfer' | 'discharge_vessel' | 'repair' | 'survey' | 'gate_out' | 'load_vessel'`), `loc?`, `date`, `booking_id?`, `ref_id?`, `seal?`, `cond?` (`'sound' | 'damaged' | 'needs repair'`), `note?`, `by?`.
- **`ContainerAuditRecord`**: `loc`, `date`, `counted: string[]`, `expected: string[]`, `missing: string[]`, `extra: string[]`, `by`. *(Defined in types; no UI view writes to it yet.)*
- **`FeeLogItem`**: `type` (`'booking' | 'bl' | 'manifest' | 'cancel'`), `target`, `reason?`, `fee`, `currency`, `waived`, `invoice?`, `removed?`, `by`.
- **`FeeTariff`** (settings): `cur`, `amend_booking`, `amend_bl`, `amend_manifest`, `cancel_booking`, `taxable` (`'yes' | 'no'`), `tax_rate`.

---

## 5. Financial & Accounting Models

### 5.1 `Invoice` & `InvoiceLine`
- **`InvoiceLine`**: `item?`, `desc`, `qty` (`string | number`), `unit` (`string`), `tx?` (`boolean`).
- **`Invoice`** (extends `BaseEntity`): `no` (`INV-...`), `booking_id` (`string | null`), `customer`, `currency`, `amount` (decimal string), `status` (`'unpaid' | 'paid'`), `paid_on?`, `ref_id?`, `ucr_id?`, `agent_id?`, `fee_type?` (`'amendment' | 'cancellation'`), `rate?`, `taxable?`, `tax_rate?`, `lines?: InvoiceLine[]`, `subtotal?`, `tax?`.

### 5.2 `VendorBill`, `VendorBillLine` & `CostRecord`
- **`VendorBillLine`**: `desc`, `category?`, `qty` (`string | number`), `unit` (`string`), `tx?` (`boolean`).
- **`VendorBill`** (extends `BaseEntity`): `no` (`BILL-...`), `vendor`, `vendor_id?`, `bill_date`, `due_date?`, `ref_id?`, `account_id?`, `currency`, `rate?`, `taxable?`, `tax_rate?`, `lines: VendorBillLine[]`, `subtotal`, `tax`, `amount`, `status` (`'unpaid' | 'paid'`), `paid_on?`, `paid_account_id?`, `notes?`.
- **`CostRecord`** (extends `BaseEntity`): `booking_id?`, `ref_id?`, `category`, `vendor`, `description`, `amount` (decimal string), `currency`, `date`.

### 5.3 `AccountItem`, `JournalTransaction` & `ReconciliationHistory`
- **`ChartAccountType`**: `'accounts_payable' | 'accounts_receivable' | 'bank_boxes' | 'expenses' | 'fixed_assets' | 'equities'` (plus legacy `'cash' | 'bank' | 'custody'` normalized to `'bank_boxes'`).
- **`AccountItem`** (extends `BaseEntity`): `code?` (e.g., `'1101'`), `name`, `type` (`ChartAccountType`), `currency`, `opening`, `description?`, `stm_date?`, `stm_bal?`.
- **`JournalTransaction`** (extends `BaseEntity`): `vno?` (`JV-...` or `PV-...`), `acct` (FK `AccountItem.id`), `date`, `dir` (`'in' | 'out'`), `amount`, `cat?`, `desc?`, `ref_id?`, `invoice_id?`, `cleared?`, `rec?` (FK `ReconciliationHistory.id`), `rec_on?`.
- **`ReconciliationHistory`**: `id`, `acct`, `date`, `balance`, `at`, `n` (cleared count).

### 5.4 `ExchangeRate`, `ExchangeRateHistoryEntry` & `InvoiceLayoutTpl`
- **`ExchangeRate`**: `code` (e.g., `'USD'`), `name`, `symbol?`, `rate` (string relative to 1 EGP), `date?`, `active?`, `is_base?`.
- **`ExchangeRateHistoryEntry`**: `id`, `code`, `date` (`YYYY-MM-DD`), `rate`, `note?`, `updated_by?`.
- **`InvoiceLayoutTpl`**: `logo?`, `company`, `title`, `tax_no`, `color`, `address`, `stamp_text?`, `stamp_img?`, `stamp_pos` (`'left' | 'right'`), `stamp_color`, `paid_stamp`, `logo_pos?`, `paper?` (`'A4' | 'Letter'`), `tstyle?` (`'lines' | 'striped' | 'plain'`), `fsize?`, `footer?`, `show_tax?`, `show_egp?`, `notes`, `bank`, `L: Record<string, string>`, `cols: { qty: boolean; unit: boolean }`.

---

## 6. Identity, HR, Branding & Audit Models

- **`User`** (extends `BaseEntity`): `name`, `email`, `pass` (SHA-256 hex digest with `'shiperp:'` prefix), `role` (`UserRole`), `branches: string[]`, `active: boolean`, `must_change?: boolean`, `prefs?: { theme?, font?, size?, hg? }`.
- **`Branch`** (extends `BaseEntity`): `code` (2–4 chars, e.g., `'ALY'`), `name`, `city`, `locode?`, `currency`, `active`.
- **`Employee`** (extends `BaseEntity`): `no` (`EMP-...`), `name`, `title?`, `dept?`, `hire_date?`, `salary?`, `currency?`, `branch_id?`, plus optional demographic/payroll fields (`national_id`, `dob`, `gender`, `nationality`, `marital`, `mobile`, `phone`, `email`, `emergency_name`, `emergency_phone`, `manager`, `emp_type`, `status`, `ins_no`, `tax_no`, `bank_details`, `user_id`, `address`, `notes`).
- **`EmployeeDoc`** (extends `BaseEntity`): `emp_id`, `type`, `title`, `expiry?`, `fname?`, `mime?`, `size?`, `data?`.
- **`KpiSettings`**: `rate`, `min_pct`, `target`.
- **`CompanyBrand`**: `name`, `tag`, `logo?`, `address?`, `tax_no?`, `phone?`, `email?`, `logo_h?`, `show_doc_logo?`.
- **`AuditEntry`**: `at`, `user`, `action`, `detail`.
- **`MasterGenericItem`** (extends `BaseEntity`): `[key: string]: any` used for `db.m.*` collections (`customers`, `vendors`, `agents`, `ports`, `vessels`, `containers`, `tariffs`, `dg_goods`, `service_items`, `storage_locations`, etc.).

---

## 7. Seeded Initial Data Summary

On first boot (`createInitialDatabase()`), ShipERP populates:
- **Branches:** `ALY` (Alexandria HQ), `DAM` (Damietta Terminal).
- **Admin User:** `admin@shiperp.local` / `Admin@123` (`role: 'admin'`).
- **FX Rates & History:** `EGP=1`, `USD=48.50`, `EUR=52.20`, `SAR=12.92`, `GBP=61.80`, plus historical dated entries in `rate_history`.
- **Chart of Accounts:** 8 seeded accounts spanning all 6 types (`1101 Alexandria HQ Cash Box`, `1102 CIB Marine Operations USD`, `1103 Port Captain Petty Custody` as `bank_boxes`; `1201 Trade Accounts Receivable` as `accounts_receivable`; `2101 Trade Accounts Payable` as `accounts_payable`; `5101 Terminal Handling & Stevedoring Expenses` as `expenses`; `1501 Fleet Containers & Yard Equipment` as `fixed_assets`; `3101 Paid-In Share Capital` as `equities`).
- **Sample Vendor Bill:** `BILL-ALY-YYYY-00001` (`Alexandria Container Terminal`, `14%` Input VAT).
- **Live Pipeline Sample:** Confirmed booking `BKG-ALY-YYYY-00001` (`Mediterranean Agro Exports`), reference `REF-ALY-YYYY-00001`, UCR `UCR-ALY-YYYY-00001`, unpaid freight invoice `INV-ALY-YYYY-00001` (`$3,500.00`), draft B/L `BL-ALY-YYYY-00001`, and `gate_in` move for `MEDU7829104`.
