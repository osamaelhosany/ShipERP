import React, { useMemo, useState } from 'react';
import { AccountItem } from '../types/erp';
import { fromMinor, toMinor } from '../utils/calculations';
import { LedgerError, accountBalance, fmtMoney, isMoneyAccount, newId, nextAccountCode, normalizeAccountType, postings } from '../utils/ledger';
import { openDocs } from '../utils/receivables';
import { openBills, vendorList } from '../utils/payables';
import {
  BANK_TX_LABELS,
  BankTxKind,
  bounceCheque,
  cancelCheque,
  clearCheque,
  clearedBalance,
  depositCheque,
  issueCheque,
  lockReconciliation,
  postBankTx,
  receiveCheque,
  reconPostings,
  toggleCleared,
  undoReconciliation,
} from '../utils/banking';
import { LedgerPanelProps, SOURCE_LABELS, accountLabel, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { PartySelect, TabBar } from './ReceivablesView';
import { VendorSelect } from './PayablesView';
import { AccountOptions } from './TreasuryViews';
import { Edit3, Lock, Plus, Printer, RotateCcw, X } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

export type BankTab = 'banks' | 'reconciliation' | 'cheques' | 'transactions' | 'statements';
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export const BankingView: React.FC<LedgerPanelProps & { initialTab?: BankTab; onPrint?: (node: React.ReactNode) => void }> = (props) => {
  const [tab, setTab] = useState<BankTab>(props.initialTab || 'banks');
  return (
    <div className="space-y-5">
      <TabBar
        active={tab}
        onChange={(k) => setTab(k as BankTab)}
        tabs={[
          { key: 'banks', label: 'Banks' },
          { key: 'reconciliation', label: 'Bank reconciliation' },
          { key: 'cheques', label: `Cheques (${(props.db.cheques || []).filter((c) => ['in_hand', 'deposited', 'issued'].includes(c.status)).length} open)` },
          { key: 'transactions', label: 'Deposits & withdrawals' },
          { key: 'statements', label: 'Bank statements' },
        ]}
      />
      {tab === 'banks' && <BanksPanel {...props} />}
      {tab === 'reconciliation' && <ReconciliationPanel {...props} />}
      {tab === 'cheques' && <ChequesPanel {...props} />}
      {tab === 'transactions' && <BankTxPanel {...props} />}
      {tab === 'statements' && <StatementPanel {...props} />}
    </div>
  );
};

/* ------------------------------------------------------------------ banks */

const BanksPanel: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const banks = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const currencies = (db.rates || []).map((r) => r.code);
  const blank = { id: '', name: '', bank_name: '', branch: '', iban: '', swift: '', currency: 'EGP', opening: '0.00', code: '' };
  const [f, setF] = useState<typeof blank | null>(null);
  const [error, setError] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f) return;
    setError('');
    if (!f.name.trim() || !f.bank_name.trim()) return setError('Enter the account name and the bank.');
    if (f.swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(f.swift.toUpperCase())) return setError('SWIFT / BIC must be 8 or 11 characters.');
    const iban = f.iban.replace(/\s+/g, '').toUpperCase();
    if (iban.startsWith('EG') && iban.length !== 29) return setError('Egyptian IBANs are 29 characters (EG + 27).');
    const now = new Date().toISOString();
    const existing = f.id ? (db.acct || []).find((a) => a.id === f.id) : undefined;
    const hasPostings = existing ? accountBalance(db, existing).count > 0 : false;
    if (existing && hasPostings && existing.currency !== f.currency) return setError('Currency cannot change once the account has postings.');
    const code = f.code.trim() || existing?.code || nextAccountCode(db, 'bank');
    if ((db.acct || []).some((a) => a.id !== f.id && a.code === code)) return setError(`Code ${code} is already used.`);
    const fields: Partial<AccountItem> = { name: f.name.trim(), bank_name: f.bank_name.trim(), description: f.branch.trim() || undefined, iban: iban || undefined, swift: f.swift.toUpperCase() || undefined, currency: f.currency, opening: fromMinor(toMinor(f.opening)), code, type: 'bank' };
    const acct = existing
      ? (db.acct || []).map((a) => (a.id === existing.id ? { ...a, ...fields, updated_at: now, updated_by: user.email } : a))
      : [...(db.acct || []), { ...(fields as AccountItem), id: newId(), active: true, created_at: now, created_by: user.email }];
    onSaveDb({ ...db, acct, audit: [{ at: now, user: user.email, action: existing ? 'bank.updated' : 'bank.created', detail: `${code} ${fields.name} (${fields.bank_name})` }, ...(db.audit || [])].slice(0, 200) });
    onNotify?.(existing ? `Bank account ${fields.name} updated.` : `Bank account ${fields.name} added to the chart of accounts (${code}).`);
    setF(null);
  };

  return (
    <div className="space-y-5">
      {canWrite && !f && <button onClick={() => setF(blank)} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> Add bank account</button>}
      {f && (
        <form onSubmit={save} className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between"><h3 className="text-base font-bold text-[var(--ink)] m-0">{f.id ? 'Edit bank account' : 'New bank account'}</h3><button type="button" onClick={() => setF(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button></div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Bank *<input value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })} className={inputCls} placeholder="e.g. National Bank of Egypt" /></label>
            <label className={`${labelCls} sm:col-span-2`}>Account name *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} placeholder="e.g. NBE Alexandria USD current" /></label>
            <label className={labelCls}>Branch<input value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} className={inputCls} /></label>
            <label className={`${labelCls} sm:col-span-2`}>IBAN / account no.<input value={f.iban} onChange={(e) => setF({ ...f, iban: e.target.value })} className={`${inputCls} font-mono uppercase`} placeholder="EG.. (29 characters)" /></label>
            <label className={labelCls}>SWIFT / BIC<input value={f.swift} onChange={(e) => setF({ ...f, swift: e.target.value })} className={`${inputCls} font-mono uppercase`} /></label>
            <label className={labelCls}>Currency<select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} className={inputCls}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className={labelCls}>GL code<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder={`Auto: ${nextAccountCode(db, 'bank')}`} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Opening balance<input type="number" step="0.01" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <div className="sm:col-span-2 flex items-end justify-end"><button type="submit" className={btnPrimary}>{f.id ? 'Save' : 'Add bank account'}</button></div>
          </div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
      <div className={cardCls}>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Code</th><th className={thCls}>Bank / account</th><th className={thCls}>IBAN · SWIFT</th><th className={thCls}>Ccy</th><th className={`${thCls} text-right`}>Book balance</th><th className={thCls}>Last reconciled</th>{canWrite && <th />}</tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {banks.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-[var(--mut)] italic">No bank accounts yet.</td></tr>}
            {banks.map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{a.code}</td>
                <td className="py-2.5 px-3"><div className="font-bold">{a.bank_name || '—'}</div><div className="text-[var(--mut)]">{a.name}{a.description ? ` · ${a.description}` : ''}</div></td>
                <td className="py-2.5 px-3 font-mono text-[11px]">{a.iban || '—'}<div className="text-[var(--mut)]">{a.swift}</div></td>
                <td className="py-2.5 px-3 font-mono">{a.currency}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(accountBalance(db, a).closingFc)}</td>
                <td className="py-2.5 px-3">{a.stm_date ? `${fmtDate(a.stm_date)} at ${a.stm_bal}` : 'Never'}</td>
                {canWrite && <td className="py-2.5 px-3 text-right"><button onClick={() => setF({ id: a.id, name: a.name, bank_name: a.bank_name || '', branch: a.description || '', iban: a.iban || '', swift: a.swift || '', currency: a.currency, opening: a.opening || '0.00', code: a.code || '' })} className="p-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button></td>}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Bank accounts are "Banks" accounts in the chart of accounts. Delete or deactivate them there.</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ reconciliation */

const ReconciliationPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group);
  const [acct, setAcct] = useState(money.find((a) => normalizeAccountType(a.type, a) === 'bank')?.id || money[0]?.id || '');
  const [date, setDate] = useState(today());
  const [bal, setBal] = useState('');
  const [adj, setAdj] = useState({ kind: 'charges' as BankTxKind, amount: '', memo: '' });
  const acc = money.find((a) => a.id === acct);
  const rows = acc ? reconPostings(db, acct, date).filter((p) => !p.rec) : [];
  const cleared = acc ? clearedBalance(db, acct, date) : 0;
  const diff = toMinor(bal || 0) - cleared;
  const book = acc ? accountBalance(db, acc, { to: date }).closingFc : 0;
  const history = (db.recs || []).filter((r) => r.acct === acct).slice().reverse();
  const run = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-5">
      <div className={`${cardCls} space-y-4`}>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <label className={`${labelCls} sm:col-span-2`}>Bank / cash account<select value={acct} onChange={(e) => setAcct(e.target.value)} className={inputCls}>{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
          <label className={labelCls}>Statement date<DateInput value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></label>
          <label className={labelCls}>Statement ending balance<input type="number" step="0.01" value={bal} onChange={(e) => setBal(e.target.value)} className={`${inputCls} font-mono`} placeholder="From the bank statement" /></label>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {[
            ['Book balance', fmtMoney(book), ''],
            ['Cleared balance', fmtMoney(cleared), ''],
            ['Statement balance', bal ? fmtMoney(toMinor(bal)) : '—', ''],
            ['Difference', bal ? fmtMoney(diff) : '—', bal && diff === 0 ? 'text-[var(--ok)]' : 'text-red-500'],
          ].map(([k, v, c]) => (
            <div key={k} className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--bg)]"><div className="text-[var(--mut)]">{k}</div><div className={`font-mono font-extrabold text-base ${c}`}>{v} <span className="text-[10px] text-[var(--mut)]">{acc?.currency}</span></div></div>
          ))}
        </div>
        {canWrite && (
          <div className="flex flex-wrap items-end gap-2">
            <button disabled={!bal || diff !== 0} onClick={() => run(() => { onSaveDb(lockReconciliation(db, acct, date, bal, user.email)); onNotify?.('Reconciliation locked.'); })} className={btnPrimary}><Lock className="w-3.5 h-3.5 inline" /> Lock reconciliation</button>
            <span className="text-[10px] text-[var(--mut)] mx-2">Items on the statement but not in the books:</span>
            <select value={adj.kind} onChange={(e) => setAdj({ ...adj, kind: e.target.value as BankTxKind })} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs"><option value="charges">Bank charges</option><option value="interest">Interest received</option></select>
            <input type="number" step="0.01" placeholder="Amount" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} className="w-28 px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs font-mono" />
            <input placeholder="Memo" value={adj.memo} onChange={(e) => setAdj({ ...adj, memo: e.target.value })} className="w-40 px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs" />
            <button onClick={() => run(() => { const r = postBankTx(db, { kind: adj.kind, date, acct, amount: adj.amount, memo: adj.memo || 'per bank statement', branch_id: selectedBranch === 'all' ? undefined : selectedBranch }, user.email); onSaveDb(r.db); onNotify?.(`${r.entry.no} posted.`); setAdj({ ...adj, amount: '', memo: '' }); })} className={btnGhost}>Post</button>
          </div>
        )}
      </div>
      <div className={cardCls}>
        <h3 className="text-base font-bold text-[var(--ink)] mt-0 mb-3">Unreconciled items up to {fmtDate(date)} ({rows.length})</h3>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Cleared</th><th className={thCls}>Date</th><th className={thCls}>Voucher</th><th className={thCls}>Source</th><th className={thCls}>Description</th><th className={`${thCls} text-right`}>Deposit</th><th className={`${thCls} text-right`}>Payment</th></tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {rows.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-[var(--mut)] italic">Nothing to reconcile.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} className={p.cleared ? 'bg-emerald-500/5' : ''}>
                <td className="py-2 px-3"><input type="checkbox" checked={!!p.cleared} disabled={!canWrite} onChange={() => onSaveDb(toggleCleared(db, p.id))} /></td>
                <td className="py-2 px-3">{fmtDate(p.date)}</td>
                <td className="py-2 px-3 font-mono">{p.no}</td>
                <td className="py-2 px-3">{SOURCE_LABELS[p.source] || p.source}</td>
                <td className="py-2 px-3">{[p.party_name, p.memo].filter(Boolean).join(' · ')}</td>
                <td className="py-2 px-3 text-right font-mono text-[var(--ok)]">{p.fc > 0 ? fmtMoney(p.fc) : ''}</td>
                <td className="py-2 px-3 text-right font-mono text-red-400">{p.fc < 0 ? fmtMoney(-p.fc) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={cardCls}>
        <div className="flex items-center justify-between mb-3"><h3 className="text-base font-bold text-[var(--ink)] m-0">Reconciliation history</h3>{canWrite && history.length > 0 && <button onClick={() => run(() => { onSaveDb(undoReconciliation(db, acct, user.email)); onNotify?.('Last reconciliation undone.'); })} className={btnGhost}><RotateCcw className="w-3 h-3 inline" /> Undo last</button>}</div>
        <table className="w-full text-left text-xs"><thead><tr className="text-[var(--mut)]"><th className={thCls}>Statement date</th><th className={`${thCls} text-right`}>Balance</th><th className={`${thCls} text-center`}>Items</th><th className={thCls}>Locked at</th></tr></thead>
          <tbody>{history.map((r) => <tr key={r.id}><td className="py-1.5 px-3">{fmtDate(r.date)}</td><td className="py-1.5 px-3 text-right font-mono">{r.balance}</td><td className="py-1.5 px-3 text-center">{r.n}</td><td className="py-1.5 px-3">{r.at.slice(0, 16).replace('T', ' ')}</td></tr>)}{history.length === 0 && <tr><td colSpan={4} className="py-3 px-3 text-[var(--mut)] italic">No reconciliations yet.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ cheques */

const STATUS_STYLE: Record<string, string> = {
  in_hand: 'bg-sky-500/15 text-sky-500',
  deposited: 'bg-indigo-500/15 text-indigo-400',
  cleared: 'bg-emerald-500/15 text-emerald-500',
  presented: 'bg-emerald-500/15 text-emerald-500',
  issued: 'bg-amber-500/15 text-amber-500',
  bounced: 'bg-red-500/15 text-red-400',
  cancelled: 'bg-slate-500/15 text-slate-400',
};

const ChequesPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const banks = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const [kind, setKind] = useState<'received' | 'issued'>('received');
  const [show, setShow] = useState(false);
  const [f, setF] = useState({ party: '', vendor: '', cheque_no: '', bank_name: '', bank_acct: banks[0]?.id || '', currency: 'EGP', amount: '', issue_date: today(), due_date: today(), notes: '' });
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [bankFor, setBankFor] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const partyObj = useMemo(() => {
    const [k, ...rest] = f.party.split('|');
    const id = rest.join('|');
    if (!id) return undefined;
    const name = k === 'agent' ? String((db.m.agents || []).find((a) => a.id === id)?.name || id) : id;
    return { kind: k as 'client' | 'agent', id, name };
  }, [f.party, db.m.agents]);
  const docs = kind === 'received' ? (partyObj ? openDocs(db, partyObj).filter((d) => d.currency === f.currency) : []) : f.vendor ? openBills(db, f.vendor).filter((x) => !x.bill.legacy_gl && x.bill.currency === (banks.find((b) => b.id === f.bank_acct)?.currency || '')) : [];
  const asOf = today();
  const list = (db.cheques || []).filter((c) => c.kind === kind && (selectedBranch === 'all' || !c.branch_id || c.branch_id === selectedBranch));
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
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => {
      const branch_id = selectedBranch === 'all' ? undefined : selectedBranch;
      const allocations = Object.entries(alloc).filter(([, v]) => toMinor(v) > 0);
      if (kind === 'received') {
        if (!partyObj) throw new LedgerError('Choose the client or agent.');
        const r = receiveCheque(db, { party: partyObj, cheque_no: f.cheque_no, bank_name: f.bank_name, currency: f.currency, amount: f.amount, issue_date: f.issue_date, due_date: f.due_date, notes: f.notes || undefined, branch_id, allocations: allocations.map(([doc_id, amount]) => ({ doc_id, doc_kind: (db.arnotes || []).some((n) => n.id === doc_id) ? 'debit_note' : 'invoice', amount })) }, user.email);
        onSaveDb(r.db);
        onNotify?.(`Cheque ${r.cheque.cheque_no} received (${r.cheque.no}).`);
      } else {
        const v = vendorList(db).find((x) => x.id === f.vendor);
        if (!v) throw new LedgerError('Choose the vendor.');
        const r = issueCheque(db, { vendor: v, cheque_no: f.cheque_no, bank_acct: f.bank_acct, amount: f.amount, issue_date: f.issue_date, due_date: f.due_date, notes: f.notes || undefined, branch_id, allocations: allocations.map(([doc_id, amount]) => ({ doc_id, amount })) }, user.email);
        onSaveDb(r.db);
        onNotify?.(`Cheque ${r.cheque.cheque_no} issued to ${v.name}.`);
      }
      setShow(false);
      setAlloc({});
      setF({ ...f, cheque_no: '', amount: '', notes: '' });
    });
  };
  const allocTotal = Object.values(alloc).reduce((s, v) => s + toMinor(v), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(['received', 'issued'] as const).map((k) => (
          <button key={k} onClick={() => { setKind(k); setShow(false); setAlloc({}); }} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${kind === k ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)]'}`}>
            {k === 'received' ? 'Cheques received (notes receivable)' : 'Cheques issued (notes payable)'}
          </button>
        ))}
        {canWrite && !show && <button onClick={() => setShow(true)} className={`${btnPrimary} ml-auto`}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> {kind === 'received' ? 'Receive cheque' : 'Issue cheque'}</button>}
      </div>
      {show && (
        <form onSubmit={submit} className={`${cardCls} space-y-3`}>
          <div className="flex items-center justify-between"><h3 className="text-base font-bold text-[var(--ink)] m-0">{kind === 'received' ? 'Receive cheque' : 'Issue cheque'}</h3><button type="button" onClick={() => setShow(false)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button></div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {kind === 'received' ? (
              <label className={`${labelCls} sm:col-span-2`}>From client / agent *<PartySelect db={db} value={f.party} onChange={(k) => { setF({ ...f, party: k }); setAlloc({}); }} /></label>
            ) : (
              <label className={`${labelCls} sm:col-span-2`}>To vendor *<VendorSelect db={db} value={f.vendor} onChange={(v) => { setF({ ...f, vendor: v }); setAlloc({}); }} /></label>
            )}
            <label className={labelCls}>Cheque no. *<input value={f.cheque_no} onChange={(e) => setF({ ...f, cheque_no: e.target.value })} className={`${inputCls} font-mono`} /></label>
            {kind === 'received' ? (
              <label className={labelCls}>Drawee bank<input value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })} className={inputCls} placeholder="Bank on the cheque" /></label>
            ) : (
              <label className={labelCls}>Drawn on *<select value={f.bank_acct} onChange={(e) => { setF({ ...f, bank_acct: e.target.value }); setAlloc({}); }} className={inputCls}>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</select></label>
            )}
            {kind === 'received' && <label className={labelCls}>Currency<select value={f.currency} onChange={(e) => { setF({ ...f, currency: e.target.value }); setAlloc({}); }} className={inputCls}>{(db.rates || []).map((r) => <option key={r.code}>{r.code}</option>)}</select></label>}
            <label className={labelCls}>Amount *<input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${inputCls} font-mono`} placeholder={allocTotal ? fromMinor(allocTotal) : ''} /></label>
            <label className={labelCls}>Cheque date<DateInput value={f.issue_date} onChange={(e) => setF({ ...f, issue_date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Due date (post-dated)<DateInput value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} className={inputCls} /></label>
          </div>
          {docs.length > 0 && (
            <table className="w-full text-xs">
              <thead><tr className="text-[var(--mut)] text-left border-b border-[var(--ln)]"><th className={thCls}>{kind === 'received' ? 'Invoice / debit note' : 'Bill'}</th><th className={`${thCls} text-right`}>Open</th><th className={`${thCls} text-right w-36`}>Settle</th></tr></thead>
              <tbody>
                {kind === 'received'
                  ? (docs as ReturnType<typeof openDocs>).map((d) => (
                      <tr key={d.id}><td className="py-1 px-3 font-mono">{d.no}</td><td className="py-1 px-3 text-right font-mono">{d.currency} {fmtMoney(d.open)}</td><td className="py-1 px-3 text-right"><input type="number" step="0.01" value={alloc[d.id] || ''} onChange={(e) => setAlloc({ ...alloc, [d.id]: e.target.value })} className="w-24 px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-right font-mono" /> <button type="button" onClick={() => setAlloc({ ...alloc, [d.id]: fromMinor(d.open) })} className="text-[10px] text-[var(--ac)] font-bold cursor-pointer">Full</button></td></tr>
                    ))
                  : (docs as ReturnType<typeof openBills>).map(({ bill: b, open }) => (
                      <tr key={b.id}><td className="py-1 px-3 font-mono">{b.no}</td><td className="py-1 px-3 text-right font-mono">{b.currency} {fmtMoney(open)}</td><td className="py-1 px-3 text-right"><input type="number" step="0.01" value={alloc[b.id] || ''} onChange={(e) => setAlloc({ ...alloc, [b.id]: e.target.value })} className="w-24 px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-right font-mono" /> <button type="button" onClick={() => setAlloc({ ...alloc, [b.id]: fromMinor(open) })} className="text-[10px] text-[var(--ac)] font-bold cursor-pointer">Full</button></td></tr>
                    ))}
              </tbody>
            </table>
          )}
          <p className="text-[10px] text-[var(--mut)] m-0">
            {kind === 'received'
              ? 'The cheque settles the selected items now (Dr Cheques under collection / Cr receivables). When the bank collects it, clear it into the bank account. If it bounces, the receipt is voided and the client owes the money again.'
              : 'The cheque settles the selected bills now (Dr payables / Cr Cheques payable). When the bank pays it, mark it presented to credit the bank. A cheque cancelled before presentation restores the bills.'}
          </p>
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>{kind === 'received' ? 'Record cheque' : 'Issue cheque'}</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
      <div className={cardCls}>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Register</th><th className={thCls}>Cheque no.</th><th className={thCls}>{kind === 'received' ? 'From' : 'To'}</th><th className={thCls}>Bank</th><th className={thCls}>Due</th><th className={`${thCls} text-right`}>Amount</th><th className={thCls}>Status</th>{canWrite && <th className={`${thCls} text-right`}>Actions</th>}</tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {list.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No cheques yet.</td></tr>}
            {list.map((c) => {
              const open = ['in_hand', 'deposited', 'issued'].includes(c.status);
              const dueSoon = open && c.due_date <= addDays(asOf, 3);
              return (
                <tr key={c.id}>
                  <td className="py-2.5 px-3 font-mono text-[var(--ac)] font-bold">{c.no}</td>
                  <td className="py-2.5 px-3 font-mono">{c.cheque_no}</td>
                  <td className="py-2.5 px-3 font-semibold">{c.party_name}</td>
                  <td className="py-2.5 px-3">{c.bank_name}{c.bank_acct && c.kind === 'received' ? <div className="text-[10px] text-[var(--mut)]">→ {accountLabel((db.acct || []).find((a) => a.id === c.bank_acct))}</div> : null}</td>
                  <td className={`py-2.5 px-3 ${dueSoon ? 'text-amber-500 font-bold' : ''}`}>{fmtDate(c.due_date)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{c.currency} {fmtMoney(toMinor(c.amount))}</td>
                  <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${STATUS_STYLE[c.status]}`}>{c.status.replace('_', ' ')}</span></td>
                  {canWrite && (
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {c.kind === 'received' && c.status === 'in_hand' && (
                        <span className="inline-flex gap-1 items-center mr-1">
                          <select value={bankFor[c.id] || banks[0]?.id || ''} onChange={(e) => setBankFor({ ...bankFor, [c.id]: e.target.value })} className="px-1 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[10px] max-w-[130px]">{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                          <button onClick={() => run(() => onSaveDb(depositCheque(db, c.id, bankFor[c.id] || banks[0]?.id || '', user.email)))} className={btnGhost}>Deposit</button>
                        </span>
                      )}
                      {c.kind === 'received' && c.status === 'deposited' && <button onClick={() => run(() => { onSaveDb(clearCheque(db, c.id, today(), user.email)); onNotify?.(`Cheque ${c.cheque_no} cleared.`); })} className={`${btnGhost} mr-1`}>Cleared</button>}
                      {c.kind === 'received' && ['in_hand', 'deposited', 'cleared'].includes(c.status) && <button onClick={() => run(() => { onSaveDb(bounceCheque(db, c.id, 'Returned unpaid', user.email)); onNotify?.(`Cheque ${c.cheque_no} bounced; receipt voided.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Bounced</button>}
                      {c.kind === 'issued' && c.status === 'issued' && (
                        <>
                          <button onClick={() => run(() => { onSaveDb(clearCheque(db, c.id, today(), user.email)); onNotify?.(`Cheque ${c.cheque_no} presented.`); })} className={`${btnGhost} mr-1`}>Presented</button>
                          <button onClick={() => run(() => { onSaveDb(cancelCheque(db, c.id, 'Cancelled', user.email)); onNotify?.(`Cheque ${c.cheque_no} cancelled.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Cancel</button>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Highlighted due dates fall within the next 3 days.</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ deposits & withdrawals */

const BankTxPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const all = db.acct || [];
  const banks = all.filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const money = all.filter((a) => isMoneyAccount(a) && !a.is_group);
  const [f, setF] = useState({ kind: 'deposit' as BankTxKind, date: today(), acct: banks[0]?.id || '', counter: '', amount: '', amount_to: '', memo: '', bank_ref: '' });
  const [error, setError] = useState('');
  const bank = banks.find((b) => b.id === f.acct);
  const counterChoices: AccountItem[] =
    f.kind === 'deposit' || f.kind === 'withdrawal' ? all.filter((a) => !a.is_group && a.id !== f.acct && !['accounts_receivable', 'accounts_payable'].includes(normalizeAccountType(a.type, a))) : f.kind === 'transfer' ? money.filter((a) => a.id !== f.acct) : all.filter((a) => !a.is_group && ['expenses', 'revenue'].includes(normalizeAccountType(a.type, a)));
  const dest = all.find((a) => a.id === f.counter);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const r = postBankTx(db, { ...f, counter: f.counter || undefined, amount_to: f.amount_to || undefined, bank_ref: f.bank_ref || undefined, branch_id: selectedBranch === 'all' ? undefined : selectedBranch }, user.email);
      onSaveDb(r.db);
      onNotify?.(`${r.entry.no} posted.`);
      setF({ ...f, amount: '', amount_to: '', memo: '', bank_ref: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const list = (db.journals || []).filter((j) => j.source === 'bank' && (selectedBranch === 'all' || !j.branch_id || j.branch_id === selectedBranch));
  return (
    <div className="space-y-5">
      {canWrite && (
        <form onSubmit={submit} className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">New bank transaction</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Type<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as BankTxKind, counter: '' })} className={inputCls}>{(Object.keys(BANK_TX_LABELS) as BankTxKind[]).map((k) => <option key={k} value={k}>{BANK_TX_LABELS[k]}</option>)}</select></label>
            <label className={labelCls}>{f.kind === 'transfer' ? 'From bank' : 'Bank'}<select value={f.acct} onChange={(e) => setF({ ...f, acct: e.target.value })} className={inputCls}>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</select></label>
            <label className={labelCls}>
              {f.kind === 'deposit' ? 'Deposited from' : f.kind === 'withdrawal' ? 'Withdrawn to' : f.kind === 'transfer' ? 'To account' : f.kind === 'charges' ? 'Expense account (default bank charges)' : 'Income account (default FX / other income)'}
              <select value={f.counter} onChange={(e) => setF({ ...f, counter: e.target.value })} className={inputCls}><option value="">{f.kind === 'charges' || f.kind === 'interest' ? 'Default' : 'Select…'}</option><AccountOptions accounts={counterChoices} /></select>
            </label>
            <label className={labelCls}>Date<DateInput value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Amount ({bank?.currency})<input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${inputCls} font-mono`} /></label>
            {f.kind === 'transfer' && dest && bank && dest.currency !== bank.currency && <label className={labelCls}>Amount received ({dest.currency})<input type="number" step="0.01" value={f.amount_to} onChange={(e) => setF({ ...f, amount_to: e.target.value })} className={`${inputCls} font-mono`} placeholder="At bank's rate" /></label>}
            <label className={labelCls}>Bank reference<input value={f.bank_ref} onChange={(e) => setF({ ...f, bank_ref: e.target.value })} className={inputCls} /></label>
            <label className={`${labelCls} sm:col-span-2`}>Description<input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} className={inputCls} /></label>
          </div>
          <p className="text-[10px] text-[var(--mut)] m-0">Deposits debit the bank, withdrawals credit it. For a transfer between currencies, enter the amount the bank actually credited; the difference to the book rate goes to FX gains / losses. Client receipts and vendor payments are recorded under Receipts and Bills & payments so balances stay right.</p>
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Post</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
      <div className={cardCls}>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>No.</th><th className={thCls}>Date</th><th className={thCls}>Description</th><th className={thCls}>Accounts</th><th className={`${thCls} text-right`}>EGP</th><th className={thCls}>Status</th></tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {list.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-[var(--mut)] italic">No bank transactions yet.</td></tr>}
            {list.map((j) => (
              <tr key={j.id} className={j.status === 'reversed' ? 'opacity-50' : ''}>
                <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{j.no}</td>
                <td className="py-2.5 px-3">{fmtDate(j.date)}</td>
                <td className="py-2.5 px-3">{j.memo}</td>
                <td className="py-2.5 px-3 text-[11px]">{j.lines.map((l) => `${toMinor(l.debit) ? 'Dr' : 'Cr'} ${all.find((a) => a.id === l.acct)?.name || ''} ${l.currency} ${l.amount_fc}`).join(' · ')}</td>
                <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(j.lines.reduce((s, l) => s + toMinor(l.debit), 0))}</td>
                <td className="py-2.5 px-3">{j.status === 'reversed' ? 'Reversed' : 'Posted'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">To correct a transaction, reverse it under Chart of accounts › Journal entries.</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ statements */

const StatementPanel: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, selectedBranch, onPrint }) => {
  const banks = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group);
  const [acct, setAcct] = useState(banks.find((a) => normalizeAccountType(a.type, a) === 'bank')?.id || banks[0]?.id || '');
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const acc = banks.find((a) => a.id === acct);
  if (!acc) return <div className={cardCls}><p className="text-xs italic text-[var(--mut)] m-0">No bank accounts.</p></div>;
  const pre = postings(db, { acct, to: from ? addDays(from, -1) : undefined, branch: selectedBranch });
  const opening = accountBalance(db, acc, { to: '0000-00-00' }).openingFc + (from ? pre.reduce((s, p) => s + p.fc, 0) : 0);
  const rows = postings(db, { acct, from: from || undefined, to, branch: selectedBranch });
  let bal = opening;
  const lines = rows.map((p) => ({ p, bal: (bal += p.fc) }));
  const dep = rows.filter((p) => p.fc > 0).reduce((s, p) => s + p.fc, 0);
  const wd = rows.filter((p) => p.fc < 0).reduce((s, p) => s - p.fc, 0);
  const node = (
    <div className="p-8 text-[12px] text-black bg-white">
      <div className="flex justify-between border-b-2 border-black pb-3 mb-4">
        <div><div className="text-xl font-extrabold">{db.brand?.name || 'ShipERP'}</div><div className="text-[10px]">Bank account statement (book)</div></div>
        <div className="text-right"><div className="text-lg font-bold">{acc.bank_name || acc.name}</div><div>{acc.name} · {acc.iban || acc.code}</div><div>{fmtDate(from) || 'Beginning'} to {fmtDate(to)} · {acc.currency}</div></div>
      </div>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Voucher</th><th>Description</th><th className="text-right">Deposits</th><th className="text-right">Withdrawals</th><th className="text-right">Balance</th><th className="text-center">Rec.</th></tr></thead>
        <tbody>
          <tr><td colSpan={5} className="py-1 italic">Opening balance</td><td className="text-right font-mono">{fmtMoney(opening)}</td><td /></tr>
          {lines.map(({ p, bal: b }) => (
            <tr key={p.id} className="border-b border-gray-200"><td className="py-1">{fmtDate(p.date)}</td><td className="font-mono">{p.no}</td><td>{[p.party_name, p.memo].filter(Boolean).join(' · ')}</td><td className="text-right font-mono">{p.fc > 0 ? fmtMoney(p.fc) : ''}</td><td className="text-right font-mono">{p.fc < 0 ? fmtMoney(-p.fc) : ''}</td><td className="text-right font-mono">{fmtMoney(b)}</td><td className="text-center">{p.rec ? '✓' : p.cleared ? '•' : ''}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={3} className="py-1">Totals / closing balance</td><td className="text-right font-mono">{fmtMoney(dep)}</td><td className="text-right font-mono">{fmtMoney(wd)}</td><td className="text-right font-mono">{fmtMoney(bal)}</td><td /></tr></tfoot>
      </table>
      <p className="text-[10px] mt-3">✓ reconciled · • cleared, not yet locked</p>
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${labelCls} min-w-[280px]`}>Account<select value={acct} onChange={(e) => setAcct(e.target.value)} className={inputCls}>{banks.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
        <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
        <label className={labelCls}>To<DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
        {onPrint && <button onClick={() => onPrint(node)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print</button>}
      </div>
      <div className={cardCls}><div className="border border-[var(--ln)] rounded-xl overflow-hidden">{node}</div></div>
    </div>
  );
};
