import React, { useMemo, useState } from 'react';
import { ShipERPDatabase, User, UcrItem, UcrStage, UcrScheme } from '../types/erp';
import { logAudit, uid, nowIso, seq, getBranchCode } from '../services/db';
import { ViewKey } from '../components/Sidebar';
import {
  UCR_SCHEMES,
  UCR_STAGES,
  UCR_DOC_TYPES,
  UCR_RULES,
  validateUcr,
  validateEgyptTaxId,
  buildWcoUcr,
  defaultsForBooking,
  ucrLinks,
  derivedStage,
  ucrIssues,
  ucrMatches,
  ucrCsv,
  stageLabel,
  stageIndex,
  UcrLinks,
  UcrIssue,
} from '../utils/ucr';
import { isEgyptPort } from '../utils/nafeza';
import {
  Binary,
  Search,
  Download,
  Plus,
  AlertTriangle,
  CheckCircle2,
  X,
  Link2,
  FileText,
  Clock,
  Trash2,
  Info,
  Wand2,
  Paperclip,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';
import { saveCsv } from '../utils/saveFile';

interface UcrViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (view: ViewKey) => void;
}

const inputCls = 'w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-xs';
const labelCls = 'block text-[11px] font-semibold text-[var(--mut)] mb-1';
const cardCls = 'p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';
const btnCls = 'px-3 py-1.5 rounded-xl border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5';
const primaryBtn = 'px-3 py-1.5 rounded-xl bg-[var(--ac)] text-[var(--onac)] font-bold text-xs shadow-sm hover:brightness-105 disabled:opacity-40 inline-flex items-center gap-1.5';
const thCls = 'py-2 px-2.5 font-semibold text-left text-[10px] uppercase tracking-wide text-[var(--mut)]';
const tdCls = 'py-2 px-2.5 align-top';

const F: React.FC<{ label: React.ReactNode; children: React.ReactNode; wide?: boolean; err?: string | null }> = ({ label, children, wide, err }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <label className={labelCls}>{label}</label>
    {children}
    {err && <div className="text-[10px] text-red-500 mt-0.5">{err}</div>}
  </div>
);

const stageTone = (s: UcrStage) =>
  s === 'cancelled'
    ? 'border-red-400 text-red-500 bg-red-500/10'
    : s === 'closed' || s === 'delivered'
      ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10'
      : stageIndex(s) >= stageIndex('shipped')
        ? 'border-[var(--ac)] text-[var(--ac)] bg-[var(--ac)]/10'
        : 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10';

/** Fill scheme / direction for records created before these fields existed. */
const withDefaults = (u: UcrItem, db: ShipERPDatabase): UcrItem => {
  if (u.scheme && u.direction && u.stage) return u;
  const bk = db.bookings.find((b) => b.ucr_id === u.id || b.id === u.booking_id);
  const d = bk ? defaultsForBooking(bk) : { scheme: 'internal' as UcrScheme, direction: 'export' as const };
  return {
    ...u,
    scheme: u.scheme || d.scheme,
    direction: u.direction || d.direction,
    stage: u.stage || (u.closed ? 'closed' : 'registered'),
    booking_id: u.booking_id || bk?.id,
  };
};

export const UcrView: React.FC<UcrViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify, onNavigate }) => {
  const [q, setQ] = useState('');
  const [stageF, setStageF] = useState<'all' | 'open' | 'closed' | UcrStage>('open');
  const [dirF, setDirF] = useState<'all' | 'export' | 'import' | 'cross_trade'>('all');
  const [schemeF, setSchemeF] = useState<'all' | UcrScheme>('all');
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);

  const rows = useMemo(() => {
    return (db.ucrs || [])
      .filter((u) => selectedBranch === 'all' || !u.branch_id || u.branch_id === selectedBranch)
      .map((raw) => {
        const u = withDefaults(raw, db);
        const l = ucrLinks(db, u);
        const stage = derivedStage(u, l);
        const issues = ucrIssues(u, l);
        return { u, l, stage, issues };
      })
      .sort((a, b) => (b.u.created_at || '').localeCompare(a.u.created_at || ''));
  }, [db, selectedBranch]);

  const filtered = rows.filter(({ u, l, stage, issues }) => {
    const done = stage === 'closed' || stage === 'cancelled';
    if (stageF === 'open' && done) return false;
    if (stageF === 'closed' && !done) return false;
    if (stageF !== 'all' && stageF !== 'open' && stageF !== 'closed' && stage !== stageF) return false;
    if (dirF !== 'all' && u.direction !== dirF) return false;
    if (schemeF !== 'all' && u.scheme !== schemeF) return false;
    if (issuesOnly && !issues.some((i) => i.level === 'error')) return false;
    return ucrMatches(u, l, q);
  });

  const kpi = {
    open: rows.filter((r) => r.stage !== 'closed' && r.stage !== 'cancelled').length,
    egExport: rows.filter((r) => r.u.direction === 'export' && r.u.scheme === 'eg_nafeza').length,
    missing: rows.filter((r) => r.issues.some((i) => /UCR (is missing|must|needs|may|is longer)|require the 19-digit/.test(i.msg))).length,
    noDecl: rows.filter((r) => r.u.direction === 'export' && !r.u.decl_no && r.stage !== 'cancelled' && r.stage !== 'closed').length,
    errors: rows.filter((r) => r.issues.some((i) => i.level === 'error')).length,
  };

  const save = (next: UcrItem, action: string, detail: string, msg?: string) => {
    const newDb: ShipERPDatabase = { ...db, audit: [...db.audit] };
    newDb.ucrs = (db.ucrs || []).map((u) => (u.id === next.id ? next : u));
    if (!newDb.ucrs.some((u) => u.id === next.id)) newDb.ucrs = [next, ...newDb.ucrs];
    logAudit(newDb, action, detail, user.email);
    onSaveDb(newDb);
    if (msg && onNotify) onNotify(msg);
  };

  const createManual = () => {
    const branchId = selectedBranch !== 'all' ? selectedBranch : db.branches[0]?.id || '';
    const newDb: ShipERPDatabase = { ...db, seq: { ...db.seq }, audit: [...db.audit] };
    const u: UcrItem = {
      id: uid(),
      no: seq(newDb, 'UCR', getBranchCode(newDb, branchId)),
      scheme: 'eg_nafeza',
      direction: 'export',
      stage: 'registered',
      branch_id: branchId,
      created_at: nowIso(),
      created_by: user.email,
      events: [{ id: uid(), at: nowIso(), user: user.email, stage: 'registered', note: 'Created manually (before booking)' }],
    };
    newDb.ucrs = [u, ...(db.ucrs || [])];
    logAudit(newDb, 'ucr.created', u.no, user.email);
    onSaveDb(newDb);
    setSelId(u.id);
    onNotify?.(`UCR file ${u.no} created`);
  };

  const exportCsv = () => {
    const csv = ucrCsv(filtered);
    void saveCsv(csv, `ucr-register-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const selected = rows.find((r) => r.u.id === selId);

  return (
    <div className="space-y-5">
      <div className={`${cardCls} flex flex-wrap items-start justify-between gap-4`}>
        <div className="max-w-2xl">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Binary className="w-5 h-5 text-[var(--ac)]" /> Unique Consignment Reference (UCR) tracking
          </h3>
          <p className="text-xs text-[var(--mut)] m-0 mt-1">
            One customs reference per consignment (WCO), linking booking, export declaration, B/L, ACID, containers and invoices from
            registration to delivery. Egyptian sea exports need the 19-digit Nafeza UCR and exporter tax ID at booking (since{' '}
            {fmtDate(UCR_RULES.egyptExportMandatoryFrom)}); imports into Egypt are tracked by ACID.
          </p>
        </div>
        <div className="flex gap-2">
          <button className={btnCls} onClick={exportCsv}>
            <Download className="w-3.5 h-3.5" /> Export register (CSV)
          </button>
          <button className={primaryBtn} onClick={createManual}>
            <Plus className="w-3.5 h-3.5" /> New UCR file
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { k: 'Open consignments', v: kpi.open },
          { k: 'Nafeza export UCRs', v: kpi.egExport },
          { k: 'Customs UCR missing / invalid', v: kpi.missing, bad: kpi.missing > 0 },
          { k: 'Exports without declaration', v: kpi.noDecl, bad: kpi.noDecl > 0 },
          { k: 'With blocking issues', v: kpi.errors, bad: kpi.errors > 0 },
        ].map((t) => (
          <div key={t.k} className={`${cardCls} !p-4`}>
            <div className="text-[11px] text-[var(--mut)] font-semibold">{t.k}</div>
            <div className={`text-2xl font-bold mt-1 ${t.bad ? 'text-red-500' : 'text-[var(--ink)]'}`}>{t.v}</div>
          </div>
        ))}
      </div>

      <div className={cardCls}>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--mut)]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search UCR, booking, B/L, ACID, declaration, container, party…"
              className={`${inputCls} pl-8`}
            />
          </div>
          <select value={stageF} onChange={(e) => setStageF(e.target.value as any)} className={`${inputCls} !w-auto`}>
            <option value="open">Open</option>
            <option value="closed">Closed / cancelled</option>
            <option value="all">All stages</option>
            {UCR_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <select value={dirF} onChange={(e) => setDirF(e.target.value as any)} className={`${inputCls} !w-auto`}>
            <option value="all">All directions</option>
            <option value="export">Export</option>
            <option value="import">Import</option>
            <option value="cross_trade">Cross trade</option>
          </select>
          <select value={schemeF} onChange={(e) => setSchemeF(e.target.value as any)} className={`${inputCls} !w-auto`}>
            <option value="all">All schemes</option>
            {UCR_SCHEMES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <label className="text-xs flex items-center gap-1.5 text-[var(--ink)]">
            <input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} /> Blocking issues only
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)]">
                <th className={thCls}>File / customs UCR</th>
                <th className={thCls}>Dir.</th>
                <th className={thCls}>Shipper → consignee</th>
                <th className={thCls}>Booking</th>
                <th className={thCls}>B/L</th>
                <th className={thCls}>ACID</th>
                <th className={thCls}>Declaration</th>
                <th className={thCls}>Stage</th>
                <th className={thCls}>Checks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-4 text-center text-[var(--mut)]">
                    No UCR records match.
                  </td>
                </tr>
              ) : (
                filtered.map(({ u, l, stage, issues }) => {
                  const errs = issues.filter((i) => i.level === 'error').length;
                  const acids = [...new Set([...l.acids.map((a) => a.acid), ...l.bls.map((b) => b.acid_no || '')].filter(Boolean))];
                  return (
                    <tr
                      key={u.id}
                      onClick={() => setSelId(u.id === selId ? null : u.id)}
                      className={`cursor-pointer hover:bg-[var(--ln)]/20 ${u.id === selId ? 'bg-[var(--ac)]/5' : ''}`}
                    >
                      <td className={tdCls}>
                        <div className="font-mono font-bold text-[var(--ac)]">{u.customs_ucr || '— no customs UCR —'}</div>
                        <div className="font-mono text-[10px] text-[var(--mut)]">
                          {u.no} · {UCR_SCHEMES.find((s) => s.key === u.scheme)?.label}
                        </div>
                      </td>
                      <td className={`${tdCls} capitalize`}>{(u.direction || '').replace('_', ' ')}</td>
                      <td className={tdCls}>
                        <div className="font-semibold">{u.shipper || '—'}</div>
                        <div className="text-[var(--mut)]">{u.consignee || '—'}</div>
                      </td>
                      <td className={`${tdCls} font-mono`}>
                        {l.bookings.map((b) => b.no).join(', ') || '—'}
                        {l.bookings[0] && <div className="text-[10px] text-[var(--mut)] font-sans">{l.bookings[0].pol.split(' ')[0]} → {l.bookings[0].pod.split(' ')[0]}</div>}
                      </td>
                      <td className={`${tdCls} font-mono`}>{l.bls.map((b) => b.no).join(', ') || '—'}</td>
                      <td className={`${tdCls} font-mono`}>{acids.join(', ') || '—'}</td>
                      <td className={`${tdCls} font-mono`}>
                        {u.decl_no || '—'}
                        {u.decl_date && <div className="text-[10px] text-[var(--mut)]">{fmtDate(u.decl_date)}</div>}
                      </td>
                      <td className={tdCls}>
                        <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${stageTone(stage)}`}>{stageLabel(stage)}</span>
                      </td>
                      <td className={tdCls}>
                        {errs ? (
                          <span className="text-red-500 font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" /> {errs}
                          </span>
                        ) : issues.length ? (
                          <span className="text-amber-500 font-bold flex items-center gap-1">
                            <Info className="w-3.5 h-3.5" /> {issues.length}
                          </span>
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-[var(--ok)]" />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <UcrDetail
          key={selected.u.id + (selected.u.updated_at || '')}
          db={db}
          user={user}
          row={selected}
          onClose={() => setSelId(null)}
          onSave={save}
          onSaveDb={onSaveDb}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
};

const UcrDetail: React.FC<{
  db: ShipERPDatabase;
  user: User;
  row: { u: UcrItem; l: UcrLinks; stage: UcrStage; issues: UcrIssue[] };
  onClose: () => void;
  onSave: (u: UcrItem, action: string, detail: string, msg?: string) => void;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNavigate?: (v: ViewKey) => void;
}> = ({ db, user, row, onClose, onSave, onSaveDb, onNavigate }) => {
  const { l, issues } = row;
  const [d, setD] = useState<UcrItem>(row.u);
  const [wco, setWco] = useState({ year: String(new Date().getFullYear()), cc: '', trader: '', ref: '' });
  const [ev, setEv] = useState<{ stage: UcrStage | ''; note: string; ref: string }>({ stage: '', note: '', ref: '' });
  const [doc, setDoc] = useState({ type: 'commercial_invoice', no: '', date: '', issuer: '' });
  const set = (k: keyof UcrItem, v: any) => setD((p) => ({ ...p, [k]: v }));

  const ucrErr = d.scheme && d.scheme !== 'internal' && d.scheme !== 'acid' ? validateUcr(d.scheme, d.customs_ucr) : null;
  const egExport = d.direction === 'export' && (d.scheme === 'eg_nafeza' || l.bookings.some((b) => isEgyptPort(b.pol)));
  const taxErr = egExport ? validateEgyptTaxId(d.exporter_tax) : null;
  const hint = derivedStage({ ...d, stage: 'registered' }, l);
  const stages = UCR_STAGES.filter((s) => s.dir === 'both' || s.dir === (d.direction === 'import' ? 'import' : 'export'));
  const curIdx = stages.findIndex((s) => s.key === (d.stage || 'registered'));
  const locked = egExport && l.bookings.some((b) => b.status === 'confirmed') && !!row.u.customs_ucr;

  const commit = (next: UcrItem, msg = `UCR ${next.no} saved`) => {
    const stageChanged = next.stage !== row.u.stage;
    const events = [...(next.events || [])];
    if (stageChanged) events.push({ id: uid(), at: nowIso(), user: user.email, stage: next.stage, note: `Stage set to ${stageLabel(next.stage)}` });
    const out: UcrItem = { ...next, closed: next.stage === 'closed' || next.stage === 'cancelled', events, updated_at: nowIso() };
    onSave(out, 'ucr.updated', `${out.no}${out.customs_ucr ? ' / ' + out.customs_ucr : ''}${stageChanged ? ' → ' + out.stage : ''}`, msg);
  };

  const addEvent = () => {
    if (!ev.note.trim() && !ev.stage) return;
    const next: UcrItem = {
      ...d,
      stage: ev.stage || d.stage,
      events: [...(d.events || []), { id: uid(), at: nowIso(), user: user.email, stage: ev.stage || undefined, note: ev.note.trim() || stageLabel(ev.stage as UcrStage), ref: ev.ref.trim() || undefined }],
    };
    onSave({ ...next, closed: next.stage === 'closed' || next.stage === 'cancelled', updated_at: nowIso() }, 'ucr.event', `${d.no}: ${ev.note || ev.stage}`, 'Event recorded');
  };

  const addDoc = () => {
    if (!doc.no.trim()) return;
    set('docs', [...(d.docs || []), { id: uid(), type: doc.type, no: doc.no.trim(), date: doc.date || undefined, issuer: doc.issuer.trim() || undefined }]);
    setDoc({ ...doc, no: '', date: '', issuer: '' });
  };

  const linkBl = (blId: string) => {
    const newDb: ShipERPDatabase = { ...db, bls: db.bls.map((b) => (b.id === blId ? { ...b, ucr_id: d.id } : b)), audit: [...db.audit] };
    logAudit(newDb, 'bl.ucr_linked', `${db.bls.find((b) => b.id === blId)?.no} → ${d.no}`, user.email);
    onSaveDb(newDb);
  };

  const linkBooking = (bkId: string) => {
    if (!bkId) return;
    const bk = db.bookings.find((b) => b.id === bkId);
    const newDb: ShipERPDatabase = {
      ...db,
      bookings: db.bookings.map((b) => (b.id === bkId ? { ...b, ucr_id: d.id } : b)),
      ucrs: (db.ucrs || []).map((u) =>
        u.id === d.id
          ? { ...d, booking_id: d.booking_id || bkId, shipper: d.shipper || bk?.shipper_name || bk?.customer, consignee: d.consignee || bk?.consignee, ref_id: d.ref_id || bk?.ref_id }
          : u
      ),
      audit: [...db.audit],
    };
    logAudit(newDb, 'booking.ucr_linked', `${bk?.no} → ${d.no}`, user.email);
    onSaveDb(newDb);
  };

  // Document references already captured on the shipping instruction (shown, not copied)
  const siRefs = l.sis.flatMap((s) =>
    [
      ['Commercial invoice', s.invoice_no, s.invoice_date],
      ['Customs declaration (SI)', s.customs_decl_no, s.customs_decl_date],
      ['Export licence', s.export_license_no, ''],
      ['Certificate of origin', s.cert_origin_no, ''],
      ['ACID (SI)', s.acid_no, ''],
      ['UCR (SI)', s.ucr_no, ''],
    ]
      .filter(([, no]) => no)
      .map(([label, no, date]) => ({ label: label as string, no: no as string, date: date as string, src: s.no }))
  );
  const bkCandidates = db.bookings.filter((b) => !l.bookings.some((x) => x.id === b.id) && b.status !== 'cancelled' && !b.ucr_id);
  const refNo = (db.refs || []).find((r) => r.id === d.ref_id)?.no;

  return (
    <div className={`${cardCls} space-y-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] text-[var(--mut)] font-semibold">UCR file {d.no}{refNo ? ` · Ref ${refNo}` : ''}</div>
          <h3 className="text-lg font-bold font-mono text-[var(--ink)] m-0">{d.customs_ucr || 'Customs UCR not recorded'}</h3>
          <div className="text-[11px] text-[var(--mut)]">
            Created {fmtDate(d.created_at)} by {d.created_by || 'system'}
            {d.updated_at ? ` · updated ${fmtDate(d.updated_at)}` : ''}
          </div>
        </div>
        <div className="flex gap-2">
          <button className={primaryBtn} onClick={() => commit(d)} disabled={!!ucrErr && d.scheme !== 'internal' && !!d.customs_ucr}>
            Save
          </button>
          {d.stage === 'closed' || d.stage === 'cancelled' ? (
            <button className={btnCls} onClick={() => commit({ ...d, stage: hint === 'closed' ? 'registered' : hint }, 'UCR reopened')}>Reopen</button>
          ) : (
            <>
              <button className={btnCls} onClick={() => commit({ ...d, stage: 'closed' }, 'UCR closed')}>Close</button>
              <button className={btnCls} onClick={() => commit({ ...d, stage: 'cancelled' }, 'UCR cancelled')}>Cancel UCR</button>
            </>
          )}
          <button className={btnCls} onClick={onClose} aria-label="Close panel">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-400/60 bg-amber-500/5 p-3">
          <div className="text-xs font-bold text-[var(--ink)] mb-1 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Compliance checks (saved data)
          </div>
          <ul className="text-xs m-0 pl-4 space-y-0.5">
            {issues.map((i, k) => (
              <li key={k} className={i.level === 'error' ? 'text-red-500' : 'text-amber-600'}>
                {i.msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Lifecycle stepper */}
      <div>
        <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2">Consignment lifecycle</div>
        <div className="flex flex-wrap gap-1.5">
          {stages.map((s, i) => (
            <button
              key={s.key}
              onClick={() => set('stage', s.key)}
              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                s.key === d.stage
                  ? stageTone(s.key) + ' ring-1 ring-current'
                  : i < curIdx && d.stage !== 'cancelled'
                    ? 'border-[var(--ok)]/50 text-[var(--ok)]'
                    : 'border-[var(--ln)] text-[var(--mut)]'
              }`}
            >
              {i + 1}. {s.label}
            </button>
          ))}
        </div>
        {hint !== (d.stage || 'registered') && stageIndex(hint) > stageIndex(d.stage) && d.stage !== 'cancelled' && (
          <div className="text-[11px] text-[var(--mut)] mt-1.5 flex items-center gap-2">
            <Info className="w-3.5 h-3.5" /> Linked records show <b>{stageLabel(hint)}</b>.
            <button className="underline text-[var(--ac)]" onClick={() => set('stage', hint)}>
              Use it
            </button>
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* Customs reference */}
        <div className="space-y-3">
          <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider">Customs reference</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <F label="Scheme">
              <select className={inputCls} value={d.scheme} onChange={(e) => set('scheme', e.target.value)}>
                {UCR_SCHEMES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </F>
            <F label="Direction">
              <select className={inputCls} value={d.direction} onChange={(e) => set('direction', e.target.value)}>
                <option value="export">Export</option>
                <option value="import">Import</option>
                <option value="cross_trade">Cross trade</option>
              </select>
            </F>
            {d.scheme !== 'acid' && d.scheme !== 'internal' && (
              <F
                label={<>Customs UCR <span className="font-normal">({UCR_SCHEMES.find((s) => s.key === d.scheme)?.hint})</span></>}
                wide
                err={d.customs_ucr ? ucrErr : null}
              >
                <input
                  className={`${inputCls} font-mono`}
                  value={d.customs_ucr || ''}
                  maxLength={d.scheme === 'eg_nafeza' ? 19 : 35}
                  onChange={(e) => set('customs_ucr', e.target.value.toUpperCase().replace(/\s/g, ''))}
                  placeholder={d.scheme === 'eg_nafeza' ? '19 digits from Nafeza' : 'e.g. 6GB123456789000-INV7781'}
                />
                {locked && d.customs_ucr !== row.u.customs_ucr && (
                  <div className="text-[10px] text-amber-600 mt-0.5">
                    Carriers do not accept a UCR change on a submitted Egyptian export booking: cancel and rebook.
                  </div>
                )}
              </F>
            )}
            {d.scheme === 'acid' && (
              <div className="sm:col-span-2 text-[11px] text-[var(--mut)] flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" /> Import into Egypt: the ACID is the consignment key. It is kept on the NAFEZA ACID tab and shown under linked records.
                {onNavigate && (
                  <button className="underline text-[var(--ac)]" onClick={() => onNavigate('acid')}>
                    Open NAFEZA ACID
                  </button>
                )}
              </div>
            )}
            {d.scheme === 'wco' && (
              <div className="sm:col-span-2 rounded-lg border border-dashed border-[var(--ln)] p-2.5">
                <div className="text-[11px] font-semibold text-[var(--mut)] mb-1.5 flex items-center gap-1">
                  <Wand2 className="w-3.5 h-3.5" /> Build WCO UCR (year digit + country + trader ID + reference)
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <input className={inputCls} value={wco.year} onChange={(e) => setWco({ ...wco, year: e.target.value })} placeholder="Year" />
                  <input className={inputCls} value={wco.cc} maxLength={2} onChange={(e) => setWco({ ...wco, cc: e.target.value.toUpperCase() })} placeholder="ISO cc" />
                  <input className={inputCls} value={wco.trader} onChange={(e) => setWco({ ...wco, trader: e.target.value })} placeholder="Trader ID (EORI…)" />
                  <input className={inputCls} value={wco.ref} onChange={(e) => setWco({ ...wco, ref: e.target.value })} placeholder="Trader ref" />
                </div>
                <button
                  className={`${btnCls} mt-2`}
                  disabled={!wco.cc || !wco.trader}
                  onClick={() => set('customs_ucr', buildWcoUcr(Number(wco.year) || new Date().getFullYear(), wco.cc, wco.trader, wco.ref))}
                >
                  Generate
                </button>
              </div>
            )}
          </div>

          <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider pt-2">Parties</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <F label="Shipper / exporter (as registered with the UCR)">
              <input className={inputCls} value={d.shipper || ''} onChange={(e) => set('shipper', e.target.value)} />
            </F>
            <F label={egExport ? 'Exporter tax ID (9 digits, required)' : 'Exporter tax ID / EORI'} err={d.exporter_tax || egExport ? taxErr : null}>
              <input className={`${inputCls} font-mono`} value={d.exporter_tax || ''} onChange={(e) => set('exporter_tax', e.target.value.trim())} />
            </F>
            <F label="Consignee / importer">
              <input className={inputCls} value={d.consignee || ''} onChange={(e) => set('consignee', e.target.value)} />
            </F>
            <F label="Importer tax ID / EORI">
              <input className={`${inputCls} font-mono`} value={d.importer_tax || ''} onChange={(e) => set('importer_tax', e.target.value.trim())} />
            </F>
            <F label="Country of export (ISO)">
              <input className={inputCls} maxLength={2} value={d.origin_country || ''} onChange={(e) => set('origin_country', e.target.value.toUpperCase())} placeholder={l.bookings[0]?.pol.slice(0, 2)} />
            </F>
            <F label="Country of destination (ISO)">
              <input className={inputCls} maxLength={2} value={d.dest_country || ''} onChange={(e) => set('dest_country', e.target.value.toUpperCase())} placeholder={l.bookings[0]?.pod.slice(0, 2)} />
            </F>
            <F label="Customs broker" wide>
              <input className={inputCls} value={d.customs_broker || ''} onChange={(e) => set('customs_broker', e.target.value)} />
            </F>
            <F label="Goods description / notes" wide>
              <input className={inputCls} value={d.desc || ''} onChange={(e) => set('desc', e.target.value)} />
            </F>
          </div>
        </div>

        {/* Declaration + documents */}
        <div className="space-y-3">
          <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider">Customs declaration</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <F label="Declaration type">
              <select className={inputCls} value={d.decl_type || (d.direction === 'import' ? 'import' : 'export')} onChange={(e) => set('decl_type', e.target.value)}>
                <option value="export">Export</option>
                <option value="import">Import</option>
                <option value="transit">Transit</option>
                <option value="re_export">Re-export</option>
              </select>
            </F>
            <F label="Declaration no.">
              <input className={`${inputCls} font-mono`} value={d.decl_no || ''} onChange={(e) => set('decl_no', e.target.value.trim())} />
            </F>
            <F label="Declaration date">
              <DateInput className={inputCls} value={d.decl_date || ''} onChange={(e) => set('decl_date', e.target.value)} />
            </F>
            <F label="Customs office / port">
              <input className={inputCls} value={d.customs_office || ''} onChange={(e) => set('customs_office', e.target.value)} placeholder="e.g. Ain Sokhna, Alexandria, Badr dry port" />
            </F>
            <F label="Customs cleared on">
              <DateInput className={inputCls} value={d.decl_cleared_on || ''} onChange={(e) => set('decl_cleared_on', e.target.value)} />
            </F>
          </div>

          <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider pt-2 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" /> Supporting documents
          </div>
          {siRefs.length > 0 && (
            <div className="text-[11px] text-[var(--mut)]">
              From shipping instruction:{' '}
              {siRefs.map((r, i) => (
                <span key={i} className="inline-block mr-3">
                  {r.label} <span className="font-mono text-[var(--ink)]">{r.no}</span>
                  {r.date ? ` (${fmtDate(r.date)})` : ''} <span className="opacity-70">[{r.src}]</span>
                </span>
              ))}
            </div>
          )}
          <table className="w-full text-xs border-collapse">
            <tbody>
              {(d.docs || []).map((x) => (
                <tr key={x.id} className="border-b border-[var(--ln)]/60">
                  <td className="py-1.5">{UCR_DOC_TYPES.find((t) => t.key === x.type)?.label || x.type}</td>
                  <td className="py-1.5 font-mono">{x.no}</td>
                  <td className="py-1.5">{fmtDate(x.date)}</td>
                  <td className="py-1.5">{x.issuer || ''}</td>
                  <td className="py-1.5">
                    {x.file ? (
                      <a href={x.file.data} download={x.file.name} className="text-[var(--ac)] hover:underline inline-flex items-center gap-1">
                        <Download className="w-3 h-3" /> {x.file.name}
                      </a>
                    ) : (
                      <span className="text-[var(--mut)]">No scan</span>
                    )}
                  </td>
                  <td className="py-1.5 text-right whitespace-nowrap">
                    <label className="inline-flex cursor-pointer mr-2" title="Attach scan (PDF or image, up to 2 MB)" aria-label="Attach scan">
                      <Paperclip className="w-3.5 h-3.5 text-[var(--mut)]" />
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (file.size > 2 * 1024 * 1024) return alert('The file is larger than 2 MB.');
                          const r = new FileReader();
                          r.onload = () =>
                            set('docs', (d.docs || []).map((y) => (y.id === x.id ? { ...y, file: { name: file.name, data: String(r.result) } } : y)));
                          r.readAsDataURL(file);
                        }}
                      />
                    </label>
                    <button onClick={() => set('docs', (d.docs || []).filter((y) => y.id !== x.id))} aria-label="Remove document">
                      <Trash2 className="w-3.5 h-3.5 text-[var(--mut)]" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-5 gap-2">
            <select className={`${inputCls} col-span-2`} value={doc.type} onChange={(e) => setDoc({ ...doc, type: e.target.value })}>
              {UCR_DOC_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <input className={inputCls} placeholder="No." value={doc.no} onChange={(e) => setDoc({ ...doc, no: e.target.value })} />
            <DateInput className={inputCls} value={doc.date} onChange={(e) => setDoc({ ...doc, date: e.target.value })} />
            <button className={btnCls} onClick={addDoc} disabled={!doc.no.trim()}>
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="text-[10px] text-[var(--mut)]">Document changes are kept when you press Save.</div>
        </div>
      </div>

      {/* Linked records */}
      <div>
        <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5" /> Linked records (live from Booking, B/L, NAFEZA ACID, Invoices)
        </div>
        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-semibold mb-1">Bookings</div>
            {l.bookings.length === 0 && <div className="text-[var(--mut)]">None</div>}
            {l.bookings.map((b) => (
              <div key={b.id} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{b.no}</span>
                <span>{b.pol} → {b.pod}</span>
                <span>{b.vessel} {b.voyage_no}</span>
                <span className="capitalize">{b.status}</span>
              </div>
            ))}
            {bkCandidates.length > 0 && (
              <select className={`${inputCls} mt-1.5`} value="" onChange={(e) => linkBooking(e.target.value)}>
                <option value="">Link a booking without UCR…</option>
                {bkCandidates.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.no} · {b.customer}
                  </option>
                ))}
              </select>
            )}
            {onNavigate && (
              <button className="underline text-[var(--ac)] text-[11px] mt-1" onClick={() => onNavigate('bookings')}>
                Open bookings
              </button>
            )}
          </div>
          <div>
            <div className="font-semibold mb-1">Bills of lading</div>
            {l.bls.length === 0 && <div className="text-[var(--mut)]">None yet</div>}
            {l.bls.map((b) => (
              <div key={b.id} className="flex justify-between items-center border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{b.no}</span>
                <span className="capitalize">{b.status}{b.bl_type ? ` · ${b.bl_type.replace('_', ' ')}` : ''}</span>
                <span>{b.on_board_date ? `On board ${fmtDate(b.on_board_date)}` : ''}</span>
                {b.ucr_id !== d.id ? (
                  <button className="underline text-[var(--ac)]" onClick={() => linkBl(b.id)}>
                    Set UCR on B/L
                  </button>
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)]" />
                )}
              </div>
            ))}
          </div>
          <div>
            <div className="font-semibold mb-1">NAFEZA ACID</div>
            {l.acids.length === 0 && !l.bls.some((b) => b.acid_no) && <div className="text-[var(--mut)]">None</div>}
            {l.acids.map((a) => (
              <div key={a.id} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{a.acid || (a.exempt ? 'Exempt' : '—')}</span>
                <span>Importer {a.importer_tax || '—'}</span>
                <span className="capitalize">{a.status.replace('_', ' ')}</span>
              </div>
            ))}
            {l.bls
              .filter((b) => b.acid_no && !l.acids.some((a) => a.bl_id === b.id))
              .map((b) => (
                <div key={b.id} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                  <span className="font-mono">{b.acid_no}</span>
                  <span>on B/L {b.no} (no ACID record)</span>
                </div>
              ))}
          </div>
          <div>
            <div className="font-semibold mb-1">Containers</div>
            {l.containers.length === 0 && <div className="text-[var(--mut)]">None assigned</div>}
            {l.containers.map((c) => (
              <div key={c.no} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{c.no}</span>
                <span>{c.type}</span>
                <span>Seal {c.seal || '—'}</span>
                <span>{c.vgm ? `VGM ${c.vgm} kg` : ''}</span>
                <span className="capitalize">{(c.stage || '').replace('_', ' ')}</span>
              </div>
            ))}
            {l.moves.length > 0 && (
              <div className="text-[10px] text-[var(--mut)] mt-1">
                Last move: {l.moves[0].cno} {l.moves[0].event.replace(/_/g, ' ')} {fmtDate(l.moves[0].date)} {l.moves[0].loc || ''}
              </div>
            )}
          </div>
          <div>
            <div className="font-semibold mb-1">Invoices</div>
            {l.invoices.length === 0 && <div className="text-[var(--mut)]">None</div>}
            {l.invoices.map((i) => (
              <div key={i.id} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{i.no}</span>
                <span>{i.currency} {i.amount}</span>
                <span className="capitalize">{i.status}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="font-semibold mb-1">Shipping instructions</div>
            {l.sis.length === 0 && <div className="text-[var(--mut)]">None</div>}
            {l.sis.map((s) => (
              <div key={s.id} className="flex justify-between border-b border-[var(--ln)]/50 py-1">
                <span className="font-mono">{s.no}</span>
                <span>{s.doc_type.replace('_', ' ')}</span>
                <span className="capitalize">{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Events */}
      <div>
        <div className="text-xs font-bold text-[var(--mut)] uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> Events
        </div>
        <div className="grid sm:grid-cols-5 gap-2 mb-2">
          <select className={inputCls} value={ev.stage} onChange={(e) => setEv({ ...ev, stage: e.target.value as any })}>
            <option value="">(no stage change)</option>
            {stages.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <input className={`${inputCls} sm:col-span-2`} placeholder="Note, e.g. inspection booked, Bosla permit issued" value={ev.note} onChange={(e) => setEv({ ...ev, note: e.target.value })} />
          <input className={inputCls} placeholder="Reference no." value={ev.ref} onChange={(e) => setEv({ ...ev, ref: e.target.value })} />
          <button className={btnCls} onClick={addEvent} disabled={!ev.note.trim() && !ev.stage}>
            <Plus className="w-3.5 h-3.5" /> Record event
          </button>
        </div>
        <table className="w-full text-xs border-collapse">
          <tbody>
            {[...(d.events || [])].reverse().map((e) => (
              <tr key={e.id} className="border-b border-[var(--ln)]/50">
                <td className="py-1 pr-2 whitespace-nowrap text-[var(--mut)]">{fmtDate(e.at)}</td>
                <td className="py-1 pr-2">{e.stage ? <span className={`px-1.5 rounded border text-[10px] ${stageTone(e.stage)}`}>{stageLabel(e.stage)}</span> : ''}</td>
                <td className="py-1 pr-2">{e.note}</td>
                <td className="py-1 pr-2 font-mono">{e.ref || ''}</td>
                <td className="py-1 text-[var(--mut)]">{e.user}</td>
              </tr>
            ))}
            {!(d.events || []).length && (
              <tr>
                <td className="py-1 text-[var(--mut)]">No events recorded.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
