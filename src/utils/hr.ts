/**
 * Human resources: employees, KPI scorecards and employee commissions.
 *
 * Commission accounting (system accounts in utils/ledger.ts):
 *   Accrue  Dr 6130 Sales & agency commissions        Cr 2310 Commissions payable (employee)
 *   Pay     Dr 2310 Commissions payable (employee)    Cr bank / cash
 * A commission linked to a reference is mirrored into ReferenceItem.commissions (hr_id) as a fixed
 * EGP / currency amount, so the reference profit report deducts exactly what the ledger carries.
 */
import { Booking, EmpCommission, Employee, KpiRecord, RefCommission, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { BASE_CCY, LedgerError, fxRate, isMoneyAccount, newId, postEntry, reverseEntry, sysAccount } from './ledger';
import { COMMISSION_BASIS_LABELS, computeRefProfit } from './refProfit';

/* ------------------------------------------------------------------ employees */

export const DEPARTMENTS = [
  'Operations',
  'Documentation',
  'Customs clearance',
  'Sales & commercial',
  'Customer service',
  'Equipment & container control',
  'Accounts & finance',
  'Treasury',
  'HR & administration',
  'IT',
  'Management',
];

export const EMP_TYPES = ['Full time', 'Part time', 'Fixed-term contract', 'Probation', 'Intern'];

export const EMP_STATUS: Array<{ value: string; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'probation', label: 'Probation' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'terminated', label: 'Left / terminated' },
];

export const EMP_DOC_TYPES = [
  'National ID',
  'Passport',
  'Port security permit',
  'Customs broker licence',
  'Work permit',
  'Driving licence',
  'Medical certificate',
  'Employment contract',
  'Other',
];

/**
 * Egyptian national ID (14 digits): C YYMMDD GG SSSS K. C = 2 (1900s) or 3 (2000s), GG governorate,
 * 13th digit odd = male. Returns the birth date and gender, or null when the number is not valid.
 */
export function parseEgyptianNationalId(id: string): { dob: string; gender: 'Male' | 'Female' } | null {
  const s = (id || '').trim();
  if (!/^[23]\d{13}$/.test(s)) return null;
  const century = s[0] === '2' ? 1900 : 2000;
  const y = century + Number(s.slice(1, 3));
  const m = Number(s.slice(3, 5));
  const d = Number(s.slice(5, 7));
  if (m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return null;
  const gov = Number(s.slice(7, 9));
  if (gov < 1 || gov > 88) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { dob: `${y}-${pad(m)}-${pad(d)}`, gender: Number(s[12]) % 2 === 1 ? 'Male' : 'Female' };
}

export function validateEmployee(db: ShipERPDatabase, e: Partial<Employee>, editingId?: string): string[] {
  const errs: string[] = [];
  if (!e.name?.trim()) errs.push('Enter the employee name.');
  if (!e.dept) errs.push('Choose the department.');
  if (!e.title?.trim()) errs.push('Enter the job title.');
  if (!e.hire_date) errs.push('Enter the hire date.');
  if (e.national_id) {
    const others = (db.emps || []).filter((x) => x.id !== editingId);
    if (others.some((x) => x.national_id && x.national_id === e.national_id)) errs.push('Another employee has this national ID.');
    if ((e.nationality || 'Egyptian') === 'Egyptian' && !parseEgyptianNationalId(e.national_id)) errs.push('Egyptian national ID must be 14 valid digits.');
  }
  if (e.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) errs.push('Email is not valid.');
  if (e.user_id && (db.emps || []).some((x) => x.id !== editingId && x.user_id === e.user_id)) errs.push('That user account is already linked to another employee.');
  if (e.salary && toMinor(e.salary) < 0) errs.push('Salary cannot be negative.');
  if (e.contract_end && e.hire_date && e.contract_end < e.hire_date) errs.push('Contract end is before the hire date.');
  return errs;
}

/** Records that point at the employee; a hard delete is refused while any exist. */
export function employeeDeleteBlockers(db: ShipERPDatabase, empId: string): string[] {
  const out: string[] = [];
  const cus = (db.custodies || []).filter((c) => c.emp_id === empId).length;
  if (cus) out.push(`${cus} custody record(s)`);
  const com = (db.commissions || []).filter((c) => c.emp_id === empId).length;
  if (com) out.push(`${com} commission(s)`);
  const gl = (db.journals || []).filter((j) => j.lines.some((l) => l.party_kind === 'employee' && l.party_id === empId)).length;
  if (gl && !cus && !com) out.push(`${gl} journal entr${gl === 1 ? 'y' : 'ies'}`);
  return out;
}

export const monthlyGross = (e: Employee) => toMinor(e.salary || 0) + toMinor(e.allowances || 0);

/* ------------------------------------------------------------------ KPIs */

export interface KpiTemplate {
  key: string;
  name: string;
  category: string;
  dept: string;
  unit: string;
  direction: 'higher' | 'lower';
  /** Can the actual be counted from ShipERP data for the period? */
  auto?: boolean;
  hint: string;
}

/** Shipping-line KPI library (liner agency / NVOCC). */
export const KPI_TEMPLATES: KpiTemplate[] = [
  { key: 'bookings', name: 'Bookings handled', category: 'Volume', dept: 'Operations', unit: 'bookings', direction: 'higher', auto: true, hint: 'Confirmed bookings created in the period' },
  { key: 'teu', name: 'TEU sold', category: 'Volume', dept: 'Sales & commercial', unit: 'TEU', direction: 'higher', auto: true, hint: 'FCL TEU on confirmed bookings (20 ft = 1, 40/45 ft = 2)' },
  { key: 'freight_rev', name: 'Ocean freight revenue', category: 'Revenue', dept: 'Sales & commercial', unit: 'USD', direction: 'higher', hint: 'Net freight invoiced in the period' },
  { key: 'gp_teu', name: 'Gross profit per TEU', category: 'Revenue', dept: 'Sales & commercial', unit: 'USD', direction: 'higher', hint: 'Reference profit report, gross profit ÷ TEU' },
  { key: 'new_customers', name: 'New customers won', category: 'Sales', dept: 'Sales & commercial', unit: 'customers', direction: 'higher', hint: 'Shippers with a first booking in the period' },
  { key: 'bls_issued', name: 'B/Ls issued', category: 'Documentation', dept: 'Documentation', unit: 'B/Ls', direction: 'higher', auto: true, hint: 'Bills of lading issued or released in the period' },
  { key: 'bl_on_time', name: 'B/Ls issued on time', category: 'Documentation', dept: 'Documentation', unit: '%', direction: 'higher', hint: 'Issued within 24 h of sailing / on-board date' },
  { key: 'si_cutoff', name: 'SI received before cut-off', category: 'Documentation', dept: 'Documentation', unit: '%', direction: 'higher', hint: 'Shipping instructions in before the documentation cut-off' },
  { key: 'vgm_cutoff', name: 'VGM submitted before cut-off', category: 'Compliance', dept: 'Operations', unit: '%', direction: 'higher', hint: 'SOLAS VI/2 verified gross mass in before the VGM cut-off' },
  { key: 'bl_amend', name: 'B/L amendments after issue', category: 'Quality', dept: 'Documentation', unit: '%', direction: 'lower', hint: 'Amended B/Ls ÷ B/Ls issued' },
  { key: 'manifest_on_time', name: 'Manifest filed on time', category: 'Compliance', dept: 'Customs clearance', unit: '%', direction: 'higher', hint: 'Cargo manifest lodged on Nafeza before the legal deadline' },
  { key: 'acid_reject', name: 'ACID / Nafeza rejections', category: 'Compliance', dept: 'Customs clearance', unit: 'count', direction: 'lower', hint: 'Filings rejected or returned for correction' },
  { key: 'invoices_issued', name: 'Invoices issued', category: 'Finance', dept: 'Accounts & finance', unit: 'invoices', direction: 'higher', auto: true, hint: 'Customer invoices created in the period' },
  { key: 'invoice_days', name: 'Invoices issued within 2 days of sailing', category: 'Finance', dept: 'Accounts & finance', unit: '%', direction: 'higher', hint: 'Freight and local charges invoiced by ETD + 2 days' },
  { key: 'dso', name: 'DSO (days sales outstanding)', category: 'Finance', dept: 'Accounts & finance', unit: 'days', direction: 'lower', hint: 'Receivables ÷ credit sales × days in period' },
  { key: 'collection', name: 'Collections vs target', category: 'Finance', dept: 'Accounts & finance', unit: '%', direction: 'higher', hint: 'Cash collected ÷ amount due in the period' },
  { key: 'dnd_days', name: 'Average container turn time', category: 'Equipment', dept: 'Equipment & container control', unit: 'days', direction: 'lower', hint: 'Gate-out to empty return; drives detention and repositioning cost' },
  { key: 'complaints', name: 'Customer complaints', category: 'Service', dept: 'Customer service', unit: 'count', direction: 'lower', hint: 'Logged complaints in the period' },
  { key: 'response_h', name: 'Quote / booking response time', category: 'Service', dept: 'Customer service', unit: 'hours', direction: 'lower', hint: 'Average hours from request to reply' },
];

export const KPI_UNITS = ['count', 'bookings', 'TEU', 'B/Ls', 'invoices', 'customers', '%', 'days', 'hours', 'EGP', 'USD', 'EUR'];

export const PERIOD_TYPES: Array<{ value: KpiRecord['period_type']; label: string }> = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

export function currentPeriod(type: KpiRecord['period_type'], d = new Date()): string {
  const y = d.getFullYear();
  if (type === 'year') return String(y);
  if (type === 'quarter') return `${y}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  return `${y}-${pad2(d.getMonth() + 1)}`;
}

/** "2026-11" → 01/11/2026–30/11/2026; "2026-Q4" → Oct–Dec; "2026" → the year. ISO dates. */
export function periodRange(period: string): { from: string; to: string } | null {
  let m = /^(\d{4})-(\d{2})$/.exec(period);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    return { from: `${y}-${pad2(mo)}-01`, to: `${y}-${pad2(mo)}-${pad2(new Date(y, mo, 0).getDate())}` };
  }
  m = /^(\d{4})-Q([1-4])$/.exec(period);
  if (m) {
    const y = Number(m[1]);
    const q = Number(m[2]);
    const last = q * 3;
    return { from: `${y}-${pad2(last - 2)}-01`, to: `${y}-${pad2(last)}-${pad2(new Date(y, last, 0).getDate())}` };
  }
  m = /^(\d{4})$/.exec(period);
  if (m) return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` };
  return null;
}

export function periodLabel(period: string): string {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (m) return `${MONTHS[Number(m[2]) - 1] || m[2]} ${m[1]}`;
  const q = /^(\d{4})-Q([1-4])$/.exec(period);
  if (q) return `Q${q[2]} ${q[1]}`;
  return period;
}

export const SCORE_CAP = 150;

/** Achievement in % (0 – 150). Lower-is-better KPIs score target ÷ actual. */
export function kpiScore(k: Pick<KpiRecord, 'target' | 'actual' | 'direction'>): number | null {
  const t = parseFloat(k.target);
  const a = parseFloat(k.actual);
  if (!isFinite(t) || !isFinite(a) || k.actual === '' || k.target === '') return null;
  let s: number;
  if (k.direction === 'lower') {
    if (a <= 0) s = t >= 0 ? SCORE_CAP : 0;
    else s = (t / a) * 100;
  } else {
    if (t <= 0) return null;
    s = (a / t) * 100;
  }
  return Math.max(0, Math.min(SCORE_CAP, Math.round(s * 10) / 10));
}

export function scoreBand(score: number | null): { label: string; tone: 'ok' | 'warn' | 'bad' | 'none' } {
  if (score === null) return { label: 'No actual', tone: 'none' };
  if (score >= 100) return { label: 'Exceeds', tone: 'ok' };
  if (score >= 90) return { label: 'Meets', tone: 'ok' };
  if (score >= 75) return { label: 'Partly meets', tone: 'warn' };
  return { label: 'Below target', tone: 'bad' };
}

export interface Scorecard {
  key: string;
  owner: string;
  owner_kind: KpiRecord['owner_kind'];
  period: string;
  count: number;
  weight: number;
  score: number | null;
}

/** Weighted score per owner and period (KPIs without an actual are left out). */
export function scorecards(kpis: KpiRecord[]): Scorecard[] {
  const map = new Map<string, Scorecard & { sum: number }>();
  for (const k of kpis) {
    const owner = k.owner_kind === 'employee' ? k.emp_name || '—' : k.dept || '—';
    const key = `${k.owner_kind}|${k.owner_kind === 'employee' ? k.emp_id : k.dept}|${k.period}`;
    const row = map.get(key) || { key, owner, owner_kind: k.owner_kind, period: k.period, count: 0, weight: 0, score: null, sum: 0 };
    row.count += 1;
    const s = kpiScore(k);
    const w = parseFloat(k.weight) || 0;
    if (s !== null && w > 0) {
      row.weight += w;
      row.sum += s * w;
    }
    map.set(key, row);
  }
  return [...map.values()]
    .map(({ sum, ...r }) => ({ ...r, score: r.weight > 0 ? Math.round((sum / r.weight) * 10) / 10 : null }))
    .sort((a, b) => b.period.localeCompare(a.period) || a.owner.localeCompare(b.owner));
}

export function validateKpi(k: Partial<KpiRecord>): string[] {
  const errs: string[] = [];
  if (!k.name?.trim()) errs.push('Enter the KPI name.');
  if (k.owner_kind === 'employee' && !k.emp_id) errs.push('Choose the employee.');
  if (k.owner_kind === 'department' && !k.dept) errs.push('Choose the department.');
  if (!k.period || !periodRange(k.period)) errs.push('Period must look like 2026-11, 2026-Q4 or 2026.');
  if (k.target === undefined || k.target === '' || !isFinite(parseFloat(k.target))) errs.push('Enter a numeric target.');
  if (k.actual && !isFinite(parseFloat(k.actual))) errs.push('Actual must be a number.');
  const w = parseFloat(k.weight || '0');
  if (!isFinite(w) || w < 0 || w > 100) errs.push('Weight must be between 0 and 100%.');
  return errs;
}

const inRange = (iso: string | undefined, r: { from: string; to: string }) => {
  const d = (iso || '').slice(0, 10);
  return !!d && d >= r.from && d <= r.to;
};

const bookingTeu = (b: Booking) => (b.cargo_mode === 'lcl' ? 0 : (String(b.container_type || '20').startsWith('20') ? 1 : 2) * Math.max(0, Number(b.qty) || 0));

/**
 * Counts the actual for an auto KPI from ShipERP records in the period, attributed through the user
 * account linked to the employee (or to every employee of the department). Null when not countable.
 */
export function suggestKpiActual(db: ShipERPDatabase, k: Pick<KpiRecord, 'metric' | 'owner_kind' | 'emp_id' | 'dept' | 'period'>): number | null {
  const tpl = KPI_TEMPLATES.find((t) => t.key === k.metric);
  const r = periodRange(k.period);
  if (!tpl?.auto || !r) return null;
  const emps = (db.emps || []).filter((e) => (k.owner_kind === 'employee' ? e.id === k.emp_id : e.dept === k.dept));
  const emails = new Set(
    emps
      .map((e) => (db.users || []).find((u) => u.id === e.user_id)?.email)
      .filter((x): x is string => !!x)
      .map((x) => x.toLowerCase())
  );
  if (!emails.size) return null;
  const mine = (by?: string) => !!by && emails.has(by.toLowerCase());
  const bookings = (db.bookings || []).filter((b) => b.status !== 'cancelled' && mine(b.created_by) && inRange(b.created_at, r));
  switch (tpl.key) {
    case 'bookings':
      return bookings.filter((b) => b.status === 'confirmed').length;
    case 'teu':
      return bookings.filter((b) => b.status === 'confirmed').reduce((s, b) => s + bookingTeu(b), 0);
    case 'bls_issued':
      return (db.bls || []).filter((b) => (b.status === 'issued' || b.status === 'released') && mine(b.created_by) && inRange(b.created_at, r)).length;
    case 'invoices_issued':
      return (db.invoices || []).filter((i) => mine(i.created_by) && inRange(i.created_at, r)).length;
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ commissions */

export const COMMISSION_STATUS_LABELS: Record<EmpCommission['status'], string> = {
  accrued: 'Accrued',
  approved: 'Approved',
  paid: 'Paid',
};

export interface CommissionInput {
  emp_id: string;
  period: string;
  date: string;
  basis: EmpCommission['basis'];
  value: string;
  base_amount?: string;
  ref_id?: string;
  booking_id?: string;
  currency: string;
  notes?: string;
  branch_id?: string;
}

/**
 * Amount of a commission. On a reference, a % commission uses the reference profit engine (EGP);
 * without one it is a % of the base entered by hand, in the commission currency.
 */
export function calcCommission(db: ShipERPDatabase, input: Pick<CommissionInput, 'basis' | 'value' | 'base_amount' | 'ref_id' | 'booking_id' | 'currency' | 'date'>): { amount: string; currency: string; base?: string } {
  const v = parseFloat(input.value) || 0;
  if (input.basis === 'fixed') return { amount: fromMinor(toMinor(input.value || 0)), currency: input.currency || BASE_CCY };
  if (input.ref_id) {
    const ref = (db.refs || []).find((r) => r.id === input.ref_id);
    if (!ref) throw new LedgerError('Reference not found.');
    const probe: RefCommission = { id: '__probe__', payee: 'probe', basis: input.basis, value: input.value, booking_id: input.booking_id || undefined };
    // Other commissions do not change the base (it is taken before commission), so evaluate the probe alone.
    const p = computeRefProfit(db, { ...ref, commissions: [probe] });
    const calc = p.commissions[0];
    return { amount: fromMinor(calc.amount), currency: BASE_CCY, base: fromMinor(calc.base) };
  }
  const base = toMinor(input.base_amount || 0);
  return { amount: fromMinor(Math.round((base * v) / 100)), currency: input.currency || BASE_CCY, base: fromMinor(base) };
}

export function commissionBasisText(c: Pick<EmpCommission, 'basis' | 'value' | 'currency'>): string {
  return c.basis === 'fixed' ? `Fixed ${c.currency} ${c.value}` : `${c.value}% ${COMMISSION_BASIS_LABELS[c.basis].replace(/^%\s*(of\s*)?/i, 'of ').toLowerCase()}`;
}

function validateCommission(db: ShipERPDatabase, input: CommissionInput) {
  if (!(db.emps || []).some((e) => e.id === input.emp_id)) throw new LedgerError('Choose the employee.');
  if (!input.period || !periodRange(input.period)) throw new LedgerError('Period must look like 2026-11, 2026-Q4 or 2026.');
  if (!input.date) throw new LedgerError('Enter the commission date.');
  const v = parseFloat(input.value);
  if (!(v > 0)) throw new LedgerError('Enter a commission value above zero.');
  if (input.basis !== 'fixed' && v > 100) throw new LedgerError('A percentage commission cannot exceed 100%.');
  if (input.basis !== 'fixed' && !input.ref_id && !(toMinor(input.base_amount || 0) > 0)) throw new LedgerError('Link a reference, or enter the base amount the % applies to.');
  if (input.booking_id && !input.ref_id) throw new LedgerError('Choose the reference of the booking.');
}

function accounts(db: ShipERPDatabase) {
  const exp = sysAccount(db, 'commission_exp');
  const pay = sysAccount(db, 'commission_payable');
  if (!exp || !pay) throw new LedgerError('Commission accounts are missing from the chart of accounts.');
  return { exp, pay };
}

function mirrorToRef(db: ShipERPDatabase, c: EmpCommission | null, removeId: string): ShipERPDatabase {
  const refs = (db.refs || []).map((r) => {
    const had = (r.commissions || []).some((x) => x.hr_id === removeId);
    const wants = c && c.ref_id === r.id;
    if (!had && !wants) return r;
    const rest = (r.commissions || []).filter((x) => x.hr_id !== removeId);
    if (!wants || !c) return { ...r, commissions: rest };
    const line: RefCommission = {
      id: `hr-${c.id}`,
      hr_id: c.id,
      payee: c.emp_name,
      payee_type: 'sales',
      basis: 'fixed',
      value: c.amount,
      currency: c.currency,
      booking_id: c.booking_id,
      status: c.status === 'paid' ? 'paid' : 'accrued',
      notes: `${c.no}: ${commissionBasisText(c)}`,
      created_at: c.created_at,
      created_by: c.created_by,
    };
    return { ...r, commissions: [...rest, line] };
  });
  return { ...db, refs };
}

function postAccrual(db: ShipERPDatabase, c: EmpCommission, user: string) {
  const { exp, pay } = accounts(db);
  const rate = c.currency === BASE_CCY ? 1 : fxRate(db, c.currency, c.date);
  if (!(rate > 0)) throw new LedgerError(`No exchange rate for ${c.currency}.`);
  const party = { party_kind: 'employee' as const, party_id: c.emp_id, party_name: c.emp_name };
  const memo = `Commission ${c.no} ${c.emp_name} ${periodLabel(c.period)}`;
  const { db: next, entry } = postEntry(
    db,
    {
      date: c.date,
      memo,
      source: 'commission',
      source_id: c.id,
      source_no: c.no,
      ref_id: c.ref_id,
      branch_id: c.branch_id,
      lines: [
        { acct: exp.id, amount: c.amount, currency: c.currency, rate, side: 'debit', memo, ...party },
        { acct: pay.id, amount: c.amount, currency: c.currency, rate, side: 'credit', memo, ...party },
      ],
    },
    user
  );
  return { db: next, journalId: entry.id, rate: String(rate) };
}

/** Creates (no id) or edits a commission. Posts / re-posts the accrual and mirrors it into the reference. */
export function saveCommission(db: ShipERPDatabase, input: CommissionInput, user: string, id?: string): { db: ShipERPDatabase; commission: EmpCommission } {
  validateCommission(db, input);
  const old = id ? (db.commissions || []).find((c) => c.id === id) : undefined;
  if (id && !old) throw new LedgerError('Commission not found.');
  if (old?.status === 'paid') throw new LedgerError(`${old.no} is paid. Undo the payment before editing it.`);
  const calc = calcCommission(db, input);
  if (!(toMinor(calc.amount) > 0)) throw new LedgerError('The commission works out to zero. Check the reference profit or the base amount.');
  const emp = (db.emps || []).find((e) => e.id === input.emp_id)!;
  const now = new Date().toISOString();
  let next = db;
  if (old?.accrual_journal_id) {
    const j = (db.journals || []).find((x) => x.id === old.accrual_journal_id);
    if (j && j.status === 'posted') next = reverseEntry(next, j.id, `Commission ${old.no} edited`, user, input.date).db;
  }
  const commission: EmpCommission = {
    id: old?.id || newId(),
    no: old?.no || '',
    emp_id: emp.id,
    emp_name: emp.name,
    period: input.period,
    date: input.date,
    basis: input.basis,
    value: input.value,
    base_amount: input.basis !== 'fixed' ? calc.base : undefined,
    ref_id: input.ref_id || undefined,
    booking_id: input.ref_id ? input.booking_id || undefined : undefined,
    amount: calc.amount,
    currency: calc.currency,
    status: 'accrued',
    notes: input.notes?.trim() || undefined,
    branch_id: input.branch_id || old?.branch_id || emp.branch_id,
    created_at: old?.created_at || now,
    created_by: old?.created_by || user,
    ...(old ? { updated_at: now, updated_by: user } : {}),
  };
  if (!commission.no) {
    next = { ...next, seq: { ...(next.seq || {}) } };
    const y = input.date.slice(0, 4);
    const k = `COM-${y}`;
    next.seq[k] = (next.seq[k] || 0) + 1;
    commission.no = `COM-${y}-${String(next.seq[k]).padStart(5, '0')}`;
  }
  const posted = postAccrual(next, commission, user);
  next = posted.db;
  commission.accrual_journal_id = posted.journalId;
  commission.rate = posted.rate;
  const list = old ? (next.commissions || []).map((c) => (c.id === old.id ? commission : c)) : [commission, ...(next.commissions || [])];
  next = mirrorToRef({ ...next, commissions: list }, commission, commission.id);
  return { db: next, commission };
}

export function approveCommission(db: ShipERPDatabase, id: string, user: string, approve = true): ShipERPDatabase {
  const c = (db.commissions || []).find((x) => x.id === id);
  if (!c) throw new LedgerError('Commission not found.');
  if (c.status === 'paid') throw new LedgerError(`${c.no} is already paid.`);
  const upd: EmpCommission = approve
    ? { ...c, status: 'approved', approved_at: new Date().toISOString(), approved_by: user }
    : { ...c, status: 'accrued', approved_at: undefined, approved_by: undefined };
  return { ...db, commissions: (db.commissions || []).map((x) => (x.id === id ? upd : x)) };
}

/** Pays an approved commission from a bank or cash account (same currency, or EGP at the payment-date rate). */
export function payCommission(db: ShipERPDatabase, id: string, p: { date: string; acct: string }, user: string): ShipERPDatabase {
  const c = (db.commissions || []).find((x) => x.id === id);
  if (!c) throw new LedgerError('Commission not found.');
  if (c.status !== 'approved') throw new LedgerError('Approve the commission before paying it.');
  if (!p.date) throw new LedgerError('Enter the payment date.');
  const bank = (db.acct || []).find((a) => a.id === p.acct);
  if (!bank || !isMoneyAccount(bank) || bank.is_group) throw new LedgerError('Choose the bank or cash account paying the commission.');
  const { pay } = accounts(db);
  const bankCcy = bank.currency || BASE_CCY;
  let bankAmt: string;
  let bankRate: number;
  if (bankCcy === c.currency) {
    bankAmt = c.amount;
    bankRate = bankCcy === BASE_CCY ? 1 : fxRate(db, bankCcy, p.date);
  } else if (bankCcy === BASE_CCY) {
    const r = fxRate(db, c.currency, p.date);
    if (!(r > 0)) throw new LedgerError(`No exchange rate for ${c.currency}.`);
    bankAmt = fromMinor(Math.round(toMinor(c.amount) * r));
    bankRate = 1;
  } else throw new LedgerError(`Pay from a ${c.currency} or ${BASE_CCY} account.`);
  const party = { party_kind: 'employee' as const, party_id: c.emp_id, party_name: c.emp_name };
  const memo = `Commission ${c.no} paid to ${c.emp_name}`;
  const { db: next, entry } = postEntry(
    db,
    {
      date: p.date,
      memo,
      source: 'commission',
      source_id: c.id,
      source_no: c.no,
      ref_id: c.ref_id,
      branch_id: c.branch_id,
      lines: [
        { acct: pay.id, amount: c.amount, currency: c.currency, rate: c.rate || 1, side: 'debit', memo, ...party },
        { acct: bank.id, amount: bankAmt, currency: bankCcy, rate: bankRate, side: 'credit', memo },
      ],
    },
    user
  );
  const upd: EmpCommission = { ...c, status: 'paid', pay_date: p.date, pay_acct: bank.id, pay_journal_id: entry.id };
  return mirrorToRef({ ...next, commissions: (next.commissions || []).map((x) => (x.id === id ? upd : x)) }, upd, upd.id);
}

export function unpayCommission(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  const c = (db.commissions || []).find((x) => x.id === id);
  if (!c || c.status !== 'paid') throw new LedgerError('Commission is not paid.');
  let next = db;
  if (c.pay_journal_id) next = reverseEntry(next, c.pay_journal_id, reason || `Payment of ${c.no} undone`, user).db;
  const upd: EmpCommission = { ...c, status: 'approved', pay_date: undefined, pay_acct: undefined, pay_journal_id: undefined };
  return mirrorToRef({ ...next, commissions: (next.commissions || []).map((x) => (x.id === id ? upd : x)) }, upd, upd.id);
}

/** Deletes an unpaid commission: reverses its accrual and removes it from the reference. */
export function deleteCommission(db: ShipERPDatabase, id: string, user: string): ShipERPDatabase {
  const c = (db.commissions || []).find((x) => x.id === id);
  if (!c) throw new LedgerError('Commission not found.');
  if (c.status === 'paid') throw new LedgerError(`${c.no} is paid. Undo the payment before deleting it.`);
  let next = db;
  const j = c.accrual_journal_id ? (db.journals || []).find((x) => x.id === c.accrual_journal_id) : undefined;
  if (j && j.status === 'posted') next = reverseEntry(next, j.id, `Commission ${c.no} deleted`, user).db;
  return mirrorToRef({ ...next, commissions: (next.commissions || []).filter((x) => x.id !== id) }, null, id);
}

/** Open (unpaid) commission per employee and currency, for the payable reconciliation. */
export function commissionOutstanding(db: ShipERPDatabase): Array<{ emp_id: string; emp_name: string; currency: string; accrued: number; approved: number; paid: number }> {
  const map = new Map<string, { emp_id: string; emp_name: string; currency: string; accrued: number; approved: number; paid: number }>();
  for (const c of db.commissions || []) {
    const k = `${c.emp_id}|${c.currency}`;
    const row = map.get(k) || { emp_id: c.emp_id, emp_name: c.emp_name, currency: c.currency, accrued: 0, approved: 0, paid: 0 };
    row[c.status] += toMinor(c.amount);
    map.set(k, row);
  }
  return [...map.values()].sort((a, b) => a.emp_name.localeCompare(b.emp_name));
}
