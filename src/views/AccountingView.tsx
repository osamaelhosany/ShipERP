import React, { useState } from 'react';
import { ShipERPDatabase, User, ReconciliationHistory } from '../types/erp';
import { logAudit, uid, nowIso } from '../services/db';
import { toMinor, fromMinor } from '../utils/calculations';
import { isMoneyAccount, normalizeAccountType, accountTypeMeta, ACCOUNT_TYPES } from '../utils/ledger';
import { ChartOfAccountsPanel, JournalPanel, TrialBalancePanel } from './LedgerPanels';
import { BookOpen, CheckCircle2, FileText, Layers, Scale, Lock, CheckSquare, Square } from 'lucide-react';

interface AccountingViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

/** Kept for older imports: account type list and helpers now live in utils/ledger.ts. */
export const ACCOUNT_TYPE_OPTIONS = ACCOUNT_TYPES;
export { normalizeAccountType };
export const getAccountTypeMeta = accountTypeMeta;

type Tab = 'coa' | 'journal' | 'trial' | 'reconciliation' | 'aging';

export const AccountingView: React.FC<AccountingViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const [activeTab, setActiveTab] = useState<Tab>('coa');

  const accounts = db.acct || [];
  const txns = db.txns || [];

  // Bank reconciliation state (legacy cash movements)
  const moneyAccounts = accounts.filter((a) => isMoneyAccount(a));
  const [reconAcctId, setReconAcctId] = useState(moneyAccounts[0]?.id || accounts[0]?.id || '');
  const [stmDate, setStmDate] = useState(new Date().toISOString().slice(0, 10));
  const [stmBal, setStmBal] = useState('50000.00');

  const toggleCleared = (txnId: string) => {
    const nextTxns = txns.map((t) => (t.id === txnId ? { ...t, cleared: !t.cleared } : t));
    onSaveDb({ ...db, txns: nextTxns });
  };

  const targetReconAccount = accounts.find((a) => a.id === reconAcctId);
  const reconTxns = txns.filter((t) => t.acct === reconAcctId);
  const clearedTxns = reconTxns.filter((t) => t.cleared);
  const openingMinor = toMinor(targetReconAccount?.opening || '0');
  const clearedInMinor = clearedTxns.filter((t) => t.dir === 'in').reduce((s, t) => s + toMinor(t.amount), 0);
  const clearedOutMinor = clearedTxns.filter((t) => t.dir === 'out').reduce((s, t) => s + toMinor(t.amount), 0);
  const clearedBookBalanceMinor = openingMinor + clearedInMinor - clearedOutMinor;
  const statementBalanceMinor = toMinor(stmBal);
  const differenceMinor = statementBalanceMinor - clearedBookBalanceMinor;

  const handleLockReconciliation = () => {
    if (differenceMinor !== 0) {
      alert(
        `Cannot lock: Difference is ${fromMinor(differenceMinor)} ${targetReconAccount?.currency || 'EGP'}. Statement balance must equal cleared book balance.`
      );
      return;
    }
    const recId = uid();
    const nextRecs: ReconciliationHistory[] = [
      ...(db.recs || []),
      { id: recId, acct: reconAcctId, date: stmDate, balance: stmBal, at: nowIso(), n: clearedTxns.length },
    ];
    const nextTxns = txns.map((t) =>
      t.acct === reconAcctId && t.cleared && !t.rec ? { ...t, rec: recId, rec_on: stmDate } : t
    );
    logAudit(db, 'accounting.reconciled', `Reconciled ${targetReconAccount?.name} at ${stmBal} with ${clearedTxns.length} entries`, user.email);
    onSaveDb({ ...db, recs: nextRecs, txns: nextTxns });
    if (onNotify) onNotify(`Reconciliation locked successfully for ${targetReconAccount?.name}!`);
  };

  const unpaidInvoices = db.invoices.filter((i) => i.status === 'unpaid');
  const nowMs = Date.now();

  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode }> = [
    { key: 'coa', label: `Chart of accounts (${accounts.length})`, icon: <Layers className="w-4 h-4" /> },
    { key: 'journal', label: `Journal entries (${(db.journals || []).length})`, icon: <BookOpen className="w-4 h-4" /> },
    { key: 'trial', label: 'Trial balance', icon: <Scale className="w-4 h-4" /> },
    { key: 'reconciliation', label: 'Bank & cash reconciliation', icon: <CheckCircle2 className="w-4 h-4" /> },
    { key: 'aging', label: 'Receivables aging', icon: <FileText className="w-4 h-4" /> },
  ];
  const panelProps = { db, user, selectedBranch, onSaveDb, onNotify };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === t.key
                ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
                : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'coa' && <ChartOfAccountsPanel {...panelProps} />}
      {activeTab === 'journal' && <JournalPanel {...panelProps} />}
      {activeTab === 'trial' && <TrialBalancePanel {...panelProps} />}

      {/* 3. BANK RECONCILIATION TAB */}
      {activeTab === 'reconciliation' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[var(--ok)]" /> Bank & cash statement reconciliation
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-[var(--mut)]">
              Select Bank / Box Account
              <select
                value={reconAcctId}
                onChange={(e) => setReconAcctId(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                {moneyAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-semibold text-[var(--mut)]">
              Statement Closing Date
              <input
                type="date"
                value={stmDate}
                onChange={(e) => setStmDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>

            <label className="text-xs font-semibold text-[var(--mut)]">
              Statement Ending Balance
              <input
                type="number"
                step="0.01"
                value={stmBal}
                onChange={(e) => setStmBal(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>
          </div>

          <div className="p-4 rounded-xl border border-[var(--ln)] bg-[var(--bg)] flex flex-wrap items-center justify-between gap-4">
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
              <div
                className={`text-xl font-bold font-mono ${
                  differenceMinor === 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'
                }`}
              >
                {targetReconAccount?.currency} {fromMinor(differenceMinor)}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLockReconciliation}
              disabled={differenceMinor !== 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] disabled:opacity-40 cursor-pointer"
            >
              <Lock className="w-4 h-4" /> Lock Reconciliation
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3 text-center">Cleared</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Voucher No</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Description</th>
                  <th className="py-2 px-3 text-right">Debit (In)</th>
                  <th className="py-2 px-3 text-right">Credit (Out)</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {reconTxns.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-4 text-center text-[var(--mut)]">
                      No transactions registered for this account.
                    </td>
                  </tr>
                ) : (
                  reconTxns.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => toggleCleared(t.id)}
                          disabled={!!t.rec}
                          className="p-1 hover:opacity-80 cursor-pointer"
                        >
                          {t.cleared ? (
                            <CheckSquare className="w-4 h-4 text-[var(--ok)]" />
                          ) : (
                            <Square className="w-4 h-4 text-[var(--mut)]" />
                          )}
                        </button>
                      </td>
                      <td className="py-2 px-3">{t.date}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ac)]">
                        {t.vno || '—'}
                      </td>
                      <td className="py-2 px-3">{t.cat}</td>
                      <td className="py-2 px-3">{t.desc || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono text-[var(--ok)]">
                        {t.dir === 'in' ? `${targetReconAccount?.currency} ${t.amount}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[var(--rd)]">
                        {t.dir === 'out' ? `${targetReconAccount?.currency} ${t.amount}` : '—'}
                      </td>
                      <td className="py-2 px-3">
                        {t.rec ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                            Locked
                          </span>
                        ) : t.cleared ? (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold">
                            Checked
                          </span>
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
      )}

      {/* 4. RECEIVABLES AGING TAB */}
      {activeTab === 'aging' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)]">Accounts Receivable Aging Summary</h3>
          <p className="text-xs text-[var(--mut)]">
            Distribution of unpaid freight invoices across maturation brackets.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">Client Name</th>
                  <th className="py-2 px-3 text-right">Current (0-30d)</th>
                  <th className="py-2 px-3 text-right">31 - 60 Days</th>
                  <th className="py-2 px-3 text-right">61 - 90 Days</th>
                  <th className="py-2 px-3 text-right">90+ Days</th>
                  <th className="py-2 px-3 text-right">Total Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {unpaidInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-[var(--mut)]">
                      All invoices are fully settled. Zero outstanding receivables!
                    </td>
                  </tr>
                ) : (
                  Array.from(new Set(unpaidInvoices.map((i) => i.customer))).map((cust) => {
                    const custInvs = unpaidInvoices.filter((i) => i.customer === cust);
                    let b0 = 0;
                    let b31 = 0;
                    let b61 = 0;
                    let b90 = 0;
                    custInvs.forEach((inv) => {
                      const days = Math.floor(
                        (nowMs - new Date(inv.created_at).getTime()) / 86400000
                      );
                      const amt = toMinor(inv.amount);
                      if (days <= 30) b0 += amt;
                      else if (days <= 60) b31 += amt;
                      else if (days <= 90) b61 += amt;
                      else b90 += amt;
                    });
                    const total = b0 + b31 + b61 + b90;
                    return (
                      <tr key={cust}>
                        <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{cust}</td>
                        <td className="py-2.5 px-3 text-right font-mono">${fromMinor(b0)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ac2)]">${fromMinor(b31)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--ac2)]">${fromMinor(b61)}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">${fromMinor(b90)}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ink)]">
                          ${fromMinor(total)}
                        </td>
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

