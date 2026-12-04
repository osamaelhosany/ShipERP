import React, { useState } from 'react';
import { AccountItem } from '../types/erp';
import { toMinor } from '../utils/calculations';
import { ACCOUNT_TYPES, LedgerError, accountBalance, descendantIds, fmtMoney, fxRate, isDebitNormal, isMoneyAccount, normalizeAccountType, postEntry, postings } from '../utils/ledger';
import { custodyByEmployee, custodyOpen, isCustodyDue, issueCustody, settleCustody, voidCustody, voidSettlement } from '../utils/custody';
import { LedgerPanelProps, SOURCE_LABELS, accountLabel, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { TabBar } from './ReceivablesView';
import { Plus, Printer, X, Ban, AlertTriangle } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate, fmtDateOr } from '../utils/dates';

const today = () => new Date().toISOString().slice(0, 10);

export const AccountOptions: React.FC<{ accounts: AccountItem[] }> = ({ accounts }) => (
  <>
    {ACCOUNT_TYPES.map((t) => {
      const list = accounts.filter((a) => normalizeAccountType(a.type, a) === t.value);
      return list.length ? (
        <optgroup key={t.value} label={t.label}>
          {list.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}{a.is_group ? ' [group]' : ''}</option>)}
        </optgroup>
      ) : null;
    })}
  </>
);

/* ===================================================================== Employee custodies */

export const CustodyView: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const emps = (db.emps || []).filter((e) => e.status !== 'terminated');
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group && a.active !== false);
  const expenseAccts = (db.acct || []).filter((a) => !a.is_group && a.active !== false && ['expenses', 'cogs', 'current_assets', 'fixed_assets'].includes(normalizeAccountType(a.type, a)));
  const [tab, setTab] = useState<'all' | 'open' | 'due' | 'employees'>('open');
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ emp_id: '', date: today(), purpose: '', acct: money[0]?.id || '', amount: '', due_date: '', ref_id: '' });
  const [settleId, setSettleId] = useState<string | null>(null);
  const [s, setS] = useState({ kind: 'expense' as 'expense' | 'return', date: today(), acct: expenseAccts[0]?.id || '', amount: '', tax: '', desc: '', receipt_no: '' });
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const asOf = today();

  const run = (fn: () => void) => {
    setError('');
    try {
      fn();
    } catch (e) {
      const msg = e instanceof LedgerError || e instanceof Error ? e.message : String(e);
      setError(msg);
      onNotify?.(msg);
    }
  };

  const issue = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => {
      const emp = emps.find((x) => x.id === f.emp_id);
      const { db: next, custody } = issueCustody(db, { ...f, emp_name: emp?.name || '', ref_id: f.ref_id || undefined, due_date: f.due_date || undefined, branch_id: selectedBranch === 'all' ? undefined : selectedBranch }, user.email);
      onSaveDb(next);
      onNotify?.(`Custody ${custody.no} issued to ${custody.emp_name}: ${custody.currency} ${custody.amount}.`);
      setShowForm(false);
      setF({ ...f, purpose: '', amount: '', due_date: '' });
    });
  };

  const settle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleId) return;
    run(() => {
      onSaveDb(settleCustody(db, settleId, { ...s, tax: s.tax || undefined, receipt_no: s.receipt_no || undefined }, user.email));
      onNotify?.(s.kind === 'expense' ? 'Custody expense recorded.' : 'Returned cash recorded.');
      setS({ ...s, amount: '', tax: '', desc: '', receipt_no: '' });
    });
  };

  const list = (db.custodies || [])
    .filter((c) => selectedBranch === 'all' || !c.branch_id || c.branch_id === selectedBranch)
    .filter((c) => (tab === 'all' ? true : tab === 'open' ? custodyOpen(c) > 0 : tab === 'due' ? isCustodyDue(c, asOf) : true));
  const dueCount = (db.custodies || []).filter((c) => isCustodyDue(c, asOf)).length;
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const settling = (db.custodies || []).find((c) => c.id === settleId);

  return (
    <div className="space-y-5">
      <TabBar
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
        tabs={[
          { key: 'open', label: `Open custodies (${(db.custodies || []).filter((c) => custodyOpen(c) > 0).length})` },
          { key: 'due', label: `Due custodies (${dueCount})`, icon: dueCount ? <AlertTriangle className="w-4 h-4 text-red-400" /> : undefined },
          { key: 'employees', label: 'By employee' },
          { key: 'all', label: `All (${(db.custodies || []).length})` },
        ]}
      />
      {canWrite && !showForm && <button onClick={() => setShowForm(true)} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> New custody</button>}
      {canWrite && showForm && (
        <form onSubmit={issue} className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between"><h3 className="text-base font-bold text-[var(--ink)] m-0">New employee custody</h3><button type="button" onClick={() => setShowForm(false)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button></div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Employee *<select value={f.emp_id} onChange={(e) => setF({ ...f, emp_id: e.target.value })} className={inputCls}><option value="">Select…</option>{emps.map((x) => <option key={x.id} value={x.id}>{x.no} {x.name}</option>)}</select></label>
            <label className={`${labelCls} sm:col-span-2`}>Purpose *<input value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} className={inputCls} placeholder="e.g. Port dues and customs stamps, vessel call MV Pharos" /></label>
            <label className={labelCls}>Date<DateInput value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Paid from *<select value={f.acct} onChange={(e) => setF({ ...f, acct: e.target.value })} className={inputCls}>{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
            <label className={labelCls}>Amount ({money.find((a) => a.id === f.acct)?.currency}) *<input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Settle by (due date)<DateInput value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Reference<select value={f.ref_id} onChange={(e) => setF({ ...f, ref_id: e.target.value })} className={inputCls}><option value="">None</option>{(db.refs || []).map((r) => <option key={r.id} value={r.id}>{r.no}</option>)}</select></label>
          </div>
          {emps.length === 0 && <p className="text-xs text-amber-500 m-0">No employees yet. Add them under Admin › HR.</p>}
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Issue custody</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      {settling && canWrite && (
        <form onSubmit={settle} className={`${cardCls} space-y-3 border-[var(--ac)]`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Settle {settling.no} · {settling.emp_name} · open {settling.currency} {fmtMoney(custodyOpen(settling))}</h3>
            <button type="button" onClick={() => setSettleId(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <label className={labelCls}>Type<select value={s.kind} onChange={(e) => { const k = e.target.value as 'expense' | 'return'; setS({ ...s, kind: k, acct: k === 'expense' ? expenseAccts[0]?.id || '' : money.find((a) => a.currency === settling.currency)?.id || '' }); }} className={inputCls}><option value="expense">Expense receipt</option><option value="return">Cash returned</option></select></label>
            <label className={`${labelCls} sm:col-span-2`}>{s.kind === 'expense' ? 'Expense account' : 'Returned into'}<select value={s.acct} onChange={(e) => setS({ ...s, acct: e.target.value })} className={inputCls}>{s.kind === 'expense' ? <AccountOptions accounts={expenseAccts} /> : money.filter((a) => a.currency === settling.currency).map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
            <label className={labelCls}>Date<DateInput value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Amount (net)<input type="number" step="0.01" value={s.amount} onChange={(e) => setS({ ...s, amount: e.target.value })} className={`${inputCls} font-mono`} /></label>
            {s.kind === 'expense' && <label className={labelCls}>VAT<input type="number" step="0.01" value={s.tax} onChange={(e) => setS({ ...s, tax: e.target.value })} className={`${inputCls} font-mono`} /></label>}
            {s.kind === 'expense' && <label className={`${labelCls} sm:col-span-3`}>Description<input value={s.desc} onChange={(e) => setS({ ...s, desc: e.target.value })} className={inputCls} /></label>}
            {s.kind === 'expense' && <label className={labelCls}>Receipt / invoice no.<input value={s.receipt_no} onChange={(e) => setS({ ...s, receipt_no: e.target.value })} className={inputCls} /></label>}
            <div className="flex items-end"><button type="submit" className={`${btnPrimary} w-full py-2.5`}>Post</button></div>
          </div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      {tab === 'employees' ? (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Employee</th><th className={thCls}>Ccy</th><th className={`${thCls} text-center`}>Open custodies</th><th className={`${thCls} text-right`}>Open balance</th><th className={`${thCls} text-right`}>Overdue</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {custodyByEmployee(db, asOf).map((r) => (
                <tr key={`${r.emp_id}|${r.currency}`}><td className="py-2.5 px-3 font-semibold">{r.emp_name}</td><td className="py-2.5 px-3 font-mono">{r.currency}</td><td className="py-2.5 px-3 text-center">{r.count}</td><td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(r.open)}</td><td className={`py-2.5 px-3 text-right font-mono ${r.due ? 'text-red-500 font-bold' : ''}`}>{r.due ? fmtMoney(r.due) : '—'}</td></tr>
              ))}
              {custodyByEmployee(db, asOf).length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[var(--mut)] italic">No open custodies.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>No.</th><th className={thCls}>Date</th><th className={thCls}>Employee</th><th className={thCls}>Purpose</th><th className={thCls}>Settle by</th><th className={`${thCls} text-right`}>Amount</th><th className={`${thCls} text-right`}>Open</th><th className={`${thCls} text-right`}>Actions</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {list.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No custodies here.</td></tr>}
              {list.map((c) => {
                const due = isCustodyDue(c, asOf);
                return (
                  <React.Fragment key={c.id}>
                    <tr className={`${c.status === 'void' ? 'opacity-50' : ''} cursor-pointer hover:bg-[var(--ln)]/15`} onClick={() => setOpen(open === c.id ? null : c.id)}>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{c.no}</td>
                      <td className="py-2.5 px-3">{fmtDate(c.date)}</td>
                      <td className="py-2.5 px-3 font-semibold">{c.emp_name}</td>
                      <td className="py-2.5 px-3">{c.purpose}</td>
                      <td className={`py-2.5 px-3 ${due ? 'text-red-500 font-bold' : ''}`}>{fmtDateOr(c.due_date, '—')}{due && ' · overdue'}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{c.currency} {fmtMoney(toMinor(c.amount))}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{c.status === 'void' ? 'VOID' : fmtMoney(custodyOpen(c))}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {canWrite && custodyOpen(c) > 0 && <button onClick={() => { setSettleId(c.id); setError(''); }} className={`${btnGhost} mr-1`}>Settle</button>}
                        {canWrite && c.status !== 'void' && c.settlements.every((x) => x.void) && <button onClick={() => run(() => { onSaveDb(voidCustody(db, c.id, 'Voided', user.email)); onNotify?.(`${c.no} voided.`); })} className={btnGhost}><Ban className="w-3 h-3 inline" /> Void</button>}
                      </td>
                    </tr>
                    {open === c.id && (
                      <tr><td /><td colSpan={7} className="pb-3">
                        <table className="w-full text-[11px] bg-[var(--ln)]/10 rounded-lg">
                          <thead><tr className="text-[var(--mut)]"><th className="py-1 px-2 text-left">Date</th><th className="py-1 px-2 text-left">Type</th><th className="py-1 px-2 text-left">Account</th><th className="py-1 px-2 text-left">Description</th><th className="py-1 px-2 text-right">Amount</th><th className="py-1 px-2 text-right">VAT</th><th /></tr></thead>
                          <tbody>
                            {c.settlements.length === 0 && <tr><td colSpan={7} className="py-2 px-2 text-[var(--mut)] italic">No settlements yet. Paid from {accountLabel(accById.get(c.acct))}.</td></tr>}
                            {c.settlements.map((x) => (
                              <tr key={x.id} className={x.void ? 'line-through opacity-50' : ''}>
                                <td className="py-1 px-2">{fmtDate(x.date)}</td><td className="py-1 px-2 capitalize">{x.kind}</td><td className="py-1 px-2">{accountLabel(accById.get(x.acct))}</td><td className="py-1 px-2">{x.desc}{x.receipt_no ? ` · ${x.receipt_no}` : ''}</td><td className="py-1 px-2 text-right font-mono">{x.amount}</td><td className="py-1 px-2 text-right font-mono">{x.tax || ''}</td>
                                <td className="py-1 px-2 text-right">{canWrite && !x.void && <button onClick={() => run(() => onSaveDb(voidSettlement(db, c.id, x.id, 'Voided', user.email)))} className="text-red-400 text-[10px] font-bold cursor-pointer">Void</button>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Issuing posts Dr Employee custodies / Cr the paying bank or cash box. Expense receipts post Dr the expense (and VAT input) / Cr custodies; returned cash posts Dr the cash box / Cr custodies. A custody is due once its settle-by date passes with money still open.</p>
        </div>
      )}
    </div>
  );
};

/* ===================================================================== Treasury general ledger */

export const TreasuryView: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, onPrint }) => {
  const canWrite = canWriteFinance(user);
  const all = db.acct || [];
  const money = all.filter((a) => isMoneyAccount(a) && !a.is_group);
  const [tab, setTab] = useState<'summary' | 'ledger' | 'voucher'>('summary');
  const [acctId, setAcctId] = useState(money[0]?.id || all[0]?.id || '');
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const [v, setV] = useState({ kind: 'payment' as 'payment' | 'receipt', date: today(), acct: money[0]?.id || '', counter: '', amount: '', memo: '', ref_id: '' });
  const [error, setError] = useState('');
  const branch = selectedBranch;

  const acc = all.find((a) => a.id === acctId);
  const ids = acc ? [acc.id, ...descendantIds(db, acc.id)] : [];
  const sign = acc && isDebitNormal(acc.type) ? 1 : -1;
  // Opening = account opening + postings before `from`.
  const before = acc ? accountBalance(db, acc, { to: from ? prevDay(from) : undefined, branch }) : null;
  const opening = from ? before?.closingFc || 0 : before?.openingFc || 0;
  const rows = acc ? postings(db, { acct: ids, from: from || undefined, to: to || undefined, branch }) : [];
  let bal = opening;
  const lines = rows.map((p) => {
    const fc = p.currency === acc!.currency ? p.fc : Math.round(p.base / (fxRate(db, acc!.currency, p.date) || 1));
    bal += sign * fc;
    return { p, fc, bal };
  });
  const totDr = lines.reduce((s, l) => s + (l.fc > 0 ? l.fc : 0), 0);
  const totCr = lines.reduce((s, l) => s + (l.fc < 0 ? -l.fc : 0), 0);

  const ledgerNode = acc && (
    <div className="p-8 text-[12px] text-black bg-white">
      <div className="flex justify-between border-b-2 border-black pb-3 mb-4">
        <div><div className="text-xl font-extrabold">{db.brand?.name || 'ShipERP'}</div><div className="text-[10px]">General ledger</div></div>
        <div className="text-right"><div className="text-lg font-bold">{acc.code} {acc.name}</div><div>{fmtDate(from) || 'Beginning'} to {fmtDate(to)} · {acc.currency}</div></div>
      </div>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Voucher</th><th>Source</th><th>Description</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
        <tbody>
          <tr><td colSpan={6} className="py-1 italic">Opening balance</td><td className="text-right font-mono">{fmtMoney(opening)}</td></tr>
          {lines.map(({ p, fc, bal: b }) => (
            <tr key={p.id} className="border-b border-gray-200"><td className="py-1">{fmtDate(p.date)}</td><td className="font-mono">{p.no}</td><td>{SOURCE_LABELS[p.source] || p.source}</td><td>{[p.party_name, p.memo].filter(Boolean).join(' · ')}</td><td className="text-right font-mono">{fc > 0 ? fmtMoney(fc) : ''}</td><td className="text-right font-mono">{fc < 0 ? fmtMoney(-fc) : ''}</td><td className="text-right font-mono">{fmtMoney(b)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={4} className="py-1">Totals / closing balance</td><td className="text-right font-mono">{fmtMoney(totDr)}</td><td className="text-right font-mono">{fmtMoney(totCr)}</td><td className="text-right font-mono">{fmtMoney(bal)}</td></tr></tfoot>
      </table>
    </div>
  );

  const postVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const t = money.find((a) => a.id === v.acct);
      if (!t) throw new LedgerError('Choose the cash box or bank.');
      if (!v.counter) throw new LedgerError('Choose the other account.');
      if (!v.memo.trim()) throw new LedgerError('Enter a description.');
      const rate = fxRate(db, t.currency, v.date);
      const isPay = v.kind === 'payment';
      const { db: next, entry } = postEntry(
        db,
        {
          date: v.date,
          memo: `${isPay ? 'Payment voucher' : 'Receipt voucher'}: ${v.memo.trim()}`,
          source: 'treasury',
          ref_id: v.ref_id || undefined,
          branch_id: selectedBranch === 'all' ? undefined : selectedBranch,
          lines: [
            { acct: t.id, amount: v.amount, rate, side: isPay ? 'credit' : 'debit', memo: v.memo.trim() },
            { acct: v.counter, amount: v.amount, currency: t.currency, rate, side: isPay ? 'debit' : 'credit', memo: v.memo.trim() },
          ],
        },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`${entry.no} posted.`);
      setV({ ...v, amount: '', memo: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <TabBar active={tab} onChange={(k) => setTab(k as typeof tab)} tabs={[{ key: 'summary', label: 'Treasury summary' }, { key: 'ledger', label: 'General ledger (debit / credit)' }, { key: 'voucher', label: 'Cash receipt & payment vouchers' }]} />
      {tab !== 'voucher' && (
        <div className="flex flex-wrap items-end gap-3">
          {tab === 'ledger' && <label className={`${labelCls} min-w-[280px]`}>Account<select value={acctId} onChange={(e) => setAcctId(e.target.value)} className={inputCls}><AccountOptions accounts={all} /></select></label>}
          <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
          <label className={labelCls}>To<DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
          {tab === 'ledger' && ledgerNode && onPrint && <button onClick={() => onPrint(ledgerNode)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print</button>}
        </div>
      )}

      {tab === 'summary' && (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Account</th><th className={thCls}>Kind</th><th className={`${thCls} text-right`}>Opening</th><th className={`${thCls} text-right`}>Debit (in)</th><th className={`${thCls} text-right`}>Credit (out)</th><th className={`${thCls} text-right`}>Closing</th><th className={`${thCls} text-right`}>Closing EGP</th><th /></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {money.map((a) => {
                const pre = accountBalance(db, a, { to: from ? prevDay(from) : undefined, branch });
                const op = from ? pre.closingFc : pre.openingFc;
                const per = accountBalance(db, a, { from: from || undefined, to, branch });
                const close = op + per.debitFc - per.creditFc;
                const rate = fxRate(db, a.currency, to) || 1;
                return (
                  <tr key={a.id}>
                    <td className="py-2.5 px-3 font-semibold">{accountLabel(a)}</td>
                    <td className="py-2.5 px-3">{normalizeAccountType(a.type, a) === 'bank' ? 'Bank' : 'Cash box'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(op)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--ok)]">{fmtMoney(per.debitFc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-red-400">{fmtMoney(per.creditFc)}</td>
                    <td className={`py-2.5 px-3 text-right font-mono font-bold ${close < 0 ? 'text-red-500' : ''}`}>{fmtMoney(close)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fmtMoney(Math.round(close * rate))}</td>
                    <td className="py-2.5 px-3 text-right"><button className={btnGhost} onClick={() => { setAcctId(a.id); setTab('ledger'); }}>Ledger</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">A negative cash box balance means more was paid out than recorded in; check for missing receipts. Closing EGP uses the rate on the "to" date.</p>
        </div>
      )}

      {tab === 'ledger' && <div className={cardCls}>{ledgerNode ? <div className="border border-[var(--ln)] rounded-xl overflow-hidden">{ledgerNode}</div> : <p className="text-xs italic text-[var(--mut)] m-0">Choose an account.</p>}</div>}

      {tab === 'voucher' && canWrite && (
        <form onSubmit={postVoucher} className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Cash receipt / payment voucher</h3>
          <p className="text-[11px] text-[var(--mut)] m-0">For treasury movements that are not a client receipt, a bill payment or a custody: petty expenses, owner deposits, loan receipts, sundry income. Payment: Dr the other account / Cr the cash box or bank. Receipt: the reverse.</p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Voucher<select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as 'payment' | 'receipt' })} className={inputCls}><option value="payment">Payment (money out)</option><option value="receipt">Receipt (money in)</option></select></label>
            <label className={labelCls}>Cash box / bank<select value={v.acct} onChange={(e) => setV({ ...v, acct: e.target.value })} className={inputCls}>{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
            <label className={labelCls}>{v.kind === 'payment' ? 'Charged to (debit)' : 'Received for (credit)'}<select value={v.counter} onChange={(e) => setV({ ...v, counter: e.target.value })} className={inputCls}><option value="">Select account…</option><AccountOptions accounts={all.filter((a) => !a.is_group && a.id !== v.acct && !a.sys)} /></select></label>
            <label className={labelCls}>Date<DateInput value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Amount ({money.find((a) => a.id === v.acct)?.currency})<input type="number" step="0.01" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className={`${labelCls} sm:col-span-2`}>Description *<input value={v.memo} onChange={(e) => setV({ ...v, memo: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Reference<select value={v.ref_id} onChange={(e) => setV({ ...v, ref_id: e.target.value })} className={inputCls}><option value="">None</option>{(db.refs || []).map((r) => <option key={r.id} value={r.id}>{r.no}</option>)}</select></label>
          </div>
          <p className="text-[10px] text-[var(--mut)] m-0">Control accounts (receivables, payables, custodies, VAT) are not offered here: use receipts, bill payments and custodies so the client, vendor or employee balance stays right.</p>
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Post voucher</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
    </div>
  );
};

function prevDay(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}
