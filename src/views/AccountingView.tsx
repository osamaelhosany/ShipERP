import React, { useState } from 'react';
import {
  ShipERPDatabase,
  User,
  AccountItem,
  ChartAccountType,
  JournalTransaction,
  ReconciliationHistory,
} from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { toMinor, fromMinor } from '../utils/calculations';
import {
  BookOpen,
  CheckCircle2,
  Plus,
  FileText,
  Lock,
  CheckSquare,
  Square,
  Edit3,
  Trash2,
  Layers,
  X,
} from 'lucide-react';

interface AccountingViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

export const ACCOUNT_TYPE_OPTIONS: Array<{
  value: Exclude<ChartAccountType, 'cash' | 'bank' | 'custody'>;
  label: string;
  badgeClass: string;
}> = [
  {
    value: 'accounts_payable',
    label: 'Accounts Payable',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30',
  },
  {
    value: 'accounts_receivable',
    label: 'Accounts Receivable',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  {
    value: 'bank_boxes',
    label: 'Bank and Boxes',
    badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  },
  {
    value: 'expenses',
    label: 'Expenses',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  },
  {
    value: 'fixed_assets',
    label: 'Fixed Assets',
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  },
  {
    value: 'equities',
    label: 'Equities',
    badgeClass: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  },
];

export function normalizeAccountType(
  type: ChartAccountType | string
): Exclude<ChartAccountType, 'cash' | 'bank' | 'custody'> {
  if (type === 'cash' || type === 'bank' || type === 'custody' || type === 'bank_boxes') {
    return 'bank_boxes';
  }
  if (
    type === 'accounts_payable' ||
    type === 'accounts_receivable' ||
    type === 'expenses' ||
    type === 'fixed_assets' ||
    type === 'equities'
  ) {
    return type;
  }
  return 'bank_boxes';
}

export function getAccountTypeMeta(type: ChartAccountType | string) {
  const norm = normalizeAccountType(type);
  return (
    ACCOUNT_TYPE_OPTIONS.find((o) => o.value === norm) || ACCOUNT_TYPE_OPTIONS[2]
  );
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'coa' | 'journal' | 'reconciliation' | 'aging'>('coa');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);

  // Create / Edit Account state
  const [acctCode, setAcctCode] = useState('');
  const [newAcctName, setNewAcctName] = useState('');
  const [newAcctType, setNewAcctType] =
    useState<Exclude<ChartAccountType, 'cash' | 'bank' | 'custody'>>('bank_boxes');
  const [newAcctCurrency, setNewAcctCurrency] = useState('EGP');
  const [newAcctOpening, setNewAcctOpening] = useState('0.00');
  const [newAcctDesc, setNewAcctDesc] = useState('');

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
  const bankBoxesAccounts = (db.acct || []).filter(
    (a) => normalizeAccountType(a.type) === 'bank_boxes'
  );
  const [reconAcctId, setReconAcctId] = useState(
    bankBoxesAccounts[0]?.id || db.acct?.[0]?.id || ''
  );
  const [stmDate, setStmDate] = useState(new Date().toISOString().slice(0, 10));
  const [stmBal, setStmBal] = useState('50000.00');

  const branches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const branchCode = getBranchCode(
    db,
    selectedBranch === 'all' ? branches[0]?.id : selectedBranch
  );

  const txns = db.txns || [];
  const accounts = db.acct || [];
  const rates = db.rates || [];
  const canWrite = user.role === 'admin' || user.role === 'finance';

  const filteredTxns =
    selectedBranch === 'all'
      ? txns
      : txns.filter((t) => !t.branch_id || t.branch_id === selectedBranch);

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setAcctCode('');
    setNewAcctName('');
    setNewAcctType('bank_boxes');
    setNewAcctCurrency('EGP');
    setNewAcctOpening('0.00');
    setNewAcctDesc('');
  };

  const handleEditAccount = (acc: AccountItem) => {
    setEditingAccountId(acc.id);
    setAcctCode(acc.code || '');
    setNewAcctName(acc.name);
    setNewAcctType(normalizeAccountType(acc.type));
    setNewAcctCurrency(acc.currency || 'EGP');
    setNewAcctOpening(acc.opening || '0.00');
    setNewAcctDesc(acc.description || '');
    setActiveTab('coa');
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAcctName.trim()) return;

    const cleanOpening = fromMinor(toMinor(newAcctOpening));
    if (editingAccountId) {
      const nextAccounts = accounts.map((a) => {
        if (a.id === editingAccountId) {
          return {
            ...a,
            code: acctCode.trim() || a.code,
            name: newAcctName.trim(),
            type: newAcctType,
            currency: newAcctCurrency,
            opening: cleanOpening,
            description: newAcctDesc.trim(),
          };
        }
        return a;
      });
      logAudit(
        db,
        'accounting.account_updated',
        `${newAcctName.trim()} (${getAccountTypeMeta(newAcctType).label})`,
        user.email
      );
      onSaveDb({ ...db, acct: nextAccounts });
      if (onNotify) onNotify(`Account "${newAcctName.trim()}" updated!`);
      resetAccountForm();
    } else {
      const nextCode =
        acctCode.trim() ||
        String(1000 + (accounts.length + 1) * 10);
      const newAcc: AccountItem = {
        id: uid(),
        code: nextCode,
        name: newAcctName.trim(),
        type: newAcctType,
        currency: newAcctCurrency,
        opening: cleanOpening,
        description: newAcctDesc.trim(),
        branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
        created_at: nowIso(),
        created_by: user.email,
      };
      const nextAccounts = [...accounts, newAcc];
      logAudit(
        db,
        'accounting.account_created',
        `${newAcc.code} ${newAcc.name} (${getAccountTypeMeta(newAcc.type).label})`,
        user.email
      );
      onSaveDb({ ...db, acct: nextAccounts });
      if (onNotify) onNotify(`Account "${newAcc.name}" added to Chart of Accounts!`);
      resetAccountForm();
    }
  };

  const handleQuickTypeChange = (accId: string, nextType: Exclude<ChartAccountType, 'cash' | 'bank' | 'custody'>) => {
    const target = accounts.find((a) => a.id === accId);
    if (!target) return;
    const nextAccounts = accounts.map((a) =>
      a.id === accId ? { ...a, type: nextType } : a
    );
    logAudit(
      db,
      'accounting.account_type_modified',
      `${target.name} -> ${getAccountTypeMeta(nextType).label}`,
      user.email
    );
    onSaveDb({ ...db, acct: nextAccounts });
    if (onNotify) onNotify(`Account type updated to ${getAccountTypeMeta(nextType).label}`);
  };

  const handleDeleteAccount = (accId: string) => {
    if (deleteArmId !== accId) {
      setDeleteArmId(accId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }
    const target = accounts.find((a) => a.id === accId);
    const nextAccounts = accounts.filter((a) => a.id !== accId);
    logAudit(db, 'accounting.account_deleted', target?.name || accId, user.email);
    onSaveDb({ ...db, acct: nextAccounts });
    if (editingAccountId === accId) resetAccountForm();
    setDeleteArmId(null);
    if (onNotify) onNotify(`Account "${target?.name || accId}" deleted.`);
  };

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
      acct: acctId || accounts[0]?.id || '',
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
    logAudit(
      db,
      'accounting.journal_post',
      `${assignedVno} (${dir.toUpperCase()} ${cleanAmount})`,
      user.email
    );
    onSaveDb({ ...db, txns: nextTxns });
    if (onNotify) onNotify(`Journal transaction ${assignedVno} posted!`);

    setVno('');
    setDesc('');
    setAmount('1000.00');
  };

  const toggleCleared = (txnId: string) => {
    const nextTxns = txns.map((t) =>
      t.id === txnId ? { ...t, cleared: !t.cleared } : t
    );
    onSaveDb({ ...db, txns: nextTxns });
  };

  // Reconciliation calculations
  const targetReconAccount = accounts.find((a) => a.id === reconAcctId);
  const reconTxns = txns.filter((t) => t.acct === reconAcctId);
  const clearedTxns = reconTxns.filter((t) => t.cleared);

  const openingMinor = toMinor(targetReconAccount?.opening || '0');
  const clearedInMinor = clearedTxns
    .filter((t) => t.dir === 'in')
    .reduce((s, t) => s + toMinor(t.amount), 0);
  const clearedOutMinor = clearedTxns
    .filter((t) => t.dir === 'out')
    .reduce((s, t) => s + toMinor(t.amount), 0);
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
      {
        id: recId,
        acct: reconAcctId,
        date: stmDate,
        balance: stmBal,
        at: nowIso(),
        n: clearedTxns.length,
      },
    ];

    const nextTxns = txns.map((t) =>
      t.acct === reconAcctId && t.cleared && !t.rec
        ? { ...t, rec: recId, rec_on: stmDate }
        : t
    );

    logAudit(
      db,
      'accounting.reconciled',
      `Reconciled ${targetReconAccount?.name} at ${stmBal} with ${clearedTxns.length} entries`,
      user.email
    );
    onSaveDb({ ...db, recs: nextRecs, txns: nextTxns });
    if (onNotify)
      onNotify(`Reconciliation locked successfully for ${targetReconAccount?.name}!`);
  };

  const displayedAccounts = accounts.filter((a) => {
    if (typeFilter === 'all') return true;
    return normalizeAccountType(a.type) === typeFilter;
  });

  // Aging helper
  const unpaidInvoices = db.invoices.filter((i) => i.status === 'unpaid');
  const nowMs = Date.now();

  return (
    <div className="space-y-6">
      {/* Sub tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('coa')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'coa'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <Layers className="w-4 h-4" /> Chart of Accounts ({accounts.length})
        </button>
        <button
          onClick={() => setActiveTab('journal')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'journal'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <BookOpen className="w-4 h-4" /> Daily Journal
        </button>
        <button
          onClick={() => setActiveTab('reconciliation')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'reconciliation'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" /> Bank & Boxes Reconciliation
        </button>
        <button
          onClick={() => setActiveTab('aging')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'aging'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
          }`}
        >
          <FileText className="w-4 h-4" /> Receivables Aging
        </button>
      </div>

      {/* 1. CHART OF ACCOUNTS TAB */}
      {activeTab === 'coa' && (
        <div className="space-y-6">
          {canWrite && (
            <form
              onSubmit={handleSaveAccount}
              className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
                <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[var(--ac)]" />
                  {editingAccountId ? 'Edit Account & Type' : 'Create Chart of Accounts Entry'}
                </h3>
                {editingAccountId && (
                  <button
                    type="button"
                    onClick={resetAccountForm}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] text-xs text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3 items-end text-xs">
                <label className="font-semibold text-[var(--mut)]">
                  Account Code
                  <input
                    type="text"
                    placeholder="e.g. 1010"
                    value={acctCode}
                    onChange={(e) => setAcctCode(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  />
                </label>

                <label className="font-semibold text-[var(--mut)] md:col-span-2">
                  Account Name *
                  <input
                    type="text"
                    placeholder="e.g. CIB Alexandria Operating"
                    value={newAcctName}
                    onChange={(e) => setNewAcctName(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                    required
                  />
                </label>

                <label className="font-semibold text-[var(--mut)]">
                  Account Type *
                  <select
                    value={newAcctType}
                    onChange={(e) =>
                      setNewAcctType(
                        e.target.value as Exclude<ChartAccountType, 'cash' | 'bank' | 'custody'>
                      )
                    }
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-semibold"
                  >
                    {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-semibold text-[var(--mut)]">
                  Currency
                  <select
                    value={newAcctCurrency}
                    onChange={(e) => setNewAcctCurrency(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  >
                    {(rates.length > 0 ? rates : [{ code: 'EGP' }, { code: 'USD' }, { code: 'EUR' }]).map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-semibold text-[var(--mut)]">
                  Opening Balance
                  <input
                    type="number"
                    step="0.01"
                    value={newAcctOpening}
                    onChange={(e) => setNewAcctOpening(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  />
                </label>

                <label className="font-semibold text-[var(--mut)] sm:col-span-2 md:col-span-5">
                  Description / Notes
                  <input
                    type="text"
                    placeholder="Account usage and mapping notes"
                    value={newAcctDesc}
                    onChange={(e) => setNewAcctDesc(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  />
                </label>

                <div>
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 shadow-md cursor-pointer"
                  >
                    {editingAccountId ? 'Save Changes' : 'Create Account'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Type filter pills */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTypeFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                typeFilter === 'all'
                  ? 'bg-[var(--ac)] text-[var(--onac)]'
                  : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)]'
              }`}
            >
              All Types ({accounts.length})
            </button>
            {ACCOUNT_TYPE_OPTIONS.map((opt) => {
              const count = accounts.filter(
                (a) => normalizeAccountType(a.type) === opt.value
              ).length;
              return (
                <button
                  key={opt.value}
                  onClick={() => setTypeFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    typeFilter === opt.value
                      ? 'bg-[var(--ac)] text-[var(--onac)]'
                      : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.label} ({count})
                </button>
              );
            })}
          </div>

          {/* Chart of Accounts Table */}
          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold mb-4 text-[var(--ink)]">
              Chart of Accounts ({displayedAccounts.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Code</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Account Name</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Account Type (Modify)</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px]">Currency</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Opening</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Book Balance</th>
                    <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-center">Txns</th>
                    {canWrite && (
                      <th className="py-2.5 px-3 font-semibold uppercase text-[10px] text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {displayedAccounts.map((a) => {
                    const accountTxns = txns.filter((t) => t.acct === a.id);
                    const totalIn = accountTxns
                      .filter((t) => t.dir === 'in')
                      .reduce((s, t) => s + toMinor(t.amount), 0);
                    const totalOut = accountTxns
                      .filter((t) => t.dir === 'out')
                      .reduce((s, t) => s + toMinor(t.amount), 0);
                    const currentBalanceMinor = toMinor(a.opening) + totalIn - totalOut;
                    const normType = normalizeAccountType(a.type);
                    const meta = getAccountTypeMeta(normType);

                    return (
                      <tr key={a.id} className="hover:bg-[var(--ln)]/15">
                        <td className="py-3 px-3 font-mono font-bold text-[var(--ac)]">
                          {a.code || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-[var(--ink)]">{a.name}</div>
                          {a.description && (
                            <div className="text-[10px] text-[var(--mut)]">{a.description}</div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {canWrite ? (
                            <select
                              value={normType}
                              onChange={(e) =>
                                handleQuickTypeChange(
                                  a.id,
                                  e.target.value as Exclude<
                                    ChartAccountType,
                                    'cash' | 'bank' | 'custody'
                                  >
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-[11px] font-bold bg-[var(--sf)] cursor-pointer ${meta.badgeClass}`}
                            >
                              {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value} className="bg-[var(--sf)] text-[var(--ink)]">
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold">{a.currency}</td>
                        <td className="py-3 px-3 text-right font-mono text-[var(--mut)]">
                          {a.opening}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[var(--ink)]">
                          {a.currency} {fromMinor(currentBalanceMinor)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono">{accountTxns.length}</td>
                        {canWrite && (
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleEditAccount(a)}
                                className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer"
                                title="Edit Account"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteAccount(a.id)}
                                className={`p-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                  deleteArmId === a.id
                                    ? 'bg-red-500 text-white border-red-500 px-2'
                                    : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                                }`}
                                title="Delete Account"
                              >
                                {deleteArmId === a.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {displayedAccounts.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">
                        No accounts in this category yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. DAILY JOURNAL TAB */}
      {activeTab === 'journal' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold mb-3 flex items-center gap-2 text-[var(--ink)]">
              <Plus className="w-4 h-4 text-[var(--ac)]" /> Record Journal Transaction
            </h3>
            <form
              onSubmit={handlePostTxn}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <label className="text-xs font-semibold text-[var(--mut)]">
                Voucher / JV No. (Optional)
                <input
                  type="text"
                  placeholder="Auto-generated if empty"
                  value={vno}
                  onChange={(e) => setVno(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Account
                <select
                  value={acctId}
                  onChange={(e) => setAcctId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code ? `[${a.code}] ` : ''}{a.name} ({getAccountTypeMeta(a.type).label} - {a.currency})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                  required
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Movement Direction
                <select
                  value={dir}
                  onChange={(e) => setDir(e.target.value as 'in' | 'out')}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-semibold"
                >
                  <option value="in">Debit / Inflow (+)</option>
                  <option value="out">Credit / Outflow (-)</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Amount
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  required
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Category
                <select
                  value={cat}
                  onChange={(e) => setCat(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  <option>Freight revenue</option>
                  <option>Demurrage & detention</option>
                  <option>Terminal handling charges (THC)</option>
                  <option>Port dues & stevedoring</option>
                  <option>Container repair & storage</option>
                  <option>Bank fees & charges</option>
                  <option>General & administrative</option>
                  <option>Capital / Equity injection</option>
                  <option>Asset purchase</option>
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Reference (Optional)
                <select
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  <option value="">None</option>
                  {(db.refs || []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.no}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Description / Memo
                <input
                  type="text"
                  placeholder="Narration of transaction"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>

              <div className="sm:col-span-4 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
                >
                  Post Journal Voucher
                </button>
              </div>
            </form>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold mb-3 text-[var(--ink)]">Journal Entries Ledger</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2 px-3">Voucher No.</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Account</th>
                    <th className="py-2 px-3">Direction</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3">Cleared</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {filteredTxns.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-4 text-center text-[var(--mut)]">
                        No transactions registered yet.
                      </td>
                    </tr>
                  ) : (
                    filteredTxns.map((t) => {
                      const acct = accounts.find((a) => a.id === t.acct);
                      return (
                        <tr key={t.id}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-[var(--ac)]">
                            {t.vno || '—'}
                          </td>
                          <td className="py-2.5 px-3">{t.date}</td>
                          <td className="py-2.5 px-3 font-semibold">{acct?.name || 'Account'}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                t.dir === 'in'
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-red-500/15 text-red-400'
                              }`}
                            >
                              {t.dir === 'in' ? 'DEBIT (IN)' : 'CREDIT (OUT)'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">{t.cat}</td>
                          <td className="py-2.5 px-3 max-w-xs truncate">{t.desc || '—'}</td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono font-bold ${
                              t.dir === 'in' ? 'text-[var(--ok)]' : 'text-[var(--rd)]'
                            }`}
                          >
                            {acct?.currency} {t.amount}
                          </td>
                          <td className="py-2.5 px-3">
                            {t.cleared ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                                Cleared
                              </span>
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

      {/* 3. BANK RECONCILIATION TAB */}
      {activeTab === 'reconciliation' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[var(--ok)]" /> Bank & Boxes Statement Reconciliation
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-[var(--mut)]">
              Select Bank / Box Account
              <select
                value={reconAcctId}
                onChange={(e) => setReconAcctId(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                {accounts.map((a) => (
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
