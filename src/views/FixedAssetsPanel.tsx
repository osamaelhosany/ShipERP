import React, { useState } from 'react';
import { AvailableBalance } from '../components/AvailableBalance';
import { QuickSelect } from '../components/MasterForm';
import { FixedAsset } from '../types/erp';
import { toMinor } from '../utils/calculations';
import { fmtMoney, isMoneyAccount, normalizeAccountType, sysAccount } from '../utils/ledger';
import { fmtDate } from '../utils/dates';
import { DateInput } from '../components/DateInput';
import { accumulated, depreciationDue, disposeAsset, netBookValue, registerAsset, runDepreciation, schedule } from '../utils/assets';
import { LedgerPanelProps, accountLabel, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { AccountOptions } from './TreasuryViews';
import { Plus, X } from 'lucide-react';

const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const prevMonth = () => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};
const fmtMonth = (ym: string) => (ym ? `${ym.slice(5, 7)}/${ym.slice(0, 4)}` : '');

const CATEGORIES = ['Containers', 'Chassis & trailers', 'Vehicles', 'Cranes & handling equipment', 'IT equipment', 'Furniture & fixtures', 'Office equipment', 'Buildings', 'Leasehold improvements', 'Vessels'];
/** Typical useful lives (months) used to pre-fill the form; they can be changed. */
const LIFE: Record<string, number> = { Containers: 180, 'Chassis & trailers': 120, Vehicles: 60, 'Cranes & handling equipment': 120, 'IT equipment': 36, 'Furniture & fixtures': 60, 'Office equipment': 60, Buildings: 600, 'Leasehold improvements': 60, Vessels: 300 };

export const FixedAssetsPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const costAccts = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'fixed_assets' && !a.is_group && !a.sys);
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group);
  const payFrom = (db.acct || []).filter((a) => !a.is_group && (isMoneyAccount(a) || ['accounts_payable', 'equity'].includes(normalizeAccountType(a.type, a))));
  const blank = { name: '', category: CATEGORIES[0], location: '', serial: '', acquired: today(), dep_start: '', cost: '', salvage: '0', life_months: String(LIFE[CATEGORIES[0]]), method: 'straight_line' as FixedAsset['method'], asset_acct: costAccts[0]?.id || '', currency: 'EGP', opening_accum: '', paid_from: '', notes: '' };
  const [f, setF] = useState(blank);
  const [show, setShow] = useState(false);
  const [runTo, setRunTo] = useState(prevMonth());
  const [open, setOpen] = useState<string | null>(null);
  const [disp, setDisp] = useState<{ id: string; date: string; proceeds: string; acct: string } | null>(null);
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const [error, setError] = useState('');
  const assets = (db.assets || []).filter((a) => (filter === 'all' || a.status === 'active') && (selectedBranch === 'all' || !a.branch_id || a.branch_id === selectedBranch));
  const due = (db.assets || []).filter((a) => a.status === 'active').map((a) => ({ a, d: depreciationDue(db, a, runTo) })).filter((x) => x.d.amount > 0);
  const dueTotal = due.reduce((s, x) => s + x.d.amount, 0);
  const totals = (db.assets || []).filter((a) => a.status === 'active').reduce(
    (t, a) => {
      const nbv = netBookValue(db, a);
      const acc = accumulated(a);
      return { cost: t.cost + nbv + acc, acc: t.acc + acc, nbv: t.nbv + nbv };
    },
    { cost: 0, acc: 0, nbv: 0 }
  );
  const run = (fn: () => void) => {
    setError('');
    try {
      fn();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(m);
      onNotify?.(m);
    }
  };
  const branch_id = selectedBranch === 'all' ? undefined : selectedBranch;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => {
      const r = registerAsset(
        db,
        { ...f, life_months: parseInt(f.life_months, 10) || 0, dep_start: f.dep_start || undefined, paid_from: f.paid_from || undefined, opening_accum: f.opening_accum || undefined, notes: f.notes || undefined, branch_id },
        user.email
      );
      onSaveDb(r.db);
      onNotify?.(`${r.asset.no} registered.`);
      setF({ ...blank, asset_acct: f.asset_acct });
      setShow(false);
    });
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          ['Cost of assets in use', totals.cost],
          ['Accumulated depreciation', totals.acc],
          ['Net book value', totals.nbv],
        ].map(([l, v]) => (
          <div key={l as string} className={`${cardCls} !p-4`}>
            <div className="text-[10px] uppercase font-bold text-[var(--mut)]">{l}</div>
            <div className="text-lg font-black font-mono text-[var(--ink)]">EGP {fmtMoney(v as number)}</div>
          </div>
        ))}
      </div>

      {canWrite && (
        <div className={`${cardCls} flex flex-wrap items-end gap-3`}>
          <div className="flex-1 min-w-[220px]">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Monthly depreciation</h3>
            <p className="text-[11px] text-[var(--mut)] m-0">
              Posts one entry at month end: Dr {sysAccount(db, 'depreciation')?.code} Depreciation expense / Cr {sysAccount(db, 'accum_dep')?.code} Accumulated depreciation.
              {due.length > 0 ? ` ${due.length} asset${due.length === 1 ? '' : 's'} due, EGP ${fmtMoney(dueTotal)}.` : ' Nothing due up to this month.'}
            </p>
          </div>
          <label className={labelCls}>Up to month<input type="month" value={runTo} max={thisMonth()} onChange={(e) => setRunTo(e.target.value)} className={inputCls} /></label>
          <button disabled={!due.length} onClick={() => run(() => { const r = runDepreciation(db, runTo, user.email, branch_id); onSaveDb(r.db); onNotify?.(`${r.no}: depreciation of EGP ${fmtMoney(r.total)} posted for ${r.count} asset${r.count === 1 ? '' : 's'}.`); })} className={`${btnPrimary} disabled:opacity-40`}>Post depreciation</button>
          {!show && <button onClick={() => setShow(true)} className={btnGhost}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> Register asset</button>}
        </div>
      )}

      {show && (
        <form onSubmit={submit} className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between"><h3 className="text-base font-bold text-[var(--ink)] m-0">Register a fixed asset</h3><button type="button" onClick={() => setShow(false)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button></div>
          {costAccts.length === 0 && <p className="text-xs text-amber-500 m-0">Add an account of type Fixed assets in the chart of accounts first (for example 1610 Containers).</p>}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={`${labelCls} sm:col-span-2`}>Asset name *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} placeholder="e.g. 20 x 40HC dry containers" /></label>
            <label className={labelCls}>Category<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, life_months: String(LIFE[e.target.value] || f.life_months) })} className={inputCls}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className={labelCls}>Cost account *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts', initial: { type: 'fixed_assets' } }} value={f.asset_acct} onChange={(qv) => setF({ ...f, asset_acct: qv })} className={inputCls}>{costAccts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect></label>
            <label className={labelCls}>Serial / tag no.<input value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Location<input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Acquired on *<DateInput value={f.acquired} onChange={(e) => setF({ ...f, acquired: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Depreciate from<DateInput value={f.dep_start} onChange={(e) => setF({ ...f, dep_start: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Currency<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={f.currency} onChange={(qv) => setF({ ...f, currency: qv })} className={inputCls}>{(db.rates || []).map((r) => <option key={r.code}>{r.code}</option>)}</QuickSelect></label>
            <label className={labelCls}>Cost *<input type="number" step="0.01" min="0" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Salvage value<input type="number" step="0.01" min="0" value={f.salvage} onChange={(e) => setF({ ...f, salvage: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Useful life (months) *<input type="number" min="1" value={f.life_months} onChange={(e) => setF({ ...f, life_months: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Method<select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as FixedAsset['method'] })} className={inputCls}><option value="straight_line">Straight line</option><option value="declining">Declining balance (double)</option></select></label>
            <label className={`${labelCls} sm:col-span-2`}>Paid from / purchase posting<select value={f.paid_from} onChange={(e) => setF({ ...f, paid_from: e.target.value })} className={inputCls}><option value="">Already on the books (no posting)</option><AccountOptions accounts={payFrom} /></select>{f.paid_from && <AvailableBalance db={db} acct={payFrom.find((a) => a.id === f.paid_from)} amount={f.cost} />}</label>
            <label className={labelCls}>Opening accum. depreciation (EGP)<input type="number" step="0.01" min="0" value={f.opening_accum} onChange={(e) => setF({ ...f, opening_accum: e.target.value })} className={`${inputCls} font-mono`} placeholder="For assets taken over" /></label>
            <label className={labelCls}>Notes<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={inputCls} /></label>
          </div>
          {toMinor(f.cost) > 0 && parseInt(f.life_months, 10) > 0 && f.method === 'straight_line' && (
            <p className="text-[11px] text-[var(--mut)] m-0">Monthly charge about {f.currency} {fmtMoney(Math.round((toMinor(f.cost) - toMinor(f.salvage || 0)) / parseInt(f.life_months, 10)))} over {Math.round(parseInt(f.life_months, 10) / 12 * 10) / 10} years.</p>
          )}
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Register asset</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      <div className={cardCls}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Fixed asset register</h3>
          <select value={filter} onChange={(e) => setFilter(e.target.value as 'active' | 'all')} className={`${inputCls} !w-auto`}><option value="active">In use</option><option value="all">All, including disposed</option></select>
        </div>
        {error && !show && <p className="text-xs font-semibold text-red-500 mt-0">{error}</p>}
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Asset no.</th><th className={thCls}>Name</th><th className={thCls}>Acquired</th><th className={`${thCls} text-right`}>Cost (EGP)</th><th className={`${thCls} text-right`}>Accumulated</th><th className={`${thCls} text-right`}>Net book value</th><th className={thCls}>Depreciated to</th><th className={thCls}>Status</th><th className={`${thCls} text-right`}>Actions</th></tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {assets.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-[var(--mut)] italic">No fixed assets registered.</td></tr>}
            {assets.map((a) => {
              const nbv = netBookValue(db, a);
              const acc = accumulated(a);
              const rows = open === a.id ? schedule(db, a) : [];
              return (
                <React.Fragment key={a.id}>
                  <tr>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{a.no}</td>
                    <td className="py-2.5 px-3 font-semibold">{a.name}<div className="text-[10px] text-[var(--mut)] font-normal">{[a.category, a.serial, a.location].filter(Boolean).join(' · ')}</div></td>
                    <td className="py-2.5 px-3">{fmtDate(a.acquired)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(nbv + acc)}{a.currency !== 'EGP' && <div className="text-[10px] text-[var(--mut)]">{a.currency} {a.cost}</div>}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(acc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(nbv)}</td>
                    <td className="py-2.5 px-3">{a.dep_to ? fmtMonth(a.dep_to) : '—'}<div className="text-[10px] text-[var(--mut)]">{a.method === 'straight_line' ? 'Straight line' : 'Declining'}, {a.life_months} mo</div></td>
                    <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${a.status === 'active' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}>{a.status === 'active' ? 'In use' : `Disposed ${fmtDate(a.disposed_on)}`}</span></td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button onClick={() => setOpen(open === a.id ? null : a.id)} className={`${btnGhost} mr-1`}>{open === a.id ? 'Hide schedule' : 'Schedule'}</button>
                      {canWrite && a.status === 'active' && <button onClick={() => setDisp({ id: a.id, date: today(), proceeds: '0', acct: money[0]?.id || '' })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Dispose</button>}
                    </td>
                  </tr>
                  {disp?.id === a.id && (
                    <tr>
                      <td colSpan={9} className="py-3 px-3 bg-red-500/5">
                        <div className="flex flex-wrap items-end gap-3">
                          <label className={labelCls}>Disposal date<DateInput value={disp.date} onChange={(e) => setDisp({ ...disp, date: e.target.value })} className={inputCls} /></label>
                          <label className={labelCls}>Sale proceeds<input type="number" step="0.01" min="0" value={disp.proceeds} onChange={(e) => setDisp({ ...disp, proceeds: e.target.value })} className={`${inputCls} font-mono`} /></label>
                          {toMinor(disp.proceeds) > 0 && <label className={labelCls}>Received into<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={disp.acct} onChange={(qv) => setDisp({ ...disp, acct: qv })} className={inputCls}>{money.map((m) => <option key={m.id} value={m.id}>{accountLabel(m)}</option>)}</QuickSelect></label>}
                          <button onClick={() => run(() => { onSaveDb(disposeAsset(db, a.id, disp.date, disp.proceeds || '0', toMinor(disp.proceeds) > 0 ? disp.acct : undefined, user.email)); onNotify?.(`${a.no} disposed; gain or loss posted.`); setDisp(null); })} className={btnPrimary}>Post disposal</button>
                          <button onClick={() => setDisp(null)} className={btnGhost}>Cancel</button>
                          <span className="text-[10px] text-[var(--mut)]">Depreciation must be posted up to the disposal month. The gain or loss goes to {sysAccount(db, 'asset_disposal')?.code} Gain / loss on disposal.</span>
                        </div>
                      </td>
                    </tr>
                  )}
                  {open === a.id && (
                    <tr>
                      <td colSpan={9} className="py-3 px-3 bg-[var(--bg)]">
                        <div className="max-h-72 overflow-y-auto">
                          <table className="w-full text-[11px]">
                            <thead><tr className="text-[var(--mut)] text-left"><th className={thCls}>Month</th><th className={`${thCls} text-right`}>Charge</th><th className={`${thCls} text-right`}>Accumulated</th><th className={`${thCls} text-right`}>Net book value</th><th className={thCls}>Posted</th></tr></thead>
                            <tbody>
                              {rows.map((r) => (
                                <tr key={r.month} className={r.posted ? 'text-[var(--mut)]' : ''}>
                                  <td className="py-1 px-3">{fmtMonth(r.month)}</td>
                                  <td className="py-1 px-3 text-right font-mono">{fmtMoney(r.charge)}</td>
                                  <td className="py-1 px-3 text-right font-mono">{fmtMoney(r.accumulated)}</td>
                                  <td className="py-1 px-3 text-right font-mono">{fmtMoney(r.nbv)}</td>
                                  <td className="py-1 px-3">{r.posted ? '✓' : ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
