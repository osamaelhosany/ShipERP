import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, AlertTriangle } from 'lucide-react';
import { MasterGenericItem, ShipERPDatabase, User } from '../types/erp';
import {
  MasterCategory,
  emptyDraft,
  fieldOptions,
  saveDraft,
  getCategory,
  masterOptions,
  validateDraft,
} from '../utils/masterData';
import { accountTypeMeta, createAccount, normalizeAccountType } from '../utils/ledger';
import { ChartAccountType } from '../types/erp';
import { DateInput } from './DateInput';

export const masterInputCls =
  'w-full px-2.5 py-1.5 rounded-lg border bg-[var(--sf)] text-[var(--ink)] text-sm focus:outline-none focus:border-[var(--ac)]';

/* ------------------------------------------------------------------ the form */

interface MasterFieldsProps {
  db: ShipERPDatabase;
  category: MasterCategory;
  draft: MasterGenericItem;
  onChange: (key: string, value: string) => void;
  errors: Record<string, string>;
  /** Hide the Active/Inactive selector (quick add always creates active items). */
  hideStatus?: boolean;
  /** Creates a chart-of-accounts account from an account field; returns its code. Without it, no "+ New account". */
  onCreateAccount?: (input: { name: string; type: string; parent_id?: string }) => string;
}

/** Inline "+ New account" under an account picker: name, type and parent group, created in the chart of accounts. */
const NewAccountInline: React.FC<{ db: ShipERPDatabase; types: string[]; onCreate: (input: { name: string; type: string; parent_id?: string }) => string; onCreated: (code: string) => void }> = ({ db, types, onCreate, onCreated }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState(types[0]);
  const [parent, setParent] = useState('');
  const [err, setErr] = useState('');
  const groups = (db.acct || []).filter((a) => a.is_group && normalizeAccountType(a.type, a) === type);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-[10px] font-bold text-[var(--ac)] cursor-pointer">
        + New account in the chart of accounts
      </button>
    );
  const create = () => {
    setErr('');
    try {
      const code = onCreate({ name, type, parent_id: parent || undefined });
      onCreated(code);
      setOpen(false);
      setName('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="mt-1.5 p-2 rounded-lg border border-[var(--ac)]/40 bg-[var(--ac)]/5 space-y-1.5">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Account name, e.g. Trucking revenue" className={`${masterInputCls} border-[var(--ln)] !text-xs`} />
      <div className="flex gap-1.5">
        {types.length > 1 && (
          <select value={type} onChange={(e) => { setType(e.target.value); setParent(''); }} className={`${masterInputCls} border-[var(--ln)] !text-xs`}>
            {types.map((t) => <option key={t} value={t}>{accountTypeMeta(t).label}</option>)}
          </select>
        )}
        <select value={parent} onChange={(e) => setParent(e.target.value)} className={`${masterInputCls} border-[var(--ln)] !text-xs`}>
          <option value="">No parent group</option>
          {groups.map((g) => <option key={g.id} value={g.id}>Under {g.code} {g.name}</option>)}
        </select>
      </div>
      <div className="flex gap-1.5 justify-end">
        <button type="button" onClick={() => setOpen(false)} className="px-2 py-1 rounded border border-[var(--ln)] text-[11px] text-[var(--ink)]">Cancel</button>
        <button type="button" onClick={create} className="px-2 py-1 rounded bg-[var(--ac)] text-[var(--onac)] text-[11px] font-bold">Create account</button>
      </div>
      {err && <div className="text-[10px] text-[var(--rd)]">{err}</div>}
    </div>
  );
};

export const MasterFields: React.FC<MasterFieldsProps> = ({ db, category, draft, onChange, errors, hideStatus, onCreateAccount }) => {
  const idBase = `mf-${category.key}`;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {category.fields.map((f) => {
        const id = `${idBase}-${f.key}`;
        const value = draft[f.key] == null ? '' : String(draft[f.key]);
        const e = errors[f.key];
        const cls = `${masterInputCls} ${e ? 'border-[var(--rd)]' : 'border-[var(--ln)]'} ${f.mono ? 'font-mono' : ''}`;
        const set = (v: string) => onChange(f.key, f.upper ? v.toUpperCase() : v);
        let input: React.ReactNode;
        if (f.kind === 'select' || f.kind === 'yesno') {
          const options = fieldOptions(f, db);
          const known = options.some((o) => o.value === value);
          input = (
            <select id={id} value={value} onChange={(ev) => set(ev.target.value)} className={cls}>
              {f.kind !== 'yesno' && <option value="">— Select —</option>}
              {value && !known && <option value={value}>{value}</option>}
              {options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          );
        } else if (f.kind === 'textarea') {
          input = <textarea id={id} rows={2} value={value} onChange={(ev) => set(ev.target.value)} className={cls} placeholder={f.placeholder} />;
        } else if (f.kind === 'date') {
          input = <DateInput id={id} value={value} onChange={(ev) => set(ev.target.value)} className={cls} />;
        } else {
          input = (
            <input
              id={id}
              type={f.kind === 'email' ? 'email' : 'text'}
              inputMode={f.kind === 'number' ? 'decimal' : undefined}
              value={value}
              onChange={(ev) => set(ev.target.value)}
              placeholder={f.placeholder}
              className={cls}
            />
          );
        }
        return (
          <div key={f.key} className={f.wide || f.kind === 'textarea' ? 'sm:col-span-2' : ''}>
            <label htmlFor={id} className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
              {f.label}
              {f.required && <span className="text-[var(--rd)]"> *</span>}
            </label>
            {input}
            {f.accountTypes && onCreateAccount && <NewAccountInline db={db} types={f.accountTypes} onCreate={onCreateAccount} onCreated={(code) => onChange(f.key, code)} />}
            {e ? (
              <div className="text-[10px] mt-0.5 text-[var(--rd)]">{e}</div>
            ) : f.hint ? (
              <div className="text-[10px] mt-0.5 text-[var(--mut)]">{f.hint}</div>
            ) : null}
          </div>
        );
      })}
      {!hideStatus && (
        <div>
          <label htmlFor={`${idBase}-active`} className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
            Status
          </label>
          <select
            id={`${idBase}-active`}
            value={draft.active === 'no' ? 'no' : 'yes'}
            onChange={(ev) => onChange('active', ev.target.value)}
            className={`${masterInputCls} border-[var(--ln)]`}
          >
            <option value="yes">Active</option>
            <option value="no">Inactive (hidden from dropdowns)</option>
          </select>
        </div>
      )}
    </div>
  );
};

export const MasterWarnings: React.FC<{ warnings: string[] }> = ({ warnings }) =>
  warnings.length ? (
    <div className="flex items-start gap-2 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-[var(--ink)]">
      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
      <div>
        {warnings.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
    </div>
  ) : null;

/* ------------------------------------------------------------- quick add modal */

interface QuickAddModalProps {
  db: ShipERPDatabase;
  user: User;
  categoryKey: string;
  /** Prefill, e.g. the text the user already typed. */
  initial?: Record<string, string>;
  onSaveDb: (db: ShipERPDatabase) => void;
  onCreated: (item: MasterGenericItem, optionValue: string) => void;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  db,
  user,
  categoryKey,
  initial,
  onSaveDb,
  onCreated,
  onClose,
  onNotify,
}) => {
  const category = getCategory(categoryKey)!;
  const [draft, setDraft] = useState<MasterGenericItem>(() => ({ ...emptyDraft(category), ...(initial || {}) }));
  const [showErrors, setShowErrors] = useState(false);
  // Accounts created from the form are saved at once; keep them here until the parent's db refreshes.
  const [localDb, setLocalDb] = useState<ShipERPDatabase | null>(null);
  const cur = localDb && (localDb.acct || []).length > (db.acct || []).length ? localDb : db;
  const v = validateDraft(category, draft, cur);
  const onCreateAccount = (input: { name: string; type: string; parent_id?: string }) => {
    const r = createAccount(cur, { ...input, type: input.type as ChartAccountType }, user.email);
    setLocalDb(r.db);
    onSaveDb(r.db);
    onNotify?.(`Account ${r.acc.code} ${r.acc.name} added to the chart of accounts.`);
    return r.acc.code!;
  };

  const save = () => {
    if (Object.keys(v.errors).length) {
      setShowErrors(true);
      return;
    }
    const { db: next, item } = saveDraft(cur, category, draft, undefined, user.email);
    onSaveDb(next);
    onNotify?.(`New ${category.singular} added: ${category.optionLabel(item)}`);
    onCreated(item, category.optionValue(item));
  };

  // Portal to <body> so the dialog is never inside a parent <form> or <label>.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Add new ${category.singular}`}
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[var(--sf)] border border-[var(--ln)] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--ln)]">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Add new {category.singular}</h3>
            <p className="text-[11px] text-[var(--mut)] m-0">Saved to All categories › {category.label}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <MasterFields
            db={cur}
            category={category}
            draft={draft}
            onChange={(k, val) => setDraft((d) => ({ ...d, [k]: val }))}
            errors={showErrors ? v.errors : {}}
            hideStatus
            onCreateAccount={onCreateAccount}
          />
          {showErrors && v.errors._form && <div className="text-xs font-semibold text-[var(--rd)]">{v.errors._form}</div>}
          <MasterWarnings warnings={v.warnings} />
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-[var(--ln)]">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-[var(--ln)] text-sm text-[var(--ink)]">
            Cancel
          </button>
          <button type="button" onClick={save} className="px-3.5 py-1.5 rounded-lg bg-[var(--ac)] text-[var(--onac)] text-sm font-bold">
            Add {category.singular}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* -------------------------------------------------- dropdown with "+ Add new" */

const ADD_NEW = '__add_new__';

interface MasterSelectProps {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  category: string;
  value: string;
  /** `created` is passed when the value comes from a just-added item (the db prop may not have refreshed yet). */
  onChange: (value: string, created?: MasterGenericItem) => void;
  className?: string;
  id?: string;
  /** First option, e.g. "— Select —" or "No agent (direct client)". Omit for no blank option. */
  emptyLabel?: string;
  /** Override labels/values (e.g. legacy lists); defaults to the category's own options. */
  options?: Array<{ value: string; label: string }>;
  disabled?: boolean;
  /** Prefilled values for the quick-add form. */
  initial?: Record<string, string>;
}

/** A <select> fed from a master-data category, with a "+ Add new…" entry that opens a quick-add form. */
export const MasterSelect: React.FC<MasterSelectProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
  category,
  value,
  onChange,
  className,
  id,
  emptyLabel,
  options,
  disabled,
  initial,
}) => {
  const [adding, setAdding] = useState(false);
  const cat = getCategory(category);
  const list = options || masterOptions(db, category, value || undefined);
  const known = list.some((o) => o.value === value);
  return (
    <>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => (e.target.value === ADD_NEW ? setAdding(true) : onChange(e.target.value))}
        className={className}
      >
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {value && !known && <option value={value}>{value}</option>}
        {list.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {cat && <option value={ADD_NEW}>+ Add new {cat.singular}…</option>}
      </select>
      {adding && cat && (
        <QuickAddModal
          db={db}
          user={user}
          categoryKey={category}
          initial={initial}
          onSaveDb={onSaveDb}
          onNotify={onNotify}
          onClose={() => setAdding(false)}
          onCreated={(item, v) => {
            setAdding(false);
            onChange(v, item);
          }}
        />
      )}
    </>
  );
};

/** Small "+ New" button for free-text inputs backed by a datalist (e.g. customer name). */
export const QuickAddButton: React.FC<{
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  category: string;
  /** Text already typed, used to prefill the name. */
  prefill?: Record<string, string>;
  onCreated: (value: string) => void;
}> = ({ db, user, onSaveDb, onNotify, category, prefill, onCreated }) => {
  const [open, setOpen] = useState(false);
  const cat = getCategory(category);
  if (!cat) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Add new ${cat.singular}`}
        className="inline-flex items-center gap-0.5 px-1.5 h-4 leading-none rounded border border-[var(--ln)] text-[10px] font-semibold text-[var(--ac)] hover:bg-[var(--ln)]/30"
      >
        <Plus className="w-3 h-3" />
        New
      </button>
      {open && (
        <QuickAddModal
          db={db}
          user={user}
          categoryKey={category}
          initial={prefill}
          onSaveDb={onSaveDb}
          onNotify={onNotify}
          onClose={() => setOpen(false)}
          onCreated={(_item, v) => {
            setOpen(false);
            onCreated(v);
          }}
        />
      )}
    </>
  );
};

/* ------------------------------------------- any <select> + "+ Add new" choices */

export interface QuickAddSpec {
  /** Master-data category the new item is saved to. */
  category: string;
  /** Prefilled values, e.g. { type: 'cash', currency: 'USD' }. */
  initial?: Record<string, string>;
  /** Value to select once created; defaults to the category's own option value. */
  value?: (item: MasterGenericItem) => string;
  /** Option text; defaults to "+ Add new <singular>…". */
  label?: string;
}

interface QuickSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> {
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  value: string;
  onChange: (value: string, created?: MasterGenericItem) => void;
  add: QuickAddSpec | QuickAddSpec[];
  children?: React.ReactNode;
}

const QUICK = '__quick_add__:';

/**
 * Drop-in replacement for a <select> whose options come from master data: keeps the
 * screen's own options (children) and adds "+ Add new…" entries that open the
 * All categories form and select the new item.
 */
export const QuickSelect: React.FC<QuickSelectProps> = ({ db, user, onSaveDb, onNotify, value, onChange, add, children, ...rest }) => {
  const specs = (Array.isArray(add) ? add : [add]).filter((a) => getCategory(a.category));
  const [open, setOpen] = useState<number | null>(null);
  const canAdd = user.role !== 'viewer';
  const spec = open != null ? specs[open] : undefined;
  return (
    <>
      <select
        {...rest}
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith(QUICK)) setOpen(Number(v.slice(QUICK.length)));
          else onChange(v);
        }}
      >
        {children}
        {canAdd &&
          specs.map((a, i) => (
            <option key={`${QUICK}${i}`} value={`${QUICK}${i}`}>
              {a.label || `+ Add new ${getCategory(a.category)!.singular}…`}
            </option>
          ))}
      </select>
      {spec && (
        <QuickAddModal
          db={db}
          user={user}
          categoryKey={spec.category}
          initial={spec.initial}
          onSaveDb={onSaveDb}
          onNotify={onNotify}
          onClose={() => setOpen(null)}
          onCreated={(item, v) => {
            setOpen(null);
            onChange(spec.value ? spec.value(item) : v, item);
          }}
        />
      )}
    </>
  );
};
