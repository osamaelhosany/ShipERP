import React, { useMemo, useState } from 'react';
import { AvailableBalance } from '../components/AvailableBalance';
import { QuickSelect } from '../components/MasterForm';
import { AccountItem, Cheque } from '../types/erp';
import { ChequeVoucherDoc } from '../components/documents/FinanceDocs';
import { amountInWords } from '../utils/words';
import { fromMinor, toMinor } from '../utils/calculations';
import { LedgerError, accountBalance, fmtMoney, isMoneyAccount, newId, nextAccountCode, normalizeAccountType, postings } from '../utils/ledger';
import { openDocs } from '../utils/receivables';
import { openBills, vendorList } from '../utils/payables';
import {
  BANK_TX_LABELS,
  BankTxKind,
  CHEQUE_STATUS_LABELS,
  addChequeBook,
  leavesLeft,
  nextChequeSerial,
  setChequeBookActive,
  spoilChequeLeaf,
  bounceCheque,
  cancelCheque,
  clearCheque,
  clearedBalance,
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
import { canSeeView } from '../utils/roles';

export type BankTab = 'banks' | 'reconciliation' | 'cheques' | 'transactions' | 'statements';
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/**
 * Bank screens. Each sidebar item opens one screen: Bank statements and Bank reconciliation stand alone;
 * Bank transactions groups the day-to-day bank work (debit / credit register, cheques, bank accounts).
 */
export const BankingView: React.FC<LedgerPanelProps & { initialTab?: BankTab; onPrint?: (node: React.ReactNode) => void }> = (props) => {
  if (props.initialTab === 'reconciliation') return <ReconciliationPanel {...props} />;
  if (props.initialTab === 'statements') return <StatementPanel {...props} />;
  return <BankTransactionsScreen {...props} />;
};

const BankTransactionsScreen: React.FC<LedgerPanelProps & { initialTab?: BankTab; onPrint?: (node: React.ReactNode) => void }> = (props) => {
  const [tab, setTab] = useState<BankTab>(props.initialTab === 'cheques' || props.initialTab === 'banks' ? props.initialTab : 'transactions');
  const tabs = [
    { key: 'transactions', label: 'Debit / credit transactions' },
    { key: 'cheques', label: `Cheques (${(props.db.cheques || []).filter((c) => ['in_hand', 'deposited', 'issued'].includes(c.status)).length} open)` },
    { key: 'banks', label: 'Bank accounts' },
  ].filter((t) => t.key === 'transactions' || canSeeView(props.user.role, t.key));
  return (
    <div className="space-y-5">
      <TabBar active={tab} onChange={(k) => setTab(k as BankTab)} tabs={tabs} />
      {tab === 'transactions' && <BankTxPanel {...props} />}
      {tab === 'cheques' && <ChequesPanel {...props} />}
      {tab === 'banks' && <BanksPanel {...props} />}
    </div>
  );
};

/* ------------------------------------------------------------------ banks */

const BanksPanel: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const banks = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const currencies = (db.rates || []).map((r) => r.code);
  const blank = { id: '', name: '', bank_name: '', branch: '', iban: '', swift: '', currency: 'EGP', opening: '0.00', code: '', allow_overdraft: false };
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
    const fields: Partial<AccountItem> = { name: f.name.trim(), bank_name: f.bank_name.trim(), description: f.branch.trim() || undefined, iban: iban || undefined, swift: f.swift.toUpperCase() || undefined, currency: f.currency, opening: fromMinor(toMinor(f.opening)), code, type: 'bank', allow_overdraft: f.allow_overdraft };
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
            <label className={labelCls}>Currency<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={f.currency} onChange={(qv) => setF({ ...f, currency: qv })} className={inputCls}>{currencies.map((c) => <option key={c}>{c}</option>)}</QuickSelect></label>
            <label className={labelCls}>GL code<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder={`Auto: ${nextAccountCode(db, 'bank')}`} className={`${inputCls} font-mono`} /></label>
            <label className={labelCls}>Opening balance<input type="number" step="0.01" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)] sm:col-span-2 self-end pb-2"><input type="checkbox" checked={f.allow_overdraft} onChange={(e) => setF({ ...f, allow_overdraft: e.target.checked })} /> Allow overdraft (payments may take it below zero)</label>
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
                {canWrite && <td className="py-2.5 px-3 text-right"><button onClick={() => setF({ id: a.id, name: a.name, bank_name: a.bank_name || '', branch: a.description || '', iban: a.iban || '', swift: a.swift || '', currency: a.currency, opening: a.opening || '0.00', code: a.code || '', allow_overdraft: !!a.allow_overdraft })} className="p-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button></td>}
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
          <label className={`${labelCls} sm:col-span-2`}>Bank / cash account<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={acct} onChange={(qv) => setAcct(qv)} className={inputCls}>{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect></label>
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
const OPEN_STATUSES = ['in_hand', 'deposited', 'issued'];
const PURPOSE_LABELS = { vendor: 'Pay a vendor', withdrawal: 'Cash withdrawal for the line', other: 'Other payee' } as const;

type ChequeMode = 'received' | 'issued';

const ChequesPanel: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, onPrint }) => {
  const canWrite = canWriteFinance(user);
  const banks = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const cashBoxes = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'cash' && !a.is_group);
  const postable = (db.acct || []).filter((a) => !a.is_group && !a.sys);
  const [view, setView] = useState<'register' | 'books'>('register');
  const [form, setForm] = useState<ChequeMode | null>(null);
  const [filter, setFilter] = useState<{ kind: 'all' | ChequeMode; status: 'open' | 'all'; q: string }>({ kind: 'all', status: 'all', q: '' });
  const blank = { purpose: 'vendor' as 'vendor' | 'withdrawal' | 'other', party: '', vendor: '', payee: '', cheque_no: '', bank_name: '', bank_acct: banks[0]?.id || '', counter_acct: cashBoxes[0]?.id || '', currency: 'EGP', amount: '', issue_date: today(), due_date: today(), auto: true, cashed_now: false, notes: '' };
  const [f, setF] = useState(blank);
  const [act, setAct] = useState<Record<string, { bank?: string; date?: string }>>({});
  const [error, setError] = useState('');
  const partyObj = useMemo(() => {
    const [k, ...rest] = f.party.split('|');
    const id = rest.join('|');
    if (!id) return undefined;
    const name = k === 'agent' ? String((db.m.agents || []).find((a) => a.id === id)?.name || id) : id;
    return { kind: k as 'client' | 'agent', id, name };
  }, [f.party, db.m.agents]);
  const bank = banks.find((b) => b.id === f.bank_acct);
  const serial = form === 'issued' && bank ? nextChequeSerial(db, bank.id) : null;
  const openTotal =
    form === 'received'
      ? partyObj ? openDocs(db, partyObj).filter((d) => d.currency === f.currency).reduce((s, d) => s + d.open, 0) : 0
      : f.purpose === 'vendor' && f.vendor && bank ? openBills(db, f.vendor).filter((x) => x.bill.currency === bank.currency).reduce((s, x) => s + x.open, 0) : 0;
  const asOf = today();
  const q = filter.q.trim().toLowerCase();
  const list = (db.cheques || [])
    .filter((c) => selectedBranch === 'all' || !c.branch_id || c.branch_id === selectedBranch)
    .filter((c) => filter.kind === 'all' || c.kind === filter.kind)
    .filter((c) => filter.status === 'all' || OPEN_STATUSES.includes(c.status))
    .filter((c) => !q || [c.no, c.cheque_no, c.party_name, c.payee, c.bank_name].some((x) => (x || '').toLowerCase().includes(q)))
    .sort((a, b) => {
      const ao = OPEN_STATUSES.includes(a.status), bo = OPEN_STATUSES.includes(b.status);
      if (ao !== bo) return ao ? -1 : 1;
      return ao ? a.due_date.localeCompare(b.due_date) : b.issue_date.localeCompare(a.issue_date);
    });
  const sumOpen = (k: ChequeMode) => (db.cheques || []).filter((c) => c.kind === k && OPEN_STATUSES.includes(c.status)).reduce<Record<string, number>>((m, c) => ({ ...m, [c.currency]: (m[c.currency] || 0) + toMinor(c.amount) }), {});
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
  const print = (c: Cheque) => onPrint?.(<ChequeVoucherDoc db={db} cheque={c} brand={db.brand} tpl={db.tpl} />);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => {
      const branch_id = selectedBranch === 'all' ? undefined : selectedBranch;
      if (form === 'received') {
        if (!partyObj) throw new LedgerError('Choose the client or agent.');
        const r = receiveCheque(db, { party: partyObj, cheque_no: f.cheque_no, bank_name: f.bank_name, currency: f.currency, amount: f.amount, issue_date: f.issue_date, due_date: f.due_date, auto_allocate: f.auto, notes: f.notes || undefined, branch_id }, user.email);
        onSaveDb(r.db);
        onNotify?.(`Cheque ${r.cheque.cheque_no} received from ${r.cheque.party_name} (${r.cheque.no}).`);
      } else {
        const v = f.purpose === 'vendor' ? vendorList(db).find((x) => x.id === f.vendor) : undefined;
        if (f.purpose === 'vendor' && !v) throw new LedgerError('Choose the vendor.');
        const r = issueCheque(
          db,
          { purpose: f.purpose, bank_acct: f.bank_acct, cheque_no: f.cheque_no, vendor: v, payee: f.payee, counter_acct: f.purpose === 'vendor' ? undefined : f.counter_acct, amount: f.amount, issue_date: f.issue_date, due_date: f.due_date, auto_allocate: f.auto, cashed_now: f.cashed_now, notes: f.notes || undefined, branch_id },
          user.email
        );
        onSaveDb(r.db);
        onNotify?.(`Cheque ${r.cheque.cheque_no} written to ${r.cheque.party_name}${r.cheque.status === 'presented' ? ' and cashed' : ''}.`);
      }
      setForm(null);
      setF({ ...blank, bank_acct: f.bank_acct });
    });
  };
  const open = (k: ChequeMode) => {
    setForm(k);
    setError('');
    setF({ ...blank, bank_acct: f.bank_acct || banks[0]?.id || '', cashed_now: false });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(['register', 'books'] as const).map((k) => (
          <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${view === k ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)]'}`}>
            {k === 'register' ? 'Cheque register' : `Cheque books (${(db.chequebooks || []).filter((b) => b.active && leavesLeft(b) > 0).length})`}
          </button>
        ))}
        {view === 'register' && canWrite && (
          <span className="ml-auto flex gap-2">
            <button onClick={() => open('received')} className={btnGhost}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> Receive cheque</button>
            <button onClick={() => open('issued')} className={btnPrimary}><Plus className="w-3.5 h-3.5 inline -mt-0.5" /> Write cheque</button>
          </span>
        )}
      </div>

      {view === 'books' && <ChequeBooksPanel db={db} user={user} selectedBranch={selectedBranch} onSaveDb={onSaveDb} onNotify={onNotify} />}

      {view === 'register' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['received', 'issued'] as const).map((k) => {
              const t = sumOpen(k);
              const n = (db.cheques || []).filter((c) => c.kind === k && OPEN_STATUSES.includes(c.status)).length;
              return (
                <div key={k} className={`${cardCls} !p-4`}>
                  <div className="text-[10px] uppercase font-bold text-[var(--mut)]">{k === 'received' ? 'Cheques in hand (notes receivable)' : 'Cheques not yet paid by bank (notes payable)'}</div>
                  <div className="text-lg font-black font-mono text-[var(--ink)]">{Object.keys(t).length ? Object.entries(t).map(([c, v]) => `${c} ${fmtMoney(v)}`).join(' · ') : '0.00'}</div>
                  <div className="text-[11px] text-[var(--mut)]">{n} cheque{n === 1 ? '' : 's'}</div>
                </div>
              );
            })}
          </div>

          {form && (
            <form onSubmit={submit} className={`${cardCls} space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--ink)] m-0">{form === 'received' ? 'Receive a cheque' : 'Write a cheque'}</h3>
                <button type="button" onClick={() => setForm(null)} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>
              </div>
              {form === 'issued' && (
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(PURPOSE_LABELS) as Array<keyof typeof PURPOSE_LABELS>).map((k) => (
                    <button type="button" key={k} onClick={() => setF({ ...f, purpose: k, payee: k === 'withdrawal' ? 'Cash' : '', cashed_now: k === 'withdrawal', auto: true })} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${f.purpose === k ? 'border-[var(--ac)] text-[var(--ac)] bg-[var(--ac)]/10' : 'border-[var(--ln)] text-[var(--mut)]'}`}>{PURPOSE_LABELS[k]}</button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {form === 'received' ? (
                  <>
                    <label className={`${labelCls} sm:col-span-2`}>From client / agent *<PartySelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} value={f.party} onChange={(k) => setF({ ...f, party: k })} /></label>
                    <label className={labelCls}>Cheque no. *<input value={f.cheque_no} onChange={(e) => setF({ ...f, cheque_no: e.target.value })} className={`${inputCls} font-mono`} /></label>
                    <label className={labelCls}>Drawee bank *<input value={f.bank_name} onChange={(e) => setF({ ...f, bank_name: e.target.value })} className={inputCls} placeholder="Bank printed on the cheque" /></label>
                    <label className={labelCls}>Currency<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={f.currency} onChange={(qv) => setF({ ...f, currency: qv })} className={inputCls}>{(db.rates || []).map((r) => <option key={r.code}>{r.code}</option>)}</QuickSelect></label>
                  </>
                ) : (
                  <>
                    <label className={`${labelCls} sm:col-span-2`}>Drawn on (our bank) *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={f.bank_acct} onChange={(qv) => setF({ ...f, bank_acct: qv })} className={inputCls}>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</QuickSelect></label>
                    <label className={labelCls}>Cheque no.<input value={f.cheque_no} onChange={(e) => setF({ ...f, cheque_no: e.target.value })} className={`${inputCls} font-mono`} placeholder={serial ? `${serial.serial} (next)` : 'No cheque book'} /></label>
                    <div className="text-[11px] text-[var(--mut)] self-end pb-2">
                      {serial ? <>Book {String(serial.book.first).padStart(serial.book.width, '0')}–{String(serial.book.last).padStart(serial.book.width, '0')}, {leavesLeft(serial.book)} leaves left</> : <span className="text-amber-500">Add a cheque book to number cheques automatically.</span>}
                    </div>
                    {f.purpose === 'vendor' && <label className={`${labelCls} sm:col-span-2`}>Vendor *<VendorSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} value={f.vendor} onChange={(v) => setF({ ...f, vendor: v, payee: vendorList(db).find((x) => x.id === v)?.name || '' })} /></label>}
                    {f.purpose === 'withdrawal' && <label className={`${labelCls} sm:col-span-2`}>Cash received into (cash box) *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'cash' }, label: '+ Add new cash box…' }} value={f.counter_acct} onChange={(qv) => setF({ ...f, counter_acct: qv })} className={inputCls}>{cashBoxes.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect></label>}
                    {f.purpose === 'other' && <label className={`${labelCls} sm:col-span-2`}>Account charged *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts' }} value={f.counter_acct} onChange={(qv) => setF({ ...f, counter_acct: qv })} className={inputCls}><option value="">Choose…</option><AccountOptions accounts={postable.filter((a) => a.id !== f.bank_acct)} /></QuickSelect></label>}
                    <label className={`${labelCls} sm:col-span-2`}>Pay to the order of *<input value={f.payee} onChange={(e) => setF({ ...f, payee: e.target.value })} className={inputCls} placeholder="Name written on the cheque" /></label>
                  </>
                )}
                <label className={labelCls}>Amount *{bank && form === 'issued' ? ` (${bank.currency})` : ''}<input type="number" step="0.01" min="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${inputCls} font-mono`} /></label>
                <label className={labelCls}>Cheque date<DateInput value={f.issue_date} onChange={(e) => setF({ ...f, issue_date: e.target.value, due_date: f.due_date < e.target.value ? e.target.value : f.due_date })} className={inputCls} /></label>
                <label className={labelCls}>Due date<DateInput value={f.due_date} min={f.issue_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} className={inputCls} /></label>
                <label className={labelCls}>Notes<input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={inputCls} /></label>
              </div>
              {toMinor(f.amount) > 0 && <div className="text-[11px] font-semibold text-[var(--ink)]">{amountInWords(f.amount, form === 'issued' ? bank?.currency || '' : f.currency)}</div>}
              <div className="flex flex-wrap gap-4 text-xs">
                {(form === 'received' || f.purpose === 'vendor') && (
                  <label className="flex items-center gap-2 text-[var(--ink)]">
                    <input type="checkbox" checked={f.auto} onChange={(e) => setF({ ...f, auto: e.target.checked })} />
                    Apply to the oldest open {form === 'received' ? 'invoices' : 'bills'}
                    {openTotal > 0 && <span className="text-[var(--mut)]">(open {fmtMoney(openTotal)})</span>}
                  </label>
                )}
                {form === 'issued' && (
                  <label className="flex items-center gap-2 text-[var(--ink)]">
                    <input type="checkbox" checked={f.cashed_now} onChange={(e) => setF({ ...f, cashed_now: e.target.checked })} />
                    Already paid by the bank today (cashed)
                  </label>
                )}
              </div>
              <p className="text-[10px] text-[var(--mut)] m-0">
                {form === 'received'
                  ? 'Posts Dr Cheques under collection / Cr the client. Collect it into a bank when it is paid; a bounced cheque restores the balance.'
                  : f.purpose === 'withdrawal'
                    ? 'Posts Dr cash box / Cr Cheques payable, then Dr Cheques payable / Cr bank when cashed.'
                    : 'Posts Dr ' + (f.purpose === 'vendor' ? 'the vendor' : 'the chosen account') + ' / Cr Cheques payable; the bank is credited when the cheque is paid. A cancelled cheque keeps its serial in the register.'}
              </p>
              <div className="flex justify-end"><button type="submit" className={btnPrimary}>{form === 'received' ? 'Record cheque' : 'Write cheque'}</button></div>
              {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
            </form>
          )}

          <div className={cardCls}>
            <div className="flex flex-wrap gap-2 mb-3">
              <select value={filter.kind} onChange={(e) => setFilter({ ...filter, kind: e.target.value as typeof filter.kind })} className={`${inputCls} !w-auto`}>
                <option value="all">Received and issued</option>
                <option value="received">Received</option>
                <option value="issued">Issued</option>
              </select>
              <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as typeof filter.status })} className={`${inputCls} !w-auto`}>
                <option value="all">All statuses</option>
                <option value="open">Open only</option>
              </select>
              <input value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} placeholder="Search cheque no., name, bank" className={`${inputCls} !w-64`} />
            </div>
            {error && !form && <p className="text-xs font-semibold text-red-500 mt-0">{error}</p>}
            <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Type</th><th className={thCls}>Cheque no.</th><th className={thCls}>Name</th><th className={thCls}>Bank</th><th className={thCls}>Cheque date</th><th className={thCls}>Due</th><th className={`${thCls} text-right`}>Amount</th><th className={thCls}>Status</th><th className={`${thCls} text-right`}>Actions</th></tr></thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {list.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-[var(--mut)] italic">No cheques.</td></tr>}
                {list.map((c) => {
                  const isOpen = OPEN_STATUSES.includes(c.status);
                  const dueSoon = isOpen && c.due_date <= addDays(asOf, 3);
                  const a = act[c.id] || {};
                  const date = a.date || (c.due_date > asOf ? asOf : c.due_date);
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 px-3"><span className={`text-[10px] font-bold ${c.kind === 'received' ? 'text-sky-500' : 'text-amber-500'}`}>{c.kind === 'received' ? 'Received' : 'Issued'}</span><div className="text-[10px] text-[var(--mut)] font-mono">{c.no}</div></td>
                      <td className="py-2.5 px-3 font-mono font-bold">{c.cheque_no}</td>
                      <td className="py-2.5 px-3 font-semibold">{c.payee || c.party_name}{c.kind === 'issued' && c.purpose && c.purpose !== 'vendor' && <div className="text-[10px] text-[var(--mut)] font-normal">{PURPOSE_LABELS[c.purpose]}</div>}</td>
                      <td className="py-2.5 px-3">{c.bank_name}{c.bank_acct && c.kind === 'received' ? <div className="text-[10px] text-[var(--mut)]">into {(db.acct || []).find((x) => x.id === c.bank_acct)?.name}</div> : null}</td>
                      <td className="py-2.5 px-3">{fmtDate(c.issue_date)}</td>
                      <td className={`py-2.5 px-3 ${dueSoon ? 'text-amber-500 font-bold' : ''}`}>{fmtDate(c.due_date)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{c.currency} {fmtMoney(toMinor(c.amount))}</td>
                      <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap ${STATUS_STYLE[c.status]}`}>{CHEQUE_STATUS_LABELS[c.status]}</span>{c.cleared_on && <div className="text-[10px] text-[var(--mut)]">{fmtDate(c.cleared_on)}</div>}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {canWrite && isOpen && (
                          <span className="inline-flex gap-1 items-center mr-1">
                            {c.kind === 'received' && c.status !== 'deposited' && (
                              <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={a.bank || c.bank_acct || banks[0]?.id || ''} onChange={(qv) => setAct({ ...act, [c.id]: { ...a, bank: qv } })} className="px-1 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[10px] max-w-[120px]" title="Bank to collect into">{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</QuickSelect>
                            )}
                            <DateInput value={date} onChange={(e) => setAct({ ...act, [c.id]: { ...a, date: e.target.value } })} className="px-1 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[10px] w-[108px]" title="Date" />
                            <button onClick={() => run(() => { onSaveDb(clearCheque(db, c.id, date, user.email, c.kind === 'received' ? a.bank || c.bank_acct || banks[0]?.id : undefined)); onNotify?.(`Cheque ${c.cheque_no} ${c.kind === 'received' ? 'collected' : 'paid by bank'}.`); })} className={btnGhost}>{c.kind === 'received' ? 'Collected' : 'Paid'}</button>
                            {c.kind === 'received' ? (
                              <button onClick={() => run(() => { onSaveDb(bounceCheque(db, c.id, 'Returned unpaid', user.email)); onNotify?.(`Cheque ${c.cheque_no} bounced; the client owes the amount again.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Bounced</button>
                            ) : (
                              <button onClick={() => run(() => { onSaveDb(cancelCheque(db, c.id, 'Cancelled', user.email)); onNotify?.(`Cheque ${c.cheque_no} cancelled.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Cancel</button>
                            )}
                          </span>
                        )}
                        {canWrite && c.kind === 'received' && c.status === 'cleared' && <button onClick={() => run(() => { onSaveDb(bounceCheque(db, c.id, 'Returned unpaid after collection', user.email)); onNotify?.(`Cheque ${c.cheque_no} bounced.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer mr-1">Bounced</button>}
                        {onPrint && <button onClick={() => print(c)} className={btnGhost} title="Print voucher"><Printer className="w-3 h-3 inline" /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Open cheques are listed by due date. Highlighted due dates fall within the next 3 days.</p>
          </div>
        </>
      )}
    </div>
  );
};

const ChequeBooksPanel: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const banks = (db.acct || []).filter((a) => normalizeAccountType(a.type, a) === 'bank' && !a.is_group);
  const [f, setF] = useState({ bank_acct: banks[0]?.id || '', first: '', last: '', received_on: today(), notes: '' });
  const [error, setError] = useState('');
  const books = (db.chequebooks || []).slice().sort((a, b) => a.bank_acct.localeCompare(b.bank_acct) || a.first - b.first);
  const run = (fn: () => void) => {
    setError('');
    try {
      fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const fmt = (n: number, w: number) => String(n).padStart(w, '0');
  return (
    <div className="space-y-5">
      {canWrite && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => { onSaveDb(addChequeBook(db, f, user.email)); onNotify?.('Cheque book added.'); setF({ ...f, first: '', last: '', notes: '' }); }); }} className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Add a cheque book</h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <label className={`${labelCls} sm:col-span-2`}>Bank account *<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={f.bank_acct} onChange={(qv) => setF({ ...f, bank_acct: qv })} className={inputCls}>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</QuickSelect></label>
            <label className={labelCls}>First serial *<input value={f.first} onChange={(e) => setF({ ...f, first: e.target.value.replace(/\D/g, '') })} className={`${inputCls} font-mono`} placeholder="e.g. 000101" /></label>
            <label className={labelCls}>Last serial *<input value={f.last} onChange={(e) => setF({ ...f, last: e.target.value.replace(/\D/g, '') })} className={`${inputCls} font-mono`} placeholder="e.g. 000150" /></label>
            <label className={labelCls}>Received from bank<DateInput value={f.received_on} onChange={(e) => setF({ ...f, received_on: e.target.value })} className={inputCls} /></label>
          </div>
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Add book</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
      <div className={cardCls}>
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Bank account</th><th className={thCls}>Serials</th><th className={thCls}>Next serial</th><th className={`${thCls} text-center`}>Used</th><th className={`${thCls} text-center`}>Left</th><th className={thCls}>Received</th><th className={thCls}>Status</th>{canWrite && <th className={`${thCls} text-right`}>Actions</th>}</tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {books.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No cheque books yet. Add one so written cheques take the next serial automatically.</td></tr>}
            {books.map((b) => {
              const left = leavesLeft(b);
              return (
                <tr key={b.id}>
                  <td className="py-2.5 px-3 font-semibold">{accountLabel((db.acct || []).find((a) => a.id === b.bank_acct))}</td>
                  <td className="py-2.5 px-3 font-mono">{fmt(b.first, b.width)} – {fmt(b.last, b.width)}</td>
                  <td className="py-2.5 px-3 font-mono font-bold">{left ? fmt(b.next, b.width) : '—'}</td>
                  <td className="py-2.5 px-3 text-center">{b.next - b.first}</td>
                  <td className="py-2.5 px-3 text-center">{left}</td>
                  <td className="py-2.5 px-3">{fmtDate(b.received_on)}</td>
                  <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${!left ? 'bg-slate-500/15 text-slate-400' : b.active ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>{!left ? 'Finished' : b.active ? 'In use' : 'On hold'}</span></td>
                  {canWrite && (
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {left > 0 && <button onClick={() => onSaveDb(setChequeBookActive(db, b.id, !b.active))} className={`${btnGhost} mr-1`}>{b.active ? 'Hold' : 'Use'}</button>}
                      {left > 0 && b.active && <button onClick={() => run(() => { onSaveDb(spoilChequeLeaf(db, b.bank_acct, 'Spoiled leaf', user.email, today())); onNotify?.(`Leaf ${fmt(b.next, b.width)} recorded as void.`); })} className="px-2 py-1 rounded-lg border border-red-500/40 text-red-400 text-[11px] font-semibold cursor-pointer">Void next leaf</button>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Each written cheque takes the next serial of the oldest book in use for that bank. Spoiled leaves and cancelled cheques stay in the register so the serial sequence has no gaps.</p>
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
  const [view, setView] = useState({ acct: '', from: `${today().slice(0, 8)}01`, to: today(), all: false });
  const shownBanks = view.acct ? banks.filter((b) => b.id === view.acct) : banks;
  const entries = new Map((db.journals || []).map((j) => [j.id, j]));
  const rows = postings(db, { acct: shownBanks.map((b) => b.id), from: view.from || undefined, to: view.to || undefined, branch: selectedBranch })
    .filter((p) => view.all || p.source === 'bank')
    .sort((x, y) => (x.date === y.date ? x.no.localeCompare(y.no) : x.date.localeCompare(y.date)));
  const totals = new Map<string, { dr: number; cr: number }>();
  for (const p of rows) {
    const t = totals.get(p.currency) || { dr: 0, cr: 0 };
    if (p.fc > 0) t.dr += p.fc;
    else t.cr -= p.fc;
    totals.set(p.currency, t);
  }
  const counterOf = (p: (typeof rows)[number]) =>
    (entries.get(p.entry_id || '')?.lines || [])
      .filter((l) => l.acct !== p.acct)
      .map((l) => all.find((x) => x.id === l.acct)?.name || '')
      .filter(Boolean)
      .join(', ');
  return (
    <div className="space-y-5">
      {canWrite && (
        <form onSubmit={submit} className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0">New bank transaction</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>Type<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as BankTxKind, counter: '' })} className={inputCls}>{(Object.keys(BANK_TX_LABELS) as BankTxKind[]).map((k) => <option key={k} value={k}>{BANK_TX_LABELS[k]}</option>)}</select></label>
            <label className={labelCls}>{f.kind === 'transfer' ? 'From bank' : 'Bank'}<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={f.acct} onChange={(qv) => setF({ ...f, acct: qv })} className={inputCls}>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</QuickSelect></label>
            <label className={labelCls}>
              {f.kind === 'deposit' ? 'Deposited from' : f.kind === 'withdrawal' ? 'Withdrawn to' : f.kind === 'transfer' ? 'To account' : f.kind === 'charges' ? 'Expense account (default bank charges)' : 'Income account (default FX / other income)'}
              <select value={f.counter} onChange={(e) => setF({ ...f, counter: e.target.value })} className={inputCls}><option value="">{f.kind === 'charges' || f.kind === 'interest' ? 'Default' : 'Select…'}</option><AccountOptions accounts={counterChoices} /></select>
            </label>
            <label className={labelCls}>Date<DateInput value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></label>
            <label className={labelCls}>Amount ({bank?.currency})<input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={`${inputCls} font-mono`} />{(f.kind === 'withdrawal' || f.kind === 'transfer' || f.kind === 'charges') && <AvailableBalance db={db} acct={bank} amount={f.amount} />}</label>
            {f.kind === 'transfer' && dest && bank && dest.currency !== bank.currency && <label className={labelCls}>Amount received ({dest.currency})<input type="number" step="0.01" value={f.amount_to} onChange={(e) => setF({ ...f, amount_to: e.target.value })} className={`${inputCls} font-mono`} placeholder="At bank's rate" /></label>}
            <label className={labelCls}>Bank reference<input value={f.bank_ref} onChange={(e) => setF({ ...f, bank_ref: e.target.value })} className={inputCls} /></label>
            <label className={`${labelCls} sm:col-span-2`}>Description<input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} className={inputCls} /></label>
          </div>
          <p className="text-[10px] text-[var(--mut)] m-0">Deposits debit the bank, withdrawals credit it. For a transfer between currencies, enter the amount the bank actually credited; the difference to the book rate goes to FX gains / losses. Client receipts are recorded under Customers & agents › Receipts and vendor payments under Vendors › Bills & pay bills, so balances stay right.</p>
          <div className="flex justify-end"><button type="submit" className={btnPrimary}>Post</button></div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}
      <div className={`${cardCls} space-y-3`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${labelCls} min-w-[240px]`}>Bank<select value={view.acct} onChange={(e) => setView({ ...view, acct: e.target.value })} className={inputCls}><option value="">All banks</option>{banks.map((b) => <option key={b.id} value={b.id}>{accountLabel(b)}</option>)}</select></label>
          <label className={labelCls}>From<DateInput value={view.from} onChange={(e) => setView({ ...view, from: e.target.value })} className={inputCls} /></label>
          <label className={labelCls}>To<DateInput value={view.to} onChange={(e) => setView({ ...view, to: e.target.value })} className={inputCls} /></label>
          <label className="flex items-center gap-2 text-xs text-[var(--ink)] mb-2"><input type="checkbox" checked={view.all} onChange={(e) => setView({ ...view, all: e.target.checked })} /> Include receipts, bill payments and cheques</label>
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Date</th><th className={thCls}>No.</th><th className={thCls}>Bank</th><th className={thCls}>Source</th><th className={thCls}>Description</th><th className={thCls}>Other account</th><th className={`${thCls} text-right`}>Debit (in)</th><th className={`${thCls} text-right`}>Credit (out)</th><th className={thCls}>Status</th></tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {rows.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-[var(--mut)] italic">No bank transactions in this period.</td></tr>}
            {rows.map((p) => {
              const j = entries.get(p.entry_id || '');
              return (
                <tr key={p.id} className={j?.status === 'reversed' ? 'opacity-50' : ''}>
                  <td className="py-2.5 px-3">{fmtDate(p.date)}</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{p.no}</td>
                  <td className="py-2.5 px-3">{all.find((a) => a.id === p.acct)?.name}</td>
                  <td className="py-2.5 px-3">{SOURCE_LABELS[p.source] || p.source}</td>
                  <td className="py-2.5 px-3">{[p.party_name, p.memo].filter(Boolean).join(' · ')}</td>
                  <td className="py-2.5 px-3 text-[11px] text-[var(--mut)]">{counterOf(p)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--ok)]">{p.fc > 0 ? `${fmtMoney(p.fc)} ${p.currency}` : ''}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-red-400">{p.fc < 0 ? `${fmtMoney(-p.fc)} ${p.currency}` : ''}</td>
                  <td className="py-2.5 px-3">{j?.status === 'reversed' ? 'Reversed' : j?.reversal_of ? 'Reversal' : 'Posted'}</td>
                </tr>
              );
            })}
          </tbody>
          {totals.size > 0 && (
            <tfoot>
              {[...totals.entries()].map(([cur, t]) => (
                <tr key={cur} className="border-t-2 border-[var(--ln)] font-bold"><td colSpan={6} className="py-2 px-3">Totals {cur}</td><td className="py-2 px-3 text-right font-mono">{fmtMoney(t.dr)}</td><td className="py-2 px-3 text-right font-mono">{fmtMoney(t.cr)}</td><td /></tr>
              ))}
            </tfoot>
          )}
        </table>
        </div>
        <p className="text-[10px] text-[var(--mut)] m-0">Debit = money into the bank, credit = money out. To correct a transaction, reverse it under Chart of accounts › Journal entries. For one bank's running balance, open Bank statements.</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ statements */

const StatementPanel: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, onPrint }) => {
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
        <label className={`${labelCls} min-w-[280px]`}>Account<QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={acct} onChange={(qv) => setAcct(qv)} className={inputCls}>{banks.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect></label>
        <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
        <label className={labelCls}>To<DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
        {onPrint && <button onClick={() => onPrint(node)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print</button>}
      </div>
      <div className={cardCls}><div className="border border-[var(--ln)] rounded-xl overflow-hidden">{node}</div></div>
    </div>
  );
};
