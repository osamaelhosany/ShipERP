# Data Models & Schema Documentation

*Last reviewed: 5 December 2026.*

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
    ShipERPDatabase ||--o{ JournalEntry : ledger
    ShipERPDatabase ||--o{ Receipt : contains
    ShipERPDatabase ||--o{ ArNote : contains
    ShipERPDatabase ||--o{ BillPayment : contains
    ShipERPDatabase ||--o{ Custody : contains
    ShipERPDatabase ||--o{ Cheque : contains
    ShipERPDatabase ||--o{ ChequeBook : contains
    ShipERPDatabase ||--o{ TaxRate : contains
    ShipERPDatabase ||--o{ FixedAsset : contains
    ShipERPDatabase ||--o{ KpiRecord : contains
    ShipERPDatabase ||--o{ EmpCommission : contains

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
    BillOfLading ||--|{ BlContainerLine : lists
    JournalEntry ||--|{ JournalLine : balances
    JournalLine }o--|| AccountItem : posts_to
    AccountItem ||--o{ AccountItem : parent_of
    Invoice ||--o| JournalEntry : posts
    VendorBill ||--o| JournalEntry : posts
    Receipt ||--|{ Allocation : allocates
    Receipt }o--o{ Invoice : settles
    ArNote }o--o| Invoice : adjusts
    BillPayment ||--|{ Allocation : allocates
    BillPayment }o--o{ VendorBill : settles
    Cheque }o--o| Receipt : records
    Cheque }o--o| BillPayment : records
    ChequeBook ||--o{ Cheque : serials
    Custody ||--|{ CustodySettlement : settled_by
    Custody }o--|| Employee : held_by
    EmpCommission }o--|| Employee : earned_by
    EmpCommission }o--o| ReferenceItem : mirrored_in
    KpiRecord }o--o| Employee : scores
    ReferenceItem ||--o{ RefCommission : deducts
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
| `seq` | `Record<string, number>` | Yes | Counters. Documents: `${CODE}-${BRANCH}-${YYYY}` (`BKG`, `BL`, `INV`, `BILL`, `REF`, `UCR`, `EMP`, `FEE`, `SI`, `SD`). Journals: `${PREFIX}-${YYYY}` (`JV`, `SJ`, `RV`, `DN`, `CN`, `PJ`, `PV`, `CU`, `TV`, `BV`, `CQ`, `CM`, `FA`, `DP`, `RJ`). Registers: `FA-YYYY`, `CHQR-YYYY`, `CHQI-YYYY`, `COM-YYYY`. |
| `branches` | `Branch[]` | Yes | Active and inactive port offices. |
| `users` | `User[]` | Yes | Registered workstation accounts. |
| `shipping_instructions` | `ShippingInstructionDoc[]` | No | Saved pre-booking Shipping Instructions & Shipping Declarations (`.docx` exportable). |
| `imports` | `ImportFile[]` (`src/utils/imports.ts`) | No | Import department files: stage (10 stages), B/L, release type, parties, voyage, ACID, containers with discharge / gate-out / empty-return dates, holds, invoice and D&D invoice ids, deposit and refund with their journals, D/O, customs declaration, history (FEAT-35). Rates in `m.import_rates`; chosen import print design in `print_layouts.import`. |
| `bookings` | `Booking[]` | Yes | Liner and charter shipment bookings (including optional `si_doc` and `vgm`). |
| `bls` | `BillOfLading[]` | Yes | Maritime Bills of Lading. |
| `invoices` | `Invoice[]` | Yes | Commercial & freight tax invoices. |
| `bills` | `VendorBill[]` | No | Vendor bills / accounts payable invoices with Input VAT. |
| `costs` | `CostRecord[]` | No | Direct operational vendor costs. |
| `refs` | `ReferenceItem[]` | No | Operational shipment reference files. |
| `ucrs` | `UcrItem[]` | No | WCO Unique Consignment References. |
| `acids` | `AcidRecord[]` | No | Egyptian Nafeza ACID customs records. |
| `acct` | `AccountItem[]` | No | Chart of accounts (12 types, parent / group accounts, system control accounts with `sys`). |
| `txns` | `JournalTransaction[]` | No | **Legacy** single-sided cash / bank movements, kept read-only for history. |
| `journals` | `JournalEntry[]` | No | Double-entry general ledger (every posting since the ledger was introduced). |
| `receipts` | `Receipt[]` | No | Money received from clients / agents with allocations. |
| `arnotes` | `ArNote[]` | No | Debit and credit notes to clients / agents. |
| `billpays` | `BillPayment[]` | No | Payments to vendors with allocations. |
| `custodies` | `Custody[]` | No | Employee cash advances and their settlements. |
| `cheques` | `Cheque[]` | No | Received and issued cheques register. |
| `chequebooks` | `ChequeBook[]` | No | Cheque books (serial ranges) per own bank account. |
| `taxrates` | `TaxRate[]` | No | VAT, income, withholding, stamp and other rates with effective dates. |
| `assets` | `FixedAsset[]` | No | Fixed asset register. |
| `recs` | `ReconciliationHistory[]` | No | Locked bank reconciliations. |
| `cmoves` | `ContainerMove[]` | No | Container gate/vessel/yard events. |
| `audits` | `ContainerAuditRecord[]` | No | Yard physical count audits (model defined; unused by UI). |
| `feelog` | `FeeLogItem[]` | No | Amendment & cancellation fee log. |
| `fees` | `Partial<FeeTariff>` | No | Default tariff schedule for amendment/cancel fees. |
| `emps` | `Employee[]` | No | HR employee roster. |
| `empdocs` | `EmployeeDoc[]` | No | Employee compliance & security documents. |
| `kpi` | `Partial<KpiSettings>` | No | Legacy KPI bonus settings (no longer used by the HR screen). |
| `kpis` | `KpiRecord[]` | No | KPI lines per employee / department and period. |
| `commissions` | `EmpCommission[]` | No | Employee commission register. |
| `rates` | `ExchangeRate[]` | No | Supported currencies & latest FX spot rates relative to `EGP` (`1`). |
| `rate_history` | `ExchangeRateHistoryEntry[]` | No | Date-by-date historical exchange rate log. |
| `brand` | `Partial<CompanyBrand>` | No | Carrier legal branding used in UI and printed documents. |
| `tpl` | `Partial<InvoiceLayoutTpl>` | No | Printable invoice layout and label dictionary (`L`). |
| `rpt` | `{ oh?: string \| number; tax?: string \| number }` | No | Reference profitability overhead % and corporate tax % defaults (the financial statements no longer apply an overhead %). |
| `voy` | `Record<string, any>` | No | Per-voyage manifest metadata keyed by `"${vessel} / ${voyage_no}"` (particulars, `bl_ids` selection, `status: 'final'`, Nafeza e-manifest filing `nafeza`). |
| `nafeza` | `{ setup?: Record<string, boolean> }` | No | Agency Nafeza onboarding checklist. |
| `print_layouts` | `{ booking?, bl?, manifest?: 'A' \| 'B' \| 'C' }` | No | Chosen print layout per document (Admin › Appearance). |
| `m` | `Record<string, MasterGenericItem[]>` | Yes | Master directories: `containers`, `container_types`, `storage_locations`, `dg_goods`, `ports`, `vessels`, `tariffs`, `charters`, `service_items`, `customers`, `agents`, `vendors`, `departments` (see FEAT-21; references, accounts, currencies, tax rates and employees live in their own collections). |
| `audit` | `AuditEntry[]` | Yes | Reverse-chronological audit log (capped at 200 entries). |
| `seeded_items` | `number` | No | Seed flag (`1`). |
| `demo_users_seeded` | `boolean` | No | Demo department users were added once (demo build only). |
| `period_lock` | `PeriodLock` (`through`, `by`, `at`, `note?`, `history?[]`) | No | Books closed through `through` (YYYY-MM-DD): postings, reversals and invoice / bill changes dated on or before it are refused. `history` keeps earlier close dates, newest first. |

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
- **Identity & Lifecycle:** `no` (`BL-...`), `booking_id` (`string | null`), `booking_no?`, `status` (`'draft' | 'approved' | 'issued' | 'released'`), `bl_type` (`'original' | 'telex_release' | 'seaway_bill' | null`), `doc_kind?` (`'draft' | 'proforma'`), `confirmed_by?`, `confirmed_on?`, `release_override?` (`{ by, at, reason, blockers[] }`, set when an admin releases against open items), `copies?: Array<{ no: number; at: string; by: string }>`.
- **Parties & References:** `shipper`, `consignee`, `notify?`, `also_notify?`, `carrier_name?`, `export_refs?`, `fwd_refs?`, `ref_id?`, `ucr_id?`.
- **Customs & Nafeza:** `hs_code?`, `importer_tax?`, `exporter_vat?`, `exporter_cc?`, `acid_no?`, `mbl_no?`, `movement?` (`'import' | 'transit' | 'transhipment'`).
- **Voyage & Equipment:** `pol`, `pod`, `vessel`, `voyage_no`, `place_receipt?`, `place_delivery?`, `delivery_status?`, `precarried?`, `onward?`, `origin?`, `on_board_date?`, `container_no?`, `container_type?`, `seal_no?`, `tare_weight?`, `packages?`, `cargo`, `marks?`, `gross_weight?`, `net_weight?`, `cbm?`.
- **Dangerous Goods:** `dg?` (`'no' | 'yes'`), `psn?`, `imo_class?`, `un_no?`, `packing_group?`, `flash_point?`, `marine_pollutant?` (`'no' | 'yes'`), `stowage?`.
- **Freight & Originals:** `freight_terms` (`'prepaid' | 'collect'`), `declared_value?`, `charges?`, `prepaid?`, `collect?`, `rate_exchange?`, `total?`, `payable_at?`, `originals?`.

- **Form additions (Dec 2026):** `containers?: BlContainerLine[]` (`id`, `container_no`, `container_type`, `seal_no`, `packages`, `package_kind`, `gross_kg`, `net_kg`, `cbm`, `tare_kg?`, `vgm_kg?`), `bl_category?` (`'master' | 'house'`), `release_type?`, `delivery_agent?`, `final_dest?`, `place_issue?`, `issue_date?`, `clauses?`, `package_kind?`. The legacy single-container fields are kept in sync as totals (`legacyFromLines`).

### 4.4 `AcidRecord` (extends `BaseEntity`)
- `bl_id` (`string`, FK to `BillOfLading.id`), `acid` (19-digit string), `importer_tax?`, `exporter_vat?`, `exporter_cc?`, `exporter_name?`.
- `requested_on?`, `issued_on?`, `verified_on?`, `vtype?` (`'short' | 'other'`), `eta?`.
- `status`: `'requested' | 'issued' | 'verified' | 'on_bl' | 'manifest_submitted' | 'accepted' | 'correction' | 'cleared'`.
- `manifest_ref?`, `manifest_on?`, `notes?`, `ref_id?`, `hist?: Array<{ at: string; user: string; s: string }>`.
- Nafeza rebuild: `exporter_id_type?`, `exempt?`, `exempt_ref?`, `checks?` (verification log with `request_id` / `response_id`), `cargox?` (document checklist), `release?` (arrival notice, charges paid, OBL, D/O, customs release, gate-out dates), `amendments?` (field, from, to, reason, status, `fee_id`).

### 4.5 Operations Supporting Models (extends `BaseEntity`)
- **`ReferenceItem`**: `no` (`REF-...`), `name`, `customer`, `type` (`'liner' | 'charter' | 'nvocc' | 'other'`), `status` (`'open' | 'closed'`), `extra?` (EGP string), `notes?`, `closed_on?`, `commissions?: RefCommission[]` (`payee`, `payee_type`, `basis` fixed / % freight / % revenue / % profit, `value`, `currency`, `booking_id`, `status` accrued / paid, `hr_id` when mirrored from HR).
- **`UcrItem`**: `no` (`UCR-...`), `ref_id?`, `desc?`, `shipper?`, `consignee?`, `notes?`, `closed?`, plus `scheme` (`eg_nafeza` / `wco` / `acid` / `internal`), `customs_ucr`, `direction`, `booking_id`, exporter / importer tax IDs, countries, broker, declaration (type, no., date, office, cleared on), `stage`, `events`, `docs`.
- **`ContainerMove`**: `cno`, `ctype?`, `event` (`'gate_in' | 'transfer' | 'discharge_vessel' | 'repair' | 'survey' | 'gate_out' | 'load_vessel'`), `loc?`, `date`, `booking_id?`, `ref_id?`, `seal?`, `cond?` (`'normal' | 'damaged' | 'needs repair'`), `note?`, `by?`.
- **`ContainerAuditRecord`**: `loc`, `date`, `counted: string[]`, `expected: string[]`, `missing: string[]`, `extra: string[]`, `by`. *(Defined in types; no UI view writes to it yet.)*
- **`FeeLogItem`**: `no`, `type` (`FeeKind`, 11 kinds; legacy `booking` / `bl` / `manifest` / `cancel` normalised), `target`, `booking_id?`, `bl_id?`, `voyage_key?`, `ref_id?`, `customer?`, `field?`, `old_value?`, `new_value?`, `requested_by?`, `requested_on?`, `reason?`, `timing?`, `qty?`, `tariff_amount?`, `tariff_source?`, `override_reason?`, `fee`, `currency`, `taxable?`, `tax_rate?`, `subtotal?`, `tax?`, `total?`, `approval?`, `approved_by?`, `approved_at?`, `waived`, `waive_reason?`, `invoice?`, `invoice_id?`, `acid_amend_id?`, `hist?`.
- **`FeeTariff`** (settings): `cur`, `amend_booking`, `amend_bl`, `amend_manifest`, `cancel_booking`, `taxable`, `tax_rate`, `rates?` (per fee kind), `approval_limit?`.

---

## 5. Financial & Accounting Models

### 5.1 `Invoice` & `InvoiceLine`
- **`InvoiceLine`**: `item?`, `desc`, `qty` (`string | number`), `unit` (`string`), `tx?` (`boolean`).
- **`Invoice`** (extends `BaseEntity`): `no` (`INV-...`), `booking_id` (`string | null`), `customer`, `currency`, `amount` (decimal string), `status` (`'unpaid' | 'paid'`), `paid_on?`, `ref_id?`, `ucr_id?`, `agent_id?`, `fee_type?` (`'amendment' | 'cancellation'`), `rate?`, `taxable?`, `tax_rate?`, `lines?: InvoiceLine[]`, `subtotal?`, `tax?`.

- Ledger fields: `legacy_gl?` (created before the ledger; posted by backfill), `doc_title?` (`'invoice' | 'statement'`). `status` is derived from receipts and credit notes by `syncInvoices`.

### 5.2 `VendorBill`, `VendorBillLine` & `CostRecord`
- **`VendorBillLine`**: `item?` (service item id, decides the cost account), `desc`, `category?`, `qty` (`string | number`), `unit` (`string`), `tx?` (`boolean`). `VendorBill.legacy_gl?` as for invoices; `status` derived from bill payments.
- **`VendorBill`** (extends `BaseEntity`): `no` (`BILL-...`), `vendor`, `vendor_id?`, `bill_date`, `due_date?`, `ref_id?`, `account_id?`, `currency`, `rate?`, `taxable?`, `tax_rate?`, `lines: VendorBillLine[]`, `subtotal`, `tax`, `amount`, `status` (`'unpaid' | 'paid'`), `paid_on?`, `paid_account_id?`, `notes?`.
- **`CostRecord`** (extends `BaseEntity`): `booking_id?`, `ref_id?`, `category`, `vendor`, `description`, `amount` (decimal string), `currency`, `date`.

### 5.3 `AccountItem`, `JournalTransaction` & `ReconciliationHistory`
- **`ChartAccountType`**: `accounts_receivable`, `accounts_payable`, `bank`, `cash`, `expenses`, `fixed_assets`, `equities`, `cogs`, `revenue`, `liabilities`, `custody`, `current_assets` (legacy `bank_boxes` is split into bank, cash or custody by `normalizeAccountType`).
- **`AccountItem`** (extends `BaseEntity`): `code?`, `name`, `type`, `currency`, `opening`, `description?`, `parent_id?`, `is_group?` (header, no postings), `sys?` (`SystemAccountKey`: `ar`, `agent_ar`, `ap`, `vat_out`, `vat_in`, `revenue`, `cogs`, `expenses`, `custody`, `cheques_receivable`, `cheques_payable`, `fx`, `bank_charges`, `opening_equity`, `commission_payable`, `commission_exp`, `accum_dep`, `depreciation`, `asset_disposal`), `active?`, bank details `bank_name?`, `iban?`, `swift?`, `stm_date?`, `stm_bal?`.
- **`JournalTransaction`** (extends `BaseEntity`): `vno?` (`JV-...` or `PV-...`), `acct` (FK `AccountItem.id`), `date`, `dir` (`'in' | 'out'`), `amount`, `cat?`, `desc?`, `ref_id?`, `invoice_id?`, `cleared?`, `rec?` (FK `ReconciliationHistory.id`), `rec_on?`.
- **`ReconciliationHistory`**: `id`, `acct`, `date`, `balance`, `at`, `n` (cleared count).

### 5.3b Double-entry ledger
- **`JournalEntry`** (extends `BaseEntity`): `no` (`{PREFIX}-{YYYY}-{00001}`), `date`, `memo`, `source` (`JournalSource`: `manual`, `invoice`, `receipt`, `debit_note`, `credit_note`, `bill`, `bill_payment`, `custody`, `treasury`, `bank`, `cheque`, `commission`, `asset`, `depreciation`, `reversal`), `source_id?`, `source_no?`, `ref_id?`, `booking_id?`, `bl_id?`, `parties?` (employee / client / agent / vendor named on a treasury row), `status` (`posted` / `reversed`), `reversal_of?`, `reversed_by?`, `reverse_reason?`, `sig?` (snapshot used to detect changed documents), `lines`.
- **`JournalLine`**: `id`, `acct`, `debit`, `credit` (EGP), `currency`, `fx_rate` (EGP per unit), `amount_fc` (account currency), `party_kind?` / `party_id?` / `party_name?`, `memo?`, `cleared?`, `rec?`, `rec_on?` (bank reconciliation).
- Every entry balances in EGP (`postEntry` refuses otherwise).

### 5.3c Receivables, payables, custody, banking, tax and assets
- **`Allocation`**: `doc_id`, `doc_kind` (`invoice` / `debit_note` / `bill`), `amount` (document currency).
- **`Receipt`**: `no`, `date`, `party_kind` (`client` / `agent`), `party_id`, `party_name`, `acct` (receiving bank / cash or cheques under collection), `currency`, `amount`, `rate`, `method?` (`cash` / `transfer` / `cheque`), `cheque_id?`, `allocations`, `notes?`, `journal_id?`, `status` (`posted` / `void`), `void_reason?`.
- **`ArNote`**: `no`, `kind` (`debit` / `credit`), `date`, party, `invoice_id?`, `ref_id?`, `currency`, `rate`, `lines`, `taxable?`, `tax_rate?`, `subtotal`, `tax`, `amount`, `reason`, `journal_id?`, `status`, `void_reason?`.
- **`BillPayment`**: `no`, `date`, `vendor_id`, `vendor_name`, `acct`, `currency`, `amount`, `rate`, `method?`, `cheque_id?`, `allocations`, `notes?`, `journal_id?`, `status`, `void_reason?`.
- **`Custody`**: `no`, `date`, `emp_id`, `emp_name`, `purpose`, `ref_id?`, `acct` (paid from), `currency`, `amount`, `rate`, `due_date?`, `settlements: CustodySettlement[]` (`kind` expense / return / excess, `acct`, `amount`, `tax?`, `desc`, `receipt_no?`, `journal_id?`, `void?`), `journal_id?`, `status` (`open` / `settled` / `void`).
- **`Cheque`**: `no`, `kind` (`received` / `issued`), `purpose?` (`vendor` / `withdrawal` / `other`), `payee?`, `book_id?`, `counter_acct?`, `cheque_no`, `bank_name`, `party_kind`, `party_id`, `party_name`, `currency`, `amount`, `issue_date`, `due_date`, `receipt_id?`, `payment_id?`, `bank_acct?`, `status` (`in_hand`, `deposited`, `cleared`, `bounced`, `issued`, `presented`, `cancelled`), `cleared_on?`, `clear_journal_id?`, `issue_journal_id?`, `hist?`.
- **`ChequeBook`**: `bank_acct`, `first`, `last`, `next`, `width`, `received_on?`, `active`, `notes?`.
- **`TaxRate`**: `name`, `kind` (`vat`, `income`, `withholding`, `stamp`, `other`), `rate` (%), `from`, `to?`, `acct_code?`, `is_default?`, `active`, `notes?`.
- **`FixedAsset`**: `no`, `name`, `category?`, `location?`, `serial?`, `acquired`, `dep_start?`, `cost`, `salvage`, `life_months`, `method` (`straight_line` / `declining`), `asset_acct`, `currency`, `dep_to?` (last month posted), `accumulated`, `opening_accum?`, `status` (`active` / `disposed`), disposal fields and journal ids.

### 5.4 `ExchangeRate`, `ExchangeRateHistoryEntry` & `InvoiceLayoutTpl`
- **`ExchangeRate`**: `code` (e.g., `'USD'`), `name`, `symbol?`, `rate` (string relative to 1 EGP), `date?`, `active?`, `is_base?`.
- **`ExchangeRateHistoryEntry`**: `id`, `code`, `date` (`YYYY-MM-DD`), `rate`, `note?`, `updated_by?`.
- **`InvoiceLayoutTpl`**: `logo?`, `company`, `title`, `tax_no`, `color`, `address`, `stamp_text?`, `stamp_img?`, `stamp_pos` (`'left' | 'right'`), `stamp_color`, `paid_stamp`, `logo_pos?`, `paper?` (`'A4' | 'Letter'`), `tstyle?` (`'lines' | 'striped' | 'plain'`), `fsize?`, `footer?`, `show_tax?`, `show_egp?`, `notes`, `bank`, `L: Record<string, string>`, `cols: { qty: boolean; unit: boolean }`.

---

## 6. Identity, HR, Branding & Audit Models

- **`User`** (extends `BaseEntity`): `name`, `email`, `pass` (SHA-256 hex digest with `'shiperp:'` prefix), `role` (`UserRole`), `branches: string[]`, `active: boolean`, `must_change?: boolean`, `prefs?: { theme?, font?, size?, hg? }`.
- **`Branch`** (extends `BaseEntity`): `code` (2–4 chars, e.g., `'ALY'`), `name`, `city`, `locode?`, `currency`, `active`.
- **`Employee`** (extends `BaseEntity`): `no` (`EMP-...`), `name`, `title?`, `dept?`, `hire_date?`, `salary?`, `currency?`, `branch_id?`, plus optional demographic/payroll fields (`national_id`, `dob`, `gender`, `nationality`, `marital`, `mobile`, `phone`, `email`, `emergency_name`, `emergency_phone`, `manager`, `emp_type`, `status`, `ins_no`, `tax_no`, `bank_details`, `user_id`, `address`, `notes`).
- **`EmployeeDoc`** (extends `BaseEntity`): `emp_id`, `type`, `title`, `expiry?`, `fname?`, `mime?`, `size?`, `data?` (file content as a data URL, stored in localStorage).
- **`Employee` (Dec 2026 fields):** contact (`mobile`, `phone`, `email`, `address`, `emergency_name`, `emergency_phone`), employment (`manager`, `emp_type`, `status`, `contract_end`, `end_date`, `user_id`), pay (`allowances`, `pay_method`, `bank_name`, `iban`, `ins_no`, `tax_no`, `bank_details`), `updated_at`, `updated_by`.
- **`KpiRecord`**: `name`, `metric?` (template key), `category?`, `owner_kind` (`employee` / `department`), `emp_id?`, `emp_name?`, `dept?`, `period_type` (`month` / `quarter` / `year`), `period` (`2026-11`, `2026-Q4`, `2026`), `direction` (`higher` / `lower`), `target`, `actual`, `unit`, `weight`, `notes?`.
- **`EmpCommission`**: `no`, `emp_id`, `emp_name`, `period`, `date`, `basis`, `value`, `base_amount?`, `ref_id?`, `booking_id?`, `amount`, `currency`, `rate?`, `status` (`accrued` / `approved` / `paid`), `accrual_journal_id?`, `approved_at?`, `approved_by?`, `pay_date?`, `pay_acct?`, `pay_journal_id?`, `notes?`.
- **`KpiSettings`** (legacy): `rate`, `min_pct`, `target`.
- **`CompanyBrand`**: `name`, `tag`, `logo?`, `address?`, `tax_no?`, `phone?`, `email?`, `logo_h?`, `show_doc_logo?`.
- **`AuditEntry`**: `at`, `user`, `action`, `detail`.
- **`MasterGenericItem`** (extends `BaseEntity`): `[key: string]: any` used for `db.m.*` collections (`customers`, `vendors`, `agents`, `ports`, `vessels`, `containers`, `tariffs`, `dg_goods`, `service_items`, `storage_locations`, etc.).

---

## 7. Seeded Initial Data Summary

On first boot (`createInitialDatabase()`), ShipERP populates:
- **Branches:** `ALY` (Alexandria HQ), `DAM` (Damietta Terminal).
- **Admin User:** `admin@shiperp.local` / `Admin@123` (`role: 'admin'`, must change the password at first sign-in unless a demo build).
- **Demo department users** (demo build only, `VITE_DEMO=true`; added once): `ops@shiperp.local` / `Ops@123`, `finance@shiperp.local` / `Finance@123`, `hr@shiperp.local` / `Hr@123`.
- **System control accounts** (`ensureLedger`): 19 accounts from `1310` receivables to `6200` depreciation (FEAT-14).
- **Tax rates** (`ensureTaxRates`): VAT 14%, corporate income tax 22.5%, WHT 1%, 3%, 5%.
- **FX Rates & History:** `EGP=1`, `USD=48.50`, `EUR=52.20`, `SAR=12.92`, `GBP=61.80`, plus historical dated entries in `rate_history`.
- **Chart of Accounts:** 8 seeded accounts spanning all 6 types (`1101 Alexandria HQ Cash Box`, `1102 CIB Marine Operations USD`, `1103 Port Captain Petty Custody` as `bank_boxes`; `1201 Trade Accounts Receivable` as `accounts_receivable`; `2101 Trade Accounts Payable` as `accounts_payable`; `5101 Terminal Handling & Stevedoring Expenses` as `expenses`; `1501 Fleet Containers & Yard Equipment` as `fixed_assets`; `3101 Paid-In Share Capital` as `equities`).
- **Sample Vendor Bill:** `BILL-ALY-YYYY-00001` (`Alexandria Container Terminal`, `14%` Input VAT).
- **Live Pipeline Sample:** Confirmed booking `BKG-ALY-YYYY-00001` (`Mediterranean Agro Exports`), reference `REF-ALY-YYYY-00001`, UCR `UCR-ALY-YYYY-00001`, unpaid freight invoice `INV-ALY-YYYY-00001` (`$3,500.00`), draft B/L `BL-ALY-YYYY-00001`, and `gate_in` move for `MEDU7829104`.

## December 2026 additions (PRs 44–45)

| Field | Where | Meaning |
|---|---|---|
| `roles: RoleDef[]` | database | Roles as data: `id`, `name`, `builtin`, `permissions` (`<screen>.<action>`, plus `acid.issue_do`) |
| `problems: ProblemReport[]` | database | Problem tickets: page, action, type, severity, description, images, status |
| `status: 'cancelled'` | B/L | Cancelled with its booking |
| `no_vat: 'zero_rated' \| 'exempt'` | invoice line | VAT code of a line without VAT |
| `allow_overdraft` | bank / cash account | Payouts may go below zero |
| `do_free_days` | ACID release | D/O valid to the end of free time |
| `nafeza.setup_by` | database | Who ticked each readiness item and when |
| `docs[].file` | UCR file | Attached scan |
