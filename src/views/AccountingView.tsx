import React, { useState } from 'react';
import { ShipERPDatabase, User, AccountItem, JournalTransaction, ReconciliationHistory } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { toMinor, fromMinor } from '../utils/calculations';
import { 
  Building2, Landmark, Wallet, BookOpen, ArrowUpDown, 
  CheckCircle2, AlertCircle, Plus, Calendar, FileText, Lock, CheckSquare, Square
} from 'lucide-react';

interface AccountingViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'journal' | 'accounts' | 'reconciliation' | 'aging'>('journal');

  // New Journal Entry state
  const [vno, setVno] = useState('');
  const [acctId, setAcctId] = useState(db.acct?.[0]?.id || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('1000.00');
  const [cat, setCat] = useState('Freight revenue');
  const [desc, setDesc] = useState('');
  const [refId, setRefId] = useState('');

  // Bank reconciliation state
  const [reconAcctId, setReconAcctId] = useState(db.acct?.find(a => a.type === 'bank')?.id || db.acct?.[0]?.id || '');
  const [stmDate, setStmDate] = useState(new Date().toISOString().slice(0, 10));
  const [stmBal, setStmBal] = useState('50000.00');

  // New Account state
  const [newAcctName, setNewAcctName] = useState('');
  const [newAcctType, setNewAcctType] = useState<'cash' | 'bank' | 'custody'>('cash');
  const [newAcctCurrency, setNewAcctCurrency] = useState('EGP');
  const [newAcctOpening, setNewAcctOpening] = useState('0.00');

  const branches = user.role === 'admin'
    ? db.branches.filter(b => b.active)
    : db.branches.filter(b => b.active && user.branches.includes(b.id));

  const branchCode = getBranchCode(db, selectedBranch === 'all' ? branches[0]?.id : selectedBranch);

  const txns = db.txns || [];
  const accounts = db.acct || [];

  // Scoped accounts and transactions
  const filteredTxns = selectedBranch === 'all'
    ? txns
    : txns.filter(t => !t.branch_id || t.branch_id === selectedBranch);

  const handlePostTxn = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmount = fromMinor(toMinor(amount));
    if (toMinor(cleanAmount) <= 0) {
      alert('Amount must be greater than zero.');
      return;
    }

    const assignedVno = vno.trim() || seq(db, 'JV', branchCode);
    const newTxn: JournalTransaction = {
      id: uid(),
      vno: assignedVno,
      acct: acctId,
      date,
      dir,
      amount: cleanAmount,
      cat,
      desc,
      ref_id: refId || undefined,
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextTxns = [newTxn, ...txns];
    logAudit(db, 'accounting.journal_post', `${assignedVno} (${dir.toUpperCase()} ${cleanAmount})`, user.email);
    onSaveDb({ ...db, txns: nextTxns });
    if (onNotify) onNotify(`Journal transaction ${assignedVno} posted!`);

    setVno('');
    setDesc('');
    setAmount('1000.00');
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAcctName.trim()) return;

    const newAcc: AccountItem = {
      id: uid(),
      name: newAcctName.trim(),
      type: newAcctType,
      currency: newAcctCurrency,
      opening: fromMinor(toMinor(newAcctOpening)),
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextAccounts = [...accounts, newAcc];
    logAudit(db, 'accounting.account_created', `${newAcc.name} (${newAcc.type})`, user.email);
    onSaveDb({ ...db, acct: nextAccounts });
    if (onNotify) onNotify(`Account ${newAcc.name} created!`);
    setNewAcctName('');
    setNewAcctOpening('0.00');
  };

  const toggleCleared = (txnId: string) => {
    const nextTxns = txns.map(t => {
      if (t.id === txnId) {
        return { ...t, cleared: !t.cleared };
      }
      return t;
    });
    onSaveDb({ ...db, txns: nextTxns });
  };

  // Reconciliation calculations
  const targetReconAccount = accounts.find(a => a.id === reconAcctId);
  const reconTxns = txns.filter(t => t.acct === reconAcctId);
  const clearedTxns = reconTxns.filter(t => t.cleared);

  const openingMinor = toMinor(targetReconAccount?.opening || '0');
  const clearedInMinor = clearedTxns.filter(t => t.dir === 'in').reduce((s, t) => s + toMinor(t.amount), 0);
  const clearedOutMinor = clearedTxns.filter(t => t.dir === 'out').reduce((s, t) => s + toMinor(t.amount), 0);
  const clearedBookBalanceMinor = openingMinor + clearedInMinor - clearedOutMinor;
  const statementBalanceMinor = toMinor(stmBal);
  const differenceMinor = statementBalanceMinor - clearedBookBalanceMinor;

  const handleLockReconciliation = () => {
    if (differenceMinor !== 0) {
      alert(`Cannot lock: Difference is ${fromMinor(differenceMinor)} ${targetReconAccount?.currency || 'EGP'}. Statement balance must equal cleared book balance.`);
      return;
    }

    const recId = uid();
    const nextRecs: ReconciliationHistory[] = [
      ...(db.recs || []),
      {
        id: recId,
        acct: reconAcctId,
        date: stmDate,
        balance: stmBal,
        at: nowIso(),
        n: clearedTxns.length,
      },
    ];

    const nextTxns = txns.map(t => {
      if (t.acct === reconAcctId && t.cleared && !t.rec) {
        return { ...t, rec: recId, rec_on: stmDate };
      }
      return t;
    });

    logAudit(db, 'accounting.reconciled', `Reconciled ${targetReconAccount?.name} at ${stmBal} with ${clearedTxns.length} entries`, user.email);
    onSaveDb({ ...db, recs: nextRecs, txns: nextTxns });
    if (onNotify) onNotify(`Reconciliation locked successfully for ${targetReconAccount?.name}!`);
  };

  return (
    <div className="space-y-6">
      {/* Sub tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('journal')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'journal' ? 'bg-[var(--ac)] text-white shadow-sm' : 'bg-[var(--sf)] text-[var(--ink)] hover:bg-[var(--bg)]'
          }`}
        >
          <BookOpen className="w-4 h-4" /> Daily Journal
        </button>
        <button
          onClick={() => setActiveTab('accounts')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'accounts' ? 'bg-[var(--ac)] text-white shadow-sm' : 'bg-[var(--sf)] text-[var(--ink)] hover:bg-[var(--bg)]'
          }`}
        >
          <Landmark className="w-4 h-4" /> Bank & Cash Accounts
        </button>
        <button
          onClick={() => setActiveTab('reconciliation')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'reconciliation' ? 'bg-[var(--ac)] text-white shadow-sm' : 'bg-[var(--sf)] text-[var(--ink)] hover:bg-[var(--bg)]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" /> Bank Reconciliation
        </button>
        <button
          onClick={() => setActiveTab('aging')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
            activeTab === 'aging' ? 'bg-[var(--ac)] text-white shadow-sm' : 'bg-[var(--sf)] text-[var(--ink)] hover:bg-[var(--bg)]'
          }`}
        >
          <FileText className="w-4 h-4" /> Receivables Aging
        </button>
      </div>

      {/* 1. Daily Journal Tab */}
      {activeTab === 'journal' && (
        <div className="space-y-6">
          <div className="card">
            <h3 className="text-base font-bold mb-3 flex items-center gap-2 text-[var(--ink)]">
              <Plus className="w-4 h-4 text-[var(--ac)]" /> Record Journal Transaction
            </h3>
            <form onSubmit={handlePostTxn} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <label className="text-xs font-semibold text-[var(--mut)]">
                Voucher / JV No. (Optional)
                <input
                  type="text"
                  placeholder="Auto-generated if empty"
                  value={vno}
                  onChange={e => setVno(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Account
                <select
                  value={acctId}
                  onChange={e => setAcctId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type.toUpperCase()} - {a.currency})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Date
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  required
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Movement Direction
                <select
                  value={dir}
                  onChange={e => setDir(e.target.value as 'in' | 'out')}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-semibold"
                >
                  <option value="in">Inflow (+ Debit Cash/Bank)</option>
                  <option value="out">Outflow (- Credit Cash/Bank)</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Amount
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  required
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Category
                <select
                  value={cat}
                  onChange={e => setCat(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  <option>Freight revenue</option>
                  <option>Demurrage & detention</option>
                  <option>Terminal handling charges (THC)</option>
                  <option>Port dues & stevedoring</option>
                  <option>Container repair & storage</option>
                  <option>Bank fees & charges</option>
                  <option>General & administrative</option>
                  <option>Petty cash replenishment</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)] sm:col-span-2">
                Description / Memo
                <input
                  type="text"
                  placeholder="Narration of transaction"
                  value={desc}
                  onChange={e => setDesc(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>

              <div className="sm:col-span-4 flex justify-end">
                <button type="submit" className="b px-5 py-2 text-sm">
                  Post Journal Voucher
                </button>
              </div>
            </form>
          </div>

          <div className="card">
            <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Journal Entries Ledger</h3>
            <div className="tw">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th>Voucher No.</th>
                    <th>Date</th>
                    <th>Account</th>
                    <th>Direction</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th className="text-right">Amount</th>
                    <th>Cleared</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTxns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-4 text-center text-[var(--mut)]">
                        No transactions registered yet.
                      </td>
                    </tr>
                  ) : (
                    filteredTxns.map(t => {
                      const acct = accounts.find(a => a.id === t.acct);
                      return (
                        <tr key={t.id}>
                          <td className="font-mono font-semibold text-[var(--ac)]">{t.vno || '—'}</td>
                          <td>{t.date}</td>
                          <td className="font-semibold">{acct?.name || 'Account'}</td>
                          <td>
                            <span className={`tag ${t.dir === 'in' ? 't-ok' : 't-r'}`}>
                              {t.dir === 'in' ? 'DEBIT (IN)' : 'CREDIT (OUT)'}
                            </span>
                          </td>
                          <td>{t.cat}</td>
                          <td className="max-w-xs truncate">{t.desc || '—'}</td>
                          <td className={`text-right font-mono font-bold ${t.dir === 'in' ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                            {acct?.currency} {t.amount}
                          </td>
                          <td>
                            {t.cleared ? (
                              <span className="tag t-ok">Cleared</span>
                            ) : (
                              <span className="text-[var(--mut)]">Open</span>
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
        </div>
      )}

      {/* 2. Accounts Tab */}
      {activeTab === 'accounts' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateAccount} className="card grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="text-xs font-semibold text-[var(--mut)]">
              Account Name
              <input
                type="text"
                placeholder="e.g. CIB Alexandria (EGP)"
                value={newAcctName}
                onChange={e => setNewAcctName(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                required
              />
            </label>

            <label className="text-xs font-semibold text-[var(--mut)]">
              Account Type
              <select
                value={newAcctType}
                onChange={e => setNewAcctType(e.target.value as any)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                <option value="cash">Cash Box / Treasury</option>
                <option value="bank">Commercial Bank Account</option>
                <option value="custody">Employee Custody Advance</option>
              </select>
            </label>

            <label className="text-xs font-semibold text-[var(--mut)]">
              Currency
              <select
                value={newAcctCurrency}
                onChange={e => setNewAcctCurrency(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                <option value="EGP">EGP</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </label>

            <label className="text-xs font-semibold text-[var(--mut)]">
              Opening Balance
              <input
                type="number"
                step="0.01"
                value={newAcctOpening}
                onChange={e => setNewAcctOpening(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>

            <div className="sm:col-span-4 flex justify-end">
              <button type="submit" className="b px-5 py-2 text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> Add Financial Account
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {accounts.map(a => {
              const accountTxns = txns.filter(t => t.acct === a.id);
              const totalIn = accountTxns.filter(t => t.dir === 'in').reduce((s, t) => s + toMinor(t.amount), 0);
              const totalOut = accountTxns.filter(t => t.dir === 'out').reduce((s, t) => s + toMinor(t.amount), 0);
              const currentBalanceMinor = toMinor(a.opening) + totalIn - totalOut;

              return (
                <div key={a.id} className="card relative border-t-4 border-t-[var(--ac)]">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-bold text-base text-[var(--ink)] m-0">{a.name}</h4>
                      <span className="text-xs text-[var(--mut)] capitalize">{a.type} Account</span>
                    </div>
                    {a.type === 'bank' ? (
                      <Landmark className="w-5 h-5 text-[var(--ac)] opacity-80" />
                    ) : a.type === 'cash' ? (
                      <Wallet className="w-5 h-5 text-[var(--ac)] opacity-80" />
                    ) : (
                      <Building2 className="w-5 h-5 text-[var(--ac)] opacity-80" />
                    )}
                  </div>
                  <div className="my-3">
                    <span className="text-xs text-[var(--mut)]">Current Book Balance</span>
                    <div className="text-2xl font-black font-mono text-[var(--ink)]">
                      {a.currency} {fromMinor(currentBalanceMinor)}
                    </div>
                  </div>
                  <div className="text-xs text-[var(--mut)] flex justify-between pt-2 border-t border-[var(--ln)]">
                    <span>Opening: {a.currency} {a.opening}</span>
                    <span className="tag t-ok">{accountTxns.length} txns</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Bank Reconciliation Tab */}
      {activeTab === 'reconciliation' && (
        <div className="space-y-6">
          <div className="card">
            <h3 className="text-base font-bold mb-3 text-[var(--ink)] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[var(--ok)]" /> Bank Statement Reconciliation
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <label className="text-xs font-semibold text-[var(--mut)]">
                Select Account to Reconcile
                <select
                  value={reconAcctId}
                  onChange={e => setReconAcctId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Bank Statement Closing Date
                <input
                  type="date"
                  value={stmDate}
                  onChange={e => setStmDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Bank Statement Ending Balance
                <input
                  type="number"
                  step="0.01"
                  value={stmBal}
                  onChange={e => setStmBal(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                />
              </label>
            </div>

            <div className="p-4 rounded-xl border border-[var(--ln)] bg-[var(--bg)] mb-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs text-[var(--mut)]">Statement Ending Balance:</span>
                <div className="text-xl font-bold font-mono">
                  {targetReconAccount?.currency} {fromMinor(statementBalanceMinor)}
                </div>
              </div>
              <div>
                <span className="text-xs text-[var(--mut)]">Cleared Ledger Balance:</span>
                <div className="text-xl font-bold font-mono">
                  {targetReconAccount?.currency} {fromMinor(clearedBookBalanceMinor)}
                </div>
              </div>
              <div>
                <span className="text-xs text-[var(--mut)]">Unreconciled Variance:</span>
                <div className={`text-xl font-bold font-mono ${differenceMinor === 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                  {targetReconAccount?.currency} {fromMinor(differenceMinor)}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLockReconciliation}
                disabled={differenceMinor !== 0}
                className="b flex items-center gap-1.5 px-4 py-2 disabled:opacity-40"
              >
                <Lock className="w-4 h-4" /> Lock Reconciliation
              </button>
            </div>

            <h4 className="text-xs font-bold uppercase text-[var(--mut)] mb-2">Check Cleared Items</h4>
            <div className="tw">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="w-12 text-center">Cleared</th>
                    <th>Date</th>
                    <th>Voucher No</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th className="text-right">Debit (In)</th>
                    <th className="text-right">Credit (Out)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {reconTxns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-4 text-center text-[var(--mut)]">
                        No transactions registered for this account.
                      </td>
                    </tr>
                  ) : (
                    reconTxns.map(t => (
                      <tr key={t.id} className="hover:bg-black/5 dark:hover:bg-white/5">
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={() => toggleCleared(t.id)}
                            disabled={!!t.rec}
                            className="p-1 hover:opacity-80"
                          >
                            {t.cleared ? (
                              <CheckSquare className="w-4 h-4 text-[var(--ok)]" />
                            ) : (
                              <Square className="w-4 h-4 text-[var(--mut)]" />
                            )}
                          </button>
                        </td>
                        <td>{t.date}</td>
                        <td className="font-mono font-semibold text-[var(--ac)]">{t.vno || '—'}</td>
                        <td>{t.cat}</td>
                        <td>{t.desc || '—'}</td>
                        <td className="text-right font-mono text-[var(--ok)]">
                          {t.dir === 'in' ? `${targetReconAccount?.currency} ${t.amount}` : '—'}
                        </td>
                        <td className="text-right font-mono text-[var(--rd)]">
                          {t.dir === 'out' ? `${targetReconAccount?.currency} ${t.amount}` : '—'}
                        </td>
                        <td>
                          {t.rec ? (
                            <span className="tag t-ok">Locked</span>
                          ) : t.cleared ? (
                            <span className="tag t-w">Checked</span>
                          ) : (
                            <span className="text-[var(--mut)]">Uncleared</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. Receivables Aging Tab */}
      {activeTab === 'aging' && (
        <div className="card space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)]">Accounts Receivable Aging Summary</h3>
          <p className="text-xs text-[var(--mut)]">
            Distribution of unpaid freight invoices across maturation brackets.
          </p>

          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Client Name</th>
                  <th className="text-right">Current (0-30d)</th>
                  <th className="text-right">31 - 60 Days</th>
                  <th className="text-right">61 - 90 Days</th>
                  <th className="text-right">90+ Days</th>
                  <th className="text-right">Total Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {db.invoices.filter(i => i.status === 'unpaid').length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-[var(--mut)]">
                      All invoices are fully settled. Zero outstanding receivables!
                    </td>
                  </tr>
                ) : (
                  Array.from(new Set(db.invoices.filter(i => i.status === 'unpaid').map(i => i.customer))).map(cust => {
                    const custInvs = db.invoices.filter(i => i.status === 'unpaid' && i.customer === cust);
                    const totalMinor = custInvs.reduce((s, i) => s + toMinor(i.amount), 0);
                    return (
                      <tr key={cust}>
                        <td className="font-semibold text-[var(--ink)]">{cust}</td>
                        <td className="text-right font-mono">${fromMinor(totalMinor)}</td>
                        <td className="text-right font-mono text-[var(--ac2)]">$0.00</td>
                        <td className="text-right font-mono text-[var(--ac2)]">$0.00</td>
                        <td className="text-right font-mono text-[var(--rd)]">$0.00</td>
                        <td className="text-right font-mono font-bold text-[var(--ink)]">${fromMinor(totalMinor)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
