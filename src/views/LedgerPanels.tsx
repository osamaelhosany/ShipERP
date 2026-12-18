import React, { useMemo, useState } from 'react';
import { QuickSelect } from '../components/MasterForm';
import { AccountItem, JournalEntry, ShipERPDatabase, User } from '../types/erp';
import { fromMinor, toMinor } from '../utils/calculations';
import {
  ACCOUNT_TYPES,
  AccountTypeValue,
  BASE_CCY,
  LedgerError,
  accountBalance,
  accountDeleteBlockers,
  accountTree,
  accountTypeMeta,
  createsCycle,
  fmtMoney,
  fxRate,
  baseMinor,
  newId,
  nextAccountCode,
  normalizeAccountType,
  postEntry,
  reverseEntry,
  trialBalance,
  relinkServiceItems,
  serviceItemsUsing,
} from '../utils/ledger';
import { Edit3, Plus, Trash2, X, Search, RotateCcw, ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

export interface LedgerPanelProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

export const inputCls =
  'w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]';
export const labelCls = 'text-xs font-semibold text-[var(--mut)]';
export const cardCls = 'p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';
export const btnPrimary =
  'px-4 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const btnGhost =
  'px-3 py-1.5 rounded-lg border border-[var(--ln)] text-xs font-semibold text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--ln)]/20 cursor-pointer';
export const thCls = 'py-2.5 px-3 font-semibold uppercase text-[10px]';

export const canWriteFinance = (u: User) => u.role === 'admin' || u.role === 'finance';

export const TypeBadge: React.FC<{ acc: AccountItem }> = ({ acc }) => {
  const meta = accountTypeMeta(acc.type, acc);
  return (
    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${meta.badgeClass}`}>
      {meta.label}
    </span>
  );
};

export const accountLabel = (a?: AccountItem) => (a ? `${a.code ? a.code + ' ' : ''}${a.name} (${a.currency})` : '—');

/* ===================================================================== Chart of accounts */

interface AccountDraft {
  code: string;
  name: string;
  type: AccountTypeValue;
  parent_id: string;
  is_group: boolean;
  currency: string;
  opening: string;
  description: string;
  bank_name: string;
  iban: string;
  swift: string;
  active: boolean;
}

const emptyDraft = (type: AccountTypeValue = 'expenses'): AccountDraft => ({
  code: '',
  name: '',
  type,
  parent_id: '',
  is_group: false,
  currency: BASE_CCY,
  opening: '0.00',
  description: '',
  bank_name: '',
  iban: '',
  swift: '',
  active: true,
});

export const ChartOfAccountsPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const accounts = db.acct || [];
  const canWrite = canWriteFinance(user);
  const [typeFilter, setTypeFilter] = useState<'all' | AccountTypeValue>('all');
  const [q, setQ] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<AccountDraft>(emptyDraft());
  const [armDelete, setArmDelete] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const currencies = (db.rates && db.rates.length ? db.rates.map((r) => r.code) : ['EGP', 'USD', 'EUR']).filter(
    (c, i, arr) => arr.indexOf(c) === i
  );

  const set = <K extends keyof AccountDraft>(k: K, v: AccountDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const startNew = (type?: AccountTypeValue) => {
    setEditingId(null);
    setDraft(emptyDraft(type || (typeFilter === 'all' ? 'expenses' : typeFilter)));
    setError('');
    setShowForm(true);
  };

  const startEdit = (a: AccountItem) => {
    setEditingId(a.id);
    setDraft({
      code: a.code || '',
      name: a.name,
      type: normalizeAccountType(a.type, a),
      parent_id: a.parent_id || '',
      is_group: !!a.is_group,
      currency: a.currency || BASE_CCY,
      opening: a.opening || '0.00',
      description: a.description || '',
      bank_name: a.bank_name || '',
      iban: a.iban || '',
      swift: a.swift || '',
      active: a.active !== false,
    });
    setError('');
    setShowForm(true);
  };

  const editing = editingId ? accounts.find((a) => a.id === editingId) : undefined;
  const editingHasPostings = editing ? accountBalance(db, editing).count > 0 && !editing.is_group : false;

  const parentOptions = accounts.filter(
    (a) =>
      a.id !== editingId &&
      accountTypeMeta(a.type, a).cls === accountTypeMeta(draft.type).cls &&
      !(editingId && createsCycle(db, editingId, a.id))
  );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const name = draft.name.trim();
    if (!name) return setError('Account name is required.');
    const code = draft.code.trim() || nextAccountCode(db, draft.type);
    if (accounts.some((a) => a.id !== editingId && a.code === code)) return setError(`Code ${code} is already used.`);
    if (accounts.some((a) => a.id !== editingId && a.name.trim().toLowerCase() === name.toLowerCase()))
      return setError(`An account named "${name}" already exists.`);
    if (editingId && createsCycle(db, editingId, draft.parent_id || undefined))
      return setError('The parent cannot be this account or one of its sub-accounts.');
    if (editing?.sys && normalizeAccountType(editing.type, editing) !== draft.type)
      return setError('The type of a system control account cannot be changed.');
    if (editing && editingHasPostings && editing.currency !== draft.currency)
      return setError('Currency cannot change once the account has postings.');
    if (draft.is_group && editing && editingHasPostings)
      return setError('An account with postings cannot become a group account.');
    if (draft.swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(draft.swift.toUpperCase()))
      return setError('SWIFT / BIC must be 8 or 11 characters.');

    const now = new Date().toISOString();
    const isBank = draft.type === 'bank';
    const fields: Partial<AccountItem> = {
      code,
      name,
      type: draft.type,
      parent_id: draft.parent_id || undefined,
      is_group: draft.is_group || undefined,
      currency: draft.currency,
      opening: fromMinor(toMinor(draft.is_group ? '0' : draft.opening)),
      description: draft.description.trim(),
      bank_name: isBank ? draft.bank_name.trim() || undefined : undefined,
      iban: isBank ? draft.iban.trim().toUpperCase() || undefined : undefined,
      swift: isBank ? draft.swift.trim().toUpperCase() || undefined : undefined,
      active: draft.active,
    };
    const next: ShipERPDatabase = { ...db, audit: [...(db.audit || [])] };
    if (editing) {
      next.acct = accounts.map((a) => (a.id === editing.id ? { ...a, ...fields, updated_at: now, updated_by: user.email } : a));
      next.audit.unshift({ at: now, user: user.email, action: 'accounting.account_updated', detail: `${code} ${name} (${accountTypeMeta(draft.type).label})` });
      onNotify?.(`Account ${code} ${name} updated.`);
    } else {
      const acc: AccountItem = {
        ...(fields as AccountItem),
        id: newId(),
        branch_id: selectedBranch === 'all' ? undefined : selectedBranch,
        created_at: now,
        created_by: user.email,
      };
      next.acct = [...accounts, acc];
      next.audit.unshift({ at: now, user: user.email, action: 'accounting.account_created', detail: `${code} ${name} (${accountTypeMeta(draft.type).label})` });
      onNotify?.(`Account ${code} ${name} created.`);
    }
    onSaveDb(editing && editing.code && editing.code !== code ? relinkServiceItems(next, editing.code, code) : next);
    setShowForm(false);
    setEditingId(null);
  };

  const remove = (a: AccountItem) => {
    const blockers = accountDeleteBlockers(db, a);
    if (blockers.length) {
      onNotify?.(`Cannot delete ${a.code || ''} ${a.name}: it has ${blockers.join(', ')}. Deactivate it instead.`);
      return;
    }
    if (armDelete !== a.id) {
      setArmDelete(a.id);
      setTimeout(() => setArmDelete((x) => (x === a.id ? null : x)), 3000);
      return;
    }
    const now = new Date().toISOString();
    onSaveDb({
      ...db,
      acct: accounts.filter((x) => x.id !== a.id),
      audit: [{ at: now, user: user.email, action: 'accounting.account_deleted', detail: `${a.code || ''} ${a.name}` }, ...(db.audit || [])],
    });
    setArmDelete(null);
    onNotify?.(`Account ${a.code || ''} ${a.name} deleted.`);
  };

  const ql = q.trim().toLowerCase();
  const matches = (a: AccountItem) =>
    (typeFilter === 'all' || normalizeAccountType(a.type, a) === typeFilter) &&
    (!ql || `${a.code} ${a.name} ${a.description || ''} ${a.bank_name || ''}`.toLowerCase().includes(ql));
  // Keep the tree intact: show ancestors of matching accounts too.
  const visibleIds = new Set<string>();
  for (const a of accounts) {
    if (!matches(a)) continue;
    let cur: AccountItem | undefined = a;
    let guard = 0;
    while (cur && guard++ < 20) {
      visibleIds.add(cur.id);
      cur = cur.parent_id ? accounts.find((x) => x.id === cur!.parent_id) : undefined;
    }
  }
  const tree = accountTree(accounts).filter((r) => visibleIds.has(r.acc.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setTypeFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${typeFilter === 'all' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)]'}`}
        >
          All types ({accounts.length})
        </button>
        {ACCOUNT_TYPES.map((t) => {
          const n = accounts.filter((a) => normalizeAccountType(a.type, a) === t.value).length;
          return (
            <button
              key={t.value}
              onClick={() => setTypeFilter(t.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${typeFilter === t.value ? 'bg-[var(--ac)] text-[var(--onac)]' : 'bg-[var(--sf)] border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]'}`}
            >
              {t.label} ({n})
            </button>
          );
        })}
      </div>

      {canWrite && showForm && (
        <form onSubmit={save} className={`${cardCls} space-y-4`}>
          <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editing ? `Edit account ${editing.code || ''}` : 'New account'}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className={btnGhost}>
              <X className="w-3.5 h-3.5 inline" /> Close
            </button>
          </div>
          {editing?.sys && (
            <p className="text-[11px] text-[var(--mut)] flex items-center gap-1.5 m-0">
              <Lock className="w-3.5 h-3.5" /> System control account: the posting engine uses it automatically. You can rename it and set its code, but not change its type or delete it.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
            <label className={labelCls}>
              Account type *
              <select
                value={draft.type}
                onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value as AccountTypeValue, parent_id: '' }))}
                className={`${inputCls} font-semibold`}
                disabled={!!editing?.sys}
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Code
              <input value={draft.code} onChange={(e) => set('code', e.target.value)} placeholder={`Auto: ${nextAccountCode(db, draft.type)}`} className={`${inputCls} font-mono`} />
            </label>
            <label className={`${labelCls} md:col-span-2`}>
              Account name *
              <input value={draft.name} onChange={(e) => set('name', e.target.value)} className={inputCls} required placeholder="e.g. Terminal handling charges" />
            </label>
            <label className={labelCls}>
              Parent account
              <select value={draft.parent_id} onChange={(e) => set('parent_id', e.target.value)} className={inputCls}>
                <option value="">None (top level)</option>
                {parentOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                    {a.is_group ? ' [group]' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Currency
              <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={draft.currency} onChange={(qv) => set('currency', qv)} className={inputCls} disabled={editingHasPostings}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </QuickSelect>
            </label>
            <label className={labelCls}>
              Opening balance ({accountTypeMeta(draft.type).cls === 'asset' || accountTypeMeta(draft.type).cls === 'expense' ? 'debit' : 'credit'})
              <input type="number" step="0.01" value={draft.opening} onChange={(e) => set('opening', e.target.value)} className={`${inputCls} font-mono`} disabled={draft.is_group} />
            </label>
            <div className="flex flex-col gap-1.5 text-xs text-[var(--ink)] pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={draft.is_group} onChange={(e) => set('is_group', e.target.checked)} disabled={editingHasPostings} />
                Group (header) account, no postings
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={draft.active} onChange={(e) => set('active', e.target.checked)} />
                Active
              </label>
            </div>
            {draft.type === 'bank' && (
              <>
                <label className={labelCls}>
                  Bank
                  <input value={draft.bank_name} onChange={(e) => set('bank_name', e.target.value)} className={inputCls} placeholder="e.g. National Bank of Egypt" />
                </label>
                <label className={`${labelCls} md:col-span-2`}>
                  IBAN / account no.
                  <input value={draft.iban} onChange={(e) => set('iban', e.target.value)} className={`${inputCls} font-mono uppercase`} placeholder="EG.." />
                </label>
                <label className={labelCls}>
                  SWIFT / BIC
                  <input value={draft.swift} onChange={(e) => set('swift', e.target.value)} className={`${inputCls} font-mono uppercase`} />
                </label>
              </>
            )}
            <label className={`${labelCls} sm:col-span-2 md:col-span-3`}>
              Description
              <input value={draft.description} onChange={(e) => set('description', e.target.value)} className={inputCls} />
            </label>
            <button type="submit" className={`${btnPrimary} py-2.5`}>
              {editing ? 'Save changes' : 'Create account'}
            </button>
          </div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Chart of accounts ({tree.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mut)]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code or name" className="pl-8 pr-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]" />
            </div>
            {canWrite && (
              <button onClick={() => startNew()} className={btnPrimary}>
                <Plus className="w-3.5 h-3.5 inline -mt-0.5" /> New account
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className={thCls}>Code</th>
                <th className={thCls}>Account</th>
                <th className={thCls}>Type</th>
                <th className={thCls}>Ccy</th>
                <th className={`${thCls} text-right`}>Opening</th>
                <th className={`${thCls} text-right`}>Debit</th>
                <th className={`${thCls} text-right`}>Credit</th>
                <th className={`${thCls} text-right`}>Balance</th>
                <th className={`${thCls} text-right`}>Balance (EGP)</th>
                {canWrite && <th className={`${thCls} text-right`}>Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {tree.map(({ acc: a, depth }) => {
                const bal = accountBalance(db, a, { branch: selectedBranch });
                const blockers = accountDeleteBlockers(db, a);
                return (
                  <tr key={a.id} className={`hover:bg-[var(--ln)]/15 ${a.active === false ? 'opacity-50' : ''}`}>
                    <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{a.code || '—'}</td>
                    <td className="py-2.5 px-3" style={{ paddingLeft: 12 + depth * 18 }}>
                      <div className={`text-[var(--ink)] ${a.is_group ? 'font-extrabold uppercase text-[11px] tracking-wide' : 'font-bold'}`}>
                        {a.name}
                        {a.sys && <Lock className="w-3 h-3 inline ml-1.5 text-[var(--mut)]" />}
                        {a.active === false && <span className="ml-1.5 text-[9px] text-[var(--mut)]">(inactive)</span>}
                      </div>
                      {(a.description || a.bank_name) && (
                        <div className="text-[10px] text-[var(--mut)]">{[a.bank_name, a.iban, a.description].filter(Boolean).join(' · ')}</div>
                      )}
                      {(() => {
                        const items = serviceItemsUsing(db, a);
                        return items.length ? (
                          <div className="text-[10px] text-[var(--ac)] mt-0.5" title="Service items posting to this account">
                            Service items: {items.map((x) => `${x.name} (${x.side === 'revenue' ? 'invoices' : 'bills'})`).join(', ')}
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className="py-2.5 px-3"><TypeBadge acc={a} /></td>
                    <td className="py-2.5 px-3 font-mono">{a.currency}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fmtMoney(bal.openingFc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(bal.debitFc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(bal.creditFc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ink)]">{fmtMoney(bal.closingFc)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fmtMoney(bal.closingBase)}</td>
                    {canWrite && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button onClick={() => startEdit(a)} className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer mr-1.5" title="Edit account">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {a.is_group && (
                          <button onClick={() => { startNew(normalizeAccountType(a.type, a)); setDraft((d) => ({ ...d, parent_id: a.id, currency: a.currency })); }} className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer mr-1.5" title="Add sub-account">
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => remove(a)}
                          title={blockers.length ? `Cannot delete: ${blockers.join(', ')}` : 'Delete account'}
                          className={`p-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            armDelete === a.id
                              ? 'bg-red-500 text-white border-red-500 px-2'
                              : blockers.length
                              ? 'border-[var(--ln)] text-[var(--mut)] opacity-40'
                              : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                          }`}
                        >
                          {armDelete === a.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {tree.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-[var(--mut)] italic">No accounts match.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">
          Balances are on the account's normal side (debit for assets and expenses, credit for liabilities, equity and revenue) and include sub-accounts. An account with postings, sub-accounts or a system role cannot be deleted; deactivate it instead.
        </p>
      </div>
    </div>
  );
};

/* ===================================================================== Journal entries */

interface DraftLine {
  key: string;
  acct: string;
  debit: string;
  credit: string;
  memo: string;
}

const blankLine = (): DraftLine => ({ key: newId(), acct: '', debit: '', credit: '', memo: '' });

export const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual JV',
  invoice: 'Invoice',
  receipt: 'Receipt',
  debit_note: 'Debit note',
  credit_note: 'Credit note',
  bill: 'Vendor bill',
  bill_payment: 'Bill payment',
  custody: 'Custody',
  treasury: 'Treasury',
  bank: 'Bank',
  cheque: 'Cheque',
  commission: 'Commission',
  asset: 'Fixed asset',
  depreciation: 'Depreciation',
  import_deposit: 'Import deposit',
  reversal: 'Reversal',
  legacy: 'Legacy',
};

export const JournalPanel: React.FC<LedgerPanelProps> = ({ db, user, selectedBranch, onSaveDb, onNotify }) => {
  const canWrite = canWriteFinance(user);
  const accounts = (db.acct || []).filter((a) => !a.is_group && a.active !== false);
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [memo, setMemo] = useState('');
  const [refId, setRefId] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([blankLine(), blankLine()]);
  const [error, setError] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const accById = useMemo(() => new Map((db.acct || []).map((a) => [a.id, a])), [db.acct]);

  const lineBase = (l: DraftLine) => {
    const acc = accById.get(l.acct);
    const rate = acc ? fxRate(db, acc.currency, date) : 1;
    return { dr: baseMinor(l.debit || '0', rate), cr: baseMinor(l.credit || '0', rate), rate, ccy: acc?.currency || BASE_CCY };
  };
  const totDr = lines.reduce((s, l) => s + lineBase(l).dr, 0);
  const totCr = lines.reduce((s, l) => s + lineBase(l).cr, 0);
  const balanced = totDr > 0 && totDr === totCr;

  const updateLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const post = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!memo.trim()) return setError('Enter a narration for the entry.');
    try {
      const branch = selectedBranch === 'all' ? undefined : selectedBranch;
      const { db: next, entry } = postEntry(
        db,
        {
          date,
          memo: memo.trim(),
          source: 'manual',
          ref_id: refId || undefined,
          branch_id: branch,
          lines: lines
            .filter((l) => l.acct && (toMinor(l.debit) > 0 || toMinor(l.credit) > 0))
            .map((l) => ({
              acct: l.acct,
              amount: toMinor(l.debit) > 0 ? l.debit : l.credit,
              side: toMinor(l.debit) > 0 ? ('debit' as const) : ('credit' as const),
              memo: l.memo || undefined,
            })),
        },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`Journal ${entry.no} posted.`);
      setMemo('');
      setRefId('');
      setLines([blankLine(), blankLine()]);
    } catch (err) {
      setError(err instanceof LedgerError ? err.message : String(err));
    }
  };

  const doReverse = (j: JournalEntry) => {
    try {
      const { db: next, entry } = reverseEntry(db, j.id, reason.trim() || 'Reversed', user.email);
      onSaveDb(next);
      onNotify?.(`${j.no} reversed by ${entry.no}.`);
      setReverseId(null);
      setReason('');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : String(err));
    }
  };

  const ql = q.trim().toLowerCase();
  const journals = (db.journals || []).filter(
    (j) =>
      (selectedBranch === 'all' || !j.branch_id || j.branch_id === selectedBranch) &&
      (sourceFilter === 'all' || j.source === sourceFilter) &&
      (!ql || `${j.no} ${j.memo} ${j.source_no || ''} ${j.lines.map((l) => l.party_name || '').join(' ')}`.toLowerCase().includes(ql))
  );

  return (
    <div className="space-y-5">
      {canWrite && (
        <form onSubmit={post} className={`${cardCls} space-y-3`}>
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--ac)]" /> Manual journal voucher
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className={labelCls}>
              Date
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} required />
            </label>
            <label className={`${labelCls} sm:col-span-2`}>
              Narration *
              <input value={memo} onChange={(e) => setMemo(e.target.value)} className={inputCls} placeholder="e.g. Accrued December office rent" />
            </label>
            <label className={labelCls}>
              Reference
              <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'references' }} value={refId} onChange={(qv) => setRefId(qv)} className={inputCls}>
                <option value="">None</option>
                {(db.refs || []).map((r) => (
                  <option key={r.id} value={r.id}>{r.no}</option>
                ))}
              </QuickSelect>
            </label>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[var(--mut)] text-left">
                <th className={thCls}>Account</th>
                <th className={thCls}>Memo</th>
                <th className={`${thCls} text-right w-32`}>Debit</th>
                <th className={`${thCls} text-right w-32`}>Credit</th>
                <th className={`${thCls} text-right w-32`}>EGP</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const b = lineBase(l);
                return (
                  <tr key={l.key}>
                    <td className="py-1 pr-2">
                      <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts' }} value={l.acct} onChange={(qv) => updateLine(l.key, { acct: qv })} className={`${inputCls} mt-0`}>
                        <option value="">Select account…</option>
                        {ACCOUNT_TYPES.map((t) => {
                          const list = accounts.filter((a) => normalizeAccountType(a.type, a) === t.value);
                          return list.length ? (
                            <optgroup key={t.value} label={t.label}>
                              {list.map((a) => (
                                <option key={a.id} value={a.id}>{accountLabel(a)}</option>
                              ))}
                            </optgroup>
                          ) : null;
                        })}
                      </QuickSelect>
                    </td>
                    <td className="py-1 pr-2">
                      <input value={l.memo} onChange={(e) => updateLine(l.key, { memo: e.target.value })} className={`${inputCls} mt-0`} />
                    </td>
                    <td className="py-1 pr-2">
                      <input type="number" step="0.01" min="0" value={l.debit} onChange={(e) => updateLine(l.key, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} className={`${inputCls} mt-0 text-right font-mono`} />
                    </td>
                    <td className="py-1 pr-2">
                      <input type="number" step="0.01" min="0" value={l.credit} onChange={(e) => updateLine(l.key, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} className={`${inputCls} mt-0 text-right font-mono`} />
                    </td>
                    <td className="py-1 pr-2 text-right font-mono text-[var(--mut)]">
                      {b.dr || b.cr ? fmtMoney(b.dr || b.cr) : ''}
                      {b.ccy !== BASE_CCY && (b.dr || b.cr) ? <div className="text-[9px]">@ {b.rate}</div> : null}
                    </td>
                    <td>
                      {lines.length > 2 && (
                        <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-red-400 cursor-pointer">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="pt-2">
                  <button type="button" onClick={() => setLines((ls) => [...ls, blankLine()])} className={btnGhost}>
                    <Plus className="w-3.5 h-3.5 inline" /> Add line
                  </button>
                </td>
                <td className="pt-2 text-right text-[var(--mut)]">Totals (EGP)</td>
                <td className="pt-2 text-right font-mono" colSpan={2}>
                  {fmtMoney(totDr)} / {fmtMoney(totCr)}
                </td>
                <td className={`pt-2 text-right font-mono ${balanced ? 'text-[var(--ok)]' : 'text-red-500'}`}>
                  {balanced ? 'Balanced' : `Diff ${fmtMoney(totDr - totCr)}`}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] text-[var(--mut)] m-0">
              Amounts are in each account's currency and converted to EGP at the rate for the entry date. Debits must equal credits in EGP.
            </p>
            <button type="submit" disabled={!balanced} className={btnPrimary}>
              Post journal
            </button>
          </div>
          {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
        </form>
      )}

      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">Journal entries ({journals.length})</h3>
          <div className="flex items-center gap-2">
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]">
              <option value="all">All sources</option>
              {Object.entries(SOURCE_LABELS)
                .filter(([k]) => k !== 'legacy')
                .map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search no., memo, party" className="px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="w-6" />
                <th className={thCls}>No.</th>
                <th className={thCls}>Date</th>
                <th className={thCls}>Source</th>
                <th className={thCls}>Narration</th>
                <th className={`${thCls} text-right`}>Amount (EGP)</th>
                <th className={thCls}>Status</th>
                {canWrite && <th className={`${thCls} text-right`}>Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {journals.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No journal entries yet.</td>
                </tr>
              )}
              {journals.map((j) => {
                const total = j.lines.reduce((s, l) => s + toMinor(l.debit), 0);
                const isOpen = open === j.id;
                return (
                  <React.Fragment key={j.id}>
                    <tr className="hover:bg-[var(--ln)]/15 cursor-pointer" onClick={() => setOpen(isOpen ? null : j.id)}>
                      <td className="px-1 text-[var(--mut)]">{isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{j.no}</td>
                      <td className="py-2.5 px-3">{fmtDate(j.date)}</td>
                      <td className="py-2.5 px-3">
                        {SOURCE_LABELS[j.source] || j.source}
                        {j.source_no && <span className="text-[var(--mut)] font-mono"> · {j.source_no}</span>}
                      </td>
                      <td className="py-2.5 px-3 max-w-sm truncate">{j.memo}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(total)}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${j.status === 'reversed' ? 'bg-red-500/15 text-red-400' : 'bg-emerald-500/15 text-emerald-500'}`}>
                          {j.status === 'reversed' ? 'Reversed' : 'Posted'}
                        </span>
                      </td>
                      {canWrite && (
                        <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                          {j.status === 'posted' && j.source !== 'reversal' && (
                            reverseId === j.id ? (
                              <span className="inline-flex items-center gap-1">
                                <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[11px] w-32" />
                                <button onClick={() => doReverse(j)} className="px-2 py-1 rounded bg-red-500 text-white text-[10px] font-bold cursor-pointer">Reverse</button>
                                <button onClick={() => setReverseId(null)} className="p-1 cursor-pointer text-[var(--mut)]"><X className="w-3.5 h-3.5" /></button>
                              </span>
                            ) : (
                              <button onClick={() => setReverseId(j.id)} className={btnGhost} title="Post a reversing entry">
                                <RotateCcw className="w-3 h-3 inline" /> Reverse
                              </button>
                            )
                          )}
                        </td>
                      )}
                    </tr>
                    {isOpen && (
                      <tr>
                        <td />
                        <td colSpan={canWrite ? 7 : 6} className="pb-3">
                          <table className="w-full text-[11px] bg-[var(--ln)]/10 rounded-lg">
                            <thead>
                              <tr className="text-[var(--mut)]">
                                <th className="py-1.5 px-2 text-left">Account</th>
                                <th className="py-1.5 px-2 text-left">Party / memo</th>
                                <th className="py-1.5 px-2 text-right">Amount</th>
                                <th className="py-1.5 px-2 text-right">Rate</th>
                                <th className="py-1.5 px-2 text-right">Debit EGP</th>
                                <th className="py-1.5 px-2 text-right">Credit EGP</th>
                              </tr>
                            </thead>
                            <tbody>
                              {j.lines.map((l) => (
                                <tr key={l.id}>
                                  <td className="py-1 px-2 font-semibold">{accountLabel(accById.get(l.acct))}</td>
                                  <td className="py-1 px-2">{[l.party_name, l.memo].filter(Boolean).join(' · ') || '—'}</td>
                                  <td className="py-1 px-2 text-right font-mono">{l.currency} {l.amount_fc}</td>
                                  <td className="py-1 px-2 text-right font-mono">{l.fx_rate}</td>
                                  <td className="py-1 px-2 text-right font-mono">{toMinor(l.debit) ? fmtMoney(toMinor(l.debit)) : ''}</td>
                                  <td className="py-1 px-2 text-right font-mono">{toMinor(l.credit) ? fmtMoney(toMinor(l.credit)) : ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="text-[10px] text-[var(--mut)] mt-1">
                            Posted by {j.created_by} on {fmtDate(j.created_at)}
                            {j.reverse_reason ? ` · Reversed: ${j.reverse_reason}` : ''}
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
    </div>
  );
};

/* ===================================================================== Trial balance */

export const TrialBalancePanel: React.FC<LedgerPanelProps> = ({ db, selectedBranch }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [hideZero, setHideZero] = useState(true);
  const tb = trialBalance(db, { from: from || undefined, to: to || undefined, branch: selectedBranch });
  const rows = tb.rows.filter((r) => !hideZero || r.debit || r.credit);
  const diff = tb.debit - tb.credit;
  return (
    <div className={cardCls}>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <h3 className="text-base font-bold text-[var(--ink)] m-0">Trial balance (EGP)</h3>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className={labelCls}>
            From
            <DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </label>
          <label className={labelCls}>
            To
            <DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </label>
          <label className="flex items-center gap-2 pb-2 cursor-pointer">
            <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} /> Hide zero balances
          </label>
        </div>
      </div>
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
            <th className={thCls}>Code</th>
            <th className={thCls}>Account</th>
            <th className={thCls}>Type</th>
            <th className={`${thCls} text-right`}>Debit</th>
            <th className={`${thCls} text-right`}>Credit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--ln)]">
          {rows.map((r) => (
            <tr key={r.acc.id}>
              <td className="py-2 px-3 font-mono text-[var(--ac)] font-bold">{r.acc.code}</td>
              <td className="py-2 px-3 font-semibold">{r.acc.name}</td>
              <td className="py-2 px-3"><TypeBadge acc={r.acc} /></td>
              <td className="py-2 px-3 text-right font-mono">{r.debit ? fmtMoney(r.debit) : ''}</td>
              <td className="py-2 px-3 text-right font-mono">{r.credit ? fmtMoney(r.credit) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-[var(--ln)] font-extrabold">
            <td colSpan={3} className="py-2.5 px-3">Total</td>
            <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(tb.debit)}</td>
            <td className="py-2.5 px-3 text-right font-mono">{fmtMoney(tb.credit)}</td>
          </tr>
        </tfoot>
      </table>
      {diff !== 0 ? (
        <p className="text-xs font-semibold text-amber-500 mt-3 mb-0">
          Out of balance by {fmtMoney(Math.abs(diff))} EGP. Ledger postings always balance, so the difference comes from opening balances or legacy single-sided transactions. Post the difference against "Opening balance equity" with a manual journal.
        </p>
      ) : (
        <p className="text-xs font-semibold text-[var(--ok)] mt-3 mb-0">Debits equal credits.</p>
      )}
      <p className="text-[10px] text-[var(--mut)] mt-1 mb-0">Foreign-currency opening balances are converted at today's rate; postings at the rate used when they were posted.</p>
    </div>
  );
};
