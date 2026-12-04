/**
 * Post-booking container control: empty release / pick-up, container numbers,
 * seals, gate-in / loading status and SOLAS VGM, per container.
 */
import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Scale, X } from 'lucide-react';
import {
  Booking,
  ContainerStage,
  EmptyRelease,
  ShipERPDatabase,
  User,
  VgmContainerEntry,
  VgmSubmission,
} from '../types/erp';
import { logAudit, nowIso, uid } from '../services/db';
import { checkContainerNo } from '../utils/siFields';
import { MasterSelect } from './MasterForm';
import { DateInput } from './DateInput';
import { fmtDate, isDayPast } from '../utils/dates';

interface Props {
  booking: Booking;
  db: ShipERPDatabase;
  user: User;
  onClose: () => void;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

export const STAGES: Array<{ value: ContainerStage; label: string }> = [
  { value: 'released', label: 'Empty released' },
  { value: 'picked_up', label: 'Empty picked up' },
  { value: 'gated_in', label: 'Full gated-in' },
  { value: 'loaded', label: 'Loaded on board' },
];
const stageRank = (s?: ContainerStage) => Math.max(0, STAGES.findIndex((x) => x.value === (s || 'released')));

const DEFAULT_TARE: Record<string, string> = {
  '20GP': '2200',
  '40GP': '3750',
  '40HC': '3900',
  '45HC': '4800',
  '20RF': '3000',
  '40RH': '4800',
};

const n = (v?: string) => {
  const x = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(x) ? x : 0;
};

/** Summary used by the bookings ledger. */
export function containerProgress(b: Booking) {
  const rows = b.vgm?.containers || [];
  const count = (s: ContainerStage) => rows.filter((c) => stageRank(c.stage) >= stageRank(s)).length;
  return {
    booked: b.cargo_mode === 'fcl' ? b.qty || 0 : 0,
    numbered: rows.filter((c) => c.container_no).length,
    pickedUp: count('picked_up'),
    gatedIn: count('gated_in'),
    loaded: count('loaded'),
    vgmKg: rows.reduce((s, c) => s + n(c.vgm_weight_kg), 0),
    vgmDone: rows.length > 0 && rows.every((c) => n(c.vgm_weight_kg) > 0),
  };
}

const cls =
  'w-full px-2 py-1.5 rounded-lg border bg-[var(--sf)] text-[var(--ink)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--ac)]/30';

const Field: React.FC<{ label: string; error?: string; children: React.ReactNode; className?: string }> = ({
  label,
  error,
  children,
  className,
}) => (
  <label className={`block text-[11px] font-semibold text-[var(--mut)] ${className || ''}`}>
    <span className="block mb-1">{label}</span>
    {children}
    {error && <span className="block mt-0.5 text-[10px] text-[var(--rd)]">{error}</span>}
  </label>
);

const blankRow = (type: string, estCargoKg = ''): VgmContainerEntry => ({
  id: uid(),
  container_no: '',
  container_type: type,
  seal_no: '',
  cargo_weight_kg: estCargoKg,
  tare_weight_kg: DEFAULT_TARE[type] || '',
  vgm_weight_kg: '',
  stage: 'released',
});

/** VGM (kg) for a row under Method 2: cargo (incl. packing / dunnage) + tare. */
const method2Vgm = (r: VgmContainerEntry) =>
  n(r.cargo_weight_kg) > 0 ? String(Math.round((n(r.cargo_weight_kg) + n(r.tare_weight_kg)) * 100) / 100) : '';

export const BookingContainersModal: React.FC<Props> = ({ booking, db, user, onClose, onSaveDb, onNotify }) => {
  const type = booking.container_type || '40HC';
  const estKg = (booking.est_weight_kg || '').replace(/,/g, '');
  const shipper = booking.shipper_name || booking.customer;
  const [release, setRelease] = useState<EmptyRelease>(
    () =>
      booking.empty_release || {
        depot: booking.gate_in || '',
        release_no: `REL-${booking.no}`,
        issued_at: new Date().toISOString().slice(0, 10),
        valid_until: '',
        qty: booking.qty || 1,
      }
  );
  const [rows, setRows] = useState<VgmContainerEntry[]>(() =>
    booking.vgm?.containers?.length
      ? booking.vgm.containers.map((c) => ({ ...c, id: c.id || uid(), stage: c.stage || 'gated_in' }))
      : Array.from({ length: Math.max(1, booking.cargo_mode === 'fcl' ? booking.qty || 1 : 1) }, () => blankRow(type, estKg))
  );
  const [method, setMethod] = useState<VgmSubmission['method']>(booking.vgm?.method || 'method_2');
  // Signatory is one field; an older separate title is folded in so nothing is lost.
  const [authPerson, setAuthPerson] = useState(() => {
    const v = booking.vgm;
    if (!v) return booking.requestor || '';
    return v.authorized_title && !v.authorized_person.includes(v.authorized_title)
      ? `${v.authorized_person}, ${v.authorized_title}`
      : v.authorized_person;
  });
  const [vgmDate, setVgmDate] = useState(booking.vgm?.declaration_date || new Date().toISOString().slice(0, 10));
  const [showErrors, setShowErrors] = useState(false);
  const [bulkStage, setBulkStage] = useState<ContainerStage>('picked_up');

  const setRow = (i: number, patch: Partial<VgmContainerEntry>) =>
    setRows((prev) => {
      const next = [...prev];
      const r = { ...next[i], ...patch };
      if (patch.container_no !== undefined) r.container_no = patch.container_no.toUpperCase().replace(/\s+/g, '');
      if (patch.container_type && !next[i].tare_weight_kg) r.tare_weight_kg = DEFAULT_TARE[patch.container_type] || '';
      if (method === 'method_2' && ('cargo_weight_kg' in patch || 'tare_weight_kg' in patch)) {
        r.vgm_weight_kg = method2Vgm(r);
      }
      // Stamp the date when a stage is first reached
      if (patch.stage) {
        const today = new Date().toISOString().slice(0, 16);
        if (stageRank(patch.stage) >= 1 && !r.picked_up_at) r.picked_up_at = today;
        if (stageRank(patch.stage) >= 2 && !r.gated_in_at) r.gated_in_at = today;
        if (stageRank(patch.stage) >= 3 && !r.loaded_at) r.loaded_at = today;
      }
      next[i] = r;
      return next;
    });

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const rank = stageRank(r.stage);
      if (r.container_no) {
        const res = checkContainerNo(r.container_no);
        if (res === 'format') e[`${i}.container_no`] = 'Format: ABCU1234567';
        else if (res === 'check_digit') e[`${i}.container_no`] = 'Wrong check digit';
        if (seen.has(r.container_no)) e[`${i}.container_no`] = `Duplicate of row ${(seen.get(r.container_no) || 0) + 1}`;
        seen.set(r.container_no, i);
      } else if (rank >= 1) {
        e[`${i}.container_no`] = 'Required once picked up';
      }
      if (rank >= 2) {
        if (!r.seal_no) e[`${i}.seal_no`] = 'Carrier seal required';
        if (!(n(r.vgm_weight_kg) > 0)) e[`${i}.vgm_weight_kg`] = 'VGM required before gate-in';
      }
      if (n(r.vgm_weight_kg) > 0 && n(r.tare_weight_kg) > 0 && n(r.vgm_weight_kg) <= n(r.tare_weight_kg)) {
        e[`${i}.vgm_weight_kg`] = 'VGM must exceed tare';
      }
    });
    if (rows.some((r) => n(r.vgm_weight_kg) > 0)) {
      if (!authPerson.trim()) e.authPerson = 'Signatory required for VGM';
      if (!vgmDate) e.vgmDate = 'Required';
    }
    if (rows.some((r) => stageRank(r.stage) >= 1) && !release.release_no.trim()) e.release_no = 'Release no. required';
    if (rows.some((r) => stageRank(r.stage) >= 1) && !release.depot.trim()) e.depot = 'Empty depot required';
    return e;
  }, [rows, authPerson, vgmDate, release]);

  const err = (k: string) => (showErrors ? errors[k] : undefined);
  const errorCount = Object.keys(errors).length;
  const filled = rows.filter((r) => r.container_no);
  const totals = {
    vgm: rows.reduce((s, r) => s + n(r.vgm_weight_kg), 0),
    cargo: rows.reduce((s, r) => s + n(r.cargo_weight_kg), 0),
    tare: rows.reduce((s, r) => s + n(r.tare_weight_kg), 0),
  };
  const stageCount = (s: ContainerStage) => rows.filter((r) => stageRank(r.stage) >= stageRank(s)).length;
  const overBooked = booking.cargo_mode === 'fcl' && rows.length > (booking.qty || 0);
  const vgmComplete = rows.length > 0 && rows.every((r) => n(r.vgm_weight_kg) > 0);
  const cutoff = booking.vgm_cutoff ? new Date(booking.vgm_cutoff) : null;
  const cutoffPassed = !!cutoff && !isNaN(cutoff.getTime()) && isDayPast(booking.vgm_cutoff);

  const changeMethod = (m: VgmSubmission['method']) => {
    setMethod(m);
    // Method 2 always derives VGM from cargo + tare; Method 1 keeps the weighbridge figure as typed.
    if (m === 'method_2') setRows((prev) => prev.map((r) => (n(r.cargo_weight_kg) > 0 ? { ...r, vgm_weight_kg: method2Vgm(r) } : r)));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (errorCount) {
      onNotify?.(`Cannot save: ${errorCount} issue(s) in the container list.`);
      return;
    }
    const containers = rows.filter((r) => r.container_no || stageRank(r.stage) > 0 || n(r.cargo_weight_kg) > 0);
    // Spread the previous record so fields no longer shown (weighing party, remarks, ...) stay intact.
    const vgm: VgmSubmission = {
      ...booking.vgm,
      method,
      containers,
      authorized_person: authPerson.trim(),
      authorized_title: '',
      declaration_date: vgmDate,
      status: booking.vgm?.status || 'submitted',
      submitted_at: nowIso(),
      submitted_by: user.email,
    };
    const updated: Booking = { ...booking, empty_release: { ...release, qty: Number(release.qty) || 0 }, vgm };
    const nos = containers.map((c) => c.container_no).filter(Boolean);
    const newDb: ShipERPDatabase = {
      ...db,
      bookings: db.bookings.map((b) => (b.id === booking.id ? updated : b)),
      // Keep the draft B/L in step with the containers actually used
      bls: db.bls.map((bl) =>
        bl.booking_id === booking.id && bl.status === 'draft' && nos.length
          ? {
              ...bl,
              container_no: nos.join(', '),
              seal_no: containers.map((c) => c.seal_no).filter(Boolean).join(', '),
              tare_weight: String(totals.tare),
            }
          : bl
      ),
      audit: [...db.audit],
    };
    logAudit(
      newDb,
      'booking.containers_saved',
      `${booking.no}: ${nos.length} ctr, ${stageCount('gated_in')} gated-in, VGM ${totals.vgm} KG`,
      user.email
    );
    onSaveDb(newDb);
    onNotify?.(`Containers & VGM saved for ${booking.no}.`);
    onClose();
  };

  const th = 'py-1.5 px-1 text-left text-[10px] uppercase text-[var(--mut)] font-bold whitespace-nowrap';
  const cell = (i: number, key: string) => `${cls} ${err(`${i}.${key}`) ? 'border-[var(--rd)]' : 'border-[var(--ln)]'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-[1280px] max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-[var(--sf)] p-5 border-b border-[var(--ln)] flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="m-0 text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <Scale className="w-5 h-5 text-[var(--ac2)]" /> Containers, Seals &amp; VGM: {booking.no}
            </h3>
            <p className="m-0 mt-1 text-xs text-[var(--mut)]">
              {booking.customer} · {booking.vessel} / {booking.voyage_no} · {booking.pol} → {booking.pod} · Booked{' '}
              {booking.cargo_mode === 'fcl' ? `${booking.qty} x ${booking.container_type}` : `LCL ${booking.cbm} CBM`}
              {booking.vgm_cutoff && (
                <span className={cutoffPassed && !vgmComplete ? 'font-bold text-[var(--rd)]' : ''}>
                  {` · VGM cut-off ${fmtDate(booking.vgm_cutoff)}${cutoffPassed && !vgmComplete ? ' (passed, VGM missing)' : ''}`}
                </span>
              )}
              {booking.cutoff_dry && ` · Dry cut-off ${fmtDate(booking.cutoff_dry)}`}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Progress */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
            {[
              ['Booked', booking.cargo_mode === 'fcl' ? booking.qty : '-'],
              ['Empty picked up', stageCount('picked_up')],
              ['Full gated-in', stageCount('gated_in')],
              ['Loaded', stageCount('loaded')],
              ['Total VGM (KG)', totals.vgm.toLocaleString()],
            ].map(([k, v]) => (
              <div key={String(k)} className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--bg)]">
                <div className="text-[10px] uppercase font-bold text-[var(--mut)]">{k}</div>
                <div className="text-lg font-bold font-mono text-[var(--ink)]">{v}</div>
              </div>
            ))}
          </div>

          {/* 1. Empty release */}
          <section className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">1. Empty container release</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label="Release order no. *" error={err('release_no')}>
                <input value={release.release_no} onChange={(e) => setRelease({ ...release, release_no: e.target.value })} className={`${cls} border-[var(--ln)] font-mono`} />
              </Field>
              <Field label="Empty depot *" error={err('depot')} className="md:col-span-2">
                <input value={release.depot} onChange={(e) => setRelease({ ...release, depot: e.target.value })} className={`${cls} border-[var(--ln)]`} />
              </Field>
              <Field label="Valid until">
                <DateInput value={release.valid_until || ''} onChange={(e) => setRelease({ ...release, valid_until: e.target.value })} className={`${cls} border-[var(--ln)]`} />
              </Field>
            </div>
          </section>

          {/* 2. Containers */}
          <section className="space-y-3 pt-4 border-t border-[var(--ln)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">2. Containers, seals &amp; weights</div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--mut)]">Set all to</span>
                <select value={bulkStage} onChange={(e) => setBulkStage(e.target.value as ContainerStage)} className={`${cls} border-[var(--ln)] w-auto`}>
                  {STAGES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => rows.forEach((_, i) => setRow(i, { stage: bulkStage }))}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] font-semibold cursor-pointer hover:bg-[var(--ln)]/20"
                >
                  Apply
                </button>
              </div>
            </div>
            {overBooked && (
              <div className="text-[11px] font-semibold text-[var(--ac2)]">
                {rows.length} containers listed but only {booking.qty} booked. Amend the booking quantity if this is intended.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--ln)]">
                    <th className={th}>#</th>
                    <th className={th}>Container no.</th>
                    <th className={th}>Type</th>
                    <th className={th}>Status</th>
                    <th className={th}>Carrier seal</th>
                    {method === 'method_2' && <th className={th}>Cargo KG</th>}
                    {method === 'method_2' && <th className={th}>Tare KG</th>}
                    <th className={th}>VGM KG</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const stamp = [r.picked_up_at && `Picked up ${fmtDate(r.picked_up_at)}`, r.gated_in_at && `Gated in ${fmtDate(r.gated_in_at)}`]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <tr key={r.id} className="align-top">
                        <td className="py-1 px-1 pt-2.5 font-mono text-[var(--mut)]">{i + 1}</td>
                        <td className="py-1 px-1 w-[140px]">
                          <input value={r.container_no} onChange={(e) => setRow(i, { container_no: e.target.value })} placeholder="ABCU1234567" className={`${cell(i, 'container_no')} font-mono min-w-[118px]`} />
                          {err(`${i}.container_no`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.container_no`)}</div>}
                        </td>
                        <td className="py-1 px-1 w-[78px]">
                          <MasterSelect
                            db={db}
                            user={user}
                            onSaveDb={onSaveDb}
                            onNotify={onNotify}
                            category="container_types"
                            value={r.container_type}
                            onChange={(v) => setRow(i, { container_type: v })}
                            className={`${cell(i, 'container_type')} min-w-[74px]`}
                          />
                        </td>
                        <td className="py-1 px-1 w-[140px]">
                          <select value={r.stage || 'released'} onChange={(e) => setRow(i, { stage: e.target.value as ContainerStage })} className={`${cell(i, 'stage')} min-w-[128px]`} title={stamp || undefined}>
                            {STAGES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                          {stamp && <div className="text-[9px] text-[var(--mut)] leading-tight mt-0.5">{stamp}</div>}
                        </td>
                        <td className="py-1 px-1 w-[120px]">
                          <input value={r.seal_no || ''} onChange={(e) => setRow(i, { seal_no: e.target.value.toUpperCase() })} className={`${cell(i, 'seal_no')} font-mono`} />
                          {err(`${i}.seal_no`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.seal_no`)}</div>}
                        </td>
                        {(method === 'method_2' ? (['cargo_weight_kg', 'tare_weight_kg', 'vgm_weight_kg'] as const) : (['vgm_weight_kg'] as const)).map((k) => (
                          <td key={k} className="py-1 px-1 w-[100px]">
                            <input
                              inputMode="decimal"
                              value={r[k] || ''}
                              readOnly={k === 'vgm_weight_kg' && method === 'method_2'}
                              onChange={(e) => setRow(i, { [k]: e.target.value })}
                              className={`${cell(i, k)} font-mono ${k === 'vgm_weight_kg' && method === 'method_2' ? 'bg-[var(--bg)]' : ''}`}
                            />
                            {err(`${i}.${k}`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.${k}`)}</div>}
                          </td>
                        ))}
                        <td className="py-1 px-1">
                          <button type="button" onClick={() => setRows((p) => p.filter((_, x) => x !== i))} className="p-1 mt-1 rounded border border-[var(--ln)] text-[var(--rd)] cursor-pointer" title="Remove">
                            <X className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {rows.map((r, i) => (
                    <tr key={r.id} className="align-top">
                      <td className="py-1 px-1 pt-2.5 font-mono text-[var(--mut)]">{i + 1}</td>
                      <td className="py-1 px-1 w-[130px]">
                        <input value={r.container_no} onChange={(e) => setRow(i, { container_no: e.target.value })} placeholder="ABCU1234567" className={`${cell(i, 'container_no')} font-mono min-w-[118px]`} />
                        {err(`${i}.container_no`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.container_no`)}</div>}
                      </td>
                      <td className="py-1 px-1 w-[78px]">
                        <MasterSelect
                          db={db}
                          user={user}
                          onSaveDb={onSaveDb}
                          onNotify={onNotify}
                          category="container_types"
                          value={r.container_type}
                          onChange={(v) => setRow(i, { container_type: v })}
                          className={`${cell(i, 'container_type')} min-w-[74px]`}
                        />
                      </td>
                      <td className="py-1 px-1 w-[130px]">
                        <select value={r.stage || 'released'} onChange={(e) => setRow(i, { stage: e.target.value as ContainerStage })} className={`${cell(i, 'stage')} min-w-[128px]`}>
                          {STAGES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1 px-1 w-[120px]">
                        <input value={r.seal_no || ''} onChange={(e) => setRow(i, { seal_no: e.target.value.toUpperCase() })} className={`${cell(i, 'seal_no')} font-mono`} />
                        {err(`${i}.seal_no`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.seal_no`)}</div>}
                      </td>
                      {(method === 'method_2' ? (['cargo_weight_kg', 'tare_weight_kg', 'vgm_weight_kg'] as const) : (['vgm_weight_kg'] as const)).map((k) => (
                        <td key={k} className="py-1 px-1 w-[100px]">
                          <input
                            inputMode="decimal"
                            value={r[k] || ''}
                            readOnly={k === 'vgm_weight_kg' && method === 'method_2'}
                            onChange={(e) => setRow(i, { [k]: e.target.value })}
                            className={`${cell(i, k)} font-mono ${k === 'vgm_weight_kg' && method === 'method_2' ? 'bg-[var(--bg)]' : ''}`}
                          />
                          {err(`${i}.${k}`) && <div className="text-[9px] text-[var(--rd)]">{err(`${i}.${k}`)}</div>}
                        </td>
                      ))}
                      <td className="py-1 px-1">
                        <button type="button" onClick={() => setRows((p) => p.filter((_, x) => x !== i))} className="p-1 mt-1 rounded border border-[var(--ln)] text-[var(--rd)] cursor-pointer" title="Remove">
                          <X className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-[var(--ln)] font-semibold">
                    <td colSpan={5} className="py-1.5 px-1 text-[var(--mut)]">
                      {filled.length} container number(s) entered
                    </td>
                    {method === 'method_2' && <td className="py-1.5 px-1 font-mono">{totals.cargo ? totals.cargo.toLocaleString() : ''}</td>}
                    {method === 'method_2' && <td className="py-1.5 px-1 font-mono">{totals.tare ? totals.tare.toLocaleString() : ''}</td>}
                    <td className="py-1.5 px-1 font-mono">{totals.vgm ? totals.vgm.toLocaleString() : ''}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            <button type="button" onClick={() => setRows((p) => [...p, blankRow(type, estKg)])} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer hover:bg-[var(--ln)]/20">
              <Plus className="w-3.5 h-3.5" /> Add container
            </button>
          </section>

          {/* 3. VGM */}
          <section className="space-y-3 pt-4 border-t border-[var(--ln)]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ac)]">3. SOLAS VGM declaration</div>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <Field label="Shipper (responsible party)" className="md:col-span-2">
                <input value={shipper} readOnly className={`${cls} border-[var(--ln)] bg-[var(--bg)]`} title="From the booking" />
              </Field>
              <Field label="Method *" className="md:col-span-2">
                <select value={method} onChange={(e) => changeMethod(e.target.value as VgmSubmission['method'])} className={`${cls} border-[var(--ln)]`}>
                  <option value="method_1">Method 1: weigh the packed container</option>
                  <option value="method_2">Method 2: cargo + packing + tare</option>
                </select>
              </Field>
              <Field label="Date of weighing / declaration *" error={err('vgmDate')}>
                <DateInput value={vgmDate} onChange={(e) => setVgmDate(e.target.value)} className={`${cls} border-[var(--ln)]`} />
              </Field>
              <Field label="VGM status">
                <div className={`px-2 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-bold ${vgmComplete ? 'text-[var(--ok)]' : 'text-[var(--ac2)]'}`}>
                  {vgmComplete ? 'Complete' : 'Pending'}
                </div>
              </Field>
              <Field label="Authorised signatory (name, position) *" error={err('authPerson')} className="md:col-span-3">
                <input value={authPerson} onChange={(e) => setAuthPerson(e.target.value)} placeholder="e.g. Ahmed Hassan, Logistics Manager" className={`${cls} border-[var(--ln)]`} />
              </Field>
            </div>
          </section>
        </div>

        <div className="sticky bottom-0 bg-[var(--sf)] p-4 border-t border-[var(--ln)] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold">
            {showErrors && errorCount > 0 ? (
              <span className="text-[var(--rd)]">{errorCount} issue(s) to fix before saving</span>
            ) : (
              <span className="text-[var(--mut)]">
                Rules: container no. once picked up · carrier seal and VGM before gate-in · ISO 6346 check digit
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold border border-[var(--ln)] text-[var(--mut)] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer">
              <CheckCircle2 className="w-4 h-4" /> Save containers &amp; VGM
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
