import React, { useEffect, useMemo, useState } from 'react';
import { createAccount } from '../utils/ledger';
import type { ChartAccountType } from '../types/erp';
import { Edit3, Trash2, Plus, Search, Power, X, Info } from 'lucide-react';
import { MasterGenericItem, ShipERPDatabase, User } from '../types/erp';
import { logAudit } from '../services/db';
import {
  MASTER_CATEGORIES,
  MASTER_GROUPS,
  draftFrom,
  emptyDraft,
  fieldOptions,
  saveDraft,
  getCategory,
  isActive,
  removeItem,
  upsertItem,
  validateDraft,
} from '../utils/masterData';
import { MasterFields, MasterWarnings, masterInputCls } from '../components/MasterForm';

interface MastersViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  /** Show only this category (e.g. Import › Import rates). */
  only?: string;
}

const card = 'p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';

export const MastersView: React.FC<MastersViewProps> = ({ db, user, onSaveDb, onNotify, only }) => {
  const [catKey, setCatKey] = useState(only || MASTER_CATEGORIES[0].key);
  const category = getCategory(catKey)!;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MasterGenericItem>(() => emptyDraft(category));
  const [showErrors, setShowErrors] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 }>({ k: '', d: 1 });
  const [showInactive, setShowInactive] = useState(true);
  const [armDelete, setArmDelete] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<{ id: string; uses: string[] } | null>(null);
  const readOnly = user.role === 'viewer';

  const items = category.get(db);
  const editingItem = editingId ? items.find((x) => x.id === editingId) : undefined;
  const v = validateDraft(category, draft, db);
  const editingUses = editingItem ? category.usage(db, editingItem) : [];

  useEffect(() => {
    setEditingId(null);
    setDraft(emptyDraft(category));
    setShowErrors(false);
    setQuery('');
    setBlocked(null);
    setArmDelete(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catKey]);

  const columns = category.fields.filter((f) => f.col);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cmp = (x: any, y: any) => {
      const a = x?.[sort.k] ?? '';
      const b = y?.[sort.k] ?? '';
      const na = Number(a), nb = Number(b);
      return (a !== '' && b !== '' && !isNaN(na) && !isNaN(nb) ? na - nb : String(a).localeCompare(String(b))) * sort.d;
    };
    return items.filter(
      (it) =>
        (showInactive || isActive(it)) &&
        (!q || category.fields.some((f) => String(it[f.key] ?? '').toLowerCase().includes(q)))
    ).sort((x, y) => (sort.k ? cmp(x, y) : 0));
  }, [items, query, showInactive, category, sort]);

  const displayValue = (it: MasterGenericItem, key: string) => {
    const f = category.fields.find((x) => x.key === key)!;
    const raw = it[key] == null ? '' : String(it[key]);
    if (!raw) return '—';
    if (f.kind === 'select' || f.kind === 'yesno') {
      const o = fieldOptions(f, db).find((x) => x.value === raw);
      if (o && typeof f.options !== 'function') return o.label;
    }
    return raw;
  };

  const resetForm = () => {
    setEditingId(null);
    setDraft(emptyDraft(category));
    setShowErrors(false);
  };

  const startEdit = (it: MasterGenericItem) => {
    setEditingId(it.id);
    setDraft(draftFrom(category, it));
    setShowErrors(false);
    setBlocked(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (Object.keys(v.errors).length) {
      setShowErrors(true);
      return;
    }
    const { db: next, item } = saveDraft(db, category, draft, editingItem, user.email);
    onSaveDb(next);
    onNotify?.(`${category.optionLabel(item)} ${editingItem ? 'updated' : 'added'}.`);
    resetForm();
  };

  const toggleActive = (it: MasterGenericItem) => {
    if (readOnly) return;
    const item = { ...it, active: !isActive(it), updated_at: new Date().toISOString(), updated_by: user.email };
    const next = upsertItem(db, category, item);
    logAudit(next, `masters.${category.key}.${item.active ? 'activated' : 'deactivated'}`, category.optionLabel(it), user.email);
    onSaveDb(next);
    onNotify?.(`${category.optionLabel(it)} ${item.active ? 'activated' : 'deactivated'}.`);
  };

  const remove = (it: MasterGenericItem) => {
    if (readOnly) return;
    const uses = category.usage(db, it);
    if (uses.length) {
      setBlocked({ id: it.id, uses });
      return;
    }
    if (armDelete !== it.id) {
      setArmDelete(it.id);
      setTimeout(() => setArmDelete((cur) => (cur === it.id ? null : cur)), 3000);
      return;
    }
    const next = removeItem(db, category, it.id);
    logAudit(next, `masters.${category.key}.deleted`, category.optionLabel(it), user.email);
    onSaveDb(next);
    if (editingId === it.id) resetForm();
    setArmDelete(null);
    onNotify?.(`${category.optionLabel(it)} deleted.`);
  };

  return (
    <div className="space-y-4">
      {/* Category picker */}
      <div className={`${card} flex flex-wrap items-end gap-3`}>
        <div className="flex-1 min-w-[260px]">
          <label htmlFor="masters-category" className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
            Category
          </label>
          {only ? (
            <div className="text-sm font-bold text-[var(--ink)]">{category.label}<span className="block text-[11px] font-normal text-[var(--mut)]">{category.description} Also in Admin › All categories.</span></div>
          ) : (
          <select id="masters-category" value={catKey} onChange={(e) => setCatKey(e.target.value)} className={`${masterInputCls} border-[var(--ln)]`}>
            {MASTER_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {MASTER_CATEGORIES.filter((c) => c.group === g).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label} ({c.get(db).length})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          )}
        </div>
        <div className="min-w-[220px]">
          <label htmlFor="masters-search" className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
            Search
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mut)]" />
            <input
              id="masters-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${category.label.toLowerCase()}`}
              className={`${masterInputCls} border-[var(--ln)] pl-8`}
            />
          </div>
        </div>
        <label className="flex items-center gap-1.5 text-xs text-[var(--mut)] pb-2 cursor-pointer">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
      </div>

      {/* Add / edit form */}
      {!readOnly && (
        <form onSubmit={save} className={`${card} space-y-3 ${editingItem ? 'ring-2 ring-[var(--ac)]/50' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--ink)] m-0">
                {editingItem ? `Edit ${category.singular}: ${category.optionLabel(editingItem)}` : `Add new ${category.singular}`}
              </h3>
              <p className="text-[11px] text-[var(--mut)] m-0">
                {category.description}
                {category.alsoManagedIn && ` Also editable from ${category.alsoManagedIn}.`}
              </p>
            </div>
          </div>
          <MasterFields
            db={db}
            category={category}
            draft={draft}
            onChange={(k, val) => setDraft((d) => ({ ...d, [k]: val }))}
            errors={showErrors ? v.errors : {}}
            onCreateAccount={(input) => {
              const r = createAccount(db, { ...input, type: input.type as ChartAccountType }, user.email);
              onSaveDb(r.db);
              onNotify?.(`Account ${r.acc.code} ${r.acc.name} added to the chart of accounts.`);
              return r.acc.code!;
            }}
          />
          {showErrors && v.errors._form && <div className="text-xs font-semibold text-[var(--rd)]">{v.errors._form}</div>}
          <MasterWarnings warnings={v.warnings} />
          {editingItem && editingUses.length > 0 && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-xs text-[var(--mut)]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                In use by {editingUses.join(', ')}. Saved documents keep the text they were issued with; new documents use the updated
                values.
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            {editingItem && (
              <button type="button" onClick={resetForm} className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg border border-[var(--ln)] text-sm text-[var(--ink)]">
                <X className="w-4 h-4" />
                Cancel edit
              </button>
            )}
            <button type="submit" className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[var(--ac)] text-[var(--onac)] text-sm font-bold">
              {editingItem ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editingItem ? 'Save changes' : `Add to ${category.label}`}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      <div className={card}>
        {blocked && (
          <div className="mb-3 flex items-start justify-between gap-2 p-2.5 rounded-lg border border-[var(--rd)]/50 bg-[var(--rd)]/10 text-xs text-[var(--ink)]">
            <span>
              Can't delete {(() => { const it = items.find((x) => x.id === blocked.id); return it ? category.optionLabel(it) : 'this item'; })()}: it is used by {blocked.uses.join(', ')}.
              Deactivate it instead to hide it from dropdowns while keeping history intact.
            </span>
            <button type="button" onClick={() => setBlocked(null)} className="text-[var(--mut)]" aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)] uppercase tracking-wider text-[10px]">
                {columns.map((c) => (
                  <th key={c.key} className="py-2 px-2.5 font-semibold whitespace-nowrap cursor-pointer select-none hover:text-[var(--ink)]" title="Sort" onClick={() => setSort((x) => ({ k: c.key, d: x.k === c.key ? (-x.d as 1 | -1) : 1 }))}>
                    {c.label} {sort.k === c.key ? (sort.d === 1 ? '▲' : '▼') : ''}
                  </th>
                ))}
                <th className="py-2 px-2.5 font-semibold">Status</th>
                {!readOnly && <th className="py-2 px-2.5 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 2} className="py-4 px-2.5 text-[var(--mut)]">
                    {items.length ? 'No items match your search.' : 'Nothing here yet. Add the first item above.'}
                  </td>
                </tr>
              )}
              {rows.map((it) => {
                const active = isActive(it);
                return (
                  <tr key={it.id} className={`${editingId === it.id ? 'bg-[var(--ac)]/10' : ''} ${active ? '' : 'opacity-60'}`}>
                    {columns.map((c) => (
                      <td key={c.key} className={`py-2 px-2.5 ${c.mono ? 'font-mono' : ''} max-w-[260px] truncate`} title={String(it[c.key] ?? '')}>
                        {displayValue(it, c.key)}
                      </td>
                    ))}
                    <td className="py-2 px-2.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                          active ? 'border-emerald-500/40 text-emerald-500' : 'border-[var(--ln)] text-[var(--mut)]'
                        }`}
                      >
                        {active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {!readOnly && (
                      <td className="py-1.5 px-2.5">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(it)}
                            className="flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(it)}
                            title={active ? 'Deactivate' : 'Activate'}
                            className="flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]"
                          >
                            <Power className="w-3.5 h-3.5" />
                            {active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(it)}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md border ${
                              armDelete === it.id ? 'bg-[var(--rd)] text-white border-[var(--rd)]' : 'border-[var(--ln)] text-[var(--rd)]'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {armDelete === it.id ? 'Confirm' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-2 text-[10px] text-[var(--mut)]">
          {rows.length} of {items.length} shown
        </div>
      </div>
    </div>
  );
};
