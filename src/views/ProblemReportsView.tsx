import React, { useState } from 'react';
import { Bug, Check, Paperclip, Plus, X } from 'lucide-react';
import type { ProblemReport, ShipERPDatabase, User } from '../types/erp';
import { logAudit, nowIso, uid } from '../services/db';
import { fmtDate } from '../utils/dates';
import { PERMISSION_MODULES } from '../utils/roles';

const TYPES: Record<ProblemReport['type'], string> = {
  ui_ux: 'UI/UX',
  business_logic: 'Business logic',
  syntax_error: 'Syntax error',
  performance: 'Performance',
  other: 'Other',
};
const SEVERITIES: Record<ProblemReport['severity'], string> = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
const STATUSES: Record<ProblemReport['status'], string> = { new: 'New', in_progress: 'In progress', fixed: 'Fixed', closed: 'Closed' };
const ACTIONS = ['Open / view', 'Create', 'Edit', 'Delete / cancel', 'Approve / confirm', 'Print / download', 'Other'];
const SEV_CLS: Record<ProblemReport['severity'], string> = {
  low: 'border-[var(--ln)] text-[var(--mut)]',
  medium: 'border-sky-500/40 text-sky-500 bg-sky-500/10',
  high: 'border-amber-500/40 text-amber-500 bg-amber-500/10',
  critical: 'border-[var(--rd)] text-[var(--rd)] bg-[var(--rd)]/10',
};
const MAX_FILES = 3;
const MAX_BYTES = 2 * 1024 * 1024;

const inputCls = 'w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]';
const labelCls = 'text-xs font-semibold text-[var(--mut)]';

/**
 * Report a problem (everyone) and the reports register (system admin). Testers file what went wrong while
 * trying the system; each report gets a ticket number.
 */
export const ProblemReportsView: React.FC<{
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (d: ShipERPDatabase) => void;
  onNotify?: (m: string) => void;
}> = ({ db, user, onSaveDb, onNotify }) => {
  const isAdmin = user.role === 'admin';
  const blank = { screen: '', action: ACTIONS[0], type: 'business_logic' as ProblemReport['type'], severity: 'medium' as ProblemReport['severity'], description: '', files: [] as ProblemReport['files'] };
  const [f, setF] = useState(blank);
  const [sent, setSent] = useState<string | null>(null);
  const [status, setStatus] = useState<'all' | ProblemReport['status']>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const reports = (db.problems || []).filter((r) => isAdmin || r.reported_by === user.email);

  const addFiles = (list: FileList | null) => {
    const files = Array.from(list || []);
    for (const file of files) {
      if (f.files.length >= MAX_FILES) return alert(`You can add up to ${MAX_FILES} files.`);
      if (!file.type.startsWith('image/')) return alert(`${file.name} is not an image.`);
      if (file.size > MAX_BYTES) return alert(`${file.name} is larger than 2 MB.`);
      const r = new FileReader();
      r.onload = () => setF((p) => ({ ...p, files: [...p.files, { name: file.name, data: String(r.result) }] }));
      r.readAsDataURL(file);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.screen) return alert('Choose the page.');
    if (f.description.trim().length < 10) return alert('Describe the problem in a few words.');
    const d: ShipERPDatabase = { ...db, problems: [...(db.problems || [])] };
    d.seq = { ...(d.seq || {}) };
    const n = (d.seq.BUG || 0) + 1;
    d.seq.BUG = n;
    const no = `BUG-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`;
    d.problems!.unshift({ id: uid(), no, ...f, description: f.description.trim(), status: 'new', reported_by: user.email, reporter: user.name, created_at: nowIso(), created_by: user.email });
    logAudit(d, 'problems.reported', `${no} ${f.screen}: ${TYPES[f.type]} (${SEVERITIES[f.severity]})`, user.email);
    onSaveDb(d);
    setSent(no);
    setF(blank);
  };

  const setReportStatus = (r: ProblemReport, s: ProblemReport['status']) => {
    const d: ShipERPDatabase = { ...db, problems: (db.problems || []).map((x) => (x.id === r.id ? { ...x, status: s, updated_at: nowIso() } : x)) };
    logAudit(d, 'problems.status', `${r.no}: ${STATUSES[s]}`, user.email);
    onSaveDb(d);
    onNotify?.(`${r.no} marked ${STATUSES[s]}.`);
  };

  const rows = reports.filter((r) => status === 'all' || r.status === status);

  return (
    <div className="space-y-6">
      {sent ? (
        <div className="p-6 rounded-2xl border border-[var(--ok)] bg-[var(--ok)]/10 space-y-3">
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2"><Check className="w-5 h-5 text-[var(--ok)]" /> Thank you. Your ticket number is <span className="font-mono">{sent}</span></h3>
          <p className="text-sm text-[var(--mut)]">We received your report.</p>
          <button type="button" onClick={() => setSent(null)} className="px-4 py-2 rounded-lg border border-[var(--ln)] text-sm font-semibold cursor-pointer">Report another problem</button>
        </div>
      ) : (
        <form onSubmit={submit} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2"><Bug className="w-5 h-5 text-[var(--ac)]" /> Report a problem</h3>
            <p className="text-xs text-[var(--mut)] mt-1">Tell us what went wrong. You can write in Arabic or English.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Page *
              <select value={f.screen} onChange={(e) => setF({ ...f, screen: e.target.value })} className={inputCls}>
                <option value="">Choose</option>
                {['Dashboard', ...PERMISSION_MODULES.map((m) => m.label), 'Other'].map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <label className={labelCls}>Action
              <select value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} className={inputCls}>{ACTIONS.map((a) => <option key={a}>{a}</option>)}</select>
            </label>
            <label className={labelCls}>Type of problem
              <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ProblemReport['type'] })} className={inputCls}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className={labelCls}>Severity
              <select value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value as ProblemReport['severity'] })} className={inputCls}>{Object.entries(SEVERITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
          </div>
          <label className={`${labelCls} block`}>Description *
            <textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What did you do, what did you expect, and what happened instead?" className={inputCls} />
          </label>
          <div className="space-y-2">
            <div className={labelCls}>Images (optional, up to {MAX_FILES} files, 2 MB each)</div>
            <div className="flex flex-wrap items-center gap-2">
              {f.files.map((x, i) => (
                <span key={i} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] text-xs">
                  {x.name}
                  <button type="button" aria-label={`Remove ${x.name}`} onClick={() => setF({ ...f, files: f.files.filter((_, j) => j !== i) })} className="cursor-pointer"><X className="w-3 h-3" /></button>
                </span>
              ))}
              <label className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" /> Add files
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              </label>
            </div>
          </div>
          <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 px-5 py-2 text-sm flex items-center gap-2"><Plus className="w-4 h-4" /> Send report</button>
        </form>
      )}

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">{isAdmin ? 'Problem reports' : 'My reports'}</h3>
            <p className="text-xs text-[var(--mut)]">Problems reported by users, newest first.</p>
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs">
            <option value="all">All statuses</option>
            {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                {['Ticket', 'Date', 'Reported by', 'Page / action', 'Type', 'Severity', 'Status', 'Attachments'].map((h) => <th key={h} className="py-2.5 px-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {rows.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)]">No reports</td></tr>}
              {rows.map((r) => (
                <React.Fragment key={r.id}>
                  <tr className="cursor-pointer hover:bg-[var(--ln)]/15" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{r.no}</td>
                    <td className="py-2.5 px-3">{fmtDate(r.created_at)}</td>
                    <td className="py-2.5 px-3">{r.reporter || r.reported_by}</td>
                    <td className="py-2.5 px-3">{r.screen}<div className="text-[10px] text-[var(--mut)]">{r.action}</div></td>
                    <td className="py-2.5 px-3">{TYPES[r.type]}</td>
                    <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${SEV_CLS[r.severity]}`}>{SEVERITIES[r.severity]}</span></td>
                    <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                      {isAdmin ? (
                        <select value={r.status} onChange={(e) => setReportStatus(r, e.target.value as ProblemReport['status'])} className="px-2 py-1 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs">
                          {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      ) : STATUSES[r.status]}
                    </td>
                    <td className="py-2.5 px-3">{r.files.length ? `${r.files.length} file${r.files.length > 1 ? 's' : ''}` : '-'}</td>
                  </tr>
                  {openId === r.id && (
                    <tr>
                      <td colSpan={8} className="px-3 py-3 bg-[var(--bg)]">
                        <p className="whitespace-pre-wrap text-sm text-[var(--ink)] m-0">{r.description}</p>
                        {r.files.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-2">
                            {r.files.map((x, i) => <a key={i} href={x.data} download={x.name} title={x.name}><img src={x.data} alt={x.name} className="h-20 rounded border border-[var(--ln)]" /></a>)}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
