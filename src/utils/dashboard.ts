/**
 * Main dashboard: pure figures for the Export, Financial and Admin (system + HR) tabs.
 * The Import tab's figures come from `importDashboard` in imports.ts.
 * Money is returned in minor units; cross-currency totals are converted to the EGP base with the
 * document rate (else the rate of the document date), the same way the reference profit report does.
 */
import type { Booking, ProblemReport, ShipERPDatabase } from '../types/erp';
import { calculateTeu, toMinor } from './calculations';
import { docToEgp, computeRefProfit } from './refProfit';
import { openDocs, agingBucket, AGING_BUCKETS } from './receivables';
import { openBills } from './payables';
import { treasuryCurrencies, treasuryDayBook } from './treasury';
import { accountBalance, normalizeAccountType } from './ledger';
import { feeState, feeTotal } from './fees';
import { acidValidity, egyptVoyages, voyageEta, manifestDeadline, pendingGateCount, isEgyptPort } from './nafeza';
import { manifestVoyageKeys, manifestStatus } from './manifest';
import { scorecards, currentPeriod, commissionOutstanding, monthlyGross } from './hr';
import { custodyByEmployee } from './custody';
import { ROLE_OPTIONS } from './roles';

const DAY = 86400000;

export interface Scope {
  /** Branch ids the user may see; records without a branch are always shown. */
  branchIds: string[];
  /** Today, yyyy-mm-dd. */
  today: string;
  nowMs?: number;
}

const inScope = (s: Scope) => (x: { branch_id?: string }) => !x.branch_id || s.branchIds.includes(x.branch_id);

/** Parses a cut-off / ETD: a bare date counts until the end of that day. */
export function deadlineMs(v?: string): number | null {
  if (!v) return null;
  const s = v.length <= 10 ? `${v}T23:59` : v;
  const t = new Date(s).getTime();
  return isNaN(t) ? null : t;
}

export type DueLevel = 'overdue' | 'due48' | 'later' | 'none';
export function dueLevel(cutoff: string | undefined, nowMs: number): DueLevel {
  const t = deadlineMs(cutoff);
  if (t === null) return 'none';
  if (t < nowMs) return 'overdue';
  if (t - nowMs <= 48 * 3600000) return 'due48';
  return 'later';
}

/** Last n calendar months ending with the month of `today`, as yyyy-mm. */
export function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${String(y).slice(2)}`;
};

const bookingTeu = (b: Booking) => calculateTeu(b.cargo_mode, b.container_type || '20GP', b.qty);

/* ================================================================== OPERATIONS */

export interface SailingRow {
  key: string;
  vessel: string;
  voyage: string;
  pol: string;
  etd: string;
  bookings: number;
  teu: number;
  siCutoff?: string;
  vgmCutoff?: string;
  cyCutoff?: string;
  siPending: number;
  vgmPending: number;
}

export interface CutoffItem {
  booking: string;
  customer: string;
  vessel: string;
  kind: 'SI' | 'VGM';
  cutoff?: string;
  level: DueLevel;
}

export interface ExportDashboard {
  bookings: { requested: number; confirmed: number; cancelled: number; thisMonth: number };
  teu: { confirmed: number; byMonth: Array<{ month: string; teu: number }> };
  sailings: SailingRow[];
  cutoffs: { siPending: number; vgmPending: number; overdue: number; due48: number; items: CutoffItem[] };
  bls: Record<'draft' | 'approved' | 'issued' | 'released', number>;
  containers: Array<{ stage: string; count: number }>;
  yard: { inYard: number; damaged: number };
  manifests: { pending: number; final: number };
}

export function hasSi(db: ShipERPDatabase, b: Booking): boolean {
  if (b.si_doc) return true;
  return (db.shipping_instructions || []).some((s) => s.booking_id === b.id && s.status !== 'draft');
}
export const hasVgm = (b: Booking) => !!b.vgm && (b.vgm.containers || []).length > 0;

export function exportDashboard(db: ShipERPDatabase, s: Scope): ExportDashboard {
  const now = s.nowMs ?? Date.now();
  const ok = inScope(s);
  const bookings = db.bookings.filter(ok);
  const bls = db.bls.filter(ok);
  const month = s.today.slice(0, 7);
  const live = bookings.filter((b) => b.status !== 'cancelled');

  const months = lastMonths(s.today, 6);
  const byMonth = months.map((m) => ({
    month: m,
    teu: live.filter((b) => (b.etd_pol || b.created_at || '').slice(0, 7) === m).reduce((n, b) => n + bookingTeu(b), 0),
  }));

  // Upcoming sailings (ETD from today on, next 21 days), grouped by vessel / voyage.
  const horizon = now + 21 * DAY;
  const groups = new Map<string, SailingRow>();
  const minStr = (a?: string, b?: string) => (!a ? b : !b ? a : a < b ? a : b);
  for (const b of live) {
    const etd = deadlineMs(b.etd_pol);
    if (etd === null || etd < now - DAY || etd > horizon) continue;
    const key = `${b.vessel} / ${b.voyage_no}`;
    const g = groups.get(key) || { key, vessel: b.vessel, voyage: b.voyage_no, pol: b.pol, etd: b.etd_pol!, bookings: 0, teu: 0, siPending: 0, vgmPending: 0 };
    g.bookings += 1;
    g.teu += bookingTeu(b);
    g.etd = minStr(g.etd, b.etd_pol)!;
    g.siCutoff = minStr(g.siCutoff, b.si_cutoff);
    g.vgmCutoff = minStr(g.vgmCutoff, b.vgm_cutoff);
    g.cyCutoff = minStr(g.cyCutoff, b.cutoff_dry);
    if (!hasSi(db, b)) g.siPending += 1;
    if (b.cargo_mode === 'fcl' && !hasVgm(b)) g.vgmPending += 1;
    groups.set(key, g);
  }
  const sailings = [...groups.values()].sort((a, b) => a.etd.localeCompare(b.etd));

  // SI / VGM still missing on bookings that have not sailed.
  const items: CutoffItem[] = [];
  for (const b of live.filter((x) => x.status === 'confirmed')) {
    const etd = deadlineMs(b.etd_pol);
    if (etd !== null && etd < now) continue;
    if (!hasSi(db, b)) items.push({ booking: b.no, customer: b.customer, vessel: `${b.vessel} / ${b.voyage_no}`, kind: 'SI', cutoff: b.si_cutoff, level: dueLevel(b.si_cutoff, now) });
    if (b.cargo_mode === 'fcl' && !hasVgm(b)) items.push({ booking: b.no, customer: b.customer, vessel: `${b.vessel} / ${b.voyage_no}`, kind: 'VGM', cutoff: b.vgm_cutoff, level: dueLevel(b.vgm_cutoff, now) });
  }
  const rank: Record<DueLevel, number> = { overdue: 0, due48: 1, later: 2, none: 3 };
  items.sort((a, b) => rank[a.level] - rank[b.level] || (a.cutoff || '9').localeCompare(b.cutoff || '9'));

  // Export containers by stage (from VGM container lines), plus yard status from container moves.
  const stages: Record<string, number> = { Released: 0, 'Picked up': 0, 'Gated in': 0, Loaded: 0 };
  const stageName: Record<string, string> = { released: 'Released', picked_up: 'Picked up', gated_in: 'Gated in', loaded: 'Loaded' };
  for (const b of live) for (const c of b.vgm?.containers || []) stages[stageName[c.stage || 'released']] += 1;
  const last = new Map<string, { event: string; cond?: string; date: string }>();
  for (const m of [...(db.cmoves || [])].filter(ok).sort((a, b) => a.date.localeCompare(b.date))) last.set(m.cno, { event: m.event, cond: m.cond, date: m.date });
  let inYard = 0;
  let damaged = 0;
  for (const v of last.values()) {
    if (!['gate_out', 'load_vessel'].includes(v.event)) inYard += 1;
    if (v.cond && v.cond !== 'normal' && v.cond !== 'sound') damaged += 1;
  }

  const scopedKeys = new Set(bls.map((b) => `${b.vessel} / ${b.voyage_no}`));
  const keys = manifestVoyageKeys(db).filter((k) => scopedKeys.has(k));
  const final = keys.filter((k) => manifestStatus(db, k) === 'final').length;

  return {
    bookings: {
      requested: bookings.filter((b) => b.status === 'requested').length,
      confirmed: bookings.filter((b) => b.status === 'confirmed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      thisMonth: bookings.filter((b) => (b.created_at || '').slice(0, 7) === month).length,
    },
    teu: { confirmed: bookings.filter((b) => b.status === 'confirmed').reduce((n, b) => n + bookingTeu(b), 0), byMonth },
    sailings,
    cutoffs: {
      siPending: items.filter((i) => i.kind === 'SI').length,
      vgmPending: items.filter((i) => i.kind === 'VGM').length,
      overdue: items.filter((i) => i.level === 'overdue').length,
      due48: items.filter((i) => i.level === 'due48').length,
      items,
    },
    bls: {
      draft: bls.filter((b) => b.status === 'draft').length,
      approved: bls.filter((b) => b.status === 'approved').length,
      issued: bls.filter((b) => b.status === 'issued').length,
      released: bls.filter((b) => b.status === 'released').length,
    },
    containers: Object.entries(stages).map(([stage, count]) => ({ stage, count })),
    yard: { inYard, damaged },
    manifests: { pending: keys.length - final, final },
  };
}

/* ================================================================== NAFEZA (Import tab) */

/** Egyptian import formalities on Egypt-bound B/Ls: ACID loading gate, ACID validity, e-manifest 48h before berthing. */
export interface NafezaAlerts {
  missingAcid: number;
  acidExpiring: number;
  acidExpired: number;
  manifestDue: Array<{ key: string; hoursLeft: number; level: string; status: string }>;
}

export function nafezaAlerts(db: ShipERPDatabase, s: Scope): NafezaAlerts {
  const now = s.nowMs ?? Date.now();
  const bls = db.bls.filter(inScope(s));
  let acidExpiring = 0;
  let acidExpired = 0;
  for (const a of db.acids || []) {
    const v = acidValidity(a, now);
    if (!v) continue;
    if (v.expired) acidExpired += 1;
    else if (v.daysLeft <= 14 && !['on_bl', 'manifest_submitted', 'accepted', 'cleared'].includes(a.status)) acidExpiring += 1;
  }
  const manifestDue = egyptVoyages(bls, db.voy || {})
    .map((v) => {
      const st = v.info?.nafeza?.status || 'not_started';
      if (['submitted', 'accepted', 'amended'].includes(st)) return null;
      let eta = voyageEta(v.info);
      if (!eta) {
        const bk = v.bls.map((b) => db.bookings.find((x) => x.id === b.booking_id)).find((x) => x?.eta_pod);
        if (bk?.eta_pod) eta = bk.eta_pod.length <= 10 ? `${bk.eta_pod}T00:00` : bk.eta_pod;
      }
      const dl = manifestDeadline(eta, now);
      return dl ? { key: v.key, hoursLeft: dl.hoursLeft, level: dl.level as string, status: String(st) } : null;
    })
    .filter((x): x is { key: string; hoursLeft: number; level: string; status: string } => !!x && x.level !== 'ok')
    .sort((a, b) => a.hoursLeft - b.hoursLeft);

  return { missingAcid: pendingGateCount(bls.filter((b) => isEgyptPort(b.pod)), db.acids || [], now), acidExpiring, acidExpired, manifestDue };
}

/* ================================================================== FINANCE */

export interface CcyRow {
  currency: string;
  cash: number;
  bank: number;
}

export interface FinanceDashboard {
  revenue: { mtd: number; ytd: number; byMonth: Array<{ month: string; egp: number }> };
  aging: { buckets: Array<{ label: string; egp: number; count: number }>; total: number; overdue: number; top: Array<{ name: string; egp: number }> };
  payables: { overdue: number; due7: number; later: number; total: number; next: Array<{ vendor: string; no: string; due: string; currency: string; open: number }> };
  balances: CcyRow[];
  refs: { count: number; revenue: number; net: number; losses: number; top: Array<{ no: string; customer: string; net: number; marginPct: number }> };
  unbilledFees: { count: number; pending: number; byCcy: Array<{ currency: string; amount: number }> };
  cheques: { receivable: number; payable: number; items: Array<{ no: string; kind: 'received' | 'issued'; party: string; due: string; currency: string; amount: number; overdue: boolean }> };
  /** Open employee custodies (cash advances on the CU ledger), per employee and currency. */
  custodies: { count: number; overdue: number; rows: Array<{ emp: string; currency: string; open: number; due: number }> };
  /** Books closed through (period lock), and full months before this one still open. */
  period: { through: string | null; openMonths: number };
}

export function financeDashboard(db: ShipERPDatabase, s: Scope): FinanceDashboard {
  const ok = inScope(s);
  const year = s.today.slice(0, 4);
  const month = s.today.slice(0, 7);
  const invoices = (db.invoices || []).filter(ok);
  const net = (i: (typeof invoices)[number]) => (i.subtotal && toMinor(i.subtotal) ? i.subtotal : i.amount);
  const invDate = (i: (typeof invoices)[number]) => (i.created_at || '').slice(0, 10);
  const egpOf = (i: (typeof invoices)[number]) => docToEgp(db, net(i), i.currency, i.rate, invDate(i));
  const months = lastMonths(s.today, 6);
  const byMonth = months.map((m) => ({ month: m, egp: invoices.filter((i) => invDate(i).slice(0, 7) === m).reduce((n, i) => n + egpOf(i), 0) }));
  const mtd = invoices.filter((i) => invDate(i).slice(0, 7) === month).reduce((n, i) => n + egpOf(i), 0);
  const ytd = invoices.filter((i) => invDate(i).slice(0, 4) === year).reduce((n, i) => n + egpOf(i), 0);

  // Receivables aging on the open balance (after receipts and credit notes).
  const docs = openDocs(db).filter(ok);
  const buckets = AGING_BUCKETS.map((label) => ({ label: label === 'Not due' ? 'Not due' : `${label} days`, egp: 0, count: 0 }));
  const byParty = new Map<string, number>();
  for (const d of docs) {
    const egp = docToEgp(db, d.open / 100, d.currency, d.rate, d.date);
    const k = agingBucket(d.due, s.today);
    buckets[k].egp += egp;
    buckets[k].count += 1;
    byParty.set(d.party.name, (byParty.get(d.party.name) || 0) + egp);
  }
  const arTotal = buckets.reduce((n, b) => n + b.egp, 0);
  const top = [...byParty].map(([name, egp]) => ({ name, egp })).sort((a, b) => b.egp - a.egp).slice(0, 5);

  // Payables due.
  const in7 = new Date(Date.parse(`${s.today}T00:00:00Z`) + 7 * DAY).toISOString().slice(0, 10);
  let overdue = 0;
  let due7 = 0;
  let later = 0;
  const bills = openBills(db).filter((x) => ok(x.bill));
  for (const x of bills) {
    const egp = docToEgp(db, x.open / 100, x.bill.currency, x.bill.rate, x.bill.bill_date);
    if (x.due < s.today) overdue += egp;
    else if (x.due <= in7) due7 += egp;
    else later += egp;
  }
  const next = bills.slice(0, 6).map((x) => ({ vendor: x.bill.vendor, no: x.bill.no, due: x.due, currency: x.bill.currency, open: x.open }));

  // Cash (treasury day book closing) and bank balances, per currency.
  const ccy = new Map<string, CcyRow>();
  const row = (c: string) => ccy.get(c) || ccy.set(c, { currency: c, cash: 0, bank: 0 }).get(c)!;
  for (const c of treasuryCurrencies(db)) row(c).cash += treasuryDayBook(db, { currency: c, to: s.today }).closing;
  for (const a of db.acct || []) {
    if (a.is_group || a.active === false || normalizeAccountType(a.type, a) !== 'bank') continue;
    row(a.currency || 'EGP').bank += accountBalance(db, a, { to: s.today }).closingFc;
  }
  const balances = [...ccy.values()].sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));

  // Reference profitability: open references and those closed this year.
  const refs = (db.refs || []).filter(ok).filter((r) => r.status === 'open' || (r.closed_on || '').slice(0, 4) === year);
  const oh = parseFloat(String(db.rpt?.oh ?? '')) || 0;
  const tax = parseFloat(String(db.rpt?.tax ?? '')) || 0;
  const profits = refs.map((r) => computeRefProfit(db, r, { overheadPct: oh, taxPct: tax })).filter((p) => p.revenue || p.cost);
  const refTop = [...profits]
    .sort((a, b) => b.net - a.net)
    .slice(0, 5)
    .map((p) => ({ no: p.ref.no, customer: p.ref.customer, net: p.net, marginPct: p.marginPct }));

  // Amend & cancel fees approved or awaiting approval but not invoiced yet.
  const fees = (db.feelog || []).filter(ok).filter((f) => !f.removed && ['approved', 'pending'].includes(feeState(db, f)));
  const feeCcy = new Map<string, number>();
  for (const f of fees) feeCcy.set(f.currency || 'USD', (feeCcy.get(f.currency || 'USD') || 0) + toMinor(feeTotal(f)));

  // Cheques falling due in the next 7 days or already past due and still not cleared.
  const chq = (db.cheques || [])
    .filter(ok)
    .filter((c) => ['in_hand', 'deposited', 'issued', 'presented'].includes(c.status) && c.due_date && c.due_date <= in7)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const chqEgp = (k: 'received' | 'issued') => chq.filter((c) => c.kind === k).reduce((n, c) => n + docToEgp(db, c.amount, c.currency, undefined, c.due_date), 0);

  return {
    revenue: { mtd, ytd, byMonth },
    aging: { buckets, total: arTotal, overdue: arTotal - buckets[0].egp, top },
    payables: { overdue, due7, later, total: overdue + due7 + later, next },
    balances,
    refs: {
      count: profits.length,
      revenue: profits.reduce((n, p) => n + p.revenue, 0),
      net: profits.reduce((n, p) => n + p.net, 0),
      losses: profits.filter((p) => p.net < 0).length,
      top: refTop,
    },
    unbilledFees: {
      count: fees.length,
      pending: fees.filter((f) => feeState(db, f) === 'pending').length,
      byCcy: [...feeCcy].map(([currency, amount]) => ({ currency, amount })),
    },
    cheques: {
      receivable: chqEgp('received'),
      payable: chqEgp('issued'),
      items: chq.slice(0, 8).map((c) => ({ no: c.cheque_no, kind: c.kind, party: c.party_name || c.payee || '', due: c.due_date, currency: c.currency, amount: toMinor(c.amount), overdue: c.due_date < s.today })),
    },
    custodies: custodySummary(db, s),
    period: { through: db.period_lock?.through || null, openMonths: openMonthsSince(db.period_lock?.through || null, s.today) },
  };
}

/* ================================================================== HR */

export interface HrDashboard {
  headcount: { total: number; active: number; onLeave: number; probation: number; newThisMonth: number; leavers: number };
  byDept: Array<{ dept: string; count: number }>;
  payroll: Array<{ currency: string; amount: number }>;
  expiring: Array<{ who: string; what: string; date: string; daysLeft: number }>;
  kpi: { period: string; avg: number | null; scored: number; below: number; top: Array<{ owner: string; score: number }>; bottom: Array<{ owner: string; score: number }> };
  commissions: Array<{ currency: string; accrued: number; approved: number; paid: number }>;
}

const ACTIVE = ['active', 'probation', 'on_leave', 'suspended', '', undefined];

export function hrDashboard(db: ShipERPDatabase, s: Scope): HrDashboard {
  const ok = inScope(s);
  const emps = (db.emps || []).filter(ok);
  const staff = emps.filter((e) => ACTIVE.includes(e.status));
  const month = s.today.slice(0, 7);
  const dept = new Map<string, number>();
  for (const e of staff) dept.set(e.dept || 'Unassigned', (dept.get(e.dept || 'Unassigned') || 0) + 1);
  const pay = new Map<string, number>();
  for (const e of staff) pay.set(e.currency || 'EGP', (pay.get(e.currency || 'EGP') || 0) + monthlyGross(e));

  // Documents and contracts expiring in the next 60 days (or already expired).
  const asOf = Date.parse(`${s.today}T00:00:00Z`);
  const days = (d: string) => Math.floor((Date.parse(`${d.slice(0, 10)}T00:00:00Z`) - asOf) / DAY);
  const name = new Map(emps.map((e) => [e.id, e.name]));
  const staffIds = new Set(staff.map((e) => e.id));
  const expiring: HrDashboard['expiring'] = [];
  for (const d of db.empdocs || []) {
    if (!d.expiry || !staffIds.has(d.emp_id)) continue;
    const n = days(d.expiry);
    if (n <= 60) expiring.push({ who: name.get(d.emp_id) || '-', what: d.title || d.type, date: d.expiry, daysLeft: n });
  }
  for (const e of staff) {
    if (!e.contract_end) continue;
    const n = days(e.contract_end);
    if (n <= 60) expiring.push({ who: e.name, what: 'Employment contract', date: e.contract_end, daysLeft: n });
  }
  expiring.sort((a, b) => a.daysLeft - b.daysLeft);

  // KPI scores for the latest period that has any (current month first).
  const cards = scorecards(db.kpis || []).filter((c) => c.score !== null);
  const cur = currentPeriod('month', new Date(`${s.today}T12:00:00Z`));
  const period = cards.some((c) => c.period === cur) ? cur : cards[0]?.period || cur;
  const inPeriod = cards.filter((c) => c.period === period);
  const scores = inPeriod.map((c) => ({ owner: c.owner, score: c.score as number })).sort((a, b) => b.score - a.score);
  const avg = scores.length ? Math.round((scores.reduce((n, x) => n + x.score, 0) / scores.length) * 10) / 10 : null;

  const com = new Map<string, { currency: string; accrued: number; approved: number; paid: number }>();
  for (const r of commissionOutstanding(db)) {
    const c = com.get(r.currency) || { currency: r.currency, accrued: 0, approved: 0, paid: 0 };
    c.accrued += r.accrued;
    c.approved += r.approved;
    c.paid += r.paid;
    com.set(r.currency, c);
  }

  return {
    headcount: {
      total: staff.length,
      active: staff.filter((e) => !e.status || e.status === 'active').length,
      onLeave: staff.filter((e) => e.status === 'on_leave').length,
      probation: staff.filter((e) => e.status === 'probation').length,
      newThisMonth: emps.filter((e) => (e.hire_date || '').slice(0, 7) === month).length,
      leavers: emps.filter((e) => e.status === 'terminated' && (e.end_date || '').slice(0, 7) === month).length,
    },
    byDept: [...dept].map(([d, count]) => ({ dept: d, count })).sort((a, b) => b.count - a.count),
    payroll: [...pay].map(([currency, amount]) => ({ currency, amount })),
    expiring,
    kpi: { period, avg, scored: scores.length, below: scores.filter((x) => x.score < 75).length, top: scores.slice(0, 5), bottom: scores.slice(-3).reverse().filter((x) => x.score < 90) },
    commissions: [...com.values()],
  };
}

function custodySummary(db: ShipERPDatabase, s: Scope): FinanceDashboard['custodies'] {
  const cust = custodyByEmployee(db, s.today);
  return { count: cust.reduce((n, r) => n + r.count, 0), overdue: cust.filter((r) => r.due > 0).length, rows: cust.slice(0, 6).map((r) => ({ emp: r.emp_name, currency: r.currency, open: r.open, due: r.due })) };
}

/* ================================================================== ADMIN (system) */

export type ProblemSeverity = ProblemReport['severity'];
const SEVERITY_RANK: Record<ProblemSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export interface AdminDashboard {
  users: { total: number; active: number; inactive: number; mustChange: number; byRole: Array<{ role: string; count: number }> };
  roles: { builtin: number; custom: number };
  branches: { active: number; total: number };
  problems: {
    open: number;
    bySeverity: Record<ProblemSeverity, number>;
    items: Array<{ no: string; screen: string; type: ProblemReport['type']; severity: ProblemSeverity; status: ProblemReport['status']; by: string; date: string }>;
  };
  audit: { last7: number; recent: Array<{ at: string; user: string; action: string; detail: string }>; byUser: Array<{ user: string; count: number }> };
}

/** Full calendar months after `through` up to the end of the month before `today` (0 when closed through last month). */
export function openMonthsSince(through: string | null, today: string): number {
  const [ty, tm] = today.split('-').map(Number);
  const lastClosable = ty * 12 + (tm - 2); // month index of the previous month
  if (!through) return 0;
  const [y, m, d] = through.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const closedIdx = y * 12 + (m - 1) - (d < monthEnd ? 1 : 0);
  return Math.max(0, lastClosable - closedIdx);
}

/** System administration figures: accounts, roles, branches, open problem reports and audit activity. Company-wide. */
export function adminDashboard(db: ShipERPDatabase, s: Scope): AdminDashboard {
  const users = db.users || [];
  const role = new Map<string, number>();
  for (const u of users.filter((x) => x.active)) role.set(u.role, (role.get(u.role) || 0) + 1);

  const open = (db.problems || []).filter((p) => p.status === 'new' || p.status === 'in_progress');
  const bySeverity: Record<ProblemSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const p of open) bySeverity[p.severity] = (bySeverity[p.severity] || 0) + 1;
  const items = [...open]
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (b.created_at || '').localeCompare(a.created_at || ''))
    .slice(0, 8)
    .map((p) => ({ no: p.no, screen: p.screen, type: p.type, severity: p.severity, status: p.status, by: p.reporter || p.reported_by, date: (p.created_at || '').slice(0, 10) }));

  const asOf = Date.parse(`${s.today}T23:59:59Z`);
  const audit = [...(db.audit || [])].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const within = (days: number) => audit.filter((a) => {
    const t = Date.parse(a.at);
    return !isNaN(t) && t <= asOf && asOf - t < days * DAY;
  });
  const who = new Map<string, number>();
  for (const a of within(30)) who.set(a.user || '-', (who.get(a.user || '-') || 0) + 1);

  return {
    users: {
      total: users.length,
      active: users.filter((u) => u.active).length,
      inactive: users.filter((u) => !u.active).length,
      mustChange: users.filter((u) => u.active && u.must_change).length,
      byRole: [...role].map(([r, count]) => ({ role: r, count })).sort((a, b) => b.count - a.count),
    },
    roles: { builtin: ROLE_OPTIONS.length, custom: (db.roles || []).filter((r) => !r.builtin).length },
    branches: { active: (db.branches || []).filter((b) => b.active).length, total: (db.branches || []).length },
    problems: { open: open.length, bySeverity, items },
    audit: {
      last7: within(7).length,
      recent: audit.slice(0, 8).map((a) => ({ at: a.at, user: a.user, action: a.action, detail: a.detail })),
      byUser: [...who].map(([user, count]) => ({ user, count })).sort((a, b) => b.count - a.count).slice(0, 6),
    },
  };
}
