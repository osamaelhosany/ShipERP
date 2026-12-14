/**
 * Import operations: the full inbound cycle of a liner agency in Egypt, from the load-port pre-alert
 * to the empty container's return and the file's close.
 *
 * Stages (in order):
 *  1 pre_alert        Load-port agent sends B/L copy, manifest and container list (EDI/COPRAR or e-mail)
 *  2 manifested       Import cargo manifest filed on Nafeza >= 48h before berthing; ACID checked per B/L
 *  3 arrival_notice   Arrival notice sent to consignee / notify party with ETA and estimated charges
 *  4 discharged       Vessel berthed, containers discharged (demurrage clock starts the next day)
 *  5 invoiced         Import local charges invoiced (D-THC, D/O fee, ISPS, cleaning, admin, collect freight)
 *  6 do_released      Charges paid + original B/L surrendered / telex / seaway + deposit -> Delivery Order
 *  7 cleared          Customs release (broker's declaration cleared on Nafeza)
 *  8 gate_out         Full container out of the port (demurrage stops, detention starts)
 *  9 empty_returned   Empty back at the depot (detention stops; damage survey)
 * 10 closed           D&D invoiced and settled, container deposit refunded or set off
 */
import type { ShipERPDatabase, Invoice } from '../types/erp';
import { fmtDate } from './dates';

export type ImportStage =
  | 'pre_alert'
  | 'manifested'
  | 'arrival_notice'
  | 'discharged'
  | 'invoiced'
  | 'do_released'
  | 'cleared'
  | 'gate_out'
  | 'empty_returned'
  | 'closed';

export const IMPORT_STAGES: Array<{ key: ImportStage; label: string; hint: string }> = [
  { key: 'pre_alert', label: 'Pre-alert', hint: 'B/L copy, manifest and container list received from the load-port agent' },
  { key: 'manifested', label: 'Manifest filed', hint: 'Import cargo manifest filed on Nafeza at least 48h before berthing, ACID checked' },
  { key: 'arrival_notice', label: 'Arrival notice', hint: 'Arrival notice sent to consignee and notify party' },
  { key: 'discharged', label: 'Discharged', hint: 'Vessel berthed and containers discharged; demurrage free time starts' },
  { key: 'invoiced', label: 'Charges invoiced', hint: 'Import local charges invoice issued to the consignee' },
  { key: 'do_released', label: 'D/O released', hint: 'Charges paid, original B/L surrendered or telex release, deposit received' },
  { key: 'cleared', label: 'Customs cleared', hint: 'Customs release on the broker\'s declaration' },
  { key: 'gate_out', label: 'Gate-out full', hint: 'Full container left the port; detention free time starts' },
  { key: 'empty_returned', label: 'Empty returned', hint: 'Empty container back at the depot and surveyed' },
  { key: 'closed', label: 'Closed', hint: 'D&D settled and deposit refunded' },
];

export const stageIndex = (s: ImportStage) => IMPORT_STAGES.findIndex((x) => x.key === s);
export const stageLabel = (s: ImportStage) => IMPORT_STAGES.find((x) => x.key === s)?.label || s;

export type ReleaseType = 'original' | 'telex' | 'seaway';
export const RELEASE_TYPES: Array<{ value: ReleaseType; label: string }> = [
  { value: 'original', label: 'Original B/L (3/3 to surrender)' },
  { value: 'telex', label: 'Telex release / surrendered at origin' },
  { value: 'seaway', label: 'Sea waybill (no original)' },
];

export type FreightTerm = 'prepaid' | 'collect';

export interface ImportContainer {
  cno: string;
  type: string; // 20GP, 40GP, 40HC, 20RF, 40RF
  seal?: string;
  pkgs?: number;
  weight?: number; // kg gross
  discharge_on?: string;
  gate_out_on?: string;
  empty_return_on?: string;
  return_depot?: string;
  damage?: string;
  damage_amount?: string;
}

export interface ImportCharge {
  code: string;
  desc: string;
  basis: 'container' | 'bl';
  /** Unit price per container type (basis container) or per B/L (key "*"). */
  rate: number;
  currency: 'USD' | 'EGP';
  tx: boolean;
}

export interface ImportFile {
  id: string;
  no: string; // IMP-<branch>-<year>-<seq>
  branch_id?: string;
  created_at: string;
  created_by?: string;
  stage: ImportStage;
  /** Carrier B/L number issued at the port of loading. */
  bl_no: string;
  release_type: ReleaseType;
  obl_received?: number; // originals surrendered (out of 3)
  telex_on?: string;
  freight_term: FreightTerm;
  collect_freight?: string; // USD, when freight is collect at destination
  shipper: string;
  consignee: string;
  consignee_tax?: string; // 9-digit Egyptian tax registration
  notify?: string;
  broker?: string; // customs clearing agent
  load_agent?: string; // agent at POL who sent the pre-alert
  vessel: string;
  voyage: string;
  pol: string;
  pod: string; // Egyptian discharge port
  final_dest?: string;
  terminal?: string;
  eta: string;
  ata?: string;
  commodity: string;
  hs_code?: string;
  imdg?: string; // IMDG class when dangerous
  acid?: string; // 19 digits
  acid_exempt?: boolean;
  manifest_ref?: string;
  manifest_on?: string;
  arrival_notice_on?: string;
  containers: ImportContainer[];
  invoice_id?: string;
  dnd_invoice_id?: string;
  deposit_amount?: string; // EGP or USD guarantee per file
  deposit_currency?: 'USD' | 'EGP';
  deposit_received_on?: string;
  deposit_refunded_on?: string;
  /** Bank / cash account the deposit was received into, and its journal. */
  deposit_acct?: string;
  deposit_journal_id?: string;
  /** Refund: account paid from, net amount paid back, amount set off against D&D, journals. */
  refund_acct?: string;
  refund_amount?: string;
  refund_setoff?: string;
  refund_journal_id?: string;
  setoff_receipt_id?: string;
  do_no?: string;
  do_on?: string;
  do_valid_until?: string;
  customs_decl?: string; // declaration no.
  cleared_on?: string;
  holds?: string[]; // 'customs' | 'line' | 'port' | 'quarantine'
  dem_free?: number; // demurrage free days (port storage at line's account)
  det_free?: number; // detention free days
  closed_on?: string;
  notes?: string;
  hist: Array<{ at: string; by: string; what: string }>;
}

/** Standard import local charges (Egyptian ports, liner tariff). Rates per container type or per B/L. */
export const IMPORT_TARIFF: Array<{ code: string; desc: string; basis: 'container' | 'bl'; rates: Record<string, number>; currency: 'USD' | 'EGP'; tx: boolean }> = [
  { code: 'DTHC', desc: 'Terminal handling charge at destination (D-THC)', basis: 'container', rates: { '20': 135, '40': 195, RF20: 175, RF40: 260 }, currency: 'USD', tx: false },
  { code: 'DOF', desc: 'Delivery order fee', basis: 'bl', rates: { '*': 65 }, currency: 'USD', tx: true },
  { code: 'ISPS', desc: 'ISPS security surcharge', basis: 'container', rates: { '20': 12, '40': 12, RF20: 12, RF40: 12 }, currency: 'USD', tx: false },
  { code: 'CLN', desc: 'Container cleaning', basis: 'container', rates: { '20': 15, '40': 25, RF20: 45, RF40: 60 }, currency: 'USD', tx: true },
  { code: 'ADM', desc: 'Import documentation & manifest fee', basis: 'bl', rates: { '*': 40 }, currency: 'USD', tx: true },
  { code: 'EQI', desc: 'Equipment imbalance surcharge', basis: 'container', rates: { '20': 50, '40': 100, RF20: 100, RF40: 150 }, currency: 'USD', tx: false },
];

/** Demurrage (in port, from discharge) and detention (outside, from gate-out) tiers in USD per container per day. */
export const DND_TARIFF: { demFree: number; detFree: number; dem: Record<string, number[]>; det: Record<string, number[]>; tierDays: number[] } = {
  demFree: 7,
  detFree: 10,
  dem: { '20': [20, 40, 60], '40': [40, 80, 120], RF20: [60, 90, 120], RF40: [90, 120, 150] } as Record<string, number[]>,
  det: { '20': [15, 30, 45], '40': [30, 60, 90], RF20: [45, 70, 100], RF40: [70, 100, 140] } as Record<string, number[]>,
  /** Tier lengths after free time: days 1-7, 8-14, 15+. */
  tierDays: [7, 7],
};

/** Refundable container guarantee per container, USD. */
export const DEPOSIT_PER_CONTAINER: Record<string, number> = { '20': 1000, '40': 1500, RF20: 3000, RF40: 4000 };

export function sizeKey(type: string): string {
  const t = (type || '').toUpperCase();
  const reefer = /RF|RH|RE/.test(t);
  const big = t.startsWith('4');
  return reefer ? (big ? 'RF40' : 'RF20') : big ? '40' : '20';
}

/** Whole days from a to b (ISO dates), counting b - a. */
export function daysBetween(a?: string, b?: string): number {
  if (!a || !b) return 0;
  const ms = Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10));
  return Math.max(0, Math.round(ms / 86400000));
}

/** Days charged in each tier for a period of `days` with `free` free days. Day of start counts as day 1. */
export function tierSplit(days: number, free: number, tierDays: number[] = DND_TARIFF.tierDays): number[] {
  let over = Math.max(0, days - free);
  const out: number[] = [];
  for (const len of tierDays) {
    const take = Math.min(over, len);
    out.push(take);
    over -= take;
  }
  out.push(over);
  return out;
}

export interface DndLine {
  cno: string;
  kind: 'demurrage' | 'detention';
  from: string;
  to: string;
  running: boolean;
  days: number;
  free: number;
  chargeable: number;
  amount: number; // USD cents
}

/**
 * Demurrage: discharge -> gate-out (or today while still in port), inclusive of both days.
 * Detention: gate-out -> empty return (or today while out), inclusive.
 */
export function dndFor(f: ImportFile, today: string): DndLine[] {
  const out: DndLine[] = [];
  const demFree = f.dem_free ?? DND_TARIFF.demFree;
  const detFree = f.det_free ?? DND_TARIFF.detFree;
  for (const c of f.containers) {
    const key = sizeKey(c.type);
    if (c.discharge_on) {
      const end = c.gate_out_on || today;
      const days = daysBetween(c.discharge_on, end) + 1;
      const split = tierSplit(days, demFree);
      const rates = DND_TARIFF.dem[key];
      const amt = split.reduce((s, d, i) => s + d * rates[i] * 100, 0);
      out.push({ cno: c.cno, kind: 'demurrage', from: c.discharge_on, to: end, running: !c.gate_out_on, days, free: demFree, chargeable: Math.max(0, days - demFree), amount: amt });
    }
    if (c.gate_out_on) {
      const end = c.empty_return_on || today;
      const days = daysBetween(c.gate_out_on, end) + 1;
      const split = tierSplit(days, detFree);
      const rates = DND_TARIFF.det[key];
      const amt = split.reduce((s, d, i) => s + d * rates[i] * 100, 0);
      out.push({ cno: c.cno, kind: 'detention', from: c.gate_out_on, to: end, running: !c.empty_return_on, days, free: detFree, chargeable: Math.max(0, days - detFree), amount: amt });
    }
  }
  return out;
}

/** Date the free time of a container ends ("last free day"). */
export function lastFreeDay(start: string | undefined, free: number): string {
  if (!start) return '';
  const d = new Date(start.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + free - 1);
  return d.toISOString().slice(0, 10);
}

/** Import local charges lines for a file (USD). */
export function importChargeLines(f: ImportFile): Array<{ item: string; desc: string; qty: number; unit: string; tx: boolean }> {
  const lines: Array<{ item: string; desc: string; qty: number; unit: string; tx: boolean }> = [];
  for (const t of IMPORT_TARIFF) {
    if (t.basis === 'bl') {
      lines.push({ item: t.code, desc: `${t.desc} - B/L ${f.bl_no}`, qty: 1, unit: t.rates['*'].toFixed(2), tx: t.tx });
      continue;
    }
    const groups: Record<string, number> = {};
    for (const c of f.containers) groups[sizeKey(c.type)] = (groups[sizeKey(c.type)] || 0) + 1;
    for (const [k, n] of Object.entries(groups)) {
      lines.push({ item: t.code, desc: `${t.desc} - ${n} x ${k.replace('RF', '')}' ${k.startsWith('RF') ? 'reefer' : 'dry'}`, qty: n, unit: (t.rates[k] || 0).toFixed(2), tx: t.tx });
    }
  }
  if (f.freight_term === 'collect' && Number(f.collect_freight) > 0) {
    lines.unshift({ item: 'OFC', desc: `Ocean freight collect ${f.pol} - ${f.pod}`, qty: 1, unit: Number(f.collect_freight).toFixed(2), tx: false });
  }
  return lines;
}

export function requiredDeposit(f: ImportFile): number {
  return f.containers.reduce((s, c) => s + (DEPOSIT_PER_CONTAINER[sizeKey(c.type)] || 0), 0);
}

/** Open balance (cents) of an invoice without importing the whole receivables module. */
export type OpenFn = (inv: Invoice) => number;

export interface Check { ok: boolean; label: string }

/** Conditions for releasing the Delivery Order. */
export function doChecks(f: ImportFile, db: Pick<ShipERPDatabase, 'invoices'>, open: OpenFn): Check[] {
  const inv = f.invoice_id ? (db.invoices || []).find((i) => i.id === f.invoice_id) : undefined;
  const paid = !!inv && open(inv) <= 0;
  const blOk =
    f.release_type === 'seaway' ? true : f.release_type === 'telex' ? !!f.telex_on : (f.obl_received || 0) >= 3;
  return [
    { ok: stageIndex(f.stage) >= stageIndex('discharged'), label: 'Cargo discharged' },
    { ok: !!f.acid_exempt || /^\d{19}$/.test(f.acid || ''), label: 'Valid ACID (19 digits) on the B/L' },
    { ok: !!f.manifest_ref, label: 'Import manifest filed on Nafeza' },
    { ok: !!inv, label: 'Import charges invoiced' },
    { ok: paid, label: 'Local charges and collect freight paid' },
    {
      ok: blOk,
      label:
        f.release_type === 'original'
          ? `Original B/L surrendered (${f.obl_received || 0}/3)`
          : f.release_type === 'telex'
          ? 'Telex release received from origin'
          : 'Sea waybill: no original needed',
    },
    { ok: !!f.deposit_received_on, label: 'Container guarantee / deposit received' },
    { ok: !(f.holds || []).includes('line'), label: 'No line hold' },
  ];
}

export function nextStage(f: ImportFile): ImportStage | null {
  const i = stageIndex(f.stage);
  return i >= 0 && i < IMPORT_STAGES.length - 1 ? IMPORT_STAGES[i + 1].key : null;
}

/** Why the file cannot move to the next stage (empty = allowed). */
export function stageBlockers(f: ImportFile, db: Pick<ShipERPDatabase, 'invoices'>, open: OpenFn, today: string): string[] {
  const n = nextStage(f);
  const b: string[] = [];
  switch (n) {
    case 'manifested':
      if (!f.manifest_ref) b.push('Enter the Nafeza manifest reference');
      if (!f.acid_exempt && !/^\d{19}$/.test(f.acid || '')) b.push('ACID must be 19 digits (or mark the shipment exempt)');
      if (!/^\d{9}$/.test((f.consignee_tax || '').replace(/^EG/i, ''))) b.push('Consignee tax ID must be 9 digits');
      break;
    case 'arrival_notice':
      if (!f.eta) b.push('ETA is required');
      break;
    case 'discharged':
      if (!f.ata) b.push('Enter the actual arrival date');
      if (f.containers.some((c) => !c.discharge_on)) b.push('Enter the discharge date of every container');
      break;
    case 'invoiced':
      if (!f.invoice_id) b.push('Issue the import charges invoice');
      break;
    case 'do_released':
      doChecks(f, db, open).filter((c) => !c.ok).forEach((c) => b.push(c.label));
      break;
    case 'cleared':
      if (!f.customs_decl) b.push('Enter the customs declaration number');
      if ((f.holds || []).includes('customs')) b.push('Customs hold is still on');
      break;
    case 'gate_out':
      if (f.containers.some((c) => !c.gate_out_on)) b.push('Enter the gate-out date of every container');
      if (f.do_valid_until && f.containers.some((c) => c.gate_out_on && c.gate_out_on > f.do_valid_until!)) b.push('A gate-out is after the D/O expiry: extend the D/O');
      break;
    case 'empty_returned':
      if (f.containers.some((c) => !c.empty_return_on)) b.push('Enter the empty return date of every container');
      break;
    case 'closed': {
      const dnd = dndFor(f, today).reduce((s, l) => s + l.amount, 0);
      if (dnd > 0 && !f.dnd_invoice_id) b.push('Invoice the demurrage & detention first');
      if (f.dnd_invoice_id) {
        const inv = (db.invoices || []).find((i) => i.id === f.dnd_invoice_id);
        if (inv && open(inv) > 0) b.push('D&D invoice is not paid yet');
      }
      if (f.deposit_received_on && !f.deposit_refunded_on) b.push('Refund or set off the container deposit');
      break;
    }
  }
  return b;
}

/** Alerts for the dashboard: things the import desk must act on today. */
export function importAlerts(files: ImportFile[], today: string): Array<{ file: string; level: 'warn' | 'bad'; msg: string }> {
  const out: Array<{ file: string; level: 'warn' | 'bad'; msg: string }> = [];
  for (const f of files) {
    if (f.stage === 'closed') continue;
    const etaH = (Date.parse(f.eta) - Date.parse(today)) / 3600000;
    if (!f.manifest_ref && etaH <= 48) out.push({ file: f.no, level: 'bad', msg: `Manifest not filed and ETA ${fmtDate(f.eta)} is within 48h` });
    if (!f.acid_exempt && !/^\d{19}$/.test(f.acid || '') && stageIndex(f.stage) < stageIndex('do_released')) out.push({ file: f.no, level: 'bad', msg: 'ACID missing or invalid: cargo cannot be released' });
    if (stageIndex(f.stage) >= stageIndex('discharged') && !f.arrival_notice_on) out.push({ file: f.no, level: 'warn', msg: 'Discharged without an arrival notice' });
    for (const l of dndFor(f, today)) {
      if (l.running && l.chargeable > 0) out.push({ file: f.no, level: 'bad', msg: `${l.cno} ${l.kind} running: ${l.chargeable} chargeable day(s)` });
      else if (l.running && l.free - l.days <= 2) out.push({ file: f.no, level: 'warn', msg: `${l.cno} ${l.kind} free time ends ${fmtDate(lastFreeDay(l.from, l.free))}` });
    }
    if (f.do_valid_until && f.do_valid_until < today && f.containers.some((c) => !c.gate_out_on)) out.push({ file: f.no, level: 'warn', msg: `D/O ${f.do_no} expired on ${fmtDate(f.do_valid_until)}` });
    if ((f.holds || []).length) out.push({ file: f.no, level: 'warn', msg: `On hold: ${(f.holds || []).join(', ')}` });
  }
  return out;
}

/* ---------------- ISO 6346 check digit for demo data ---------------- */
function isoCheckDigit(prefix10: string): number {
  const vals: Record<string, number> = {};
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v++;
    vals[ch] = v++;
  }
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = prefix10[i];
    const n = /\d/.test(ch) ? Number(ch) : vals[ch];
    sum += n * Math.pow(2, i);
  }
  return (sum % 11) % 10;
}
export const isoCno = (owner4: string, serial6: string) => `${owner4}${serial6}${isoCheckDigit(owner4 + serial6)}`;

const addD = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Twelve demo import files covering every stage, with realistic Egyptian-import data.
 * Dates are relative to `today` so the D&D clocks and alerts stay meaningful whenever the demo opens.
 */
export function demoImportFiles(today: string, branchId?: string, branchCode = 'ALX'): ImportFile[] {
  const y = today.slice(0, 4);
  const mk = (i: number, p: Partial<ImportFile> & { stage: ImportStage }): ImportFile => ({
    id: `imp-demo-${i}`,
    no: `IMP-${branchCode}-${y}-${String(i).padStart(5, '0')}`,
    branch_id: branchId,
    created_at: addD(today, -40 + i) + 'T09:00:00.000Z',
    created_by: 'import.desk@shiperp.local',
    bl_no: '',
    release_type: 'original',
    freight_term: 'prepaid',
    shipper: '',
    consignee: '',
    vessel: '',
    voyage: '',
    pol: '',
    pod: 'EGALY',
    eta: today,
    commodity: '',
    containers: [],
    dem_free: DND_TARIFF.demFree,
    det_free: DND_TARIFF.detFree,
    hist: [{ at: addD(today, -40 + i) + 'T09:00:00.000Z', by: 'import.desk@shiperp.local', what: 'Pre-alert received from load-port agent' }],
    ...p,
  });
  const c = (owner: string, serial: string, type: string, extra: Partial<ImportContainer> = {}): ImportContainer => ({
    cno: isoCno(owner, serial),
    type,
    seal: `${owner.slice(0, 2)}${serial.slice(0, 4)}${Math.abs(serial.charCodeAt(5) * 37) % 1000}`,
    pkgs: 900 + (Number(serial.slice(-3)) % 400),
    weight: type.startsWith('4') ? 24800 + (Number(serial.slice(-2)) * 13) : 18200 + Number(serial.slice(-2)) * 9,
    ...extra,
  });

  return [
    mk(1, {
      stage: 'pre_alert', bl_no: 'SHA2412877301', shipper: 'Ningbo Hengli Textile Co., Ltd.', consignee: 'Delta Garments S.A.E.', consignee_tax: '204118733', notify: 'Same as consignee',
      broker: 'El Nour Customs Clearance', load_agent: 'Sino Ocean Agency, Shanghai', vessel: 'MV Nile Star', voyage: '2451E', pol: 'CNSHA', pod: 'EGALY', terminal: 'Alexandria Container Terminal',
      eta: addD(today, 9), commodity: 'Polyester woven fabric rolls', hs_code: '5407.52', containers: [c('MSNU', '402118', '40HC'), c('MSNU', '402277', '40HC')],
    }),
    mk(2, {
      stage: 'pre_alert', bl_no: 'NSA2410559821', release_type: 'telex', shipper: 'Tata Steel Ltd.', consignee: 'Cairo Steel Trading Co.', consignee_tax: '310992845',
      broker: 'Gulf Line Brokerage', load_agent: 'Bharat Liner Services, Nhava Sheva', vessel: 'MV Delta Trader', voyage: '118W', pol: 'INNSA', pod: 'EGDAM', terminal: 'Damietta Container & Cargo Handling',
      eta: addD(today, 1), commodity: 'Hot-rolled steel coils', hs_code: '7208.37', acid: '4021187330000019231', containers: [c('TGHU', '881204', '20GP'), c('TGHU', '881355', '20GP'), c('TGHU', '881460', '20GP')],
      notes: 'ETA tomorrow: manifest still to be filed',
    }),
    mk(3, {
      stage: 'manifested', bl_no: 'HAM2409911447', shipper: 'Bosch Hausgeräte GmbH', consignee: 'El Araby Home Appliances', consignee_tax: '100245778', notify: 'El Araby Logistics Dept.',
      broker: 'El Nour Customs Clearance', load_agent: 'Nordic Line Agency, Hamburg', vessel: 'MV Pharos', voyage: '307S', pol: 'DEHAM', pod: 'EGALY', terminal: 'Alexandria Container Terminal',
      eta: addD(today, 3), commodity: 'Washing machine spare parts', hs_code: '8450.90', acid: '1002457780000024567', manifest_ref: `MNF-ALY-${y}-0912`, manifest_on: addD(today, -1),
      containers: [c('HLXU', '551023', '40GP')], freight_term: 'prepaid',
    }),
    mk(4, {
      stage: 'arrival_notice', bl_no: 'JEA2411200658', shipper: 'Almarai Company', consignee: 'Fresh Foods Egypt', consignee_tax: '512663901', broker: 'Port Said Clearing House',
      load_agent: 'Red Sea Shipping Agency, Jeddah', vessel: 'MV Nile Star', voyage: '2452N', pol: 'SAJED', pod: 'EGPSD', terminal: 'Suez Canal Container Terminal', eta: addD(today, 1),
      commodity: 'Frozen dairy products, -18 C', hs_code: '0406.90', acid: '5126639010000033412', manifest_ref: `MNF-PSD-${y}-0388`, manifest_on: addD(today, -3), arrival_notice_on: addD(today, -2),
      release_type: 'seaway', containers: [c('CXRU', '120447', '40RF'), c('CXRU', '120512', '40RF')], freight_term: 'collect', collect_freight: '4200',
    }),
    mk(5, {
      stage: 'discharged', bl_no: 'PKG2410033712', shipper: 'Malaysian Rubber Products Sdn Bhd', consignee: 'Nile Tyres Manufacturing', consignee_tax: '226014598', broker: 'El Nour Customs Clearance',
      load_agent: 'Straits Agency, Port Klang', vessel: 'MV Delta Trader', voyage: '117W', pol: 'MYPKG', pod: 'EGALY', terminal: 'Alexandria Container Terminal', eta: addD(today, -5), ata: addD(today, -5),
      commodity: 'Natural rubber (SMR 20) bales', hs_code: '4001.22', acid: '2260145980000041120', manifest_ref: `MNF-ALY-${y}-0874`, manifest_on: addD(today, -8), arrival_notice_on: addD(today, -7),
      containers: [c('TCLU', '330981', '20GP', { discharge_on: addD(today, -4) }), c('TCLU', '331102', '20GP', { discharge_on: addD(today, -4) })],
    }),
    mk(6, {
      stage: 'invoiced', bl_no: 'IST2410822091', shipper: 'Arcelik A.S.', consignee: 'Modern Electric Distribution', consignee_tax: '377201456', broker: 'Gulf Line Brokerage',
      load_agent: 'Bosphorus Agency, Istanbul', vessel: 'MV Pharos', voyage: '306S', pol: 'TRIST', pod: 'EGALY', terminal: 'Alexandria Container Terminal', eta: addD(today, -8), ata: addD(today, -8),
      commodity: 'Refrigerators and freezers', hs_code: '8418.10', acid: '3772014560000052201', manifest_ref: `MNF-ALY-${y}-0851`, manifest_on: addD(today, -11), arrival_notice_on: addD(today, -10),
      obl_received: 1, containers: [c('BEAU', '660134', '40HC', { discharge_on: addD(today, -7) }), c('BEAU', '660298', '40HC', { discharge_on: addD(today, -7) })],
      notes: 'Consignee holds 1/3 originals; waiting for the bank to endorse the rest',
    }),
    mk(7, {
      stage: 'do_released', bl_no: 'VLC2409774103', release_type: 'telex', telex_on: addD(today, -9), shipper: 'Porcelanosa Grupo', consignee: 'Cleopatra Ceramics Trading', consignee_tax: '145566320',
      broker: 'El Nour Customs Clearance', load_agent: 'Levante Agency, Valencia', vessel: 'MV Nile Star', voyage: '2450E', pol: 'ESVLC', pod: 'EGALY', terminal: 'Alexandria Container Terminal',
      eta: addD(today, -12), ata: addD(today, -12), commodity: 'Glazed porcelain tiles', hs_code: '6907.21', acid: '1455663200000061777', manifest_ref: `MNF-ALY-${y}-0820`, manifest_on: addD(today, -15),
      arrival_notice_on: addD(today, -14), deposit_amount: '2000', deposit_currency: 'USD', deposit_received_on: addD(today, -9), do_no: `DO-ALX-${y}-00041`, do_on: addD(today, -8), do_valid_until: addD(today, 6),
      containers: [c('MSKU', '771540', '20GP', { discharge_on: addD(today, -11) }), c('MSKU', '771612', '20GP', { discharge_on: addD(today, -11) })], holds: ['customs'],
      notes: 'Customs examination (red lane) booked',
    }),
    mk(8, {
      stage: 'cleared', bl_no: 'GOA2410113850', shipper: 'Ferrero Trading Lux', consignee: 'Sweet Valley Foods', consignee_tax: '289914037', broker: 'Port Said Clearing House',
      load_agent: 'Liguria Agency, Genoa', vessel: 'MV Delta Trader', voyage: '116E', pol: 'ITGOA', pod: 'EGPSD', terminal: 'Suez Canal Container Terminal', eta: addD(today, -14), ata: addD(today, -14),
      commodity: 'Hazelnut cocoa spread', hs_code: '1806.90', acid: '2899140370000072019', manifest_ref: `MNF-PSD-${y}-0341`, manifest_on: addD(today, -17), arrival_notice_on: addD(today, -16),
      obl_received: 3, deposit_amount: '1500', deposit_currency: 'USD', deposit_received_on: addD(today, -10), do_no: `DO-ALX-${y}-00039`, do_on: addD(today, -10), do_valid_until: addD(today, 4),
      customs_decl: `IM-PSD-${y}-118274`, cleared_on: addD(today, -2), containers: [c('CMAU', '204556', '40GP', { discharge_on: addD(today, -13) })],
    }),
    mk(9, {
      stage: 'gate_out', bl_no: 'SGP2409300471', release_type: 'seaway', shipper: 'Wilmar Trading Pte Ltd', consignee: 'Savola Egypt', consignee_tax: '200553118', broker: 'El Nour Customs Clearance',
      load_agent: 'Lion City Agency, Singapore', vessel: 'MV Pharos', voyage: '305S', pol: 'SGSIN', pod: 'EGSOK', terminal: 'Sokhna Port (DP World)', eta: addD(today, -24), ata: addD(today, -24),
      commodity: 'Refined palm olein in flexitanks', hs_code: '1511.90', acid: '2005531180000081544', manifest_ref: `MNF-SOK-${y}-0201`, manifest_on: addD(today, -27), arrival_notice_on: addD(today, -26),
      deposit_amount: '3000', deposit_currency: 'USD', deposit_received_on: addD(today, -20), do_no: `DO-ALX-${y}-00033`, do_on: addD(today, -19), do_valid_until: addD(today, -10),
      customs_decl: `IM-SOK-${y}-090311`, cleared_on: addD(today, -16),
      containers: [
        c('TRHU', '415502', '20GP', { discharge_on: addD(today, -23), gate_out_on: addD(today, -14) }),
        c('TRHU', '415688', '20GP', { discharge_on: addD(today, -23), gate_out_on: addD(today, -14) }),
        c('TRHU', '415791', '20GP', { discharge_on: addD(today, -23), gate_out_on: addD(today, -12), empty_return_on: addD(today, -2), return_depot: 'Sokhna Empty Depot' }),
      ],
      notes: 'Two flexitank containers still at the consignee\'s plant: detention running',
    }),
    mk(10, {
      stage: 'empty_returned', bl_no: 'MUN2409118826', release_type: 'telex', telex_on: addD(today, -30), shipper: 'Gujarat Ambuja Exports', consignee: 'Egyptian Feed Mills', consignee_tax: '411907263',
      broker: 'Gulf Line Brokerage', load_agent: 'Bharat Liner Services, Mundra', vessel: 'MV Nile Star', voyage: '2448E', pol: 'INMUN', pod: 'EGDAM', terminal: 'Damietta Container & Cargo Handling',
      eta: addD(today, -33), ata: addD(today, -33), commodity: 'Soybean meal in bags', hs_code: '2304.00', acid: '4119072630000092005', manifest_ref: `MNF-DAM-${y}-0177`, manifest_on: addD(today, -36),
      arrival_notice_on: addD(today, -35), deposit_amount: '2000', deposit_currency: 'USD', deposit_received_on: addD(today, -30), do_no: `DO-ALX-${y}-00029`, do_on: addD(today, -29), do_valid_until: addD(today, -15),
      customs_decl: `IM-DAM-${y}-077105`, cleared_on: addD(today, -25),
      containers: [
        c('SEGU', '908813', '20GP', { discharge_on: addD(today, -32), gate_out_on: addD(today, -22), empty_return_on: addD(today, -6), return_depot: 'Damietta Empty Depot', damage: 'Floor board broken', damage_amount: '180' }),
        c('SEGU', '908940', '20GP', { discharge_on: addD(today, -32), gate_out_on: addD(today, -22), empty_return_on: addD(today, -9), return_depot: 'Damietta Empty Depot' }),
      ],
      notes: 'Demurrage and detention due: invoice before refunding the deposit',
    }),
    mk(11, {
      stage: 'closed', bl_no: 'SHA2408804415', shipper: 'Haier Overseas Electric', consignee: 'El Araby Home Appliances', consignee_tax: '100245778', broker: 'El Nour Customs Clearance',
      load_agent: 'Sino Ocean Agency, Shanghai', vessel: 'MV Pharos', voyage: '303S', pol: 'CNSHA', pod: 'EGALY', terminal: 'Alexandria Container Terminal', eta: addD(today, -45), ata: addD(today, -45),
      commodity: 'Air conditioner indoor units', hs_code: '8415.10', acid: '1002457780000014003', manifest_ref: `MNF-ALY-${y}-0712`, manifest_on: addD(today, -48), arrival_notice_on: addD(today, -47),
      obl_received: 3, deposit_amount: '3000', deposit_currency: 'USD', deposit_received_on: addD(today, -42), deposit_refunded_on: addD(today, -20), do_no: `DO-ALX-${y}-00021`, do_on: addD(today, -41),
      do_valid_until: addD(today, -30), customs_decl: `IM-ALY-${y}-065512`, cleared_on: addD(today, -39), closed_on: addD(today, -20),
      containers: [
        c('CSNU', '612077', '40HC', { discharge_on: addD(today, -44), gate_out_on: addD(today, -38), empty_return_on: addD(today, -31), return_depot: 'Alexandria Empty Depot' }),
        c('CSNU', '612154', '40HC', { discharge_on: addD(today, -44), gate_out_on: addD(today, -38), empty_return_on: addD(today, -30), return_depot: 'Alexandria Empty Depot' }),
      ],
    }),
    mk(12, {
      stage: 'manifested', bl_no: 'PIR2411054478', shipper: 'Hellenic Chemicals S.A.', consignee: 'Nile Paints & Coatings', consignee_tax: '33019', broker: 'El Nour Customs Clearance',
      load_agent: 'Aegean Agency, Piraeus', vessel: 'MV Delta Trader', voyage: '118W', pol: 'GRPIR', pod: 'EGALY', terminal: 'Alexandria Container Terminal', eta: addD(today, 2),
      commodity: 'Paint thinner, UN1263, PG II', hs_code: '3814.00', imdg: '3', acid: '', manifest_ref: `MNF-ALY-${y}-0915`, manifest_on: addD(today, -1),
      containers: [c('GESU', '230118', '20GP')], holds: ['port'], notes: 'IMDG class 3: direct delivery only; ACID still missing from the importer',
    }),
  ];
}

export function ensureImports(db: ShipERPDatabase, today: string): boolean {
  if (db.imports) return false;
  const b = db.branches?.[0];
  const code = (b as any)?.code || 'ALX';
  const files = demoImportFiles(today, b?.id, code);
  db.invoices = db.invoices || [];
  const mkInv = (f: ImportFile, suffix: string, lines: Array<{ item?: string; desc: string; qty: number; unit: string; tx: boolean }>, paid: boolean): Invoice => {
    const sub = lines.reduce((s, l) => s + Math.round(Number(l.unit) * 100) * l.qty, 0);
    const tax = lines.filter((l) => l.tx).reduce((s, l) => s + Math.round(Number(l.unit) * 100 * l.qty * 0.14), 0);
    return {
      id: `${f.id}-${suffix}`,
      no: `INV-${code}-${today.slice(0, 4)}-I${f.no.slice(-3)}${suffix === 'dnd' ? 'D' : ''}`,
      booking_id: null,
      branch_id: f.branch_id,
      customer: f.consignee,
      currency: 'USD',
      rate: '48.50',
      taxable: true,
      tax_rate: 14,
      lines,
      subtotal: (sub / 100).toFixed(2),
      tax: (tax / 100).toFixed(2),
      amount: ((sub + tax) / 100).toFixed(2),
      status: paid ? 'paid' : 'unpaid',
      paid_on: paid ? f.do_on || today : undefined,
      legacy_gl: true,
      created_at: (f.arrival_notice_on || today) + 'T10:00:00.000Z',
      created_by: 'import.desk@shiperp.local',
    };
  };
  for (const f of files) {
    if (stageIndex(f.stage) >= stageIndex('invoiced')) {
      const inv = mkInv(f, 'lc', importChargeLines(f), stageIndex(f.stage) >= stageIndex('do_released'));
      db.invoices.push(inv);
      f.invoice_id = inv.id;
    }
    if (f.stage === 'closed') {
      const dnd = dndFor(f, today);
      const lines = dnd.filter((l) => l.amount > 0).map((l) => ({ item: l.kind === 'demurrage' ? 'DEM' : 'DET', desc: `${l.kind} ${l.cno}: ${l.chargeable} day(s)`, qty: 1, unit: (l.amount / 100).toFixed(2), tx: false }));
      if (lines.length) {
        const inv = mkInv(f, 'dnd', lines, true);
        db.invoices.push(inv);
        f.dnd_invoice_id = inv.id;
      }
    }
  }
  db.imports = files;
  return true;
}

/** Figures for the main dashboard's Import operations tab (amounts in USD cents). */
export function importDashboard(db: ShipERPDatabase, today: string, branchIds: string[] | undefined, open: OpenFn) {
  const all = (db.imports || []).filter((f) => !branchIds || !f.branch_id || branchIds.includes(f.branch_id));
  const openFiles = all.filter((f) => f.stage !== 'closed');
  const teuOf = (f: ImportFile) => f.containers.reduce((a, c) => a + (sizeKey(c.type).includes('40') ? 2 : 1), 0);
  const inv = (id?: string) => (id ? (db.invoices || []).find((i) => i.id === id) : undefined);
  const in7 = new Date(today + 'T00:00:00Z');
  in7.setUTCDate(in7.getUTCDate() + 7);
  const lim = in7.toISOString().slice(0, 10);
  const arriving = openFiles.filter((f) => !f.ata && f.eta >= today && f.eta <= lim).sort((a, b) => a.eta.localeCompare(b.eta));
  const awaiting = openFiles.filter((f) => stageIndex(f.stage) >= stageIndex('discharged') && !f.do_no);
  const dnd = openFiles.flatMap((f) => dndFor(f, today).map((l) => ({ f, l })));
  const dwell = all.flatMap((f) => f.containers.filter((c) => c.discharge_on && c.gate_out_on).map((c) => daysBetween(c.discharge_on, c.gate_out_on)));
  const ports: Record<string, { port: string; teu: number; files: number }> = {};
  for (const f of all) {
    const p = (ports[f.pod] = ports[f.pod] || { port: f.pod, teu: 0, files: 0 });
    p.teu += teuOf(f);
    p.files++;
  }
  let billed = 0;
  let arOpen = 0;
  for (const f of all) for (const id of [f.invoice_id, f.dnd_invoice_id]) {
    const i = inv(id);
    if (!i) continue;
    billed += Math.round(Number(i.amount) * 100);
    arOpen += Math.max(0, open(i));
  }
  return {
    open: openFiles.length,
    teu: openFiles.reduce((s, f) => s + teuOf(f), 0),
    closedMonth: all.filter((f) => f.closed_on && f.closed_on.slice(0, 7) === today.slice(0, 7)).length,
    arriving,
    manifestDue: arriving.filter((f) => !f.manifest_ref).length,
    awaitingDo: awaiting.length,
    doReady: awaiting.filter((f) => doChecks(f, db, open).every((c) => c.ok)).length,
    inPort: openFiles.reduce((s, f) => s + f.containers.filter((c) => c.discharge_on && !c.gate_out_on).length, 0),
    outside: openFiles.reduce((s, f) => s + f.containers.filter((c) => c.gate_out_on && !c.empty_return_on).length, 0),
    avgDwell: dwell.length ? (dwell.reduce((a, b) => a + b, 0) / dwell.length).toFixed(1) : '—',
    overFree: dnd.filter((x) => x.l.running && x.l.chargeable > 0).length,
    dndAccrued: dnd.filter((x) => !x.f.dnd_invoice_id).reduce((s, x) => s + x.l.amount, 0),
    deposits: all.filter((f) => f.deposit_received_on && !f.deposit_refunded_on).reduce((s, f) => s + Math.round(Number(f.deposit_amount || 0) * 100), 0),
    billed,
    arOpen,
    stages: IMPORT_STAGES.filter((s) => s.key !== 'closed').map((s) => ({ label: s.label, n: openFiles.filter((f) => f.stage === s.key).length })),
    ports: Object.values(ports).sort((a, b) => b.teu - a.teu),
    alerts: importAlerts(all, today),
  };
}

/* ---------------- Import rates master (All categories › Import department › Import rates) ---------------- */

type RateRow = { id: string; code: string; name: string; kind: string; r20?: any; r40?: any; rf20?: any; rf40?: any; currency?: string; taxable?: any; tier_days?: any; applies?: string; sort?: any; active?: boolean };
const num = (v: any) => (v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v));
const yes = (v: any) => v === true || v === 'yes';

/** The built-in tariff as master rows: seeded once into db.m.import_rates. */
export function defaultImportRates(): RateRow[] {
  const rows: RateRow[] = [];
  let n = 0;
  const id = () => `imprate-${++n}`;
  for (const t of IMPORT_TARIFF) {
    rows.push({ id: id(), code: t.code, name: t.desc, kind: t.basis === 'bl' ? 'per_bl' : 'per_box', currency: t.currency, taxable: t.tx ? 'yes' : 'no', sort: n * 10, active: true,
      ...(t.basis === 'bl' ? { r20: t.rates['*'] } : { r20: t.rates['20'], r40: t.rates['40'], rf20: t.rates.RF20, rf40: t.rates.RF40 }) });
  }
  rows.push({ id: id(), code: 'DEMFREE', name: 'Demurrage free days (from discharge)', kind: 'free_days', applies: 'demurrage', r20: DND_TARIFF.demFree, r40: DND_TARIFF.demFree, rf20: DND_TARIFF.demFree, rf40: DND_TARIFF.demFree, sort: 100, active: true });
  rows.push({ id: id(), code: 'DETFREE', name: 'Detention free days (from gate-out)', kind: 'free_days', applies: 'detention', r20: DND_TARIFF.detFree, r40: DND_TARIFF.detFree, rf20: DND_TARIFF.detFree, rf40: DND_TARIFF.detFree, sort: 101, active: true });
  ['dem', 'det'].forEach((k, ki) => {
    for (let t = 0; t < 3; t++) {
      const tbl = (DND_TARIFF as any)[k] as Record<string, number[]>;
      rows.push({ id: id(), code: `${k.toUpperCase()}${t + 1}`, name: `${k === 'dem' ? 'Demurrage' : 'Detention'} tier ${t + 1} (${['days 1-7', 'days 8-14', 'day 15 onwards'][t]} after free time)`, kind: k === 'dem' ? 'demurrage' : 'detention',
        r20: tbl['20'][t], r40: tbl['40'][t], rf20: tbl.RF20[t], rf40: tbl.RF40[t], currency: 'USD', taxable: 'no', tier_days: t < 2 ? DND_TARIFF.tierDays[t] : '', sort: 110 + ki * 10 + t, active: true });
    }
  });
  rows.push({ id: id(), code: 'DEPOSIT', name: 'Container guarantee / deposit (refundable)', kind: 'deposit', r20: DEPOSIT_PER_CONTAINER['20'], r40: DEPOSIT_PER_CONTAINER['40'], rf20: DEPOSIT_PER_CONTAINER.RF20, rf40: DEPOSIT_PER_CONTAINER.RF40, currency: 'USD', taxable: 'no', sort: 200, active: true });
  return rows.map((r) => ({ ...r, created_at: new Date().toISOString() } as any));
}

export function ensureImportRates(db: ShipERPDatabase): boolean {
  db.m = db.m || ({} as any);
  if ((db.m as any).import_rates) return false;
  (db.m as any).import_rates = defaultImportRates();
  return true;
}

const BUILTIN = {
  charges: IMPORT_TARIFF.map((t) => ({ ...t, rates: { ...t.rates } })),
  dem: JSON.parse(JSON.stringify(DND_TARIFF.dem)),
  det: JSON.parse(JSON.stringify(DND_TARIFF.det)),
  demFree: DND_TARIFF.demFree,
  detFree: DND_TARIFF.detFree,
  tierDays: [...DND_TARIFF.tierDays],
  deposit: { ...DEPOSIT_PER_CONTAINER },
};

/**
 * Loads the Import rates master into the tariff every import calculation uses (local charges invoice,
 * arrival notice estimate, D&D, deposits). Called whenever the database is loaded or saved.
 */
export function applyImportRates(db: Pick<ShipERPDatabase, 'm'> | null | undefined): void {
  const rows = (((db?.m as any)?.import_rates || []) as RateRow[]).filter((r) => r.active !== false).sort((a, b) => num(a.sort) - num(b.sort));
  const by = (k: string) => rows.filter((r) => r.kind === k);
  const sizes = (r: RateRow) => ({ '20': num(r.r20), '40': num(r.r40), RF20: num(r.rf20), RF40: num(r.rf40) });
  const charges = rows.filter((r) => r.kind === 'per_box' || r.kind === 'per_bl');
  IMPORT_TARIFF.splice(0, IMPORT_TARIFF.length, ...(rows.length ? charges.map((r) => ({
    code: r.code, desc: r.name, basis: (r.kind === 'per_bl' ? 'bl' : 'container') as 'bl' | 'container',
    rates: r.kind === 'per_bl' ? { '*': num(r.r20) } : sizes(r), currency: (r.currency || 'USD') as 'USD' | 'EGP', tx: yes(r.taxable),
  })) : BUILTIN.charges));
  const tiers = (k: string, fallback: Record<string, number[]>) => {
    const t = by(k);
    if (!t.length) return fallback;
    const out: Record<string, number[]> = { '20': [], '40': [], RF20: [], RF40: [] };
    for (const r of t) { const z = sizes(r) as any; for (const key of Object.keys(out)) out[key].push(z[key]); }
    return out;
  };
  const dem = tiers('demurrage', BUILTIN.dem);
  const det = tiers('detention', BUILTIN.det);
  for (const k of Object.keys(DND_TARIFF.dem)) delete DND_TARIFF.dem[k];
  for (const k of Object.keys(DND_TARIFF.det)) delete DND_TARIFF.det[k];
  Object.assign(DND_TARIFF.dem, dem);
  Object.assign(DND_TARIFF.det, det);
  const demTiers = by('demurrage');
  DND_TARIFF.tierDays = demTiers.length ? demTiers.slice(0, -1).map((r) => num(r.tier_days) || 7) : [...BUILTIN.tierDays];
  const free = (a: string, d: number) => { const r = by('free_days').find((x) => x.applies === a); return r ? num(r.r20) : d; };
  DND_TARIFF.demFree = free('demurrage', BUILTIN.demFree);
  DND_TARIFF.detFree = free('detention', BUILTIN.detFree);
  const dep = by('deposit')[0];
  Object.assign(DEPOSIT_PER_CONTAINER, dep ? sizes(dep) : BUILTIN.deposit);
}
