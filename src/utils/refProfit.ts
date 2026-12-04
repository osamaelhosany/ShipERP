/**
 * Operational reference (job file) engine: shipment links and profitability.
 *
 * A reference groups one or more shipments (bookings) with their B/Ls, containers,
 * voyages and every revenue / cost document. Profit is computed net of VAT in the
 * functional currency (EGP, minor units), converting each document at its own
 * exchange rate when it carries one, otherwise at the rate in force on its date.
 */
import type {
  BillOfLading,
  Booking,
  ContainerMove,
  CostRecord,
  Invoice,
  ReferenceItem,
  RefCommission,
  ShipERPDatabase,
  VendorBill,
} from '../types/erp';
import { getRateOfForDate, toMinor } from './calculations';

export type RevenueBucket = 'freight' | 'surcharge' | 'local' | 'other';

export const REVENUE_LABELS: Record<RevenueBucket, string> = {
  freight: 'Ocean freight',
  surcharge: 'Surcharges (BAF/CAF/PSS…)',
  local: 'Local & origin/destination charges',
  other: 'Other revenue',
};

export const COST_GROUPS = [
  'Port & terminal',
  'Haulage & inland',
  'Agency & customs',
  'Equipment',
  'Bunkers & fuel',
  'Freight & slot cost',
  'Other costs',
] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export const COMMISSION_BASIS_LABELS: Record<RefCommission['basis'], string> = {
  fixed: 'Fixed amount',
  pct_freight: '% of ocean freight',
  pct_revenue: '% of total revenue',
  pct_profit: '% of gross profit',
};

/* ---------------- reference matching & links ---------------- */

/** Documents store either the reference id or its number; accept both. */
export const refMatches = (ref: ReferenceItem, id?: string | null): boolean =>
  !!id && (id === ref.id || id === ref.no);

export const findRef = (db: ShipERPDatabase, id?: string | null): ReferenceItem | undefined =>
  id ? (db.refs || []).find((r) => r.id === id || r.no === id) : undefined;

const blBelongsToBooking = (bl: BillOfLading, bk: Booking) =>
  bl.booking_id === bk.id || (!!bl.booking_no && bl.booking_no === bk.no);

/** Owning reference of an invoice: its own ref field wins, else its booking's. */
const owningRefOf = (db: ShipERPDatabase, refId?: string, bookingId?: string | null) => {
  const own = findRef(db, refId);
  if (own) return own;
  const bk = bookingId ? db.bookings.find((b) => b.id === bookingId) : undefined;
  return findRef(db, bk?.ref_id);
};

export const splitContainerNos = (s?: string): string[] =>
  (s || '')
    .split(/[\s,;/]+/)
    .map((x) => x.trim().toUpperCase())
    .filter((x) => /^[A-Z]{4}\d{6,7}$/.test(x));

export interface RefLinks {
  bookings: Booking[];
  bls: BillOfLading[];
  containers: string[];
  voyages: Array<{ vessel: string; voyage_no: string; pol?: string; etd?: string }>;
  invoices: Invoice[];
  bills: VendorBill[];
  costs: CostRecord[];
  moves: ContainerMove[];
}

export function bookingContainers(db: ShipERPDatabase, bk: Booking, bls?: BillOfLading[]): string[] {
  const set = new Set<string>();
  (bk.vgm?.containers || []).forEach((c) => splitContainerNos(c.container_no).forEach((n) => set.add(n)));
  (bls || db.bls.filter((b) => blBelongsToBooking(b, bk))).forEach((b) =>
    splitContainerNos(b.container_no).forEach((n) => set.add(n))
  );
  (db.cmoves || []).filter((m) => m.booking_id === bk.id).forEach((m) => splitContainerNos(m.cno).forEach((n) => set.add(n)));
  return [...set];
}

export function getRefLinks(db: ShipERPDatabase, ref: ReferenceItem): RefLinks {
  const bookings = db.bookings.filter((b) => refMatches(ref, b.ref_id));
  const bkIds = new Set(bookings.map((b) => b.id));
  const bls = db.bls.filter(
    (bl) => refMatches(ref, bl.ref_id) || bookings.some((bk) => blBelongsToBooking(bl, bk))
  );
  const moves = (db.cmoves || []).filter((m) => refMatches(ref, m.ref_id) || (!!m.booking_id && bkIds.has(m.booking_id)));
  const containers = new Set<string>();
  bookings.forEach((bk) => bookingContainers(db, bk, bls.filter((b) => blBelongsToBooking(b, bk))).forEach((n) => containers.add(n)));
  bls.forEach((b) => splitContainerNos(b.container_no).forEach((n) => containers.add(n)));
  moves.forEach((m) => splitContainerNos(m.cno).forEach((n) => containers.add(n)));

  const voyMap = new Map<string, RefLinks['voyages'][number]>();
  [...bookings, ...bls].forEach((x: any) => {
    if (!x.vessel && !x.voyage_no) return;
    const key = `${x.vessel || ''}|${x.voyage_no || ''}`;
    if (!voyMap.has(key)) voyMap.set(key, { vessel: x.vessel || '', voyage_no: x.voyage_no || '', pol: x.pol, etd: x.etd_pol });
  });

  const invoices = db.invoices.filter((i) => owningRefOf(db, i.ref_id, i.booking_id)?.id === ref.id);
  const bills = (db.bills || []).filter((b) => refMatches(ref, b.ref_id));
  const costs = (db.costs || []).filter((c) => owningRefOf(db, c.ref_id, c.booking_id)?.id === ref.id);

  return {
    bookings,
    bls,
    containers: [...containers],
    voyages: [...voyMap.values()],
    invoices,
    bills,
    costs,
    moves,
  };
}

/** Reference date: first sailing (ETD) of its shipments, else when it was opened. */
export function refDate(db: ShipERPDatabase, ref: ReferenceItem, links?: RefLinks): string {
  const l = links || getRefLinks(db, ref);
  const etds = l.bookings.map((b) => (b.etd_pol || '').slice(0, 10)).filter(Boolean).sort();
  return etds[0] || (ref.created_at || '').slice(0, 10);
}

/* ---------------- FX & classification ---------------- */

/** Convert to EGP minor units: the document's own rate first, else the rate on its date. */
export function docToEgp(db: ShipERPDatabase, amount: string | number, currency: string, rate?: string | number, date?: string): number {
  const cur = (currency || 'EGP').toUpperCase();
  if (cur === 'EGP') return toMinor(amount);
  const explicit = parseFloat(String(rate || 0)) || 0;
  const r = explicit > 0 ? explicit : getRateOfForDate(cur, (date || '').slice(0, 10), db.rates || [], db.rate_history || []);
  return Math.round(toMinor(amount) * r);
}

const SURCHARGE_RX = /\b(BAF|CAF|PSS|EBS|LSS|ECA|GRI|PCS|WRS|CIS|EIS|ISPS|surcharges?|bunker adj)/i;
const FREIGHT_RX = /\b(ocean|sea|basic)?\s*freight\b|\bO\/F\b|charter hire|\bhire\b/i;
const LOCAL_RX = /\bTHC\b|terminal|handling|doc(ument)?|B\/L|bill of lading|seal|telex|D&D|demurrage|detention|storage|haulage|trucking|inland|customs|clearance|port|origin|destination|DO fee|delivery order|VGM|EIR|amendment|cancellation|manifest|ACI|ACID/i;

export function classifyRevenueLine(db: ShipERPDatabase, line: { item?: string; desc?: string }): RevenueBucket {
  const svc = line.item ? (db.m?.service_items || []).find((s) => s.id === line.item) : undefined;
  const cat = String(svc?.category || '');
  if (cat) {
    if (/ocean freight/i.test(cat)) return 'freight';
    if (/surcharge/i.test(cat)) return 'surcharge';
    if (/other/i.test(cat)) return 'other';
    return 'local';
  }
  const d = `${line.desc || ''} ${svc?.name || ''}`;
  if (SURCHARGE_RX.test(d)) return 'surcharge';
  if (FREIGHT_RX.test(d)) return 'freight';
  if (LOCAL_RX.test(d)) return 'local';
  return 'other';
}

export function classifyCost(category?: string, desc?: string): CostGroup {
  const s = `${category || ''} ${desc || ''}`;
  if (/bunker|fuel/i.test(s)) return 'Bunkers & fuel';
  if (/truck|haulage|inland|rail|barge/i.test(s)) return 'Haulage & inland';
  if (/agency|agent|customs|inspection|clearance|general expense/i.test(s)) return 'Agency & customs';
  if (/equipment|lease|container (hire|rent)|repair|M&R/i.test(s)) return 'Equipment';
  if (/stevedor|crane|port|pilot|terminal|THC|storage|depot|berth|light dues|canal/i.test(s)) return 'Port & terminal';
  if (/freight|slot|feeder|charter|hire/i.test(s)) return 'Freight & slot cost';
  return 'Other costs';
}

/* ---------------- profit engine ---------------- */

export type RevBreakdown = Record<RevenueBucket, number>;
export type CostBreakdown = Record<CostGroup, number>;

const emptyRev = (): RevBreakdown => ({ freight: 0, surcharge: 0, local: 0, other: 0 });
const emptyCost = (): CostBreakdown =>
  Object.fromEntries(COST_GROUPS.map((g) => [g, 0])) as CostBreakdown;
const sumOf = (o: Record<string, number>) => Object.values(o).reduce((s, v) => s + v, 0);

export interface CommissionCalc {
  c: RefCommission;
  base: number; // EGP minor the % applies to (0 for fixed)
  amount: number; // EGP minor
}

export interface ShipmentProfit {
  booking: Booking;
  bls: BillOfLading[];
  containers: string[];
  rev: RevBreakdown;
  revenue: number;
  cost: number;
  gross: number;
  commission: number;
  net: number; // after shipment-specific commissions
  marginPct: number;
  invoices: number;
  costDocs: number;
}

export interface RefProfit {
  ref: ReferenceItem;
  date: string;
  links: RefLinks;
  rev: RevBreakdown;
  costs: CostBreakdown;
  revenue: number;
  cost: number;
  gross: number;
  gpPct: number;
  commissions: CommissionCalc[];
  commission: number;
  extra: number;
  contribution: number; // gross − commission − extra expenses
  overhead: number;
  tax: number;
  net: number;
  marginPct: number; // net / revenue
  shipments: ShipmentProfit[];
  unallocated: { revenue: number; cost: number }; // documents at reference level only
  unpaidInvoices: number;
  unpaidBills: number;
}

export interface RefProfitOptions {
  overheadPct?: number;
  taxPct?: number;
}

/** Net-of-VAT invoice revenue split into buckets (EGP minor). */
export function invoiceRevenue(db: ShipERPDatabase, inv: Invoice): RevBreakdown {
  const out = emptyRev();
  const date = (inv.created_at || '').slice(0, 10);
  const lines = inv.lines || [];
  // Net-of-VAT document total; lines are used to split it into buckets.
  const net = inv.subtotal != null && inv.subtotal !== ''
    ? parseFloat(inv.subtotal) || 0
    : (parseFloat(inv.amount) || 0) - (parseFloat(inv.tax || '0') || 0);
  const lineAmts = lines.map((ln) => Math.max(0, parseFloat(String(ln.qty || 0)) || 0) * (parseFloat(String(ln.unit || 0)) || 0));
  const lineSum = lineAmts.reduce((s, v) => s + v, 0);
  if (lines.length && lineSum > 0) {
    // Older booking invoices stored the full freight as unit price × qty; scale lines to the billed total.
    const k = net > 0 && Math.abs(lineSum - net) > 0.005 ? net / lineSum : 1;
    lines.forEach((ln, i) => {
      out[classifyRevenueLine(db, ln)] += docToEgp(db, (lineAmts[i] * k).toFixed(2), inv.currency, inv.rate, date);
    });
  } else {
    out.other += docToEgp(db, inv.subtotal || inv.amount, inv.currency, inv.rate, date);
  }
  return out;
}

export function billCosts(db: ShipERPDatabase, bill: VendorBill): CostBreakdown {
  const out = emptyCost();
  const lines = bill.lines || [];
  if (lines.length) {
    lines.forEach((ln) => {
      const q = Math.max(0, parseFloat(String(ln.qty || 0)) || 0);
      const amt = (parseFloat(String(ln.unit || 0)) || 0) * q;
      out[classifyCost(ln.category, ln.desc)] += docToEgp(db, amt.toFixed(2), bill.currency, bill.rate, bill.bill_date);
    });
  } else {
    out['Other costs'] += docToEgp(db, bill.subtotal || bill.amount, bill.currency, bill.rate, bill.bill_date);
  }
  return out;
}

export const costRecordEgp = (db: ShipERPDatabase, c: CostRecord) =>
  docToEgp(db, c.amount, c.currency, undefined, c.date);

export function commissionAmount(
  db: ShipERPDatabase,
  c: RefCommission,
  base: { freight: number; revenue: number; gross: number },
  date: string
): CommissionCalc {
  const v = parseFloat(String(c.value || 0)) || 0;
  if (c.basis === 'fixed') {
    return { c, base: 0, amount: docToEgp(db, v.toFixed(2), c.currency || 'EGP', undefined, date) };
  }
  const b = c.basis === 'pct_freight' ? base.freight : c.basis === 'pct_revenue' ? base.revenue : Math.max(0, base.gross);
  return { c, base: b, amount: Math.round((b * v) / 100) };
}

export function computeRefProfit(db: ShipERPDatabase, ref: ReferenceItem, opts: RefProfitOptions = {}): RefProfit {
  const links = getRefLinks(db, ref);
  const date = refDate(db, ref, links);
  const rev = emptyRev();
  const costs = emptyCost();
  const shipMap = new Map<string, ShipmentProfit>();

  links.bookings.forEach((bk) => {
    const bls = links.bls.filter((b) => blBelongsToBooking(b, bk));
    shipMap.set(bk.id, {
      booking: bk,
      bls,
      containers: bookingContainers(db, bk, bls),
      rev: emptyRev(),
      revenue: 0,
      cost: 0,
      gross: 0,
      commission: 0,
      net: 0,
      marginPct: 0,
      invoices: 0,
      costDocs: 0,
    });
  });
  const unallocated = { revenue: 0, cost: 0 };

  links.invoices.forEach((inv) => {
    const r = invoiceRevenue(db, inv);
    (Object.keys(r) as RevenueBucket[]).forEach((k) => (rev[k] += r[k]));
    const sh = inv.booking_id ? shipMap.get(inv.booking_id) : undefined;
    if (sh) {
      (Object.keys(r) as RevenueBucket[]).forEach((k) => (sh.rev[k] += r[k]));
      sh.invoices += 1;
    } else unallocated.revenue += sumOf(r);
  });

  links.bills.forEach((bill) => {
    const c = billCosts(db, bill);
    COST_GROUPS.forEach((g) => (costs[g] += c[g]));
    unallocated.cost += sumOf(c);
  });

  links.costs.forEach((cr) => {
    const amt = costRecordEgp(db, cr);
    costs[classifyCost(cr.category, cr.description)] += amt;
    const sh = cr.booking_id ? shipMap.get(cr.booking_id) : undefined;
    if (sh) {
      sh.cost += amt;
      sh.costDocs += 1;
    } else unallocated.cost += amt;
  });

  const revenue = sumOf(rev);
  const cost = sumOf(costs);
  const gross = revenue - cost;

  shipMap.forEach((sh) => {
    sh.revenue = sumOf(sh.rev);
    sh.gross = sh.revenue - sh.cost;
  });

  const commissions = (ref.commissions || []).map((c) => {
    const sh = c.booking_id ? shipMap.get(c.booking_id) : undefined;
    const base = sh
      ? { freight: sh.rev.freight, revenue: sh.revenue, gross: sh.gross }
      : { freight: rev.freight, revenue, gross };
    const calc = commissionAmount(db, c, base, date);
    if (sh) sh.commission += calc.amount;
    return calc;
  });
  const commission = commissions.reduce((s, c) => s + c.amount, 0);

  shipMap.forEach((sh) => {
    sh.net = sh.gross - sh.commission;
    sh.marginPct = sh.revenue > 0 ? (sh.net / sh.revenue) * 100 : 0;
  });

  const extra = toMinor(ref.extra || '0');
  const contribution = gross - commission - extra;
  const overhead = Math.round((revenue * (opts.overheadPct || 0)) / 100);
  const preTax = contribution - overhead;
  const tax = preTax > 0 ? Math.round((preTax * (opts.taxPct || 0)) / 100) : 0;
  const net = preTax - tax;

  return {
    ref,
    date,
    links,
    rev,
    costs,
    revenue,
    cost,
    gross,
    gpPct: revenue > 0 ? (gross / revenue) * 100 : 0,
    commissions,
    commission,
    extra,
    contribution,
    overhead,
    tax,
    net,
    marginPct: revenue > 0 ? (net / revenue) * 100 : 0,
    shipments: [...shipMap.values()],
    unallocated,
    unpaidInvoices: links.invoices.filter((i) => i.status === 'unpaid').length,
    unpaidBills: links.bills.filter((b) => b.status === 'unpaid').length,
  };
}

/* ---------------- linking ---------------- */

/**
 * Put a booking (shipment) under a reference and carry the reference onto its
 * B/Ls, invoices, direct costs, container moves and ACID records, but only where
 * they were unassigned or still pointed at the booking's previous reference.
 * Returns a new database object and how many documents were re-pointed.
 */
export function linkBookingToRef(
  db: ShipERPDatabase,
  bookingId: string,
  refId: string
): { db: ShipERPDatabase; moved: number } {
  const ref = findRef(db, refId);
  const bk = db.bookings.find((b) => b.id === bookingId);
  if (!ref || !bk) return { db, moved: 0 };
  const oldRef = findRef(db, bk.ref_id);
  const follows = (id?: string) => !id || (oldRef ? refMatches(oldRef, id) : false) || refMatches(ref, id);
  let moved = 0;
  const repoint = <T extends { ref_id?: string }>(x: T): T => {
    if (x.ref_id === ref.id) return x;
    moved += 1;
    return { ...x, ref_id: ref.id };
  };

  const bls = db.bls.map((b) => (blBelongsToBooking(b, bk) && follows(b.ref_id) ? repoint(b) : b));
  const blIds = new Set(bls.filter((b) => blBelongsToBooking(b, bk)).map((b) => b.id));
  return {
    db: {
      ...db,
      bookings: db.bookings.map((b) => (b.id === bk.id ? { ...b, ref_id: ref.id, ref_none: false } : b)),
      bls,
      invoices: db.invoices.map((i) => (i.booking_id === bk.id && follows(i.ref_id) ? repoint(i) : i)),
      costs: (db.costs || []).map((c) => (c.booking_id === bk.id && follows(c.ref_id) ? repoint(c) : c)),
      cmoves: (db.cmoves || []).map((m) => (m.booking_id === bk.id && follows(m.ref_id) ? repoint(m) : m)),
      acids: (db.acids || []).map((a) => (blIds.has(a.bl_id) && follows(a.ref_id) ? repoint(a) : a)),
    },
    moved,
  };
}

/** Re-run the cascade for every shipment already under the reference. */
export function syncRefDocuments(db: ShipERPDatabase, refId: string): { db: ShipERPDatabase; moved: number } {
  const ref = findRef(db, refId);
  if (!ref) return { db, moved: 0 };
  let cur = db;
  let moved = 0;
  db.bookings
    .filter((b) => refMatches(ref, b.ref_id))
    .forEach((b) => {
      const r = linkBookingToRef(cur, b.id, ref.id);
      cur = r.db;
      moved += r.moved;
    });
  return { db: cur, moved };
}

/* ---------------- export helpers ---------------- */

export function toCsv(rows: Array<Array<string | number>>): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = String(v ?? '');
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\r\n');
}
