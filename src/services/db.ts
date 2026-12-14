import { ensureImports, ensureImportRates, applyImportRates } from '../utils/imports';
import { isoDay } from '../utils/dates';
import {
  ShipERPDatabase,
  User,
  Branch,
  Booking,
  BillOfLading,
  Invoice,
  CostRecord,
  ReferenceItem,
  UcrItem,
  AcidRecord,
  AccountItem,
  JournalTransaction,
  ContainerMove,
  FeeLogItem,
  FeeTariff,
  Employee,
  ExchangeRate,
  ExchangeRateHistoryEntry,
  VendorBill,
} from '../types/erp';
import { migrateBlLines } from '../utils/blLines';
import { calculateLinerFreight, calculateCharterFreight } from '../utils/calculations';
import { defaultsForBooking } from '../utils/ucr';
import { ensureLedger } from '../utils/ledger';
import { DEMO_MODE } from '../utils/demo';

export const KEY = 'shiperp.v1';

export const PORTS_LIST = [
  'EGALY Alexandria',
  'EGDAM Damietta',
  'EGPSD Port Said',
  'ITGOA Genoa',
  'DEHAM Hamburg',
  'CNSHA Shanghai',
  'AEJEA Jebel Ali',
];

export const VESSELS_LIST = ['MV Nile Star', 'MV Delta Trader', 'MV Pharos'];

export const IMDG_CLASSES = [
  '1.1 Explosives - mass explosion hazard',
  '1.2 Explosives - projection hazard',
  '1.3 Explosives - fire hazard',
  '1.4 Explosives - no significant hazard',
  '1.5 Explosives - very insensitive',
  '1.6 Explosives - extremely insensitive',
  '2.1 Flammable gas',
  '2.2 Non-flammable, non-toxic gas',
  '2.3 Toxic gas',
  '3 Flammable liquids',
  '4.1 Flammable solids',
  '4.2 Spontaneously combustible',
  '4.3 Dangerous when wet',
  '5.1 Oxidizing substances',
  '5.2 Organic peroxides',
  '6.1 Toxic substances',
  '6.2 Infectious substances',
  '7 Radioactive material',
  '8 Corrosives',
  '9 Miscellaneous dangerous substances',
];

export const VENDOR_TYPES = [
  'Shipping line (liner)',
  'Trucking / haulage',
  'Storage / depot / CFS',
  'Equipment / container lessor',
  'Agent',
  'Terminal / port',
  'Customs broker',
  'Bunker supplier',
  'Repair / maintenance',
  'Insurance',
  'Stevedoring / tug / pilot',
  'Other',
];

export const uid = (): string =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

export const nowIso = (): string => new Date().toISOString();

export async function hashPassword(p: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const b = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode('shiperp:' + p)
    );
    return [...new Uint8Array(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback if subtle crypto is somehow unavailable
  let hash = 0;
  for (let i = 0; i < p.length; i++) {
    hash = (hash << 5) - hash + p.charCodeAt(i);
    hash |= 0;
  }
  return 'fallback_' + Math.abs(hash);
}

const listeners = new Set<() => void>();

export function subscribeToDb(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyDbChanged(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.error(e);
    }
  });
}

export function seq(db: ShipERPDatabase, code: string, branchCode: string): string {
  const k = `${code}-${branchCode}`;
  db.seq = db.seq || {};
  db.seq[k] = (db.seq[k] || 0) + 1;
  const year = new Date().getFullYear();
  return `${code}-${branchCode}-${year}-${String(db.seq[k]).padStart(5, '0')}`;
}

export function logAudit(
  db: ShipERPDatabase,
  action: string,
  detail: string,
  currentUserEmail = 'system'
): void {
  db.audit = db.audit || [];
  db.audit.unshift({
    at: nowIso(),
    user: currentUserEmail,
    action,
    detail,
  });
  if (db.audit.length > 200) {
    db.audit = db.audit.slice(0, 200);
  }
}

export function getBranchCode(db: ShipERPDatabase, branchId?: string): string {
  if (!branchId) return 'HQ';
  const b = db.branches.find((x) => x.id === branchId);
  return b?.code || 'HQ';
}

export function createNewReference(
  db: ShipERPDatabase,
  name: string,
  customer: string,
  type: 'liner' | 'charter' | 'nvocc' | 'other',
  branchId: string,
  userEmail = 'system'
): ReferenceItem {
  db.refs = db.refs || [];
  const ref: ReferenceItem = {
    id: uid(),
    no: seq(db, 'REF', getBranchCode(db, branchId)),
    name,
    customer,
    type,
    status: 'open',
    branch_id: branchId,
    created_at: nowIso(),
    created_by: userEmail,
  };
  db.refs.push(ref);
  return ref;
}

export function createNewUcr(
  db: ShipERPDatabase,
  booking: Booking,
  userEmail = 'system',
  customs?: { customs_ucr?: string; exporter_tax?: string }
): UcrItem {
  db.ucrs = db.ucrs || [];
  const ucr: UcrItem = {
    id: uid(),
    no: seq(db, 'UCR', getBranchCode(db, booking.branch_id)),
    ref_id: booking.ref_id || '',
    desc:
      booking.service === 'charter'
        ? `Charter ${booking.vessel}`
        : `${booking.cargo_mode.toUpperCase()} ${booking.container_type || ''}`,
    shipper: booking.shipper_name || booking.customer,
    consignee: booking.consignee,
    branch_id: booking.branch_id,
    booking_id: booking.id,
    ...defaultsForBooking(booking),
    stage: 'registered',
    ...(customs?.customs_ucr ? { customs_ucr: customs.customs_ucr.trim() } : {}),
    ...(customs?.exporter_tax ? { exporter_tax: customs.exporter_tax.trim() } : {}),
    events: [{ id: uid(), at: nowIso(), user: userEmail, stage: 'registered', note: `Created with booking ${booking.no || ''}`.trim() }],
    created_at: nowIso(),
    created_by: userEmail,
  };
  db.ucrs.push(ucr);
  return ucr;
}

/** One demo sign-in per department, so each department dashboard can be tried. Disable or delete them in production. */
export const DEMO_USERS: Array<{ name: string; email: string; password: string; role: User['role'] }> = [
  { name: 'Omar Operations', email: 'ops@shiperp.local', password: 'Ops@123', role: 'ops' },
  { name: 'Fatma Finance', email: 'finance@shiperp.local', password: 'Finance@123', role: 'finance' },
  { name: 'Hana HR', email: 'hr@shiperp.local', password: 'Hr@123', role: 'hr' },
];

/**
 * Adds the demo department users once (skips any email already registered).
 * Only in a demo build (`VITE_DEMO=true`): a normal install never gets these published passwords.
 */
export async function seedDemoUsers(db: ShipERPDatabase, demo = DEMO_MODE): Promise<boolean> {
  if (!demo || db.demo_users_seeded) return false;
  const branches = db.branches.map((b) => b.id);
  for (const d of DEMO_USERS) {
    if (db.users.some((u) => u.email.toLowerCase() === d.email)) continue;
    db.users.push({ id: uid(), name: d.name, email: d.email, pass: await hashPassword(d.password), role: d.role, branches, active: true, must_change: false, created_at: nowIso(), created_by: 'system' });
  }
  db.demo_users_seeded = true;
  return true;
}

export async function createInitialDatabase(): Promise<ShipERPDatabase> {
  const b1: Branch = {
    id: uid(),
    code: 'ALY',
    name: 'Alexandria HQ',
    city: 'Alexandria',
    locode: 'EGALY',
    currency: 'EGP',
    active: true,
    created_at: nowIso(),
  };

  const b2: Branch = {
    id: uid(),
    code: 'DAM',
    name: 'Damietta Terminal',
    city: 'Damietta',
    locode: 'EGDAM',
    currency: 'EGP',
    active: true,
    created_at: nowIso(),
  };

  const adminPass = await hashPassword('Admin@123');
  const adminUser: User = {
    id: uid(),
    name: 'System Admin',
    email: 'admin@shiperp.local',
    pass: adminPass,
    role: 'admin',
    branches: [b1.id, b2.id],
    active: true,
    must_change: !DEMO_MODE,
    created_at: nowIso(),
    prefs: {
      theme: 'ocean',
      font: 'sys',
      size: 14,
      hg: 1,
    },
  };

  const ports = PORTS_LIST.map((p) => ({
    id: uid(),
    locode: p.slice(0, 5),
    name: p.slice(6),
    country: p.slice(0, 2),
    created_at: nowIso(),
  }));

  const vessels = VESSELS_LIST.map((v, i) => ({
    id: uid(),
    name: v,
    imo: `98${74520 + i}`,
    teu: `${3200 + i * 800}`,
    flag: 'EG',
    created_at: nowIso(),
  }));

  const todayStr = nowIso().slice(0, 10);
  const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const defaultRates: ExchangeRate[] = [
    { code: 'EGP', name: 'Egyptian pound', symbol: 'E£', rate: '1', date: todayStr, active: true, is_base: true },
    { code: 'USD', name: 'US dollar', symbol: '$', rate: '48.50', date: todayStr, active: true },
    { code: 'EUR', name: 'Euro', symbol: '€', rate: '52.20', date: todayStr, active: true },
    { code: 'SAR', name: 'Saudi riyal', symbol: 'SAR', rate: '12.92', date: todayStr, active: true },
    { code: 'GBP', name: 'Pound sterling', symbol: '£', rate: '61.80', date: todayStr, active: true },
  ];
  const defaultRateHistory: ExchangeRateHistoryEntry[] = [
    { id: uid(), code: 'USD', date: yesterdayStr, rate: '48.40', note: 'Previous CBE closing rate', updated_by: 'system' },
    { id: uid(), code: 'USD', date: todayStr, rate: '48.50', note: 'Daily spot rate', updated_by: 'system' },
    { id: uid(), code: 'EUR', date: yesterdayStr, rate: '52.05', note: 'Previous CBE closing rate', updated_by: 'system' },
    { id: uid(), code: 'EUR', date: todayStr, rate: '52.20', note: 'Daily spot rate', updated_by: 'system' },
    { id: uid(), code: 'SAR', date: todayStr, rate: '12.92', note: 'Daily spot rate', updated_by: 'system' },
    { id: uid(), code: 'GBP', date: todayStr, rate: '61.80', note: 'Daily spot rate', updated_by: 'system' },
  ];

  const defaultServiceItems = [
    { id: uid(), name: 'Ocean freight', price: '0', currency: 'USD', taxable: 'no', created_at: nowIso() },
    { id: uid(), name: 'Terminal handling (THC)', price: '180.00', currency: 'USD', taxable: 'yes', created_at: nowIso() },
    { id: uid(), name: 'Documentation fee', price: '65.00', currency: 'USD', taxable: 'yes', created_at: nowIso() },
    { id: uid(), name: 'B/L fee', price: '50.00', currency: 'USD', taxable: 'yes', created_at: nowIso() },
    { id: uid(), name: 'Demurrage', price: '45.00', currency: 'USD', taxable: 'no', created_at: nowIso() },
    { id: uid(), name: 'Detention', price: '40.00', currency: 'USD', taxable: 'no', created_at: nowIso() },
    { id: uid(), name: 'Inland haulage', price: '250.00', currency: 'USD', taxable: 'yes', created_at: nowIso() },
  ];

  const storageLocations = [
    { id: uid(), name: 'Alexandria Old Yard', type: 'container yard', capacity: '1200', created_at: nowIso() },
    { id: uid(), name: 'Damietta Quay Depot', type: 'depot', capacity: '850', created_at: nowIso() },
    { id: uid(), name: 'Port Said CFS Hub', type: 'CFS warehouse', capacity: '400', created_at: nowIso() },
  ];

  const dgGoods = [
    { id: uid(), un_no: '1202', psn: 'GAS OIL or DIESEL FUEL', imo_class: '3 Flammable liquids', packing_group: 'III', flash_point: '55C', marine_pollutant: 'yes', ems: 'F-E, S-E', created_at: nowIso() },
    { id: uid(), un_no: '1993', psn: 'FLAMMABLE LIQUID, N.O.S.', imo_class: '3 Flammable liquids', packing_group: 'II', flash_point: '21C', marine_pollutant: 'no', ems: 'F-E, S-D', created_at: nowIso() },
    { id: uid(), un_no: '2880', psn: 'CALCIUM HYPOCHLORITE, HYDRATED', imo_class: '5.1 Oxidizing substances', packing_group: 'II', flash_point: 'N/A', marine_pollutant: 'yes', ems: 'F-H, S-Q', created_at: nowIso() },
  ];

  const customers = [
    {
      id: uid(),
      name: 'Mediterranean Agro Exports',
      legal: 'Mediterranean Agro Exports S.A.E.',
      tax_no: 'EG492817291',
      contact_person: 'Tarek Mansour',
      phone: '+20 3 487 1920',
      email: 'logistics@medagro-eg.com',
      acc_email: 'finance@medagro-eg.com',
      country: 'Egypt',
      city: 'Alexandria',
      credit_type: 'credit',
      credit_days: '30',
      credit_limit: '50000',
      currency: 'USD',
      created_at: nowIso(),
    },
    {
      id: uid(),
      name: 'Nile Star Trading Co.',
      legal: 'Nile Star Trading Co.',
      tax_no: 'EG301928374',
      contact_person: 'Fatima El-Sayed',
      phone: '+20 10 9823 4567',
      email: 'fel-sayed@nilestar.com',
      country: 'Egypt',
      city: 'Cairo',
      credit_type: 'cash',
      credit_days: '0',
      credit_limit: '0',
      currency: 'USD',
      created_at: nowIso(),
    },
  ];

  const agents = [
    {
      id: uid(),
      name: 'Genoa Maritime Agency S.r.l.',
      tax_no: 'IT01928374821',
      email: 'booking@genoamaritime.it',
      phone: '+39 010 553 291',
      commission: '5',
      created_at: nowIso(),
    },
    {
      id: uid(),
      name: 'Hamburg SeaBridge AG',
      tax_no: 'DE819283912',
      email: 'agency@seabridge-hh.de',
      phone: '+49 40 3801 440',
      commission: '4.5',
      created_at: nowIso(),
    },
  ];

  const vendors = [
    {
      id: uid(),
      name: 'Alexandria Container & Cargo Handling Co (ACCHC)',
      type: 'Terminal / port',
      tax_no: 'EG100293847',
      contact_person: 'Eng. Amr Helmy',
      phone: '+20 3 486 3000',
      email: 'billing@acchc.gov.eg',
      pay_type: 'credit',
      pay_days: '45',
      currency: 'EGP',
      bank_details: 'National Bank of Egypt - Alex Branch - IBAN EG02000300...',
      created_at: nowIso(),
    },
    {
      id: uid(),
      name: 'Delta Star Haulage Fleet',
      type: 'Trucking / haulage',
      tax_no: 'EG492019482',
      contact_person: 'Karim Zaki',
      phone: '+20 12 2847 1928',
      email: 'dispatch@deltahaulage.com',
      pay_type: 'credit',
      pay_days: '15',
      currency: 'EGP',
      created_at: nowIso(),
    },
  ];

  const cashAccount: AccountItem = {
    id: uid(),
    code: '1010',
    name: 'Alexandria HQ Cash Box',
    type: 'cash',
    currency: 'EGP',
    opening: '50000.00',
    description: 'Main cash box at Alexandria HQ',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const bankAccount: AccountItem = {
    id: uid(),
    code: '1020',
    name: 'CIB Marine Operations USD',
    type: 'bank',
    bank_name: 'Commercial International Bank (CIB)',
    currency: 'USD',
    opening: '18500.00',
    description: 'Commercial International Bank USD operating account',
    stm_date: nowIso().slice(0, 10),
    stm_bal: '18500.00',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const custodyAccount: AccountItem = {
    id: uid(),
    code: '1030',
    name: 'Port Captain Petty Custody',
    type: 'custody',
    currency: 'EGP',
    opening: '10000.00',
    description: 'Port operations petty cash custody box',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const arAccount: AccountItem = {
    id: uid(),
    code: '1200',
    name: 'Trade Accounts Receivable',
    type: 'accounts_receivable',
    currency: 'EGP',
    opening: '0.00',
    description: 'Client and shipping agent receivables control',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const fixedAssetAccount: AccountItem = {
    id: uid(),
    code: '1500',
    name: 'Container Fleet & Yard Equipment',
    type: 'fixed_assets',
    currency: 'EGP',
    opening: '1250000.00',
    description: 'Owned containers, chassis and terminal handling assets',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const apAccount: AccountItem = {
    id: uid(),
    code: '2010',
    name: 'Trade Accounts Payable',
    type: 'accounts_payable',
    currency: 'EGP',
    opening: '0.00',
    description: 'Terminal, haulage and vendor payables control',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const equityAccount: AccountItem = {
    id: uid(),
    code: '3010',
    name: 'Paid-In Share Capital',
    type: 'equities',
    currency: 'EGP',
    opening: '2207250.00',
    description: 'Shareholders equity capital',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const expenseAccount: AccountItem = {
    id: uid(),
    code: '5010',
    name: 'Port Handling & Stevedoring Expenses',
    type: 'expenses',
    currency: 'EGP',
    opening: '0.00',
    description: 'Direct terminal, crane, pilotage and customs expenses',
    branch_id: b1.id,
    created_at: nowIso(),
  };

  const initialFeeTariff: FeeTariff = {
    cur: 'USD',
    amend_booking: '50.00',
    amend_bl: '85.00',
    amend_manifest: '120.00',
    cancel_booking: '150.00',
    taxable: 'no',
    tax_rate: '',
  };

  const db: ShipERPDatabase = {
    schema_version: 1,
    seq: {},
    branches: [b1, b2],
    users: [adminUser],
    bookings: [],
    bls: [],
    invoices: [],
    bills: [],
    costs: [],
    refs: [],
    ucrs: [],
    acids: [],
    acct: [
      cashAccount,
      bankAccount,
      custodyAccount,
      arAccount,
      fixedAssetAccount,
      apAccount,
      equityAccount,
      expenseAccount,
    ],
    txns: [],
    recs: [],
    cmoves: [],
    audits: [],
    feelog: [],
    fees: initialFeeTariff,
    emps: [],
    empdocs: [],
    kpi: {
      rate: '75.00',
      min_pct: '80',
      target: '3',
    },
    rates: defaultRates,
    rate_history: defaultRateHistory,
    shipping_instructions: [],
    brand: {
      name: 'ShipERP',
      tag: 'Shipping line & liner operations suite',
      address: '28 El Horreya Avenue, Latin Quarter, Alexandria, Egypt',
      tax_no: 'EG-928173-09',
      phone: '+20 3 487 5500',
      email: 'ops@shiperp.local',
      logo_h: 52,
      show_doc_logo: true,
    },
    tpl: {
      company: 'ShipERP Lines Ltd.',
      title: 'TAX INVOICE',
      tax_no: 'EG-928173-09',
      color: '#1d5c8a',
      address: '28 El Horreya Avenue, Latin Quarter, Alexandria, Egypt',
      stamp_pos: 'right',
      stamp_color: '#b3372f',
      paid_stamp: true,
      notes: 'Payment is due within agreed credit terms. Remit to registered bank account.',
      bank: 'Bank: Commercial International Bank (CIB)\nAccount: ShipERP Lines S.A.E.\nIBAN: EG48001000020000019283749\nSWIFT: CIBEGCAXXX',
      paper: 'A4',
      tstyle: 'lines',
      fsize: 13,
      show_tax: true,
      show_egp: true,
      L: {
        bill_to: 'Bill to',
        no: 'Invoice no.',
        date: 'Date',
        booking: 'Booking / Consignment',
        desc: 'Description of charges',
        qty: 'Qty',
        unit: 'Unit price',
        amt: 'Amount',
        total: 'Total amount',
        subtotal: 'Subtotal',
        tax: 'VAT Tax',
        notes: 'Remarks & payment terms',
      },
      cols: {
        qty: true,
        unit: true,
      },
    },
    rpt: {
      oh: 12,
      tax: 22.5,
    },
    voy: {},
    m: {
      ports,
      vessels,
      containers: [
        { id: uid(), no: 'MEDU7829104', type: '40HC', owner: 'coc', status: 'loaded', created_at: nowIso() },
        { id: uid(), no: 'MEDU1928372', type: '20GP', owner: 'coc', status: 'empty', created_at: nowIso() },
        { id: uid(), no: 'HLXU9920182', type: '40HC', owner: 'leased', status: 'loaded', created_at: nowIso() },
      ],
      tariffs: [
        { id: uid(), charge: 'freight', pol: 'EGALY', pod: 'ITGOA', basis: 'per_container', amount: '1750.00', created_at: nowIso() },
        { id: uid(), charge: 'THC', pol: 'EGALY', pod: 'ITGOA', basis: 'per_container', amount: '180.00', created_at: nowIso() },
      ],
      charters: [],
      vendor_bills: [],
      bank_accounts: [],
      dg_goods: dgGoods,
      service_items: defaultServiceItems,
      agents,
      storage_locations: storageLocations,
      customers,
      vendors,
    },
    audit: [],
    seeded_items: 1,
  };

  // Seed one complete confirmed booking to showcase live pipeline
  const bkgId = uid();
  const bkgNo = seq(db, 'BKG', b1.code);
  const ref = createNewReference(
    db,
    'Mediterranean Agro Exports - ' + bkgNo,
    'Mediterranean Agro Exports',
    'liner',
    b1.id,
    adminUser.email
  );

  const initialBooking: Booking = {
    id: bkgId,
    no: bkgNo,
    service: 'liner',
    status: 'confirmed',
    customer: 'Mediterranean Agro Exports',
    consignee: 'Genoa Fruit & Produce Imports S.p.A.',
    shipper_name: 'Mediterranean Agro Exports S.A.E.',
    requestor: 'Tarek Mansour (Logistics Director)',
    service_contract: 'SC-2026-MED-042',
    edi_ref: 'EDI-991823',
    freight_terms: 'prepaid',
    payable_at: 'Alexandria',
    customer_ref: 'PO-IT-9921',
    po_no: 'PO-IT-9921',
    gate_in: 'Alexandria Container Terminal Yard 3',
    gate_contact: '+20 3 487 2200',
    place_origin: 'Alexandria',
    haulage_pol: 'Carrier haulage by Delta Haulage',
    pol: 'EGALY Alexandria',
    pod: 'ITGOA Genoa',
    vessel: 'MV Nile Star',
    voyage_no: '042W',
    cargo_mode: 'fcl',
    container_type: '40HC',
    qty: 2,
    cbm: 136,
    daily_rate: '0',
    days: 0,
    imo_haz: 0,
    reefer: 0,
    soc: 0,
    first_receiving: '2026-10-01T08:00',
    cutoff_dry: '2026-10-06T18:00',
    si_cutoff: '2026-10-05T12:00',
    vgm_cutoff: '2026-10-06T16:00',
    ref_id: ref.id,
    branch_id: b1.id,
    created_at: nowIso(),
    created_by: adminUser.email,
  };

  initialBooking.ucr_id = createNewUcr(db, initialBooking, adminUser.email, {
    customs_ucr: '2026100045678912345',
    exporter_tax: '204518736',
  }).id;
  db.bookings.push(initialBooking);

  // Link invoice
  const invNo = seq(db, 'INV', b1.code);
  const invFreight = calculateLinerFreight('fcl', '40HC', 2);
  const inv: Invoice = {
    id: uid(),
    no: invNo,
    booking_id: bkgId,
    ref_id: ref.id,
    ucr_id: initialBooking.ucr_id,
    customer: initialBooking.customer,
    currency: 'USD',
    amount: invFreight,
    status: 'unpaid',
    rate: '48.50',
    taxable: false,
    tax_rate: 0,
    branch_id: b1.id,
    created_at: nowIso(),
    created_by: adminUser.email,
    lines: [
      {
        desc: `Ocean freight 2 x 40HC (${bkgNo})`,
        qty: 2,
        unit: '1750.00',
        tx: false,
      },
    ],
  };
  db.invoices.push(inv);

  // Link draft Bill of Lading
  const blNo = seq(db, 'BL', b1.code);
  const bl: BillOfLading = {
    id: uid(),
    no: blNo,
    booking_id: bkgId,
    ref_id: ref.id,
    ucr_id: initialBooking.ucr_id,
    status: 'draft',
    bl_type: null,
    doc_kind: 'draft',
    shipper: initialBooking.customer,
    consignee: initialBooking.consignee,
    notify: initialBooking.consignee,
    booking_no: bkgNo,
    place_receipt: 'Alexandria',
    place_delivery: 'Genoa Port Terminal',
    payable_at: 'Alexandria',
    freight_terms: 'prepaid',
    dg: 'no',
    pol: initialBooking.pol,
    pod: initialBooking.pod,
    vessel: initialBooking.vessel,
    voyage_no: initialBooking.voyage_no,
    cargo: '2 x 40HC Fresh Valencia Oranges',
    container_no: 'MEDU7829104',
    container_type: '40HC',
    seal_no: 'EG-99201',
    tare_weight: '3820',
    packages: '2400 CARTONS',
    hs_code: '080510',
    gross_weight: '48500',
    net_weight: '44600',
    cbm: '136',
    on_board_date: nowIso().slice(0, 10),
    carrier_name: 'ShipERP Lines Ltd.',
    branch_id: b1.id,
    created_at: nowIso(),
    created_by: adminUser.email,
  };
  migrateBlLines([bl]);
  db.bls.push(bl);

  // Container move
  db.cmoves = [
    {
      id: uid(),
      cno: 'MEDU7829104',
      ctype: '40HC',
      event: 'gate_in',
      loc: storageLocations[0].name,
      date: nowIso().slice(0, 10),
      booking_id: bkgId,
      ref_id: ref.id,
      seal: 'EG-99201',
      cond: 'normal',
      note: 'Gate-in verified under booking ' + bkgNo,
      by: adminUser.email,
      created_at: nowIso(),
      created_by: adminUser.email,
    },
  ];

  // Sample Vendor Bill
  const billNo = seq(db, 'BILL', b1.code);
  const sampleBill: VendorBill = {
    id: uid(),
    no: billNo,
    vendor: vendors[0].name,
    vendor_id: vendors[0].id,
    bill_date: todayStr,
    due_date: todayStr,
    ref_id: ref.id,
    account_id: expenseAccount.id,
    currency: 'EGP',
    rate: '1',
    taxable: true,
    tax_rate: 14,
    lines: [
      {
        desc: `Terminal Handling & Crane Lift (${bkgNo})`,
        category: 'Stevedoring & Crane Handling',
        qty: 2,
        unit: '4200.00',
        tx: true,
      },
    ],
    subtotal: '8400.00',
    tax: '1176.00',
    amount: '9576.00',
    status: 'unpaid',
    notes: 'Terminal handling bill for Alexandria port call',
    branch_id: b1.id,
    created_at: nowIso(),
    created_by: adminUser.email,
  };
  db.bills = [sampleBill];

  ensureLedger(db);
  await seedDemoUsers(db);
  logAudit(db, 'system.init', 'ShipERP initialized with sample data', adminUser.email);

  return db;
}

let cachedDb: ShipERPDatabase | null = null;

/** Container condition "sound" was renamed to "normal": update saved moves. Returns true when anything changed. */
export function migrateMoveConditions(db: Pick<ShipERPDatabase, 'cmoves'>): boolean {
  let changed = false;
  for (const m of db.cmoves || []) {
    if ((m.cond as string | undefined) === 'sound') {
      m.cond = 'normal';
      changed = true;
    }
  }
  return changed;
}

export async function loadDatabase(): Promise<ShipERPDatabase> {
  if (cachedDb) return cachedDb;

  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShipERPDatabase;
      if (parsed && parsed.schema_version === 1 && parsed.branches && parsed.users) {
        if (!parsed.bills) parsed.bills = [];
        if (!parsed.rate_history) {
          parsed.rate_history = (parsed.rates || [])
            .filter((r) => r.code !== 'EGP')
            .map((r) => ({
              id: uid(),
              code: r.code,
              date: r.date || nowIso().slice(0, 10),
              rate: r.rate,
              note: 'Imported spot rate',
              updated_by: 'system',
            }));
        }
        if (!parsed.shipping_instructions) parsed.shipping_instructions = [];
        ensureLedger(parsed);
        // Single-container B/Ls saved before container lines existed become one line each.
        const migratedBls = migrateBlLines(parsed.bls);
        const migratedConds = migrateMoveConditions(parsed);
        const seeded = await seedDemoUsers(parsed);
        const seededRates = ensureImportRates(parsed);
        applyImportRates(parsed);
        const seededImports = ensureImports(parsed, isoDay()) || seededRates;
        cachedDb = parsed;
        if (seeded || migratedBls || migratedConds || seededImports) saveDatabase(parsed);
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not parse database from localStorage:', err);
  }

  const initial = await createInitialDatabase();
  ensureImportRates(initial);
  applyImportRates(initial);
  ensureImports(initial, isoDay());
  cachedDb = initial;
  saveDatabase(initial);
  return initial;
}

export function saveDatabase(db: ShipERPDatabase): void {
  cachedDb = db;
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to save to localStorage:', err);
  }
  notifyDbChanged();
}

export async function resetDatabase(): Promise<ShipERPDatabase> {
  localStorage.removeItem(KEY);
  const initial = await createInitialDatabase();
  ensureImportRates(initial);
  applyImportRates(initial);
  ensureImports(initial, isoDay());
  saveDatabase(initial);
  return initial;
}
