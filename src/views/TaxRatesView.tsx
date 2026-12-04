import React, { useState } from 'react';
import { QuickSelect } from '../components/MasterForm';
import { TaxRate } from '../types/erp';
import { TAX_KINDS, checkTaxRate, ratesOn } from '../utils/taxRates';
import { fmtDate } from '../utils/dates';
import { DateInput } from '../components/DateInput';
import { LedgerPanelProps, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { Edit3, Plus, X } from 'lucide-react';

const today = () => new Date().toISOString().slice(0, 10);
const kindLabel = (k: TaxRate['kind']) => TAX_KINDS.find((t) => t.value === k)?.label || k;
const dayBefore = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

/** Accounting › Tax rates: the line keeps VAT, income tax and withholding rates itself, each valid from a date. */
export const TaxRatesView: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const rates = (db.taxrates || []).slice().sort((a, b) => a.kind.localeCompare(b.kind) || b.from.localeCompare(a.from));
  const blank = (): TaxRate => ({ id: '', name: '', kind: 'vat', rate: '', from: today(), to: '', acct_code: '', is_default: true, active: true, notes: '', created_at: '' });
  const [f, setF] = useState<TaxRate | null>(null);
  const [supersede, setSupersede] = useState(true);
  const [error, setError] = useState('');
  const asOf = today();
  const inUse = new Set(TAX_KINDS.map((k) => ratesOn(db, k.value, asOf)[0]?.id).filter(Boolean));
  const taxAccts = (db.acct || []).filter((a) => !a.is_group && a.code);

  /** Default rate of the same kind still open when the new one starts: it gets an end date the day before. */
  const previous = f && !f.id && f.is_default ? (db.taxrates || []).find((o) => o.kind === f.kind && o.is_default && o.active && o.from < f.from && (!o.to || o.to >= f.from)) : undefined;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f) return;
    setError('');
    let list = db.taxrates || [];
    if (previous && supersede) list = list.map((o) => (o.id === previous.id ? { ...o, to: dayBefore(f.from) } : o));
    const now = new Date().toISOString();
    const rec: TaxRate = { ...f, name: f.name.trim(), rate: String(Number(f.rate)), to: f.to || undefined, acct_code: f.acct_code || undefined, notes: f.notes || undefined, id: f.id || `tax-${Date.now().toString(36)}`, created_at: f.created_at || now, created_by: f.created_by || user.email };
    const err = checkTaxRate({ ...db, taxrates: list }, rec);
    if (err) return setError(err);
    const next = f.id ? list.map((o) => (o.id === f.id ? rec : o)) : [...list, rec];
    onSaveDb({
      ...db,
      taxrates: next,
      audit: [{ at: now, user: user.email, action: f.id ? 'tax_rate.edited' : 'tax_rate.created', detail: `${rec.name} ${rec.rate}% from ${rec.from}` }, ...(db.audit || [])].slice(0, 200),
    });
    onNotify?.(`${rec.name} ${rec.rate}% saved.`);
    setF(null);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {TAX_KINDS.filter((k) => ['vat', 'income', 'withholding'].includes(k.value)).map((k) => {
          const r = ratesOn(db, k.value, asOf)[0];
          return (
            <div key={k.value} className={`${cardCls} !p-4`}>
              <div className="text-[10px] uppercase font-bold text-[var(--mut)]">{k.label} today</div>
              <div className="text-2xl font-black font-mono text-[var(--ink)]">{r ? `${r.rate}%` : '—'}</div>
              <div className="text-[11px] text-[var(--mut)]">{r ? `${r.name}, since ${fmtDate(r.from)}` : 'No rate in force'}</div>
            </div>
          );
        })}
      </div>

      {canWrite && !f && (
        <button onClick={() => { setF(blank()); setError(''); setSupersede(true); }} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> New tax rate</button>
      )}

      {f && (
        <form onSubmit={save} className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">{f.id ? `Edit ${f.name}` : 'New tax rate'}</h3>
            <button type="button" onClick={() => setF(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={`${labelCls} sm:col-span-2`}>Name *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} placeholder="e.g. VAT standard rate" /></label>
            <label className={labelCls}>Tax type<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as TaxRate['kind'] })} className={inputCls}>{TAX_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
            <label className={labelCls}>Rate % *<input type="number" step="0.01" min="0" max="100" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Applies from *<DateInput value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Applies until<DateInput value={f.to || ''} onChange={(e) => setF({ ...f, to: e.target.value })} className={inputCls} placeholder="open" /></label>
            <label className={labelCls}>Ledger account<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts', initial: { type: 'liabilities' }, value: (a) => String(a.code) }} value={f.acct_code || ''} onChange={(qv) => setF({ ...f, acct_code: qv })} className={inputCls}><option value="">—</option>{taxAccts.map((a) => <option key={a.id} value={a.code}>{a.code} {a.name}</option>)}</QuickSelect></label>
            <label className={labelCls}>Notes<input value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} className={inputCls} placeholder="Law / decree reference" /></label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-[var(--ink)]">
            <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.is_default} onChange={(e) => setF({ ...f, is_default: e.target.checked })} /> Default {kindLabel(f.kind)} rate (used automatically on new documents)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label>
          </div>
          {previous && (
            <label className="flex items-center gap-2 text-xs p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-[var(--ink)]">
              <input type="checkbox" checked={supersede} onChange={(e) => setSupersede(e.target.checked)} />
              Replace "{previous.name}" ({previous.rate}%): it ends on {fmtDate(f.from ? dayBefore(f.from) : '')}. Documents dated before then keep {previous.rate}%.
            </label>
          )}
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Save rate</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      <div className={cardCls}>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Name</th><th className={thCls}>Type</th><th className={`${thCls} text-right`}>Rate</th><th className={thCls}>From</th><th className={thCls}>Until</th><th className={thCls}>Account</th><th className={thCls}>Status</th>{canWrite && <th className={`${thCls} text-right`}>Actions</th>}</tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {rates.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No tax rates.</td></tr>}
            {rates.map((t) => (
              <tr key={t.id} className={t.active ? '' : 'opacity-50'}>
                <td className="py-2.5 px-3 font-semibold">{t.name}{t.is_default && <span className="ml-2 text-[9px] font-bold uppercase text-[var(--ac)]">default</span>}{t.notes && <div className="text-[10px] text-[var(--mut)] font-normal">{t.notes}</div>}</td>
                <td className="py-2.5 px-3">{kindLabel(t.kind)}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold">{t.rate}%</td>
                <td className="py-2.5 px-3">{fmtDate(t.from)}</td>
                <td className="py-2.5 px-3">{t.to ? fmtDate(t.to) : 'open'}</td>
                <td className="py-2.5 px-3 font-mono">{t.acct_code || '—'}</td>
                <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${inUse.has(t.id) ? 'bg-emerald-500/15 text-emerald-500' : !t.active ? 'bg-slate-500/15 text-slate-400' : t.from > asOf ? 'bg-sky-500/15 text-sky-500' : 'bg-slate-500/15 text-slate-400'}`}>{inUse.has(t.id) ? 'In force' : !t.active ? 'Inactive' : t.from > asOf ? 'Future' : t.to && t.to < asOf ? 'Ended' : 'Available'}</span></td>
                {canWrite && <td className="py-2.5 px-3 text-right"><button onClick={() => { setF({ ...t, to: t.to || '' }); setError(''); }} className={btnGhost}><Edit3 className="w-3 h-3 inline" /> Edit</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">
          When a rate changes, add the new rate with its start date: the old one is ended the day before. Invoices, bills, notes and fees take the default rate in force on their own date, and the rate stays editable on each document. Profit reports use the corporate income tax rate in force at the end of the period.
        </p>
      </div>
    </div>
  );
};
