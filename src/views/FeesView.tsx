import React, { useMemo, useState } from 'react';
import { cancelBookingBls } from '../utils/bookingCancel';
import { QuickSelect } from '../components/MasterForm';
import { vatRateOn } from '../utils/taxRates';
import { ShipERPDatabase, User, FeeLogItem, FeeKind, FeeTiming, FeeTariff, Invoice, Booking, BillOfLading } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { toMinor, fromMinor, getRateOfForDate } from '../utils/calculations';
import { voyageKeyOf, containerNumbers } from '../utils/manifest';
import { isEgyptPort } from '../utils/nafeza';
import { currencyOptions } from '../utils/masterData';
import {
  FEE_KINDS,
  AMEND_FIELDS,
  TIMING_LABEL,
  kindDef,
  normalizeKind,
  feeTiming,
  tariffFor,
  feeTotals,
  feeInvoice,
  feeState,
  feeTotal,
  FeeState,
} from '../utils/fees';
import { ViewKey } from '../components/Sidebar';
import {
  LayoutGrid,
  ListChecks,
  Settings2,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  FileText,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronRight,
  Search,
  ShieldCheck,
  Ban,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

export type FeePrefill = { type: 'booking' | 'bl' | 'manifest' | 'cancel'; id: string };

interface FeesViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (view: ViewKey) => void;
  prefill?: FeePrefill | null;
  onClearPrefill?: () => void;
}

type Section = 'overview' | 'register' | 'tariff';

const inputBase = 'px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs disabled:opacity-60';
const inputCls = `w-full ${inputBase}`;
const labelCls = 'block text-[11px] font-semibold text-[var(--mut)] mb-1';
const cardCls = 'p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';
const btnCls =
  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 disabled:cursor-not-allowed';
const primaryBtn =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--ac)] text-[var(--onac)] font-bold text-xs shadow-sm hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed';
const th = 'p-2 border-b border-[var(--ln)] font-semibold';
const td = 'p-2 border-b border-[var(--ln)]/60 align-top';

const STATE_CHIP: Record<FeeState, { label: string; cls: string }> = {
  pending: { label: 'Pending approval', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  approved: { label: 'To invoice', cls: 'bg-sky-500/15 text-sky-500 border-sky-500/30' },
  rejected: { label: 'Rejected', cls: 'bg-red-500/15 text-red-500 border-red-500/30' },
  waived: { label: 'Waived', cls: 'bg-slate-500/15 text-[var(--mut)] border-[var(--ln)]' },
  invoiced: { label: 'Invoiced', cls: 'bg-violet-500/15 text-violet-500 border-violet-500/30' },
  paid: { label: 'Paid', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
};

const TIMING_CHIP: Record<FeeTiming, string> = {
  before_cutoff: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  after_cutoff: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  after_manifest: 'bg-orange-500/15 text-orange-500 border-orange-500/30',
  after_sailing: 'bg-red-500/15 text-red-500 border-red-500/30',
};

const Chip: React.FC<{ cls: string; children: React.ReactNode; title?: string }> = ({ cls, children, title }) => (
  <span title={title} className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${cls}`}>
    {children}
  </span>
);

const Kpi: React.FC<{ label: string; value: React.ReactNode; sub?: string; tone?: 'ok' | 'warn' | 'bad'; onClick?: () => void }> = ({
  label,
  value,
  sub,
  tone,
  onClick,
}) => (
  <button type="button" onClick={onClick} className="text-left p-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] hover:bg-[var(--ln)]/10 shadow-sm">
    <div className="text-[10px] uppercase font-bold text-[var(--mut)] tracking-wide">{label}</div>
    <div
      className={`text-2xl font-bold mt-1 ${
        tone === 'bad' ? 'text-red-500' : tone === 'warn' ? 'text-amber-500' : tone === 'ok' ? 'text-emerald-500' : 'text-[var(--ink)]'
      }`}
    >
      {value}
    </div>
    <div className="text-[10px] text-[var(--mut)] mt-0.5 font-mono truncate">{sub || '\u00a0'}</div>
  </button>
);

const today = () => nowIso().slice(0, 10);

/** Current value of an amended field on the booking / B/L, used to prefill "old value". */
function currentValue(field: string, bl?: BillOfLading, b?: Booking): string {
  const j = (...xs: unknown[]) => xs.filter((x) => x !== undefined && x !== null && String(x).trim() !== '').join(' / ');
  switch (field) {
    case 'Shipper':
      return j(bl?.shipper || b?.shipper_name || b?.customer);
    case 'Consignee':
      return j(bl?.consignee || b?.consignee);
    case 'Notify party':
      return j(bl?.notify || b?.notify_party);
    case 'Cargo description / HS code':
      return j(bl?.cargo || b?.cargo_desc, bl?.hs_code || b?.hs_code);
    case 'Packages / weight / CBM':
      return j(bl?.packages ?? b?.packages, bl?.gross_weight ?? b?.gross_weight, bl?.cbm ?? b?.cbm);
    case 'Containers / seals':
      return j(bl?.container_no, bl?.seal_no);
    case 'Marks & numbers':
      return j(bl?.marks);
    case 'Port of discharge':
      return j(bl?.pod || b?.pod);
    case 'Place of delivery':
      return j(bl?.place_delivery || b?.final_dest);
    case 'Freight terms (prepaid / collect)':
      return j(bl?.freight_terms || b?.freight_terms);
    case 'B/L type':
      return j(bl?.bl_type);
    case 'ACID / importer tax no.':
      return j(bl?.acid_no, bl?.importer_tax);
    case 'Vessel / voyage':
      return j(bl?.vessel || b?.vessel, bl?.voyage_no || b?.voyage_no);
    case 'Equipment type / quantity':
      return b ? `${b.qty} x ${b.container_type || ''}`.trim() : '';
    default:
      return '';
  }
}

interface FormState {
  kind: FeeKind;
  voyage: string;
  booking_id: string;
  bl_id: string;
  customer: string;
  field: string;
  old_value: string;
  new_value: string;
  requested_by: string;
  requested_on: string;
  reason: string;
  timing: '' | FeeTiming;
  qty: string;
  unit: string;
  currency: string;
  override_reason: string;
  taxable: boolean;
  tax_rate: string;
  waived: boolean;
  waive_reason: string;
  notes: string;
  /** '' none, 'new' file a new Nafeza amendment, or an existing amendment id. */
  acid_link: string;
  cancel_booking: boolean;
}

export const FeesView: React.FC<FeesViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify, onNavigate, prefill, onClearPrefill }) => {
  const canWrite = ['admin', 'ops', 'finance'].includes(user.role);
  const canApprove = user.role === 'admin' || user.role === 'finance';
  const tariff: Partial<FeeTariff> = db.fees || {};

  const [section, setSection] = useState<Section>('register');
  const [form, setForm] = useState<FormState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [timingFilter, setTimingFilter] = useState<string>('all');

  const notify = (m: string) => onNotify?.(m);

  const inBranch = (bid?: string) => selectedBranch === 'all' || !bid || bid === selectedBranch;
  const bookings = db.bookings.filter((b) => inBranch(b.branch_id));
  const bls = db.bls.filter((b) => inBranch(b.branch_id || db.bookings.find((x) => x.id === b.booking_id)?.branch_id));
  const fees = (db.feelog || []).filter((f) => inBranch(f.branch_id));
  const customers = ((db.m?.customers as any[]) || []).map((c) => String(c.name || '')).filter(Boolean);
  const curOpts = currencyOptions(db);

  const voyages = useMemo(() => {
    const s = new Set<string>();
    bookings.forEach((b) => b.vessel && s.add(voyageKeyOf(b)));
    bls.forEach((b) => b.vessel && s.add(voyageKeyOf(b)));
    return [...s].sort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.bookings, db.bls, selectedBranch]);

  const bookingOf = (id?: string) => (id ? db.bookings.find((b) => b.id === id) : undefined);
  const blOf = (id?: string) => (id ? db.bls.find((b) => b.id === id) : undefined);
  const refNo = (id?: string) => (id ? (db.refs || []).find((r) => r.id === id)?.no || '' : '');
  const acidFor = (blId?: string) => (blId ? (db.acids || []).find((a) => a.bl_id === blId) : undefined);

  // ---------- form helpers ----------
  /** Recompute document links and tariff defaults after the fee type or document changes. */
  const withDefaults = (f: FormState, opts: { requote: boolean; oldValue: boolean }): FormState => {
    const bl = blOf(f.bl_id);
    const bk = bookingOf(f.booking_id) || bookingOf(bl?.booking_id || undefined);
    const next = { ...f };
    if (bl && !next.booking_id && bl.booking_id) next.booking_id = bl.booking_id;
    if (!next.voyage && (bl || bk)) next.voyage = voyageKeyOf((bl || bk)!);
    if (!next.customer) next.customer = bk?.customer || bl?.shipper || '';
    if (opts.oldValue) next.old_value = currentValue(next.field, bl, bk);
    if (opts.requote) {
      const q = tariffFor(db, next.kind, { pol: bl?.pol || bk?.pol, pod: bl?.pod || bk?.pod }, next.requested_on);
      next.unit = q.amount;
      next.currency = q.currency;
      next.override_reason = '';
      const def = kindDef(next.kind);
      const ctr = bl ? containerNumbers(bl).length : 0;
      next.qty = String(def.basis === 'per_container' ? Math.max(1, ctr || bk?.qty || 1) : 1);
      const rec = acidFor(bl?.id);
      if (!next.acid_link && def.customs && rec && isEgyptPort(bl?.pod)) next.acid_link = 'new';
      next.cancel_booking = next.kind === 'booking_cancel' && !!bk && bk.status !== 'cancelled';
    }
    return next;
  };

  const blankForm = (): FormState => ({
    kind: 'bl_amend',
    voyage: '',
    booking_id: '',
    bl_id: '',
    customer: '',
    field: AMEND_FIELDS[1],
    old_value: '',
    new_value: '',
    requested_by: '',
    requested_on: today(),
    reason: '',
    timing: '',
    qty: '1',
    unit: '0.00',
    currency: tariff.cur || 'USD',
    override_reason: '',
    taxable: tariff.taxable === 'yes',
    tax_rate: tariff.tax_rate || vatRateOn(db, today()),
    waived: false,
    waive_reason: '',
    notes: '',
    acid_link: '',
    cancel_booking: false,
  });

  const openNew = (seed?: Partial<FormState>) => {
    setEditingId(null);
    setSection('register');
    setForm(withDefaults({ ...blankForm(), ...seed }, { requote: true, oldValue: true }));
  };

  // Deep link from "Amend fee" / "Cancel + fee" buttons on Bookings, B/L and Manifest.
  React.useEffect(() => {
    if (!prefill || !canWrite) return;
    if (prefill.type === 'booking') openNew({ kind: 'booking_amend', booking_id: prefill.id, field: 'Vessel / voyage' });
    else if (prefill.type === 'cancel') openNew({ kind: 'booking_cancel', booking_id: prefill.id, field: 'Other', reason: 'Booking cancelled by customer' });
    else if (prefill.type === 'bl') {
      const bl = blOf(prefill.id);
      const filed = bl && feeTiming(db, { bl, booking: bookingOf(bl.booking_id || undefined) }, today());
      openNew({ kind: filed === 'after_manifest' || filed === 'after_sailing' ? 'bl_correct_post' : 'bl_amend', bl_id: prefill.id });
    } else if (prefill.type === 'manifest') openNew({ kind: 'manifest_post_load', voyage: prefill.id });
    onClearPrefill?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const openEdit = (f: FeeLogItem) => {
    const bl = blOf(f.bl_id);
    setEditingId(f.id);
    setDeleteArmId(null);
    setSection('register');
    setForm({
      kind: normalizeKind(f.type),
      voyage: f.voyage_key || (bl ? voyageKeyOf(bl) : ''),
      booking_id: f.booking_id || bl?.booking_id || db.bookings.find((b) => b.no === f.target)?.id || '',
      bl_id: f.bl_id || '',
      customer: f.customer || '',
      field: f.field || 'Other',
      old_value: f.old_value || '',
      new_value: f.new_value || '',
      requested_by: f.requested_by || '',
      requested_on: (f.requested_on || f.created_at || '').slice(0, 10) || today(),
      reason: f.reason || '',
      timing: f.timing || '',
      qty: String(f.qty || 1),
      unit: f.fee,
      currency: f.currency,
      override_reason: f.override_reason || '',
      taxable: !!f.taxable,
      tax_rate: f.tax_rate || tariff.tax_rate || vatRateOn(db, (f.requested_on || f.created_at || today()).slice(0, 10)),
      waived: !!f.waived,
      waive_reason: f.waive_reason || '',
      notes: f.notes || '',
      acid_link: f.acid_amend_id || '',
      cancel_booking: false,
    });
  };

  const closeForm = () => {
    setForm(null);
    setEditingId(null);
  };

  const editing = editingId ? (db.feelog || []).find((f) => f.id === editingId) : undefined;
  const lockedInvoice = editing ? feeInvoice(db, editing) : undefined;
  const locked = !!lockedInvoice;

  // Derived values for the open form
  const fBl = form ? blOf(form.bl_id) : undefined;
  const fBk = form ? bookingOf(form.booking_id) || bookingOf(fBl?.booking_id || undefined) : undefined;
  const fDef = form ? kindDef(form.kind) : FEE_KINDS[0];
  const autoTiming = form ? feeTiming(db, { booking: fBk, bl: fBl, voyageKey: form.voyage }, form.requested_on) : 'before_cutoff';
  const quote = form ? tariffFor(db, form.kind, { pol: fBl?.pol || fBk?.pol, pod: fBl?.pod || fBk?.pod }, form.requested_on) : null;
  const totals = form ? feeTotals(form.unit, parseInt(form.qty) || 1, form.taxable, form.tax_rate) : null;
  const overridden = !!(form && quote && (toMinor(form.unit) !== toMinor(quote.amount) || form.currency !== quote.currency));
  const discounted = !!(form && quote && form.currency === quote.currency && toMinor(form.unit) < toMinor(quote.amount));
  const overLimit = !!(form && totals && tariff.approval_limit && toMinor(totals.total) > toMinor(tariff.approval_limit));
  const needsApproval = !!form && (discounted || form.waived || overLimit);
  const fAcid = acidFor(fBl?.id);
  const openAcidAmends = (fAcid?.amendments || []).filter((a) => !a.fee_id || a.fee_id === editingId);
  const blsWithIssued = fBk ? db.bls.filter((b) => b.booking_id === fBk.id && (b.status === 'issued' || b.status === 'released')) : [];
  const unpaidFreight = fBk ? db.invoices.filter((i) => i.booking_id === fBk.id && i.status === 'unpaid' && !i.fee_type) : [];

  const bookingChoices = bookings.filter((b) => !form?.voyage || voyageKeyOf(b) === form.voyage);
  const blChoices = bls.filter(
    (b) => (!form?.voyage || voyageKeyOf(b) === form.voyage) && (!form?.booking_id || b.booking_id === form.booking_id)
  );

  const set = (patch: Partial<FormState>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const setDoc = (patch: Partial<FormState>) =>
    setForm((f) => (f ? withDefaults({ ...f, ...patch, customer: patch.customer ?? '' }, { requote: !locked, oldValue: true }) : f));

  // ---------- save ----------
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !totals || !quote) return;
    const def = kindDef(form.kind);
    if (def.scope === 'bl' && !form.bl_id) return alert('Pick the B/L this fee is for.');
    if (def.scope === 'booking' && !form.booking_id && !form.bl_id) return alert('Pick the booking this fee is for.');
    if (!form.reason.trim()) return alert('Enter the reason for the amendment / cancellation.');
    if (overridden && !form.override_reason.trim()) return alert('The amount differs from the tariff. Enter an override reason.');
    if (form.waived && !form.waive_reason.trim()) return alert('Enter the reason for waiving this fee.');
    if (toMinor(form.unit) <= 0 && !form.waived) return alert('Enter an amount greater than zero, or mark the fee as waived.');
    if (form.kind === 'booking_cancel' && form.reason.trim().length < 5) return alert('Give the reason for the cancellation in a few words.');

    const d: ShipERPDatabase = { ...db, feelog: [...(db.feelog || [])], acids: [...(db.acids || [])], bookings: [...db.bookings] };
    const bl = fBl;
    const bk = fBk;
    const branchId = bk?.branch_id || bl?.branch_id || (selectedBranch !== 'all' ? selectedBranch : db.branches[0]?.id);
    const target = bl?.no || bk?.no || form.voyage;
    const prev = editing;
    const financialChanged =
      !prev ||
      prev.fee !== fromMinor(toMinor(form.unit)) ||
      (prev.qty || 1) !== (parseInt(form.qty) || 1) ||
      prev.currency !== form.currency ||
      !!prev.waived !== form.waived ||
      !!prev.taxable !== form.taxable ||
      String(prev.tax_rate || '') !== form.tax_rate;

    const rec: FeeLogItem = {
      ...(prev || ({} as FeeLogItem)),
      id: prev?.id || uid(),
      no: prev?.no || seq(d, 'FEE', getBranchCode(d, branchId)),
      type: form.kind,
      target,
      booking_id: bk?.id,
      bl_id: bl?.id,
      voyage_key: form.voyage || (bl ? voyageKeyOf(bl) : bk ? voyageKeyOf(bk) : undefined),
      ref_id: bl?.ref_id || bk?.ref_id,
      customer: form.customer.trim(),
      field: form.field,
      old_value: form.old_value.trim(),
      new_value: form.new_value.trim(),
      requested_by: form.requested_by.trim(),
      requested_on: form.requested_on,
      reason: form.reason.trim(),
      timing: form.timing || autoTiming,
      qty: parseInt(form.qty) || 1,
      tariff_amount: quote.amount,
      tariff_source: quote.source,
      override_reason: overridden ? form.override_reason.trim() : '',
      fee: fromMinor(toMinor(form.unit)),
      currency: form.currency,
      taxable: form.taxable,
      tax_rate: form.tax_rate,
      ...totals,
      waived: form.waived,
      waive_reason: form.waived ? form.waive_reason.trim() : '',
      notes: form.notes.trim(),
      branch_id: prev?.branch_id || branchId,
      by: prev?.by || user.email,
      created_at: prev?.created_at || nowIso(),
      created_by: prev?.created_by || user.email,
    };
    if (prev) {
      rec.updated_at = nowIso();
      rec.updated_by = user.email;
    }
    if (!prev || (financialChanged && !locked)) {
      rec.approval = needsApproval ? 'pending' : 'approved';
      rec.approved_by = needsApproval ? undefined : 'auto (within tariff)';
      rec.approved_at = needsApproval ? undefined : nowIso();
    }

    // Nafeza ACID amendment link (one log, no double entry)
    const acidIdx = bl ? d.acids!.findIndex((a) => a.bl_id === bl.id) : -1;
    const prevLink = prev?.acid_amend_id;
    if (acidIdx !== -1) {
      const r = { ...d.acids![acidIdx], amendments: [...(d.acids![acidIdx].amendments || [])] };
      // detach a previous link that is no longer chosen
      r.amendments = r.amendments.map((a) => (a.fee_id === rec.id && a.id !== form.acid_link ? { ...a, fee_id: undefined } : a));
      if (form.acid_link === 'new') {
        const am = {
          id: uid(),
          at: nowIso(),
          user: user.email,
          field: form.field,
          from: form.old_value.trim(),
          to: form.new_value.trim() || '(see fee ' + rec.no + ')',
          reason: form.reason.trim(),
          status: 'requested' as const,
          fee_id: rec.id,
        };
        r.amendments.push(am);
        rec.acid_amend_id = am.id;
        logAudit(d, 'nafeza.amendment_requested', `${bl!.no} ${form.field} (fee ${rec.no})`, user.email);
      } else if (form.acid_link) {
        r.amendments = r.amendments.map((a) => (a.id === form.acid_link ? { ...a, fee_id: rec.id } : a));
        rec.acid_amend_id = form.acid_link;
      } else {
        rec.acid_amend_id = undefined;
      }
      d.acids![acidIdx] = r;
    } else if (!form.acid_link) {
      rec.acid_amend_id = undefined;
    }

    const changes: string[] = [];
    if (prev) {
      (['type', 'target', 'customer', 'field', 'old_value', 'new_value', 'reason', 'timing', 'qty', 'fee', 'currency', 'taxable', 'tax_rate', 'waived', 'notes'] as const).forEach(
        (k) => {
          const a = String((prev as any)[k] ?? '');
          const b = String((rec as any)[k] ?? '');
          if (a !== b) changes.push(`${k}: ${a || '-'} → ${b || '-'}`);
        }
      );
      if (prevLink !== rec.acid_amend_id) changes.push('Nafeza link changed');
    }
    rec.hist = [
      ...(prev?.hist || []),
      {
        at: nowIso(),
        user: user.email,
        action: prev ? 'edited' : 'created',
        detail: prev ? changes.join('; ') || 'no changes' : `${def.label} ${form.currency} ${totals.total}${rec.approval === 'pending' ? ' (needs approval)' : ''}`,
      },
    ];

    if (prev) d.feelog = d.feelog!.map((f) => (f.id === rec.id ? rec : f));
    else d.feelog = [rec, ...d.feelog!];
    logAudit(
      d,
      prev ? 'fees.edited' : 'fees.created',
      `${rec.no} ${def.label} ${target} ${form.currency} ${totals.total}${changes.length ? ' | ' + changes.join('; ') : ''}`,
      user.email
    );

    // Booking cancellation: cancel the booking, keep invoices (credit them in Invoices).
    if (!prev && form.kind === 'booking_cancel' && form.cancel_booking && bk && bk.status !== 'cancelled' && !blsWithIssued.length) {
      d.bookings = d.bookings.map((b) => (b.id === bk.id ? { ...b, status: 'cancelled' as const, cancelled_on: nowIso() } : b));
      cancelBookingBls(d, bk.id);
      logAudit(d, 'booking.cancelled', `${bk.no} cancelled (fee ${rec.no}): ${form.reason.trim()}`, user.email);
    }

    onSaveDb(d);
    notify(
      `${prev ? 'Updated' : 'Recorded'} fee ${rec.no}${rec.approval === 'pending' ? ' (waiting for approval)' : ''}${
        !prev && form.kind === 'booking_cancel' && form.cancel_booking && unpaidFreight.length
          ? `. ${unpaidFreight.length} unpaid freight invoice(s) still open: credit them in Invoices`
          : ''
      }`
    );
    closeForm();
  };

  // ---------- row actions ----------
  const patchFee = (id: string, fn: (f: FeeLogItem, d: ShipERPDatabase) => FeeLogItem | void, audit: [string, string]) => {
    const d: ShipERPDatabase = { ...db, feelog: [...(db.feelog || [])] };
    const i = d.feelog!.findIndex((f) => f.id === id);
    if (i === -1) return;
    const cur = { ...d.feelog![i] };
    const out = fn(cur, d) || cur;
    d.feelog![i] = out;
    logAudit(d, audit[0], audit[1], user.email);
    onSaveDb(d);
  };

  const approve = (f: FeeLogItem, ok: boolean) => {
    if (f.created_by === user.email && user.role !== 'admin') return alert('You cannot approve a fee you recorded yourself.');
    patchFee(
      f.id,
      (x) => {
        x.approval = ok ? 'approved' : 'rejected';
        x.approved_by = user.email;
        x.approved_at = nowIso();
        x.hist = [...(x.hist || []), { at: nowIso(), user: user.email, action: ok ? 'approved' : 'rejected' }];
      },
      [ok ? 'fees.approved' : 'fees.rejected', `${f.no || f.target}`]
    );
  };

  const raiseInvoice = (f: FeeLogItem) => {
    if (feeState(db, f) !== 'approved') return;
    if (!f.customer) return alert('Set the bill-to customer on this fee first (Edit).');
    if (toMinor(f.fee) <= 0) return alert('This fee has no amount. Edit it and enter the amount, or waive it.');
    const def = kindDef(f.type);
    const d: ShipERPDatabase = { ...db, invoices: [...db.invoices], feelog: [...(db.feelog || [])], bookings: [...db.bookings] };
    // A cancellation is charged once per booking, and only once the booking is cancelled.
    if (f.type === 'booking_cancel' && f.booking_id) {
      const dup = (db.feelog || []).find((x) => x.id !== f.id && x.type === 'booking_cancel' && x.booking_id === f.booking_id && !x.waived && x.invoice);
      if (dup) return alert(`Duplicate: this cancellation is already charged on ${dup.no || dup.target}, invoice ${dup.invoice}.`);
      const bk = db.bookings.find((b) => b.id === f.booking_id);
      if (bk && bk.status !== 'cancelled') {
        if (user.role !== 'admin' && user.role !== 'ops')
          return alert(`Booking ${bk.no} is not cancelled. Someone who can cancel bookings must cancel it before this fee is charged.`);
        const reason = window.prompt(`Booking ${bk.no} is still active. The customer is charged only for a cancelled booking, so it is cancelled now, then the fee is charged.\n\nReason:`, f.reason || '');
        if (reason === null) return;
        if (reason.trim().length < 5) return alert('Give the reason for the cancellation in a few words.');
        d.bookings = d.bookings.map((b) => (b.id === bk.id ? { ...b, status: 'cancelled' as const, cancelled_on: nowIso() } : b));
        cancelBookingBls(d, bk.id);
        logAudit(d, 'booking.cancelled', `${bk.no} cancelled (fee ${f.no}): ${reason.trim()}`, user.email);
      }
    }
    const t = feeTotals(f.fee, f.qty || 1, !!f.taxable, f.tax_rate || 0);
    const service = ((db.m?.service_items as any[]) || []).find((s) => String(s.name).toLowerCase() === def.charge.toLowerCase());
    const desc = [def.label, f.target, f.field && f.field !== 'Other' ? `(${f.field})` : '', f.no ? `ref ${f.no}` : ''].filter(Boolean).join(' ');
    const inv: Invoice = {
      id: uid(),
      no: seq(d, 'INV', getBranchCode(d, f.branch_id)),
      booking_id: f.booking_id || null,
      branch_id: f.branch_id,
      customer: f.customer,
      ref_id: f.ref_id,
      currency: f.currency,
      rate: String(getRateOfForDate(f.currency, today(), db.rates || [], db.rate_history || []) || 1),
      fee_type: def.invoiceType,
      taxable: !!f.taxable,
      tax_rate: f.tax_rate || '0',
      lines: [{ item: service?.id, desc, qty: f.qty || 1, unit: f.fee, tx: !!f.taxable }],
      subtotal: t.subtotal,
      tax: t.tax,
      amount: t.total,
      status: 'unpaid',
      created_at: nowIso(),
      created_by: user.email,
    };
    d.invoices.unshift(inv);
    d.feelog = d.feelog!.map((x) =>
      x.id === f.id
        ? { ...x, invoice: inv.no, invoice_id: inv.id, hist: [...(x.hist || []), { at: nowIso(), user: user.email, action: 'invoiced', detail: inv.no }] }
        : x
    );
    logAudit(d, 'invoice.created', `${inv.no} from fee ${f.no || f.target}`, user.email);
    logAudit(d, 'fees.invoiced', `${f.no || f.target} → ${inv.no}`, user.email);
    onSaveDb(d);
    notify(`Invoice ${inv.no} raised for ${f.currency} ${t.total}`);
  };

  const remove = (f: FeeLogItem) => {
    const inv = feeInvoice(db, f);
    if (inv) return alert(`Fee is billed on invoice ${inv.no}. Cancel or credit that invoice in Invoices before deleting the fee.`);
    const d: ShipERPDatabase = { ...db, feelog: (db.feelog || []).filter((x) => x.id !== f.id) };
    if (f.acid_amend_id) {
      d.acids = (db.acids || []).map((r) =>
        (r.amendments || []).some((a) => a.fee_id === f.id)
          ? { ...r, amendments: (r.amendments || []).map((a) => (a.fee_id === f.id ? { ...a, fee_id: undefined } : a)) }
          : r
      );
    }
    logAudit(d, 'fees.deleted', `${f.no || f.target} ${kindDef(f.type).label} ${f.currency} ${feeTotal(f)}: ${f.reason || ''}`, user.email);
    onSaveDb(d);
    setDeleteArmId(null);
    if (editingId === f.id) closeForm();
    notify(`Fee ${f.no || f.target} deleted`);
  };

  // ---------- lists & KPIs ----------
  const rows = fees
    .map((f) => ({ f, st: feeState(db, f), def: kindDef(f.type), inv: feeInvoice(db, f) }))
    .filter(({ f, st, def }) => {
      if (kindFilter !== 'all' && def.key !== kindFilter) return false;
      if (stateFilter !== 'all' && st !== stateFilter) return false;
      if (timingFilter !== 'all' && f.timing !== timingFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = [f.no, f.target, f.customer, f.reason, f.field, f.old_value, f.new_value, f.invoice, f.voyage_key, def.label].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.f.created_at || '').localeCompare(a.f.created_at || ''));

  const allStates = fees.map((f) => ({ f, st: feeState(db, f) }));
  const sumBy = (list: FeeLogItem[]) => {
    const m: Record<string, number> = {};
    list.forEach((f) => (m[f.currency] = (m[f.currency] || 0) + toMinor(feeTotal(f))));
    return Object.entries(m)
      .map(([c, v]) => `${c} ${fromMinor(v)}`)
      .join(' · ');
  };
  const pending = allStates.filter((x) => x.st === 'pending').map((x) => x.f);
  const toBill = allStates.filter((x) => x.st === 'approved').map((x) => x.f);
  const invoiced = allStates.filter((x) => x.st === 'invoiced').map((x) => x.f);
  const paid = allStates.filter((x) => x.st === 'paid').map((x) => x.f);
  const waived = allStates.filter((x) => x.st === 'waived').map((x) => x.f);
  const afterSailing = fees.filter((f) => f.timing === 'after_sailing' || f.timing === 'after_manifest');

  const goRegister = (st: string) => {
    setStateFilter(st);
    setSection('register');
  };

  // ---------- tariff settings ----------
  const [tDraft, setTDraft] = useState<Partial<FeeTariff> | null>(null);
  const td2 = tDraft || tariff;
  const saveTariff = () => {
    if (!tDraft) return;
    const d = { ...db, fees: { ...tariff, ...tDraft } };
    logAudit(d, 'fees.tariff_updated', `Fee defaults (${tDraft.cur || tariff.cur || 'USD'})`, user.email);
    onSaveDb(d);
    setTDraft(null);
    notify('Fee defaults saved');
  };
  const missingServices = FEE_KINDS.filter(
    (k) => !((db.m?.service_items as any[]) || []).some((s) => String(s.name).toLowerCase() === k.charge.toLowerCase())
  );
  const addServices = () => {
    const d = { ...db, m: { ...db.m } };
    d.m.service_items = [
      ...((db.m?.service_items as any[]) || []),
      ...missingServices.map((k) => ({
        id: uid(),
        name: k.charge,
        category: 'Documentation',
        unit_basis: k.basis === 'per_container' ? 'per container' : 'per B/L',
        price: tariffFor(db, k.key, {}, '').amount,
        currency: tariff.cur || 'USD',
        taxable: tariff.taxable === 'yes' ? 'yes' : 'no',
        created_at: nowIso(),
        created_by: user.email,
      })),
    ];
    logAudit(d, 'masters.service_items_added', `${missingServices.length} fee charge(s) for Amend & cancel fees`, user.email);
    onSaveDb(d);
    notify(`${missingServices.length} fee charge(s) added to Service items`);
  };

  const SECTIONS: { key: Section; label: string; icon: React.ReactNode }[] = [
    { key: 'overview', label: 'Overview', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { key: 'register', label: 'Fee register', icon: <ListChecks className="w-3.5 h-3.5" /> },
    { key: 'tariff', label: 'Fee tariff', icon: <Settings2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Amendment &amp; cancellation fees</h3>
          <p className="text-xs text-[var(--mut)] m-0 mt-1 max-w-2xl">
            Charge B/L and manifest amendments, corrections, switch B/Ls, telex releases, COD, late SI / VGM and booking cancellations from the tariff, get
            approval for discounts and waivers, and bill them on an invoice.
          </p>
        </div>
        {canWrite && (
          <button type="button" className={primaryBtn} onClick={() => openNew()}>
            <Plus className="w-3.5 h-3.5" /> New fee
          </button>
        )}
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSection(s.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold ${
              section === s.key ? 'bg-[var(--ac)] text-[var(--onac)] border-[var(--ac)]' : 'border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30'
            }`}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </div>

      {/* ============ OVERVIEW ============ */}
      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Kpi label="All fees" value={fees.length} sub={sumBy(fees)} onClick={() => goRegister('all')} />
            <Kpi label="Pending approval" value={pending.length} sub={sumBy(pending)} tone={pending.length ? 'warn' : 'ok'} onClick={() => goRegister('pending')} />
            <Kpi label="To invoice" value={toBill.length} sub={sumBy(toBill)} tone={toBill.length ? 'bad' : 'ok'} onClick={() => goRegister('approved')} />
            <Kpi label="Invoiced, unpaid" value={invoiced.length} sub={sumBy(invoiced)} onClick={() => goRegister('invoiced')} />
            <Kpi label="Paid" value={paid.length} sub={sumBy(paid)} tone="ok" onClick={() => goRegister('paid')} />
            <Kpi label="Waived" value={waived.length} sub={sumBy(waived)} onClick={() => goRegister('waived')} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className={cardCls}>
              <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-3">By fee type</h4>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-[10px] uppercase text-[var(--mut)]">
                    <th className={th}>Fee type</th>
                    <th className={`${th} text-right`}>Count</th>
                    <th className={`${th} text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {FEE_KINDS.map((k) => {
                    const list = fees.filter((f) => normalizeKind(f.type) === k.key);
                    if (!list.length) return null;
                    return (
                      <tr key={k.key} className="hover:bg-[var(--ln)]/10 cursor-pointer" onClick={() => { setKindFilter(k.key); goRegister('all'); }}>
                        <td className={td}>{k.label}</td>
                        <td className={`${td} text-right font-mono`}>{list.length}</td>
                        <td className={`${td} text-right font-mono`}>{sumBy(list)}</td>
                      </tr>
                    );
                  })}
                  {!fees.length && (
                    <tr>
                      <td colSpan={3} className="p-6 text-center text-[var(--mut)] italic">
                        No fees recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className={cardCls}>
              <h4 className="text-sm font-bold text-[var(--ink)] m-0 mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" /> Needs attention
              </h4>
              <ul className="space-y-1.5 text-xs text-[var(--ink)] m-0 p-0 list-none">
                {pending.map((f) => (
                  <li key={f.id} className="text-amber-500">
                    ● {f.no} {kindDef(f.type).label} on {f.target}: {f.waived ? 'waiver' : 'discount / over limit'} waiting for approval
                  </li>
                ))}
                {toBill.map((f) => (
                  <li key={f.id} className="text-red-500">
                    ● {f.no} {kindDef(f.type).label} on {f.target} ({f.currency} {feeTotal(f)}) approved but not invoiced
                  </li>
                ))}
                {afterSailing
                  .filter((f) => kindDef(f.type).customs && !f.acid_amend_id && isEgyptPort(blOf(f.bl_id)?.pod))
                  .map((f) => (
                    <li key={f.id} className="text-amber-500">
                      ● {f.no} changes customs data on {f.target} after the manifest; no Nafeza amendment linked
                    </li>
                  ))}
                {!pending.length && !toBill.length && <li className="text-emerald-500">● Nothing waiting: all fees are approved and billed.</li>}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ============ REGISTER ============ */}
      {section === 'register' && (
        <div className="space-y-5">
          {form && (
            <form onSubmit={save} className={`${cardCls} space-y-5`}>
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-bold text-[var(--ink)] m-0">
                  {editing ? `Edit fee ${editing.no || editing.target}` : 'New amendment / cancellation fee'}
                </h4>
                <button type="button" className={btnCls} onClick={closeForm}>
                  <X className="w-3.5 h-3.5" /> Close
                </button>
              </div>

              {locked && (
                <div className="flex items-start gap-2 p-3 rounded-xl border border-violet-500/30 bg-violet-500/10 text-[11px] text-[var(--ink)]">
                  <Info className="w-4 h-4 text-violet-500 shrink-0" />
                  <span>
                    Billed on invoice <strong className="font-mono">{lockedInvoice!.no}</strong> ({lockedInvoice!.status}). Fee type, documents and amounts are
                    locked; credit the invoice first to change them. Notes and amendment details can still be edited.
                  </span>
                </div>
              )}

              {/* 1. Fee and documents */}
              <section className="space-y-3 pt-4 border-t border-[var(--ln)]">
                <h5 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ac)] m-0 mb-2">1 · Fee and documents</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className={labelCls}>Fee type *</label>
                    <select
                      value={form.kind}
                      disabled={locked}
                      onChange={(e) => setForm((f) => (f ? withDefaults({ ...f, kind: e.target.value as FeeKind, acid_link: '' }, { requote: true, oldValue: false }) : f))}
                      className={inputCls}
                    >
                      {FEE_KINDS.map((k) => (
                        <option key={k.key} value={k.key}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-[var(--mut)] mt-1 m-0">{fDef.hint}</p>
                  </div>
                  <div>
                    <label className={labelCls}>Vessel / voyage</label>
                    <select value={form.voyage} disabled={locked} onChange={(e) => setDoc({ voyage: e.target.value, booking_id: '', bl_id: '' })} className={inputCls}>
                      <option value="">All voyages</option>
                      {voyages.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Reference</label>
                    <input value={refNo(fBl?.ref_id || fBk?.ref_id) || '-'} readOnly className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label className={labelCls}>Booking {fDef.scope === 'booking' ? '*' : ''}</label>
                    <select value={form.booking_id} disabled={locked} onChange={(e) => setDoc({ booking_id: e.target.value, bl_id: '' })} className={inputCls}>
                      <option value="">Select booking</option>
                      {bookingChoices.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.no} · {b.customer}
                          {b.status === 'cancelled' ? ' (cancelled)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>B/L {fDef.scope === 'bl' ? '*' : ''}</label>
                    <select value={form.bl_id} disabled={locked} onChange={(e) => setDoc({ bl_id: e.target.value })} className={inputCls}>
                      <option value="">{fDef.scope === 'bl' ? 'Select B/L' : 'None'}</option>
                      {blChoices.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.no} · {b.status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className={labelCls}>Bill-to customer *</label>
                    <input value={form.customer} list="fee-customers" disabled={locked} onChange={(e) => set({ customer: e.target.value })} className={inputCls} required />
                    <datalist id="fee-customers">
                      {customers.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                </div>
                {(fBk || fBl) && (
                  <div className="text-[10px] text-[var(--mut)] flex flex-wrap gap-x-4 gap-y-1">
                    {(fBl || fBk) && <span>Lane: {(fBl || fBk)!.pol} → {(fBl || fBk)!.pod}</span>}
                    {fBk?.si_cutoff && <span>SI cut-off: {fmtDate(fBk.si_cutoff)}</span>}
                    {fBk?.vgm_cutoff && <span>VGM cut-off: {fmtDate(fBk.vgm_cutoff)}</span>}
                    {fBk?.etd_pol && <span>ETD: {fmtDate(fBk.etd_pol)}</span>}
                    {fBl?.on_board_date && <span>On board: {fmtDate(fBl.on_board_date)}</span>}
                    {fBl && <span>B/L status: {fBl.status}</span>}
                  </div>
                )}
              </section>

              {/* 2. What was amended */}
              <section className="space-y-3 pt-4 border-t border-[var(--ln)]">
                <h5 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ac)] m-0 mb-2">2 · Request and amendment</h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className={labelCls}>Field amended</label>
                    <select
                      value={form.field}
                      onChange={(e) => set({ field: e.target.value, old_value: currentValue(e.target.value, fBl, fBk) })}
                      className={inputCls}
                    >
                      {[...AMEND_FIELDS, ...(AMEND_FIELDS.includes(form.field) ? [] : [form.field])].map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Old value</label>
                    <input value={form.old_value} onChange={(e) => set({ old_value: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>New value</label>
                    <input value={form.new_value} onChange={(e) => set({ new_value: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Timing (auto: {TIMING_LABEL[autoTiming]})</label>
                    <select value={form.timing} onChange={(e) => set({ timing: e.target.value as FeeTiming | '' })} className={inputCls}>
                      <option value="">Auto · {TIMING_LABEL[autoTiming]}</option>
                      {(Object.keys(TIMING_LABEL) as FeeTiming[]).map((t) => (
                        <option key={t} value={t}>
                          {TIMING_LABEL[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Requested by</label>
                    <input value={form.requested_by} onChange={(e) => set({ requested_by: e.target.value })} placeholder="Name / email of the requester" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Requested on</label>
                    <DateInput
                      value={form.requested_on}
                      onChange={(e) => set({ requested_on: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className={labelCls}>Reason *</label>
                    <input value={form.reason} onChange={(e) => set({ reason: e.target.value })} className={inputCls} required />
                  </div>
                </div>
                {form.kind === 'bl_correct_pre' && (autoTiming === 'after_manifest' || autoTiming === 'after_sailing') && (
                  <div className="text-[11px] text-amber-500 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> The manifest is already filed for this voyage. Use "Correction after manifest".
                  </div>
                )}
                {form.kind === 'late_si' && fBk?.si_cutoff && form.requested_on <= fBk.si_cutoff.slice(0, 10) && (
                  <div className="text-[11px] text-amber-500 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> The request date is not after the SI cut-off ({fmtDate(fBk.si_cutoff)}).
                  </div>
                )}
                {form.kind === 'switch_bl' && fBl && fBl.status !== 'issued' && fBl.status !== 'released' && (
                  <div className="text-[11px] text-amber-500 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> A switch B/L needs the first original set issued and surrendered in full.
                  </div>
                )}
                {fBl && isEgyptPort(fBl.pod) && (
                  <div className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--ln)]/10 space-y-2">
                    <div className="text-[11px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--ac)]" /> Nafeza ACID amendments log
                    </div>
                    {fAcid ? (
                      <select value={form.acid_link} onChange={(e) => set({ acid_link: e.target.value })} className={inputCls}>
                        <option value="">Not a customs amendment</option>
                        <option value="new">File a new manifest / ACI amendment with these details</option>
                        {openAcidAmends.map((a) => (
                          <option key={a.id} value={a.id}>
                            Link existing: {fmtDate(a.at)} {a.field} {a.from || '-'} → {a.to} ({a.status})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-[11px] text-[var(--mut)] m-0">
                        No ACID record for {fBl.no} yet. Register it in Nafeza ACID to log customs amendments against this fee.
                      </p>
                    )}
                    {fDef.customs && !form.acid_link && fAcid && (
                      <p className="text-[11px] text-amber-500 m-0">This fee type changes manifest data; Egyptian customs need an amendment filed on Nafeza.</p>
                    )}
                  </div>
                )}
              </section>

              {/* 3. Charge */}
              <section className="space-y-3 pt-4 border-t border-[var(--ln)]">
                <h5 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ac)] m-0 mb-2">3 · Charge</h5>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={labelCls}>Tariff</label>
                    <div className="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--ln)] text-xs font-mono text-[var(--ink)]" title={quote?.source}>
                      {quote?.currency} {quote?.amount}
                      <span className="block text-[9px] font-sans text-[var(--mut)] truncate">{quote?.source}</span>
                    </div>
                  </div>
                  <div>
                    <label className={labelCls}>Qty ({fDef.basis.replace('per_', 'per ').replace('bl', 'B/L')})</label>
                    <input type="number" min={1} step={1} value={form.qty} disabled={locked} onChange={(e) => set({ qty: e.target.value })} className={`${inputCls} font-mono`} />
                  </div>
                  <div>
                    <label className={labelCls}>Unit amount</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.unit}
                      disabled={locked}
                      onChange={(e) => set({ unit: e.target.value })}
                      className={`${inputCls} font-mono ${overridden ? 'border-amber-500' : ''}`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Currency</label>
                    <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={form.currency} disabled={locked} onChange={(qv) => set({ currency: qv })} className={inputCls}>
                      {[...curOpts.map((o) => o.value), ...(curOpts.some((o) => o.value === form.currency) ? [] : [form.currency])].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </QuickSelect>
                  </div>
                  <div>
                    <label className={labelCls}>VAT</label>
                    <select value={form.taxable ? 'yes' : 'no'} disabled={locked} onChange={(e) => set({ taxable: e.target.value === 'yes' })} className={inputCls}>
                      <option value="no">Not taxable</option>
                      <option value="yes">Taxable</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>VAT rate %</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={form.tax_rate}
                      disabled={locked || !form.taxable}
                      onChange={(e) => set({ tax_rate: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                {overridden && !locked && (
                  <div>
                    <label className={labelCls}>Override reason * (amount differs from tariff)</label>
                    <input value={form.override_reason} onChange={(e) => set({ override_reason: e.target.value })} className={`${inputCls} border-amber-500`} />
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--ln)]/15">
                  <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
                    <input type="checkbox" checked={form.waived} disabled={locked} onChange={(e) => set({ waived: e.target.checked })} />
                    Waive this fee (commercial decision, needs approval)
                  </label>
                  <div className="text-xs font-mono text-[var(--ink)] flex gap-4">
                    <span>Subtotal {totals?.subtotal}</span>
                    <span>VAT {totals?.tax}</span>
                    <strong>
                      Total {form.currency} {totals?.total}
                    </strong>
                  </div>
                </div>
                {form.waived && (
                  <div>
                    <label className={labelCls}>Waiver reason *</label>
                    <input value={form.waive_reason} disabled={locked} onChange={(e) => set({ waive_reason: e.target.value })} className={inputCls} />
                  </div>
                )}
              </section>

              {/* 4. Cancellation */}
              {form.kind === 'booking_cancel' && !editing && fBk && (
                <section className="space-y-2 pt-4 border-t border-[var(--ln)]">
                  <h5 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ac)] m-0 mb-2">4 · Booking cancellation</h5>
                  {fBk.status === 'cancelled' ? (
                    <p className="text-[11px] text-[var(--mut)] m-0">Booking {fBk.no} is already cancelled; this records the fee only.</p>
                  ) : blsWithIssued.length ? (
                    <p className="text-[11px] text-red-500 m-0 flex items-center gap-1">
                      <Ban className="w-3.5 h-3.5" /> {blsWithIssued.map((b) => b.no).join(', ')} already issued. Collect and void the B/L(s) before cancelling the
                      booking; this records the fee only.
                    </p>
                  ) : (
                    <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
                      <input type="checkbox" checked={form.cancel_booking} onChange={(e) => set({ cancel_booking: e.target.checked })} />
                      Also cancel booking {fBk.no}
                    </label>
                  )}
                  {unpaidFreight.length > 0 && form.cancel_booking && (
                    <p className="text-[11px] text-amber-500 m-0">
                      Unpaid freight invoice(s) {unpaidFreight.map((i) => i.no).join(', ')} stay open: credit or cancel them in Invoices. They are no longer deleted
                      automatically.
                    </p>
                  )}
                </section>
              )}

              {/* Notes + approval */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
                <div className="lg:col-span-2">
                  <label className={labelCls}>Internal notes</label>
                  <input value={form.notes} onChange={(e) => set({ notes: e.target.value })} className={inputCls} />
                </div>
                <div className="text-[11px]">
                  {needsApproval ? (
                    <span className="text-amber-500 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {form.waived ? 'Waiver' : discounted ? 'Discount on tariff' : 'Above approval limit'}: finance / admin must approve.
                    </span>
                  ) : (
                    <span className="text-emerald-500 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Within tariff: approved automatically.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1 border-t border-[var(--ln)]">
                <button type="button" className={`${btnCls} mt-3`} onClick={closeForm}>
                  Cancel
                </button>
                <button type="submit" className={`${primaryBtn} mt-3`}>
                  <Check className="w-3.5 h-3.5" /> {editing ? 'Save changes' : 'Record fee'}
                </button>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className={`${cardCls} !p-3 flex flex-wrap items-center gap-2`}>
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--mut)]" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search fee no., B/L, booking, customer, invoice…" className={`${inputCls} pl-8`} />
            </div>
            <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} className={inputBase}>
              <option value="all">All fee types</option>
              {FEE_KINDS.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>
            <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className={inputBase}>
              <option value="all">All statuses</option>
              {(Object.keys(STATE_CHIP) as FeeState[]).map((s) => (
                <option key={s} value={s}>
                  {STATE_CHIP[s].label}
                </option>
              ))}
            </select>
            <select value={timingFilter} onChange={(e) => setTimingFilter(e.target.value)} className={inputBase}>
              <option value="all">Any timing</option>
              {(Object.keys(TIMING_LABEL) as FeeTiming[]).map((t) => (
                <option key={t} value={t}>
                  {TIMING_LABEL[t]}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[var(--mut)] ml-auto">
              {rows.length} of {fees.length} · {sumBy(rows.map((r) => r.f)) || '0.00'}
            </span>
          </div>

          {/* Register table */}
          <div className={`${cardCls} !p-0 overflow-x-auto`}>
            <table className="w-full text-xs border-collapse min-w-[1050px]">
              <thead>
                <tr className="text-left text-[10px] uppercase text-[var(--mut)] bg-[var(--ln)]/10">
                  <th className={`${th} w-6`} />
                  <th className={th}>Fee no. / date</th>
                  <th className={th}>Type</th>
                  <th className={th}>Document</th>
                  <th className={th}>Customer</th>
                  <th className={th}>What changed</th>
                  <th className={th}>Timing</th>
                  <th className={`${th} text-right`}>Amount</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ f, st, def, inv }) => {
                  const open = !!expanded[f.id];
                  const acidAm = f.acid_amend_id
                    ? (db.acids || []).flatMap((r) => r.amendments || []).find((a) => a.id === f.acid_amend_id)
                    : undefined;
                  return (
                    <React.Fragment key={f.id}>
                      <tr className={`hover:bg-[var(--ln)]/10 ${editingId === f.id ? 'bg-[var(--ac)]/5' : ''}`}>
                        <td className={td}>
                          <button type="button" className="text-[var(--mut)]" onClick={() => setExpanded((x) => ({ ...x, [f.id]: !open }))} aria-label="Details">
                            {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                        <td className={td}>
                          <div className="font-mono font-bold text-[var(--ac)] whitespace-nowrap">{f.no || f.id.slice(0, 8)}</div>
                          <div className="text-[10px] text-[var(--mut)]">{fmtDate(f.requested_on || f.created_at)}</div>
                        </td>
                        <td className={td}>
                          <Chip cls="border-[var(--ln)] text-[var(--ink)]">{def.label}</Chip>
                        </td>
                        <td className={td}>
                          <div className="font-mono whitespace-nowrap">{f.target}</div>
                          <div className="text-[10px] text-[var(--mut)]">
                            {[f.bl_id && f.booking_id ? bookingOf(f.booking_id)?.no : '', f.voyage_key, refNo(f.ref_id)].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className={td}>{f.customer || <span className="text-[var(--mut)]">-</span>}</td>
                        <td className={`${td} max-w-[220px]`}>
                          {f.field && f.field !== 'Other' ? <div className="font-semibold">{f.field}</div> : null}
                          {f.old_value || f.new_value ? (
                            <div className="text-[10px] text-[var(--mut)] break-words">
                              {f.old_value || '-'} → <span className="text-[var(--ink)]">{f.new_value || '-'}</span>
                            </div>
                          ) : null}
                          <div className="text-[10px] text-[var(--mut)] italic break-words">{f.reason}</div>
                          {(() => {
                            if (f.type !== 'booking_cancel' || !f.booking_id || f.waived) return null;
                            const dup = fees.find((x) => x.id !== f.id && x.type === 'booking_cancel' && x.booking_id === f.booking_id && !x.waived && (x.invoice || (x.created_at || '') < (f.created_at || '')));
                            return dup ? (
                              <div className="text-[10px] font-semibold text-[var(--rd)] break-words">
                                {dup.invoice ? `Duplicate: already charged on ${dup.no}, invoice ${dup.invoice}` : `Duplicate of ${dup.no}`}
                              </div>
                            ) : null;
                          })()}
                        </td>
                        <td className={td}>{f.timing ? <Chip cls={TIMING_CHIP[f.timing]}>{TIMING_LABEL[f.timing]}</Chip> : <span className="text-[var(--mut)]">-</span>}</td>
                        <td className={`${td} text-right font-mono whitespace-nowrap`}>
                          <div className={`font-bold ${f.waived ? 'line-through text-[var(--mut)]' : 'text-[var(--ink)]'}`}>
                            {f.currency} {feeTotal(f)}
                          </div>
                          <div className="text-[10px] text-[var(--mut)]">
                            {f.qty && f.qty > 1 ? `${f.qty} × ${f.fee}` : f.fee}
                            {f.taxable ? ` + VAT ${f.tax_rate}%` : ''}
                          </div>
                          {f.override_reason && (
                            <div className="text-[10px] text-amber-500" title={f.override_reason}>
                              override (tariff {f.tariff_amount})
                            </div>
                          )}
                        </td>
                        <td className={td}>
                          <Chip cls={STATE_CHIP[st].cls}>{STATE_CHIP[st].label}</Chip>
                          {inv && (
                            <button type="button" className="block mt-1 text-[10px] font-mono text-[var(--ac)] hover:underline" onClick={() => onNavigate?.('invoices')}>
                              <FileText className="w-3 h-3 inline mr-0.5" />
                              {inv.no}
                            </button>
                          )}
                          {acidAm && <div className="text-[10px] text-[var(--mut)] mt-1">Nafeza: {acidAm.status}</div>}
                        </td>
                        <td className={`${td} text-right whitespace-nowrap`}>
                          <div className="inline-flex justify-end gap-1">
                            {canApprove && st === 'pending' && (
                              <>
                                <button type="button" className={btnCls} onClick={() => approve(f, true)} title="Approve">
                                  <Check className="w-3 h-3 text-emerald-500" /> Approve
                                </button>
                                <button type="button" className={btnCls} onClick={() => approve(f, false)} title="Reject">
                                  <X className="w-3 h-3 text-red-500" />
                                </button>
                              </>
                            )}
                            {canWrite && st === 'approved' && (
                              <button type="button" className={btnCls} onClick={() => raiseInvoice(f)} title="Raise an invoice for this fee">
                                <FileText className="w-3 h-3" /> Invoice
                              </button>
                            )}
                            {canWrite && (
                              <button type="button" className={btnCls} onClick={() => openEdit(f)} title="Edit">
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                            {canWrite &&
                              (deleteArmId === f.id ? (
                                <>
                                  <button
                                    type="button"
                                    className={`${btnCls} !border-red-500 !text-red-500`}
                                    onClick={() => remove(f)}
                                    title={inv ? `Billed on ${inv.no}` : 'Confirm delete'}
                                  >
                                    Delete?
                                  </button>
                                  <button type="button" className={btnCls} onClick={() => setDeleteArmId(null)}>
                                    No
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={btnCls}
                                  disabled={!!inv}
                                  onClick={() => setDeleteArmId(f.id)}
                                  title={inv ? `Billed on ${inv.no}: credit the invoice before deleting` : 'Delete'}
                                >
                                  <Trash2 className="w-3 h-3 text-red-500" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="bg-[var(--ln)]/5">
                          <td />
                          <td colSpan={9} className="p-3 border-b border-[var(--ln)]/60">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px] text-[var(--ink)]">
                              <dl className="m-0 space-y-1">
                                <div><span className="text-[var(--mut)]">Requested by:</span> {f.requested_by || '-'}</div>
                                <div><span className="text-[var(--mut)]">Recorded by:</span> {f.by} on {fmtDate(f.created_at)}</div>
                                <div><span className="text-[var(--mut)]">Approval:</span> {f.approval || 'approved (legacy)'} {f.approved_by ? `by ${f.approved_by}` : ''}</div>
                                {f.waived && <div><span className="text-[var(--mut)]">Waiver reason:</span> {f.waive_reason || '-'}</div>}
                              </dl>
                              <dl className="m-0 space-y-1">
                                <div><span className="text-[var(--mut)]">Tariff:</span> {f.tariff_amount ? `${f.currency} ${f.tariff_amount} (${f.tariff_source})` : '-'}</div>
                                {f.override_reason && <div><span className="text-[var(--mut)]">Override:</span> {f.override_reason}</div>}
                                <div><span className="text-[var(--mut)]">Subtotal / VAT:</span> {f.subtotal || f.fee} / {f.tax || '0.00'}</div>
                                {f.notes && <div><span className="text-[var(--mut)]">Notes:</span> {f.notes}</div>}
                              </dl>
                              <div>
                                <div className="text-[var(--mut)] mb-1">History</div>
                                <ul className="m-0 p-0 list-none space-y-0.5">
                                  {(f.hist || [{ at: f.created_at, user: f.by, action: 'created' }]).map((h, i) => (
                                    <li key={i}>
                                      <span className="font-mono text-[var(--mut)]">{fmtDate(h.at)}</span> {h.action} · {h.user}
                                      {h.detail ? <span className="text-[var(--mut)]"> · {h.detail}</span> : null}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {!rows.length && (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-[var(--mut)] italic">
                      {fees.length ? 'No fees match the filters.' : 'No amendment or cancellation fees recorded yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============ TARIFF ============ */}
      {section === 'tariff' && (
        <div className="space-y-5">
          <div className={cardCls}>
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div>
                <h4 className="text-sm font-bold text-[var(--ink)] m-0">Fee defaults</h4>
                <p className="text-[11px] text-[var(--mut)] m-0 mt-1 max-w-2xl">
                  Used when no lane tariff matches. For lane-specific amounts, add a line in Masters › Tariffs and charges with the charge name shown below; it
                  takes priority (matching POL / POD, valid on the request date).
                </p>
              </div>
              <div className="flex gap-2">
                {user.role === 'admin' && missingServices.length > 0 && (
                  <button type="button" className={btnCls} onClick={addServices} title="Add the fee charge names to Service items so they can be priced in Tariffs and charges">
                    <Plus className="w-3 h-3" /> Add {missingServices.length} charge name(s) to Service items
                  </button>
                )}
                <button type="button" className={btnCls} onClick={() => onNavigate?.('masters')}>
                  Open Tariffs and charges
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              <div>
                <label className={labelCls}>Default currency</label>
                <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={td2.cur || 'USD'} disabled={user.role !== 'admin'} onChange={(qv) => setTDraft({ ...td2, cur: qv })} className={inputCls}>
                  {curOpts.map((o) => (
                    <option key={o.value}>{o.value}</option>
                  ))}
                </QuickSelect>
              </div>
              <div>
                <label className={labelCls}>VAT on fees</label>
                <select
                  value={td2.taxable || 'no'}
                  disabled={user.role !== 'admin'}
                  onChange={(e) => setTDraft({ ...td2, taxable: e.target.value as 'yes' | 'no' })}
                  className={inputCls}
                >
                  <option value="no">Not taxable</option>
                  <option value="yes">Taxable</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>VAT rate %</label>
                <input value={td2.tax_rate || ''} disabled={user.role !== 'admin'} onChange={(e) => setTDraft({ ...td2, tax_rate: e.target.value })} className={`${inputCls} font-mono`} placeholder={`From Tax rates (${vatRateOn(db, today())}%)`} />
              </div>
              <div>
                <label className={labelCls}>Approval above (total)</label>
                <input
                  value={td2.approval_limit || ''}
                  placeholder="No limit"
                  disabled={user.role !== 'admin'}
                  onChange={(e) => setTDraft({ ...td2, approval_limit: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-[10px] uppercase text-[var(--mut)]">
                  <th className={th}>Fee type</th>
                  <th className={th}>Charge name (Tariffs and charges)</th>
                  <th className={th}>Basis</th>
                  <th className={th}>Lane tariffs</th>
                  <th className={`${th} text-right w-36`}>Default amount</th>
                </tr>
              </thead>
              <tbody>
                {FEE_KINDS.map((k) => {
                  const lanes = ((db.m?.tariffs as any[]) || []).filter((t) => String(t.charge).toLowerCase() === k.charge.toLowerCase());
                  const val = td2.rates?.[k.key] ?? tariffFor({ ...db, m: { ...db.m, tariffs: [] }, fees: td2 } as ShipERPDatabase, k.key, {}, '').amount;
                  return (
                    <tr key={k.key}>
                      <td className={td}>
                        <div className="font-semibold">{k.label}</div>
                        <div className="text-[10px] text-[var(--mut)]">{k.hint}</div>
                      </td>
                      <td className={`${td} font-mono text-[11px]`}>{k.charge}</td>
                      <td className={`${td} whitespace-nowrap`}>{k.basis.replace('per_', 'per ').replace('bl', 'B/L')}</td>
                      <td className={td}>
                        {lanes.length ? (
                          lanes.map((t) => (
                            <div key={t.id} className="font-mono text-[10px]">
                              {t.pol || '*'}-{t.pod || '*'}: {t.currency || td2.cur} {t.amount}
                            </div>
                          ))
                        ) : (
                          <span className="text-[var(--mut)]">-</span>
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={val}
                          disabled={user.role !== 'admin'}
                          onChange={(e) => setTDraft({ ...td2, rates: { ...(td2.rates || {}), [k.key]: e.target.value } })}
                          className={`${inputBase} w-28 text-right font-mono`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {user.role === 'admin' ? (
              <div className="flex justify-end gap-2 mt-4">
                <button type="button" className={btnCls} disabled={!tDraft} onClick={() => setTDraft(null)}>
                  Discard
                </button>
                <button type="button" className={primaryBtn} disabled={!tDraft} onClick={saveTariff}>
                  <Check className="w-3.5 h-3.5" /> Save fee defaults
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--mut)] mt-3 m-0">Only an administrator can change fee defaults.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
