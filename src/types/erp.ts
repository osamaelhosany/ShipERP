export type BuiltinRole = 'admin' | 'ops' | 'finance' | 'hr' | 'viewer';
/** A built-in role, or the id of a custom role from Roles & permissions. */
export type UserRole = BuiltinRole | (string & {});

/** A problem a user reported while testing. */
export interface ProblemReport extends BaseEntity {
  no: string;
  screen: string;
  action: string;
  type: 'ui_ux' | 'business_logic' | 'syntax_error' | 'performance' | 'other';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  files: Array<{ name: string; data: string }>;
  status: 'new' | 'in_progress' | 'fixed' | 'closed';
  reported_by: string;
  reporter?: string;
}

/** A role as data: a name plus permission keys `<screen>.<view|create|edit|delete>`. */
export interface RoleDef {
  id: string;
  name: string;
  /** Built-in department roles keep their id (ops, finance, ...); admin is the locked system role. */
  builtin?: boolean;
  permissions: string[];
  created_at?: string;
  created_by?: string;
}

export interface BaseEntity {
  id: string;
  created_at: string;
  created_by?: string;
  branch_id?: string;
}

export interface User extends BaseEntity {
  name: string;
  email: string;
  pass: string; // SHA-256 hash
  role: UserRole;
  branches: string[];
  active: boolean;
  must_change?: boolean;
  prefs?: {
    theme?: string;
    font?: string;
    size?: number;
    hg?: number;
  };
}

export interface Branch extends BaseEntity {
  code: string;
  name: string;
  city: string;
  locode?: string;
  currency: string;
  active: boolean;
}

export interface Booking extends BaseEntity {
  no: string;
  service: 'liner' | 'charter';
  status: 'requested' | 'confirmed' | 'cancelled';
  customer: string;
  consignee: string;
  shipper_name?: string;
  requestor?: string;
  service_contract?: string;
  edi_ref?: string;
  freight_terms: 'prepaid' | 'collect';
  payable_at?: string;
  customer_ref?: string;
  po_no?: string;
  gate_in?: string;
  gate_contact?: string;
  place_origin?: string;
  haulage_pol?: string;
  pol: string;
  pod: string;
  vessel: string;
  voyage_no: string;
  eta_pol?: string;
  etd_pol?: string;
  tr1?: string;
  cv1?: string;
  tr2?: string;
  terminal_pod?: string;
  final_dest?: string;
  eta_pod?: string;
  cargo_mode: 'fcl' | 'lcl';
  container_type?: string;
  qty: number;
  cbm: number;
  charter_type?: 'voyage' | 'time';
  daily_rate?: string;
  days: number;
  imo_haz?: number;
  imo_class?: string;
  reefer?: number;
  soc?: number;
  first_receiving?: string;
  cutoff_dry?: string;
  cutoff_reefer?: string;
  si_cutoff?: string;
  haz_cutoff?: string;
  vgm_cutoff?: string;
  ref_id?: string;
  ref_none?: boolean;
  ucr_id?: string;
  ucr_none?: boolean;
  agent_id?: string;
  cancelled_on?: string;
  cargo_desc?: string;
  packages?: string;
  hs_code?: string;
  gross_weight?: string;
  net_weight?: string;
  notify_party?: string;
  notes?: string;
  si_doc?: {
    name: string;
    doc_type: 'shipping_instruction' | 'shipping_declaration';
    uploaded_at: string;
    si_id?: string;
  };
  vgm?: VgmSubmission;
  commodity?: string;
  est_weight_kg?: string;
  reefer_temp?: string;
  empty_release?: EmptyRelease;
}

export interface EmptyRelease {
  depot: string;
  release_no: string;
  issued_at?: string;
  valid_until?: string;
  trucker?: string;
  qty?: number;
  notes?: string;
}

export type ContainerStage = 'released' | 'picked_up' | 'gated_in' | 'loaded';

export interface VgmContainerEntry {
  id: string;
  container_no: string;
  container_type: string;
  seal_no?: string;
  shipper_seal?: string;
  customs_seal?: string;
  cargo_weight_kg: string;
  tare_weight_kg: string;
  vgm_weight_kg: string;
  weighbridge_ticket?: string;
  stage?: ContainerStage;
  picked_up_at?: string;
  gated_in_at?: string;
  loaded_at?: string;
}

export interface VgmSubmission {
  method: 'method_1' | 'method_2';
  containers: VgmContainerEntry[];
  authorized_person: string;
  authorized_title?: string;
  weighing_party?: string;
  declaration_date: string;
  status: 'submitted' | 'verified';
  notes?: string;
  submitted_at: string;
  submitted_by?: string;
}

export interface SiContainerLine {
  id: string;
  container_no: string;
  container_type: string;
  seal_no: string;
  packages: string;
  package_kind: string;
  cargo_weight_kg: string;
  tare_weight_kg: string;
  cbm: string;
}

export interface ShippingInstructionDoc extends BaseEntity {
  no: string;
  doc_type: 'shipping_instruction' | 'shipping_declaration';
  service: 'liner' | 'charter';
  customer: string;
  shipper_name?: string;
  consignee: string;
  notify_party?: string;
  requestor?: string;
  service_contract?: string;
  edi_ref?: string;
  customer_ref?: string;
  po_no?: string;
  freight_terms: 'prepaid' | 'collect';
  payable_at?: string;
  place_origin?: string;
  haulage_pol?: string;
  gate_in?: string;
  gate_contact?: string;
  pol: string;
  pod: string;
  final_dest?: string;
  vessel: string;
  voyage_no: string;
  cargo_mode: 'fcl' | 'lcl';
  container_type?: string;
  qty: number;
  cbm: number;
  cargo_desc?: string;
  packages?: string;
  hs_code?: string;
  gross_weight?: string;
  net_weight?: string;
  marks?: string;
  imo_haz?: number;
  imo_class?: string;
  un_no?: string;
  packing_group?: string;
  flash_point?: string;
  reefer?: number;
  soc?: number;
  first_receiving?: string;
  cutoff_dry?: string;
  si_cutoff?: string;
  vgm_cutoff?: string;
  notes?: string;
  booking_id?: string;
  booking_no?: string;
  status: 'draft' | 'complete' | 'used';
  // Full export shipment data set (all optional for backward compatibility)
  shipper_address?: string;
  shipper_tax_id?: string;
  shipper_exporter_reg?: string;
  shipper_contact?: string;
  consignee_address?: string;
  consignee_tax_id?: string;
  consignee_contact?: string;
  notify_address?: string;
  notify_contact?: string;
  customs_broker?: string;
  transshipment_port?: string;
  etd?: string;
  incoterms?: string;
  bl_type?: string;
  bl_originals?: string;
  bl_copies?: string;
  bl_issue_place?: string;
  package_kind?: string;
  cargo_value?: string;
  cargo_currency?: string;
  invoice_no?: string;
  invoice_date?: string;
  customs_decl_no?: string;
  customs_decl_date?: string;
  export_license_no?: string;
  cert_origin_no?: string;
  acid_no?: string;
  ucr_no?: string;
  temperature?: string;
  ventilation?: string;
  humidity?: string;
  proper_shipping_name?: string;
  ems_no?: string;
  marine_pollutant?: string;
  dg_emergency_contact?: string;
  vgm_method?: string;
  vgm_responsible?: string;
  declarant_name?: string;
  declarant_title?: string;
  declaration_place?: string;
  declaration_date?: string;
  declaration_confirmed?: boolean;
  containers?: SiContainerLine[];
  source_kind?: 'manual' | 'pdf' | 'docx';
  source_file?: string;
  updated_at?: string;
}

/** One container on a B/L (shipper's particulars per box). Weights in kg, volume in m³. */
export interface BlContainerLine {
  id: string;
  container_no: string;
  container_type: string;
  /** Carrier seal; several seals (shipper / customs) may be typed separated by "/". */
  seal_no: string;
  packages: string;
  package_kind: string;
  gross_kg: string;
  net_kg: string;
  cbm: string;
  tare_kg?: string;
  vgm_kg?: string;
}

export interface BillOfLading extends BaseEntity {
  no: string;
  booking_id: string | null;
  /** cancelled: cancelled with its booking. */
  status: 'draft' | 'approved' | 'issued' | 'released' | 'cancelled';
  bl_type: 'original' | 'telex_release' | 'seaway_bill' | null;
  doc_kind?: 'draft' | 'proforma';
  shipper: string;
  consignee: string;
  notify?: string;
  pol: string;
  pod: string;
  vessel: string;
  voyage_no: string;
  cargo: string;
  booking_no?: string;
  ref_id?: string;
  ucr_id?: string;
  place_receipt?: string;
  place_delivery?: string;
  delivery_status?: string;
  container_no?: string;
  container_type?: string;
  seal_no?: string;
  tare_weight?: string;
  packages?: string | number;
  hs_code?: string;
  importer_tax?: string;
  exporter_vat?: string;
  exporter_cc?: string;
  acid_no?: string;
  freight_terms: 'prepaid' | 'collect';
  on_board_date?: string;
  mbl_no?: string;
  movement?: 'import' | 'transit' | 'transhipment';
  dg?: 'no' | 'yes';
  psn?: string;
  imo_class?: string;
  un_no?: string;
  packing_group?: string;
  flash_point?: string;
  marine_pollutant?: 'no' | 'yes';
  stowage?: string;
  carrier_name?: string;
  precarried?: string;
  onward?: string;
  export_refs?: string;
  fwd_refs?: string;
  origin?: string;
  also_notify?: string;
  marks?: string;
  declared_value?: string;
  charges?: string;
  prepaid?: string;
  collect?: string;
  rate_exchange?: string;
  total?: string;
  payable_at?: string;
  originals?: string;
  gross_weight?: string | number;
  net_weight?: string | number;
  cbm?: string | number;
  confirmed_by?: string;
  confirmed_on?: string;
  /** Released although the release check found open items (finance / admin override). */
  release_override?: { by: string; at: string; reason: string; blockers: string[] };
  /** Container lines; the legacy container_no / seal_no / weights are kept in sync as totals. */
  containers?: BlContainerLine[];
  /** Master (carrier) or house (NVOCC / forwarder) B/L. */
  bl_category?: 'master' | 'house';
  /** Release type requested on the draft; becomes bl_type when the B/L is issued. */
  release_type?: 'original' | 'telex_release' | 'seaway_bill';
  /** Delivery agent at destination (name, address, contact). */
  delivery_agent?: string;
  final_dest?: string;
  place_issue?: string;
  /** ISO date of issue (defaults to the creation date on print). */
  issue_date?: string;
  /** Clauses and remarks printed under the description (e.g. "FREIGHT PREPAID", "CLEAN ON BOARD"). */
  clauses?: string;
  package_kind?: string;
  copies?: Array<{
    no: number;
    at: string;
    by: string;
  }>;
}

export interface InvoiceLine {
  item?: string;
  desc: string;
  qty: string | number;
  unit: string;
  tx?: boolean;
  /** Egyptian VAT treatment of a line that carries no VAT: zero-rated (default: exports, international transport) or exempt. */
  no_vat?: 'zero_rated' | 'exempt';
}

export interface Invoice extends BaseEntity {
  no: string;
  booking_id: string | null;
  customer: string;
  currency: string;
  amount: string;
  status: 'unpaid' | 'paid';
  paid_on?: string;
  ref_id?: string;
  ucr_id?: string;
  agent_id?: string;
  fee_type?: 'amendment' | 'cancellation';
  rate?: string;
  taxable?: boolean;
  tax_rate?: string | number;
  lines?: InvoiceLine[];
  subtotal?: string;
  tax?: string;
  /** Created before the general ledger existed: not posted until backfilled. */
  legacy_gl?: boolean;
  /** Printed title: tax invoice (default) or statement. */
  doc_title?: 'invoice' | 'statement';
}

/** A receipt or payment allocation against an open document. */
export interface Allocation {
  doc_id: string;
  doc_kind: 'invoice' | 'debit_note' | 'bill';
  /** Amount in the document currency. */
  amount: string;
}

/** Money received from a client or agent into a bank account or cash box. */
export interface Receipt extends BaseEntity {
  no: string;
  date: string;
  party_kind: 'client' | 'agent';
  party_id: string;
  party_name: string;
  /** Bank / cash account (or cheques under collection) receiving the money. */
  acct: string;
  /** Currency of the receiving account. */
  currency: string;
  amount: string;
  rate: string;
  method?: 'cash' | 'transfer' | 'cheque';
  cheque_id?: string;
  allocations: Allocation[];
  notes?: string;
  journal_id?: string;
  status: 'posted' | 'void';
  void_reason?: string;
}

/** Payment to a vendor from a bank account or cash box. */
export interface BillPayment extends BaseEntity {
  no: string;
  date: string;
  vendor_id: string;
  vendor_name: string;
  acct: string;
  currency: string;
  amount: string;
  rate: string;
  method?: 'cash' | 'transfer' | 'cheque';
  cheque_id?: string;
  allocations: Allocation[];
  notes?: string;
  journal_id?: string;
  status: 'posted' | 'void';
  void_reason?: string;
}

export interface CustodySettlement {
  id: string;
  date: string;
  /** expense = receipt charged to an account; return = unspent cash returned; excess = extra spent, paid to the employee. */
  kind: 'expense' | 'return' | 'excess';
  /** Expense account (kind expense) or bank / cash account (return, excess). */
  acct: string;
  amount: string;
  tax?: string;
  desc: string;
  receipt_no?: string;
  journal_id?: string;
  by?: string;
  void?: boolean;
}

/** Cash advance (custody) given to an employee, settled by expense receipts or returned cash. */
export interface Custody extends BaseEntity {
  no: string;
  date: string;
  emp_id: string;
  emp_name: string;
  purpose: string;
  ref_id?: string;
  /** Bank / cash account the advance was paid from. */
  acct: string;
  currency: string;
  amount: string;
  rate: string;
  due_date?: string;
  settlements: CustodySettlement[];
  journal_id?: string;
  status: 'open' | 'settled' | 'void';
  void_reason?: string;
}

/** Cheque received from a client / agent or issued to a vendor. */
export interface Cheque extends BaseEntity {
  /** Internal register number. */
  no: string;
  kind: 'received' | 'issued';
  /** Issued cheques: pay vendor bills, withdraw cash for the line, or pay another payee. */
  purpose?: 'vendor' | 'withdrawal' | 'other';
  /** Name written on the cheque (issued). */
  payee?: string;
  /** Cheque book the serial came from (issued). */
  book_id?: string;
  /** Withdrawal: cash box receiving the cash. Other: account charged. */
  counter_acct?: string;
  cheque_no: string;
  /** Drawee bank (received) or our bank account name (issued). */
  bank_name: string;
  party_kind: 'client' | 'agent' | 'vendor' | 'self' | 'other';
  party_id: string;
  party_name: string;
  currency: string;
  amount: string;
  issue_date: string;
  due_date: string;
  /** Receipt (received) or bill payment (issued) that recorded the cheque. */
  receipt_id?: string;
  payment_id?: string;
  /** Bank account it was deposited to / drawn on. */
  bank_acct?: string;
  status: 'in_hand' | 'deposited' | 'cleared' | 'bounced' | 'issued' | 'presented' | 'cancelled';
  cleared_on?: string;
  clear_journal_id?: string;
  /** Issue entry for withdrawal / other-payee cheques. */
  issue_journal_id?: string;
  hist?: Array<{ at: string; user: string; status: string; note?: string }>;
  notes?: string;
}

/** A cheque book of the line's own bank account; serials are issued in order. */
export interface ChequeBook extends BaseEntity {
  bank_acct: string;
  /** Printed serial range, e.g. 100001 to 100050. */
  first: number;
  last: number;
  next: number;
  /** Serial width (zero padded), from the first serial as typed. */
  width: number;
  received_on?: string;
  active: boolean;
  notes?: string;
}

/** A tax rate the line maintains itself (VAT, income tax, withholding...), valid from a date. */
export interface TaxRate extends BaseEntity {
  name: string;
  kind: 'vat' | 'income' | 'withholding' | 'stamp' | 'other';
  /** Percent, e.g. "14". */
  rate: string;
  /** First day the rate applies (ISO). */
  from: string;
  /** Last day it applies (ISO); empty = still in force. */
  to?: string;
  /** Ledger account code the tax posts to (optional). */
  acct_code?: string;
  /** Default rate of its kind when several apply on the same date. */
  is_default?: boolean;
  active: boolean;
  notes?: string;
}

export interface FixedAsset extends BaseEntity {
  no: string;
  name: string;
  category?: string;
  location?: string;
  serial?: string;
  acquired: string;
  /** Date depreciation starts (default: acquisition date). */
  dep_start?: string;
  cost: string;
  salvage: string;
  life_months: number;
  method: 'straight_line' | 'declining';
  /** Cost account (Fixed assets type). */
  asset_acct: string;
  currency: string;
  /** Last month (YYYY-MM) depreciation was posted for. */
  dep_to?: string;
  /** Accumulated depreciation posted (EGP). */
  accumulated: string;
  /** Depreciation already accumulated before the asset was registered. */
  opening_accum?: string;
  acquisition_journal_id?: string;
  status: 'active' | 'disposed';
  disposed_on?: string;
  disposal_proceeds?: string;
  disposal_journal_id?: string;
  notes?: string;
}

/** Debit or credit note issued to a client or agent. */
export interface ArNote extends BaseEntity {
  no: string;
  kind: 'debit' | 'credit';
  date: string;
  party_kind: 'client' | 'agent';
  party_id: string;
  party_name: string;
  /** Original invoice the note adjusts (credit notes reduce its open balance). */
  invoice_id?: string;
  ref_id?: string;
  currency: string;
  rate: string;
  lines: InvoiceLine[];
  taxable?: boolean;
  tax_rate?: string;
  subtotal: string;
  tax: string;
  amount: string;
  reason: string;
  journal_id?: string;
  status: 'posted' | 'void';
  void_reason?: string;
}

export interface CostRecord extends BaseEntity {
  booking_id?: string;
  ref_id?: string;
  category: string;
  vendor: string;
  description: string;
  amount: string;
  currency: string;
  date: string;
}

export interface ReferenceItem extends BaseEntity {
  no: string;
  name: string;
  customer: string;
  type: 'liner' | 'charter' | 'nvocc' | 'other';
  status: 'open' | 'closed';
  extra?: string; // extra other expenses in EGP
  notes?: string;
  closed_on?: string;
  /** Manual commissions (agent / sales / broker), deducted in the reference profit report. */
  commissions?: RefCommission[];
}

/**
 * Manual commission on an operational reference.
 * basis: fixed amount in `currency`, or a % of ocean freight, total revenue or gross profit
 * (revenue net of VAT minus direct costs, before commission).
 */
export interface RefCommission {
  id: string;
  payee: string;
  payee_type?: 'agent' | 'sales' | 'broker' | 'customer' | 'other';
  basis: 'fixed' | 'pct_freight' | 'pct_revenue' | 'pct_profit';
  value: string;
  currency?: string;
  /** Limit to one shipment (booking id); empty = whole reference. */
  booking_id?: string;
  status?: 'accrued' | 'paid';
  notes?: string;
  /** Set when the line mirrors an employee commission from HR › Commissions (managed there). */
  hr_id?: string;
  created_at?: string;
  created_by?: string;
}

export type UcrScheme = 'eg_nafeza' | 'wco' | 'acid' | 'internal';

export type UcrStage =
  | 'registered'
  | 'booked'
  | 'declared'
  | 'gated_in'
  | 'customs_cleared'
  | 'loaded'
  | 'shipped'
  | 'arrived'
  | 'import_cleared'
  | 'delivered'
  | 'closed'
  | 'cancelled';

/**
 * Consignment record keyed by the Unique Consignment Reference (WCO). `no` is the internal file number
 * (UCR-BRANCH-YEAR-SEQ); `customs_ucr` is the official reference (Nafeza 19-digit export UCR or a WCO UCR).
 * Booking, B/L, ACID, invoice and container data are linked by id, not copied (see utils/ucr.ts ucrLinks).
 */
export interface UcrItem extends BaseEntity {
  no: string;
  ref_id?: string;
  desc?: string;
  shipper?: string;
  consignee?: string;
  notes?: string;
  closed?: boolean;
  scheme?: UcrScheme;
  customs_ucr?: string;
  direction?: 'export' | 'import' | 'cross_trade';
  /** Booking the UCR was created for (bookings also point back via booking.ucr_id). */
  booking_id?: string;
  /** Egyptian exporter tax registration (9 digits) declared with the Nafeza UCR. */
  exporter_tax?: string;
  /** Consignee / importer tax ID or EORI at destination. */
  importer_tax?: string;
  origin_country?: string;
  dest_country?: string;
  customs_broker?: string;
  /** Customs declaration carrying this UCR (export declaration in Egypt; import entry at destination). */
  decl_type?: 'export' | 'import' | 'transit' | 're_export';
  decl_no?: string;
  decl_date?: string;
  customs_office?: string;
  decl_cleared_on?: string;
  /** Lifecycle stage; `closed` is kept in step for older code. */
  stage?: UcrStage;
  events?: Array<{ id: string; at: string; user: string; stage?: UcrStage; note: string; ref?: string }>;
  /** Supporting documents not already held on the shipping instruction. */
  docs?: Array<{ id: string; type: string; no: string; date?: string; issuer?: string; /** Attached scan (PDF or image) kept in the browser. */ file?: { name: string; data: string } }>;
  updated_at?: string;
}

export interface AcidRecord extends BaseEntity {
  bl_id: string;
  acid: string;
  importer_tax?: string;
  exporter_vat?: string;
  exporter_cc?: string;
  exporter_name?: string;
  requested_on?: string;
  issued_on?: string;
  verified_on?: string;
  vtype?: 'short' | 'other';
  eta?: string;
  status: 'requested' | 'issued' | 'verified' | 'on_bl' | 'manifest_submitted' | 'accepted' | 'correction' | 'cleared';
  manifest_ref?: string;
  manifest_on?: string;
  notes?: string;
  ref_id?: string;
  hist?: Array<{
    at: string;
    user: string;
    s: string;
  }>;
  /** Foreign exporter ID type on Nafeza: 01 company registry, 02 VAT. */
  exporter_id_type?: '01' | '02';
  /** ACI exemption (no ACID needed); exempt_ref holds the customs approval reference. */
  exempt?: 'personal' | 'diplomatic' | 'defense' | 'interior' | 'sovereign' | 'other';
  exempt_ref?: string;
  /** Nafeza ACID verification log (VerifyACIDs request / response ids recorded manually). */
  checks?: Array<{
    at: string;
    user: string;
    result: 'valid' | 'invalid' | 'mismatch';
    request_id?: string;
    response_id?: string;
    note?: string;
  }>;
  /** CargoX document exchange state per document key (see CARGOX_DOCS). */
  cargox?: Record<string, 'missing' | 'uploaded' | 'shared'>;
  /** Import release cycle at the Egyptian port. */
  release?: {
    arrival_notice_on?: string;
    charges_paid_on?: string;
    obl_on?: string;
    do_no?: string;
    do_on?: string;
    /** Free days on the D/O; it is valid to the end of the free time. */
    do_free_days?: number;
    release_no?: string;
    release_on?: string;
    gate_out_on?: string;
  };
  /** Manifest / ACI amendment requests for this B/L. */
  amendments?: Array<{
    id: string;
    at: string;
    user: string;
    field: string;
    from?: string;
    to?: string;
    reason?: string;
    status: 'requested' | 'filed' | 'approved' | 'rejected';
    /** Amend & cancel fee charged for this amendment (FeeLogItem.id). */
    fee_id?: string;
  }>;
}

/**
 * Chart of accounts types. `bank_boxes` is the legacy combined bank/cash type: it is migrated to
 * `bank` or `cash` on load (see utils/ledger.ts ensureLedger) and only kept here for old data.
 */
export type ChartAccountType =
  | 'accounts_receivable'
  | 'accounts_payable'
  | 'bank'
  | 'cash'
  | 'expenses'
  | 'fixed_assets'
  | 'equities'
  | 'cogs'
  | 'revenue'
  | 'liabilities'
  | 'custody'
  | 'current_assets'
  | 'bank_boxes';

/** Control / posting accounts the system posts to automatically. */
export type SystemAccountKey =
  | 'ar'
  | 'agent_ar'
  | 'ap'
  | 'vat_out'
  | 'vat_in'
  | 'revenue'
  | 'cogs'
  | 'expenses'
  | 'custody'
  | 'cheques_receivable'
  | 'cheques_payable'
  | 'fx'
  | 'bank_charges'
  | 'opening_equity'
  | 'commission_payable'
  | 'commission_exp'
  | 'accum_dep'
  | 'depreciation'
  | 'asset_disposal'
  | 'import_deposits';

export interface AccountItem extends BaseEntity {
  code?: string;
  name: string;
  type: ChartAccountType;
  currency: string;
  opening: string;
  description?: string;
  /** Parent (group) account; children roll up into it. */
  parent_id?: string;
  /** Header account used only for grouping: no postings allowed. */
  is_group?: boolean;
  /** System control account key (AR, AP, VAT...). */
  sys?: SystemAccountKey;
  active?: boolean;
  /** Payments may take this bank / cash account below zero. */
  allow_overdraft?: boolean;
  /** Bank details (bank accounts only). */
  bank_name?: string;
  iban?: string;
  swift?: string;
  stm_date?: string;
  stm_bal?: string;
  updated_at?: string;
  updated_by?: string;
}

export type PartyKind = 'client' | 'agent' | 'vendor' | 'employee';

export type JournalSource =
  | 'manual'
  | 'invoice'
  | 'receipt'
  | 'debit_note'
  | 'credit_note'
  | 'bill'
  | 'bill_payment'
  | 'custody'
  | 'treasury'
  | 'bank'
  | 'cheque'
  | 'commission'
  | 'asset'
  | 'depreciation'
  | 'import_deposit'
  | 'reversal';

/**
 * One side of a double-entry journal. Amounts are decimal strings.
 * `amount_fc` is in the account currency; `debit` / `credit` are in the base currency (EGP)
 * at `fx_rate` (EGP per 1 unit of `currency`).
 */
export interface JournalLine {
  id: string;
  acct: string;
  debit: string;
  credit: string;
  currency: string;
  fx_rate: string;
  amount_fc: string;
  party_kind?: PartyKind;
  party_id?: string;
  party_name?: string;
  memo?: string;
  cleared?: boolean;
  rec?: string;
  rec_on?: string;
}

export interface JournalEntry extends BaseEntity {
  no: string;
  date: string;
  memo: string;
  source: JournalSource;
  /** Id / number of the document that produced this entry. */
  source_id?: string;
  source_no?: string;
  ref_id?: string;
  /** Booking / B/L the movement relates to (treasury day book). */
  booking_id?: string;
  bl_id?: string;
  /** Everyone named on the movement (employee, client / agent, vendor), for the treasury day book. */
  parties?: Array<{ kind: PartyKind; id: string; name: string }>;
  status: 'posted' | 'reversed';
  /** Set on a reversal entry: the entry it reverses. */
  reversal_of?: string;
  reversed_by?: string;
  reverse_reason?: string;
  /** Snapshot of the source document's posted values; a change triggers re-posting. */
  sig?: string;
  lines: JournalLine[];
}

export interface VendorBillLine {
  /** Service item (master data) the line was picked from. */
  item?: string;
  desc: string;
  category?: string;
  qty: string | number;
  unit: string;
  tx?: boolean;
}

export interface VendorBill extends BaseEntity {
  no: string;
  vendor: string;
  vendor_id?: string;
  bill_date: string;
  due_date?: string;
  ref_id?: string;
  account_id?: string;
  currency: string;
  rate?: string;
  taxable?: boolean;
  tax_rate?: string | number;
  lines: VendorBillLine[];
  subtotal: string;
  tax: string;
  amount: string;
  status: 'unpaid' | 'paid';
  paid_on?: string;
  paid_account_id?: string;
  notes?: string;
  /** Created before the general ledger existed: not posted until backfilled. */
  legacy_gl?: boolean;
}

export interface JournalTransaction extends BaseEntity {
  vno?: string;
  acct: string;
  date: string;
  dir: 'in' | 'out'; // in = debit, out = credit
  amount: string;
  cat?: string;
  desc?: string;
  ref_id?: string;
  invoice_id?: string;
  cleared?: boolean;
  rec?: string; // reconciliation ID
  rec_on?: string;
}

export interface ReconciliationHistory {
  id: string;
  acct: string;
  date: string;
  balance: string;
  at: string;
  n: number;
}

export interface ContainerMove extends BaseEntity {
  cno: string;
  ctype?: string;
  event: 'gate_in' | 'transfer' | 'discharge_vessel' | 'repair' | 'survey' | 'gate_out' | 'load_vessel';
  loc?: string;
  date: string;
  booking_id?: string;
  ref_id?: string;
  seal?: string;
  cond?: 'normal' | 'damaged' | 'needs repair';
  note?: string;
  by?: string;
}

export interface ContainerAuditRecord extends BaseEntity {
  loc: string;
  date: string;
  counted: string[];
  expected: string[];
  missing: string[];
  extra: string[];
  by: string;
}

/** Amendment / cancellation fee kinds charged by the line (see utils/fees.ts FEE_KINDS). */
export type FeeKind =
  | 'bl_amend'
  | 'bl_correct_pre'
  | 'bl_correct_post'
  | 'manifest_post_load'
  | 'booking_amend'
  | 'booking_cancel'
  | 'switch_bl'
  | 'telex_release'
  | 'cod'
  | 'late_si'
  | 'late_vgm';

/** Legacy fee types written before the fee register rework. */
export type LegacyFeeType = 'booking' | 'bl' | 'manifest' | 'cancel';

/** When the amendment was requested relative to the shipment milestones. */
export type FeeTiming = 'before_cutoff' | 'after_cutoff' | 'after_manifest' | 'after_sailing';

export interface FeeTariff {
  cur: string;
  amend_booking: string;
  amend_bl: string;
  amend_manifest: string;
  cancel_booking: string;
  taxable: 'yes' | 'no';
  tax_rate: string;
  /** Default amount per fee kind; falls back to the legacy fields above. */
  rates?: Partial<Record<FeeKind, string>>;
  /** Amount above which a fee needs a second person to approve it. */
  approval_limit?: string;
}

export interface FeeHistoryEntry {
  at: string;
  user: string;
  action: string;
  detail?: string;
}

export interface FeeLogItem extends BaseEntity {
  /** Fee register number, e.g. FEE-ALX-2026-00001. */
  no?: string;
  type: FeeKind | LegacyFeeType;
  /** Display reference of the main document (booking / B/L no. or voyage). */
  target: string;
  booking_id?: string;
  bl_id?: string;
  /** Manifest voyage key "Vessel / Voyage". */
  voyage_key?: string;
  ref_id?: string;
  /** Bill-to party. */
  customer?: string;
  /** What was amended. */
  field?: string;
  old_value?: string;
  new_value?: string;
  requested_by?: string;
  requested_on?: string;
  reason?: string;
  timing?: FeeTiming;
  qty?: number;
  /** Unit amount suggested by the tariff when the fee was recorded. */
  tariff_amount?: string;
  tariff_source?: string;
  override_reason?: string;
  /** Unit amount charged. */
  fee: string;
  currency: string;
  taxable?: boolean;
  tax_rate?: string;
  subtotal?: string;
  tax?: string;
  total?: string;
  approval?: 'pending' | 'approved' | 'rejected';
  approved_by?: string;
  approved_at?: string;
  waived: boolean;
  waive_reason?: string;
  /** Linked invoice number and id once billed. */
  invoice?: string;
  invoice_id?: string;
  /** Linked Nafeza ACID amendment (AcidRecord.amendments[].id). */
  acid_amend_id?: string;
  notes?: string;
  removed?: string;
  by: string;
  updated_at?: string;
  updated_by?: string;
  hist?: FeeHistoryEntry[];
}

export interface EmployeeDoc extends BaseEntity {
  emp_id: string;
  type: string;
  title: string;
  expiry?: string;
  fname?: string;
  mime?: string;
  size?: number;
  data?: string;
}

export interface Employee extends BaseEntity {
  no: string;
  name: string;
  national_id?: string;
  dob?: string;
  gender?: string;
  nationality?: string;
  marital?: string;
  mobile?: string;
  phone?: string;
  email?: string;
  emergency_name?: string;
  emergency_phone?: string;
  title?: string;
  dept?: string;
  manager?: string;
  hire_date?: string;
  emp_type?: string;
  status?: string;
  salary?: string;
  currency?: string;
  ins_no?: string;
  tax_no?: string;
  bank_details?: string;
  user_id?: string;
  address?: string;
  notes?: string;
  /** Monthly allowances (transport, housing, mobile) on top of the basic salary. */
  allowances?: string;
  pay_method?: 'bank' | 'cash';
  bank_name?: string;
  iban?: string;
  contract_end?: string;
  end_date?: string;
  updated_at?: string;
  updated_by?: string;
}

/**
 * KPI line for an employee or a department in one period (month "2026-11", quarter "2026-Q4", year "2026").
 * Score = actual / target (higher is better) or target / actual (lower is better, e.g. DSO), capped at 150%.
 */
export interface KpiRecord extends BaseEntity {
  name: string;
  /** Template key (see utils/hr.ts KPI_TEMPLATES); lets the screen suggest the actual from system data. */
  metric?: string;
  category?: string;
  owner_kind: 'employee' | 'department';
  emp_id?: string;
  emp_name?: string;
  dept?: string;
  period_type: 'month' | 'quarter' | 'year';
  period: string;
  direction: 'higher' | 'lower';
  target: string;
  actual: string;
  unit: string;
  /** Weight in the owner's scorecard for the period, in % (all weights need not add up to 100). */
  weight: string;
  notes?: string;
  updated_at?: string;
  updated_by?: string;
}

/**
 * Employee (sales / operations) commission.
 * Accrued: Dr Sales & agency commissions  Cr Commissions payable (employee)
 * Paid:    Dr Commissions payable (employee)  Cr bank / cash
 * When linked to a reference, it is mirrored into that reference's commissions (hr_id) so the
 * reference profit report deducts it once.
 */
export interface EmpCommission extends BaseEntity {
  no: string;
  emp_id: string;
  emp_name: string;
  period: string;
  date: string;
  basis: 'fixed' | 'pct_freight' | 'pct_revenue' | 'pct_profit';
  /** Fixed amount, or the % rate. */
  value: string;
  /** Manual base for a % commission without a reference (in `currency`). */
  base_amount?: string;
  ref_id?: string;
  booking_id?: string;
  amount: string;
  currency: string;
  rate?: string;
  status: 'accrued' | 'approved' | 'paid';
  accrual_journal_id?: string;
  approved_at?: string;
  approved_by?: string;
  pay_date?: string;
  pay_acct?: string;
  pay_journal_id?: string;
  notes?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface KpiSettings {
  rate: string;
  min_pct: string;
  target: string;
}

export interface AuditEntry {
  at: string;
  user: string;
  action: string;
  detail: string;
}

export interface CompanyBrand {
  name: string;
  tag: string;
  logo?: string;
  address?: string;
  tax_no?: string;
  phone?: string;
  email?: string;
  logo_h?: number;
  show_doc_logo?: boolean;
}

export interface InvoiceLayoutTpl {
  logo?: string;
  company: string;
  title: string;
  tax_no: string;
  color: string;
  address: string;
  stamp_text?: string;
  stamp_img?: string;
  stamp_pos: 'left' | 'right';
  stamp_color: string;
  paid_stamp: boolean;
  logo_pos?: 'left' | 'center' | 'right';
  paper?: 'A4' | 'Letter';
  tstyle?: 'lines' | 'striped' | 'plain';
  fsize?: number;
  footer?: string;
  show_tax?: boolean;
  show_egp?: boolean;
  notes: string;
  bank: string;
  L: Record<string, string>;
  cols: {
    qty: boolean;
    unit: boolean;
  };
}

export interface ExchangeRate {
  code: string;
  name: string;
  symbol?: string;
  rate: string;
  date?: string;
  active?: boolean;
  is_base?: boolean;
}

export interface ExchangeRateHistoryEntry {
  id: string;
  code: string;
  date: string;
  rate: string;
  note?: string;
  updated_by?: string;
}

export interface MasterGenericItem extends BaseEntity {
  [key: string]: any;
}

export interface ShipERPDatabase {
  schema_version: number;
  seq: Record<string, number>;
  branches: Branch[];
  users: User[];
  /** Roles & permissions. Missing in older saved databases: built-in defaults apply. */
  roles?: RoleDef[];
  /** Problem reports filed by testers (Report a problem). */
  problems?: ProblemReport[];
  bookings: Booking[];
  bls: BillOfLading[];
  invoices: Invoice[];
  bills?: VendorBill[];
  costs?: CostRecord[];
  refs?: ReferenceItem[];
  ucrs?: UcrItem[];
  acids?: AcidRecord[];
  acct?: AccountItem[];
  /** Legacy single-sided cash movements (kept read-only for history). */
  txns?: JournalTransaction[];
  /** Double-entry general ledger. */
  journals?: JournalEntry[];
  receipts?: Receipt[];
  arnotes?: ArNote[];
  billpays?: BillPayment[];
  custodies?: Custody[];
  cheques?: Cheque[];
  chequebooks?: ChequeBook[];
  taxrates?: TaxRate[];
  assets?: FixedAsset[];
  recs?: ReconciliationHistory[];
  cmoves?: ContainerMove[];
  audits?: ContainerAuditRecord[];
  feelog?: FeeLogItem[];
  fees?: Partial<FeeTariff>;
  emps?: Employee[];
  empdocs?: EmployeeDoc[];
  kpi?: Partial<KpiSettings>;
  /** KPI scorecards (HR › KPIs). */
  kpis?: KpiRecord[];
  /** Employee commissions register (HR › Commissions). */
  commissions?: EmpCommission[];
  rates?: ExchangeRate[];
  rate_history?: ExchangeRateHistoryEntry[];
  shipping_instructions?: ShippingInstructionDoc[];
  /** Import operations files (Import department). */
  imports?: import('../utils/imports').ImportFile[];
  brand?: Partial<CompanyBrand>;
  tpl?: Partial<InvoiceLayoutTpl>;
  /** Invoice print designs (Finance > Invoice layout, Admin > Appearance). */
  inv_designs?: import('../components/documents/invoiceDesign').InvoiceDesignStore;
  /** Company letterhead per printed document (Admin > Appearance > Document headers). */
  doc_headers?: Partial<Record<import('../components/documents/docHeaders').DocHeaderKey, import('../components/documents/docHeaders').DocHeaderCfg>>;
  rpt?: {
    oh?: string | number;
    tax?: string | number;
  };
  voy?: Record<string, any>;
  /** Nafeza onboarding checklist for the line / agency (registration, e-Tokens, EDI tests). */
  /** Agency Nafeza readiness checklist, saved for the whole company, with who ticked each item. */
  nafeza?: { setup?: Record<string, boolean>; setup_by?: Record<string, { by: string; on: string }> };
  /** Chosen print layout per document (Admin > Appearance). */
  print_layouts?: { booking?: 'A' | 'B' | 'C'; bl?: 'A' | 'B' | 'C'; manifest?: 'A' | 'B' | 'C'; receipt?: 'A' | 'B' | 'C'; payment?: 'A' | 'B' | 'C'; import?: 'classic' | 'modern' | 'minimal' | 'compact' };
  m: Record<string, MasterGenericItem[]>;
  audit: AuditEntry[];
  seeded_items?: number;
  /** Demo department users (ops / finance / hr) were added once. */
  demo_users_seeded?: boolean;
  /** Accounting period lock: no posting, reversal or document change dated on or before `through`. */
  period_lock?: PeriodLock;
}

/** Books closed through a date (month-end / year-end close). */
export interface PeriodLock {
  /** Last closed day (YYYY-MM-DD). Entries dated on or before it are refused. */
  through: string;
  by: string;
  at: string;
  note?: string;
  /** Earlier lock dates, newest first (audit of closes and reopens). */
  history?: Array<{ through: string; by: string; at: string; note?: string }>;
}
