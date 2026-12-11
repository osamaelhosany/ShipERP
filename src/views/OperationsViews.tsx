import React, { useState } from 'react';
import { ShipERPDatabase, User, ReferenceItem, ContainerMove, FeeTariff, FeeLogItem, BillOfLading } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { calculateNetProfit, toMinor, fromMinor, convertToEgp } from '../utils/calculations';
import { ViewKey } from '../components/Sidebar';
import { MasterSelect, QuickSelect } from '../components/MasterForm';
import { masterOptions } from '../utils/masterData';
import { 
  FolderKanban, BarChart3, Container, Wrench, 
  Plus, CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck, Trash2, Edit3, X, Info, Search
} from 'lucide-react';
import {
  MOVE_EVENTS, MOVE_CONDITIONS, MoveDraft, draftFromMove, locationName, moveBillingLinks,
  moveSoftLinks, validateMove, moveFromDraft, diffMove, normCno,
} from '../utils/containerMoves';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

interface OperationsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (view: ViewKey) => void;
}

/* 1–2. REFERENCES & REFERENCE PROFITABILITY: see ReferenceViews.tsx */
export { ReferencesView, RefReportView } from './ReferenceViews';

/* 3. UCR TRACKING VIEW lives in ./UcrView.tsx */

/* ----------------------------------------------------
   4. CONTAINER STORAGE & AUDIT VIEW
---------------------------------------------------- */
export const StorageView: React.FC<OperationsViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const readOnly = user.role === 'viewer';
  const today = new Date().toISOString().slice(0, 10);
  const blankDraft = (): MoveDraft => ({
    cno: '',
    ctype: '40HC',
    event: 'gate_in',
    date: today,
    loc: masterOptions(db, 'storage_locations')[0]?.value || '',
    seal: '',
    cond: 'normal',
    note: '',
  });

  const [draft, setDraft] = useState<MoveDraft>(blankDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [armDelete, setArmDelete] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ cno: string; uses: string[] } | null>(null);
  const [query, setQuery] = useState('');

  const cmoves = db.cmoves || [];
  const editing = editingId ? cmoves.find((m) => m.id === editingId) : undefined;
  const editingBilled = editing ? moveBillingLinks(db, editing) : [];
  const locked = editingBilled.length > 0;
  const v = validateMove(db, draft, editingId, today);
  const err = showErrors ? v.errors : {};

  const set = <K extends keyof MoveDraft>(k: K, val: MoveDraft[K]) => setDraft((d) => ({ ...d, [k]: val }));

  const resetForm = () => {
    setDraft(blankDraft());
    setEditingId(null);
    setShowErrors(false);
  };

  const startEdit = (m: ContainerMove) => {
    setEditingId(m.id);
    setDraft(draftFromMove(db, m));
    setShowErrors(false);
    setBlocked(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (Object.keys(v.errors).length) {
      setShowErrors(true);
      return;
    }
    if (editing) {
      const updated = moveFromDraft(draft, user.email, editing);
      if (locked) {
        // Billed: container, event and date feed the storage / D&D charge and stay as invoiced.
        updated.cno = editing.cno;
        updated.event = editing.event;
        updated.date = editing.date;
      }
      const changes = diffMove(db, editing, updated);
      const next = { ...db, cmoves: cmoves.map((m) => (m.id === editing.id ? updated : m)) };
      logAudit(next, 'storage.move.updated', `${updated.cno} (${updated.event}, ${fmtDate(updated.date)}): ${changes}`, user.email);
      onSaveDb(next);
      onNotify?.(`Container ${updated.cno} move updated.`);
    } else {
      const created = moveFromDraft(draft, user.email, undefined, uid(), nowIso());
      const next = { ...db, cmoves: [created, ...cmoves] };
      logAudit(next, 'storage.move.added', `${created.cno} -> ${created.event} at ${created.loc} on ${fmtDate(created.date)}`, user.email);
      onSaveDb(next);
      onNotify?.(`Container ${created.cno} event logged!`);
    }
    resetForm();
  };

  const handleDelete = (m: ContainerMove) => {
    if (readOnly) return;
    const billed = moveBillingLinks(db, m);
    if (billed.length) {
      setBlocked({ cno: m.cno, uses: billed });
      setArmDelete(null);
      return;
    }
    if (armDelete !== m.id) {
      setArmDelete(m.id);
      setBlocked(null);
      setTimeout(() => setArmDelete((cur) => (cur === m.id ? null : cur)), 4000);
      return;
    }
    const links = moveSoftLinks(db, m);
    const next = { ...db, cmoves: cmoves.filter((x) => x.id !== m.id) };
    logAudit(
      next,
      'storage.move.deleted',
      `${m.cno} ${m.event} at ${locationName(db, m.loc)} on ${fmtDate(m.date)}${links.length ? ` (was linked to ${links.join(', ')})` : ''}`,
      user.email,
    );
    onSaveDb(next);
    if (editingId === m.id) resetForm();
    setArmDelete(null);
    onNotify?.(`Container ${m.cno} move deleted.`);
  };

  const q = query.trim().toUpperCase();
  const rows = q
    ? cmoves.filter((m) => [m.cno, m.event, locationName(db, m.loc), m.seal, m.date].some((x) => String(x || '').toUpperCase().includes(q)))
    : cmoves;

  const inputCls = (bad?: string) =>
    `w-full mt-1 px-3 py-2 border rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] disabled:opacity-60 ${bad ? 'border-[var(--rd)]' : 'border-[var(--ln)]'}`;
  const FieldErr = ({ k }: { k: keyof MoveDraft }) =>
    err[k] ? <span className="block mt-1 text-[11px] font-normal text-[var(--rd)]">{err[k]}</span> : null;

  const locOptions = masterOptions(db, 'storage_locations', draft.loc || undefined);
  const editingLinks = editing ? moveSoftLinks(db, editing) : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 2xl:grid-cols-3 gap-4">
        {!readOnly && (
        <form
          onSubmit={handleSave}
          noValidate
          className={`p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm 2xl:col-span-1 space-y-3 ${editing ? 'ring-2 ring-[var(--ac)]/50' : ''}`}
        >
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Container className="w-5 h-5 text-[var(--ac)]" /> {editing ? `Edit move: ${editing.cno}` : 'Gate & Yard Move Log'}
          </h3>

          {locked && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-xs text-[var(--ink)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <span>Billed on {editingBilled.join(', ')}. Container no., event and date are locked; credit the charge first to change them.</span>
            </div>
          )}
          {editing && editingLinks.length > 0 && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-xs text-[var(--mut)]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Linked to {editingLinks.join(', ')}.</span>
            </div>
          )}

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Container Prefix & Number
            <input
              type="text"
              placeholder="e.g. MSKU9281727"
              list="equipment-register-list"
              value={draft.cno}
              disabled={locked}
              onChange={(e) => {
                const val = e.target.value;
                const known = (db.m?.containers || []).find((c) => String(c.no).toUpperCase() === normCno(val));
                setDraft((d) => ({ ...d, cno: val, ctype: known?.type ? String(known.type) : d.ctype }));
              }}
              className={`${inputCls(err.cno)} font-mono uppercase`}
            />
            <datalist id="equipment-register-list">
              {masterOptions(db, 'containers').map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </datalist>
            <FieldErr k="cno" />
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Container Type
            <MasterSelect
              db={db}
              user={user}
              onSaveDb={onSaveDb}
              onNotify={onNotify}
              category="container_types"
              value={draft.ctype}
              onChange={(val) => set('ctype', val)}
              className={inputCls(err.ctype)}
            />
            <FieldErr k="ctype" />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Movement Event
              <select value={draft.event} disabled={locked} onChange={(e) => set('event', e.target.value as ContainerMove['event'])} className={inputCls()}>
                {MOVE_EVENTS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Move Date
              <DateInput value={draft.date} max={today} disabled={locked} onChange={(e) => set('date', e.target.value)} className={inputCls(err.date)} />
              <FieldErr k="date" />
            </label>
          </div>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Yard Location / Terminal
            <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'storage_locations', value: (l) => String(l.name) }} value={draft.loc} onChange={(qv) => set('loc', qv)} className={inputCls(err.loc)}>
              <option value="">Select a storage location</option>
              {locOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </QuickSelect>
            <FieldErr k="loc" />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Customs Seal No.
              <input type="text" value={draft.seal} onChange={(e) => set('seal', e.target.value)} className={`${inputCls()} font-mono uppercase`} />
            </label>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Condition (EIR)
              <select value={draft.cond} onChange={(e) => set('cond', e.target.value as MoveDraft['cond'])} className={inputCls()}>
                {MOVE_CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Remarks
            <textarea value={draft.note} rows={2} onChange={(e) => set('note', e.target.value)} className={inputCls()} />
          </label>

          {v.warnings.length > 0 && (
            <ul className="m-0 pl-4 text-[11px] text-amber-600 space-y-0.5">
              {v.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}

          <div className="flex gap-2">
            {editing && (
              <button type="button" onClick={resetForm} className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-[var(--ln)] text-sm text-[var(--ink)] py-2">
                <X className="w-4 h-4" /> Cancel
              </button>
            )}
            <button type="submit" className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 transition-opacity py-2 text-sm">
              {editing ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editing ? 'Save changes' : 'Save Container Movement'}
            </button>
          </div>
        </form>
        )}

        <div className={`p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4 ${readOnly ? '2xl:col-span-3' : '2xl:col-span-2'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Depot Movement History & Equipment Tracking</h3>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mut)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search container, location, seal"
                aria-label="Search container moves"
                className="pl-8 pr-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]"
              />
            </div>
          </div>
          {blocked && (
            <div className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-[var(--rd)]/50 bg-[var(--rd)]/10 text-xs text-[var(--ink)]">
              <span>
                Can't delete this {blocked.cno} move: storage charges are billed on {blocked.uses.join(', ')}. Issue a credit note first, or edit the
                remarks instead.
              </span>
              <button type="button" onClick={() => setBlocked(null)} className="text-[var(--mut)]" aria-label="Dismiss">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2.5 px-3 font-semibold text-left">Container No.</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Type</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Event</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Yard Location</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Seal No.</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Cond.</th>
                  <th className="py-2.5 px-3 font-semibold text-left">Date / By</th>
                  {!readOnly && <th className="py-2.5 px-3 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={readOnly ? 7 : 8} className="py-4 px-3 text-[var(--mut)]">
                      {cmoves.length ? 'No moves match your search.' : 'No container moves yet. Record the first one on the left.'}
                    </td>
                  </tr>
                )}
                {rows.map((m) => {
                  const billed = moveBillingLinks(db, m).length > 0;
                  const links = moveSoftLinks(db, m);
                  return (
                  <tr key={m.id} className={editingId === m.id ? 'bg-[var(--ac)]/10' : ''}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ink)]">
                      {m.cno}
                      {billed && <span title="Storage charges billed" className="block text-[9px] font-bold text-amber-500">BILLED</span>}
                    </td>
                    <td className="py-2.5 px-3"><span className="inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold border-[var(--ln)] text-[var(--ink)]">{m.ctype || '20GP'}</span></td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                        m.event === 'gate_in' ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : m.event === 'load_vessel' ? 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10' : 'border-[var(--ln)] text-[var(--ink)]'
                      }`}>
                        {m.event.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">{locationName(db, m.loc) || '—'}</td>
                    <td className="py-2.5 px-3 font-mono">{m.seal || '—'}</td>
                    <td className="py-2.5 px-3" title={m.note || ''}>{m.cond || '—'}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {fmtDate(m.date)}
                      <span className="block text-[10px] text-[var(--mut)]">{m.by || '—'}</span>
                    </td>
                    {!readOnly && (
                      <td className="py-1.5 px-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(m)}
                            title="Edit"
                            aria-label={`Edit ${m.cno} move`}
                            className="flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            title={armDelete === m.id && links.length ? `Linked to ${links.join(', ')}` : billed ? 'Billed: cannot delete' : 'Delete'}
                            aria-label={armDelete === m.id ? `Confirm delete ${m.cno} move` : `Delete ${m.cno} move`}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md border whitespace-nowrap ${
                              armDelete === m.id ? 'bg-[var(--rd)] text-white border-[var(--rd)]' : 'border-[var(--ln)] text-[var(--rd)]'
                            } ${billed ? 'opacity-50' : ''}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {armDelete === m.id && (links.length ? `Confirm (linked to ${links.join(', ')})` : 'Confirm')}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="text-[10px] text-[var(--mut)]">{rows.length} of {cmoves.length} shown</div>
        </div>
      </div>
    </div>
  );
};

// Amend & cancel fees moved to ./FeesView.tsx
export { FeesView } from './FeesView';
