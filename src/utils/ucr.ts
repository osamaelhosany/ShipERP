/**
 * Unique Consignment Reference (UCR) rules used by the UCR tracking tab.
 *
 * Sources:
 * - WCO Recommendation and Guidelines on the UCR (2004): one reference per consignment, issued as early
 *   as possible, unique nationally and internationally, up to 35 characters, typically
 *   year digit + ISO 3166 country + trader ID (e.g. an ISO 15459 / EORI-style ID) + trader reference.
 * - Egypt (Nafeza / ECA), effective 18 Jul 2026: every sea export booking must carry the 19-digit UCR the
 *   exporter obtains on Nafeza, plus the exporter's 9-digit tax ID. Carriers (Maersk, ONE, CMA CGM)
 *   validate it against Nafeza at booking, refuse split bookings, and do not accept UCR / shipper
 *   changes after submission (cancel and rebook). The export declaration filed at customs carries the UCR.
 * - Import into Egypt: the consignment is identified by the ACID (see nafeza.ts); the UCR record here
 *   links to the ACID record instead of copying it.
 *
 * Pure functions only, so they can be unit tested with `npx tsx --test`.
 */
import type {
  AcidRecord,
  BillOfLading,
  Booking,
  Invoice,
  ShipERPDatabase,
  ShippingInstructionDoc,
  UcrItem,
  UcrScheme,
  UcrStage,
  ContainerMove,
} from '../types/erp';
import { isEgyptPort, validateAcid } from './nafeza';
import { fmtDate } from './dates';

export const UCR_RULES = {
  /** WCO maximum length of a UCR. */
  wcoMaxLength: 35,
  /** Egyptian export UCR issued on Nafeza. */
  egyptDigits: 19,
  /** Date the Egyptian export UCR became mandatory on sea export bookings. */
  egyptExportMandatoryFrom: '2026-07-18',
};

export const UCR_SCHEMES: Array<{ key: UcrScheme; label: string; hint: string }> = [
  { key: 'eg_nafeza', label: 'Egypt Nafeza export UCR', hint: '19 digits, issued to the exporter on Nafeza' },
  { key: 'wco', label: 'WCO UCR (other countries)', hint: 'Year digit + ISO country + trader ID + reference, max 35' },
  { key: 'acid', label: 'Egypt import (ACID)', hint: 'Consignment identified by the 19-digit ACID' },
  { key: 'internal', label: 'Internal file reference only', hint: 'No customs UCR yet' },
];

/** Consignment lifecycle, export and import, in order. */
export const UCR_STAGES: Array<{ key: UcrStage; label: string; dir: 'export' | 'import' | 'both' }> = [
  { key: 'registered', label: 'Registered / UCR issued', dir: 'both' },
  { key: 'booked', label: 'Booking confirmed', dir: 'both' },
  { key: 'declared', label: 'Export declaration filed', dir: 'export' },
  { key: 'gated_in', label: 'Gated in at port', dir: 'export' },
  { key: 'customs_cleared', label: 'Export customs cleared', dir: 'export' },
  { key: 'loaded', label: 'Loaded on board', dir: 'export' },
  { key: 'shipped', label: 'Sailed / B/L issued', dir: 'both' },
  { key: 'arrived', label: 'Arrived at POD', dir: 'import' },
  { key: 'import_cleared', label: 'Import customs released', dir: 'import' },
  { key: 'delivered', label: 'Delivered / gate-out', dir: 'import' },
  { key: 'closed', label: 'Closed', dir: 'both' },
  { key: 'cancelled', label: 'Cancelled', dir: 'both' },
];

export const stageLabel = (s?: UcrStage) => UCR_STAGES.find((x) => x.key === s)?.label || 'Registered / UCR issued';
export const stageIndex = (s?: UcrStage) => Math.max(0, UCR_STAGES.findIndex((x) => x.key === (s || 'registered')));

export const UCR_DOC_TYPES = [
  { key: 'commercial_invoice', label: 'Commercial invoice' },
  { key: 'packing_list', label: 'Packing list' },
  { key: 'cert_origin', label: 'Certificate of origin / EUR.1' },
  { key: 'export_license', label: 'Export licence / permit' },
  { key: 'health_cert', label: 'Health / phytosanitary certificate' },
  { key: 'inspection', label: 'Inspection / conformity certificate' },
  { key: 'bosla', label: 'Bosla transit permit' },
  { key: 'insurance', label: 'Insurance certificate' },
  { key: 'lc', label: 'Letter of credit' },
  { key: 'other', label: 'Other' },
];

const clean = (s?: string) => (s || '').trim().toUpperCase().replace(/\s+/g, '');

/** Egyptian export UCR: exactly 19 digits. */
export function validateEgyptUcr(v?: string): string | null {
  const s = clean(v);
  if (!s) return 'Nafeza export UCR is missing';
  if (!/^\d{19}$/.test(s)) return 'Nafeza export UCR must be exactly 19 digits';
  return null;
}

/**
 * WCO UCR: year digit, ISO 3166 alpha-2 country, trader identifier, optional "-" + trader reference.
 * Only A-Z, 0-9 and "-" and at most 35 characters.
 */
export function validateWcoUcr(v?: string): string | null {
  const s = clean(v);
  if (!s) return 'UCR is missing';
  if (s.length > UCR_RULES.wcoMaxLength) return `UCR is longer than ${UCR_RULES.wcoMaxLength} characters`;
  if (!/^[A-Z0-9-]+$/.test(s)) return 'UCR may contain only letters, digits and "-"';
  if (!/^\d/.test(s)) return 'UCR must start with the last digit of the year';
  if (!/^\d[A-Z]{2}/.test(s)) return 'UCR digit 2-3 must be the ISO country code';
  if (!/^\d[A-Z]{2}[A-Z0-9]{3,}/.test(s)) return 'UCR needs a trader identifier after the country code';
  return null;
}

export function validateUcr(scheme: UcrScheme | undefined, v?: string): string | null {
  switch (scheme) {
    case 'eg_nafeza':
      return validateEgyptUcr(v);
    case 'wco':
      return validateWcoUcr(v);
    case 'acid':
      return validateAcid(clean(v));
    default:
      return null;
  }
}

/** Build a WCO-style UCR, e.g. buildWcoUcr(2026, 'GB', '123456789000', 'INV7781') -> 6GB123456789000-INV7781. */
export function buildWcoUcr(year: number, country: string, traderId: string, ref?: string): string {
  const y = String(year).slice(-1);
  const cc = clean(country).replace(/[^A-Z]/g, '').slice(0, 2);
  const id = clean(traderId).replace(/[^A-Z0-9]/g, '');
  const r = clean(ref).replace(/[^A-Z0-9-]/g, '');
  return `${y}${cc}${id}${r ? '-' + r : ''}`.slice(0, UCR_RULES.wcoMaxLength);
}

/** Egyptian tax registration number: 9 digits (an "EG" prefix or separators are tolerated). */
export function validateEgyptTaxId(v?: string, label = 'Exporter tax ID'): string | null {
  const s = clean(v).replace(/^EG/, '').replace(/-/g, '');
  if (!s) return `${label} is missing`;
  if (!/^\d{9}$/.test(s)) return `${label} must be 9 digits`;
  return null;
}

/** Suggest scheme and direction for a booking from its ports. */
export function defaultsForBooking(b: Pick<Booking, 'pol' | 'pod'>): { scheme: UcrScheme; direction: 'export' | 'import' | 'cross_trade' } {
  if (isEgyptPort(b.pol)) return { scheme: 'eg_nafeza', direction: 'export' };
  if (isEgyptPort(b.pod)) return { scheme: 'acid', direction: 'import' };
  return { scheme: 'wco', direction: 'cross_trade' };
}

/** Customs reference shown on documents: the official UCR when known, else the internal file number. */
export function ucrDisplay(u?: UcrItem): string {
  if (!u) return '';
  return u.customs_ucr ? u.customs_ucr : u.no;
}

export interface UcrLinks {
  bookings: Booking[];
  bls: BillOfLading[];
  acids: AcidRecord[];
  invoices: Invoice[];
  sis: ShippingInstructionDoc[];
  containers: Array<{ no: string; type?: string; seal?: string; vgm?: string; stage?: string }>;
  moves: ContainerMove[];
}

/** Everything in the database that points at this UCR, so the tab never copies booking/B/L/ACID data. */
export function ucrLinks(db: ShipERPDatabase, u: UcrItem): UcrLinks {
  const bookings = db.bookings.filter((b) => b.ucr_id === u.id || (u.booking_id && b.id === u.booking_id));
  const bkIds = new Set(bookings.map((b) => b.id));
  const bls = db.bls.filter((b) => b.ucr_id === u.id || (b.booking_id && bkIds.has(b.booking_id)));
  const blIds = new Set(bls.map((b) => b.id));
  const acids = (db.acids || []).filter((a) => blIds.has(a.bl_id));
  const invoices = db.invoices.filter((i) => i.ucr_id === u.id || (i.booking_id && bkIds.has(i.booking_id)));
  const sis = (db.shipping_instructions || []).filter(
    (s) => (s.booking_id && bkIds.has(s.booking_id)) || (u.customs_ucr && clean(s.ucr_no) === clean(u.customs_ucr))
  );
  const containers: UcrLinks['containers'] = [];
  const seen = new Set<string>();
  for (const b of bookings) {
    for (const c of b.vgm?.containers || []) {
      if (!c.container_no || seen.has(c.container_no)) continue;
      seen.add(c.container_no);
      containers.push({ no: c.container_no, type: c.container_type, seal: c.seal_no, vgm: c.vgm_weight_kg, stage: c.stage });
    }
  }
  for (const bl of bls) {
    for (const cno of (bl.container_no || '').split(/[,;\s]+/).filter(Boolean)) {
      if (seen.has(cno)) continue;
      seen.add(cno);
      containers.push({ no: cno, type: bl.container_type, seal: bl.seal_no });
    }
  }
  const moves = (db.cmoves || []).filter((m) => (m.booking_id && bkIds.has(m.booking_id)) || seen.has(m.cno));
  return { bookings, bls, acids, invoices, sis, containers, moves };
}

/**
 * Stage implied by the linked records. The user may set the stage manually; this is shown as a hint and
 * used when the stored stage is behind.
 */
export function derivedStage(u: UcrItem, l: UcrLinks): UcrStage {
  if (u.stage === 'cancelled' || u.stage === 'closed') return u.stage;
  const dir = u.direction || 'export';
  let s: UcrStage = 'registered';
  const bump = (n: UcrStage) => {
    if (stageIndex(n) > stageIndex(s)) s = n;
  };
  if (l.bookings.some((b) => b.status === 'confirmed')) bump('booked');
  if (dir !== 'import') {
    if (u.decl_no) bump('declared');
    if (l.containers.some((c) => c.stage === 'gated_in' || c.stage === 'loaded')) bump('gated_in');
    if (u.decl_cleared_on) bump('customs_cleared');
    if (l.containers.length && l.containers.every((c) => c.stage === 'loaded')) bump('loaded');
  }
  if (l.bls.some((b) => b.status === 'issued' || b.status === 'released' || !!b.on_board_date)) bump('shipped');
  if (dir === 'import') {
    const rel = l.acids.map((a) => a.release || {});
    if (rel.some((r) => r.arrival_notice_on)) bump('arrived');
    if (l.acids.some((a) => a.status === 'cleared') || rel.some((r) => r.release_on)) bump('import_cleared');
    if (rel.some((r) => r.gate_out_on)) bump('delivered');
  }
  return stageIndex(u.stage) > stageIndex(s) ? (u.stage as UcrStage) : s;
}

export interface UcrIssue {
  level: 'error' | 'warn';
  msg: string;
}

/** Compliance checks for one UCR against its linked records. */
export function ucrIssues(u: UcrItem, l: UcrLinks): UcrIssue[] {
  const out: UcrIssue[] = [];
  if (u.stage === 'cancelled') return out;
  const scheme = u.scheme || 'internal';
  const dir = u.direction || 'export';
  const egExport = l.bookings.some((b) => isEgyptPort(b.pol)) || scheme === 'eg_nafeza';

  if (scheme !== 'internal' && scheme !== 'acid') {
    const e = validateUcr(scheme, u.customs_ucr);
    if (e) out.push({ level: 'error', msg: e });
  }
  if (egExport && dir === 'export') {
    if (scheme !== 'eg_nafeza') out.push({ level: 'error', msg: 'Egyptian export: carriers require the 19-digit Nafeza UCR at booking' });
    const t = validateEgyptTaxId(u.exporter_tax);
    if (t) out.push({ level: 'error', msg: t });
    const active = l.bookings.filter((b) => b.status !== 'cancelled');
    if (active.length > 1) out.push({ level: 'warn', msg: `Split booking: ${active.length} bookings share this Nafeza UCR (not accepted by carriers)` });
    if (!u.decl_no && stageIndex(derivedStage(u, l)) >= stageIndex('gated_in'))
      out.push({ level: 'error', msg: 'Cargo is at the port without an export declaration number' });
    const bkShipper = clean(active[0]?.shipper_name || active[0]?.customer);
    if (u.shipper && bkShipper && clean(u.shipper) !== bkShipper)
      out.push({ level: 'warn', msg: 'Shipper on the booking differs from the shipper registered with the UCR' });
    for (const si of l.sis) {
      if (si.ucr_no && u.customs_ucr && clean(si.ucr_no) !== clean(u.customs_ucr))
        out.push({ level: 'warn', msg: `Shipping instruction ${si.no} carries another UCR (${si.ucr_no})` });
    }
  }
  if (dir === 'import' || scheme === 'acid') {
    const egImport = l.bls.some((b) => isEgyptPort(b.pod)) || scheme === 'acid';
    if (egImport && l.bls.length && !l.acids.length && !l.bls.some((b) => b.acid_no))
      out.push({ level: 'error', msg: 'Egyptian import: no ACID linked to the B/L (see NAFEZA ACID tab)' });
  }
  if (!l.bookings.length) out.push({ level: 'warn', msg: 'No booking linked' });
  for (const bl of l.bls) {
    if (bl.ucr_id && bl.ucr_id !== u.id) out.push({ level: 'warn', msg: `B/L ${bl.no} points to another UCR` });
    if (!bl.ucr_id) out.push({ level: 'warn', msg: `B/L ${bl.no} has no UCR set (printed B/L will not show it)` });
  }
  return out;
}

/** Free-text search across the UCR and every linked reference (booking, B/L, ACID, declaration, containers). */
export function ucrMatches(u: UcrItem, l: UcrLinks, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const hay = [
    u.no,
    u.customs_ucr,
    u.shipper,
    u.consignee,
    u.exporter_tax,
    u.importer_tax,
    u.decl_no,
    u.customs_broker,
    u.desc,
    ...(u.docs || []).map((d) => d.no),
    ...l.bookings.map((b) => b.no),
    ...l.bookings.map((b) => b.customer_ref || ''),
    ...l.bls.map((b) => b.no),
    ...l.bls.map((b) => b.acid_no || ''),
    ...l.acids.map((a) => a.acid),
    ...l.containers.map((c) => c.no),
    ...l.invoices.map((i) => i.no),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(s);
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV register of UCRs with their links, for customs audit and reconciliation. */
export function ucrCsv(rows: Array<{ u: UcrItem; l: UcrLinks; stage: UcrStage; issues: UcrIssue[] }>): string {
  const head = [
    'File no',
    'Customs UCR',
    'Scheme',
    'Direction',
    'Stage',
    'Shipper',
    'Exporter tax ID',
    'Consignee',
    'Importer tax ID',
    'Booking(s)',
    'B/L(s)',
    'ACID(s)',
    'Declaration no',
    'Declaration date',
    'Customs office',
    'Containers',
    'Invoices',
    'Issues',
    'Created',
  ];
  const lines = rows.map(({ u, l, stage, issues }) =>
    [
      u.no,
      u.customs_ucr,
      u.scheme,
      u.direction,
      stageLabel(stage),
      u.shipper,
      u.exporter_tax,
      u.consignee,
      u.importer_tax,
      l.bookings.map((b) => b.no).join(' '),
      l.bls.map((b) => b.no).join(' '),
      [...new Set([...l.acids.map((a) => a.acid), ...l.bls.map((b) => b.acid_no || '')].filter(Boolean))].join(' '),
      u.decl_no,
      fmtDate(u.decl_date),
      u.customs_office,
      l.containers.map((c) => c.no).join(' '),
      l.invoices.map((i) => i.no).join(' '),
      issues.map((i) => i.msg).join('; '),
      fmtDate(u.created_at),
    ]
      .map(csvCell)
      .join(',')
  );
  return [head.join(','), ...lines].join('\n');
}
