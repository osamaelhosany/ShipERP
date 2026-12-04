import React, { useMemo, useState } from 'react';
import { QuickSelect } from '../components/MasterForm';
import { incomeTaxRateOn } from '../utils/taxRates';
import { ShipERPDatabase, User, ReferenceItem, RefCommission } from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { fromMinor, toMinor, getRateOfForDate } from '../utils/calculations';
import {
  COMMISSION_BASIS_LABELS,
  COST_GROUPS,
  REVENUE_LABELS,
  RevenueBucket,
  RefProfit,
  computeRefProfit,
  costRecordEgp,
  docToEgp,
  findRef,
  linkBookingToRef,
  refMatches,
  syncRefDocuments,
  toCsv,
} from '../utils/refProfit';
import { ViewKey } from '../components/Sidebar';
import {
  FolderKanban, BarChart3, Plus, X, Link2, RefreshCw, Trash2, Printer, Download, ChevronDown, ChevronRight, Percent,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

interface RefViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (view: ViewKey) => void;
  onPrintReport?: (doc: React.ReactNode) => void;
}

const inputCls = 'w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]';
const smallInput = 'w-full mt-1 px-2.5 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]';
const btn = 'px-2.5 py-1.5 text-xs rounded-lg border border-[var(--ln)] hover:bg-[var(--bg)] cursor-pointer inline-flex items-center gap-1.5 text-[var(--ink)]';
const btnPrimary = 'px-3 py-1.5 text-xs rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 inline-flex items-center gap-1.5';
const pill = (ok: boolean) =>
  `inline-block px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${ok ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10'}`;
const marginPill = (pct: number) =>
  `inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${pct >= 15 ? 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10' : pct >= 5 ? 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10' : 'border-[var(--rd)] text-[var(--rd)] bg-[var(--rd)]/10'}`;

const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'CNY'];

const allowedBranchesOf = (db: ShipERPDatabase, user: User) =>
  user.role === 'admin'
    ? db.branches.filter((b) => b.active)
    : db.branches.filter((b) => b.active && user.branches.includes(b.id));

const downloadCsv = (name: string, rows: Array<Array<string | number>>) => {
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const equipmentOf = (b: { cargo_mode?: string; qty?: number; container_type?: string; cbm?: number; service?: string }) =>
  b.service === 'charter' ? 'Charter' : b.cargo_mode === 'lcl' ? `${b.cbm || 0} CBM LCL` : `${b.qty || 0} x ${b.container_type || ''}`;

/* ====================================================
   1. REFERENCES VIEW (list + detail with shipments & commission)
==================================================== */
export const ReferencesView: React.FC<RefViewProps> = ({ db, user, selectedBranch, onSaveDb, onNotify, onNavigate }) => {
  const [name, setName] = useState('');
  const [customer, setCustomer] = useState('');
  const [type, setType] = useState<ReferenceItem['type']>('liner');
  const [search, setSearch] = useState('');
  const [statusF, setStatusF] = useState<'all' | 'open' | 'closed'>('open');
  const [openId, setOpenId] = useState<string | null>(null);

  const refs = db.refs || [];
  const branches = allowedBranchesOf(db, user);
  const branchCode = getBranchCode(db, selectedBranch === 'all' ? branches[0]?.id : selectedBranch);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return refs
      .filter((r) => selectedBranch === 'all' || !r.branch_id || r.branch_id === selectedBranch)
      .filter((r) => statusF === 'all' || r.status === statusF)
      .map((r) => ({ r, p: computeRefProfit(db, r) }))
      .filter(({ r, p }) => {
        if (!q) return true;
        const hay = [
          r.no, r.name, r.customer,
          ...p.links.bookings.map((b) => `${b.no} ${b.customer} ${b.vessel} ${b.voyage_no}`),
          ...p.links.bls.map((b) => b.no),
          ...p.links.containers,
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
  }, [db, refs, selectedBranch, statusF, search]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { ...db };
    const assignedNo = seq(next, 'REF', branchCode);
    const newRef: ReferenceItem = {
      id: uid(),
      no: assignedNo,
      name: name.trim() || 'General Cargo Shipment',
      customer: customer.trim() || 'Direct Client',
      type,
      status: 'open',
      extra: '0.00',
      branch_id: selectedBranch === 'all' ? branches[0]?.id : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };
    next.refs = [newRef, ...refs];
    logAudit(next, 'references.created', `${assignedNo}: ${newRef.name}`, user.email);
    onSaveDb(next);
    onNotify?.(`Reference file ${assignedNo} created!`);
    setName('');
    setCustomer('');
    setOpenId(newRef.id);
  };

  const opened = openId ? refs.find((r) => r.id === openId) : undefined;

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-[var(--mut)]">
          Client / Shipper
          <input type="text" placeholder="Client company name" value={customer} onChange={(e) => setCustomer(e.target.value)} className={inputCls} required />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Reference Name / Description
          <input type="text" placeholder="e.g. Export Citrus Damietta" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} required />
        </label>
        <label className="text-xs font-semibold text-[var(--mut)]">
          Operation Category
          <select value={type} onChange={(e) => setType(e.target.value as ReferenceItem['type'])} className={inputCls}>
            <option value="liner">Liner Service</option>
            <option value="charter">Charter Service</option>
            <option value="nvocc">NVOCC Freight</option>
            <option value="other">Other Operations</option>
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer hover:opacity-90 w-full py-2 text-sm flex items-center justify-center gap-2">
          <Plus className="w-4 h-4" /> Open New Reference
        </button>
      </form>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-[var(--ac)]" /> Operational Shipment References
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Search ref, booking, B/L, container, vessel…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)] w-64"
            />
            <select value={statusF} onChange={(e) => setStatusF(e.target.value as any)} className="px-2.5 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)]">
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="all">All</option>
            </select>
            {onNavigate && (
              <button type="button" className={btn} onClick={() => onNavigate('refreport')}>
                <BarChart3 className="w-3.5 h-3.5" /> Profit report
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold">Reference No.</th>
                <th className="py-2.5 px-3 font-semibold">Client</th>
                <th className="py-2.5 px-3 font-semibold">Description</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold">Shipments</th>
                <th className="py-2.5 px-3 font-semibold">Vessel / Voyage</th>
                <th className="py-2.5 px-3 font-semibold text-right">Revenue (EGP)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Profit after comm. (EGP)</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-4 text-center text-[var(--mut)]">
                    No reference files found. Create one above or confirm a booking.
                  </td>
                </tr>
              ) : (
                rows.map(({ r, p }) => {
                  const after = p.gross - p.commission - p.extra;
                  return (
                    <tr key={r.id} className="hover:bg-[var(--bg)]/50">
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)] cursor-pointer" onClick={() => setOpenId(r.id)}>{r.no}</td>
                      <td className="py-2.5 px-3 font-semibold text-[var(--ink)]">{r.customer}</td>
                      <td className="py-2.5 px-3">{r.name}</td>
                      <td className="py-2.5 px-3 capitalize">{r.type}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {p.links.bookings.length} bkg · {p.links.bls.length} B/L · {p.links.containers.length} ctr
                      </td>
                      <td className="py-2.5 px-3">
                        {p.links.voyages[0] ? `${p.links.voyages[0].vessel} ${p.links.voyages[0].voyage_no}` : '—'}
                        {p.links.voyages.length > 1 && <span className="text-[var(--mut)]"> +{p.links.voyages.length - 1}</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{fromMinor(p.revenue)}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${after >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>{fromMinor(after)}</td>
                      <td className="py-2.5 px-3"><span className={pill(r.status === 'open')}>{r.status.toUpperCase()}</span></td>
                      <td className="py-2.5 px-3">
                        <button type="button" onClick={() => setOpenId(r.id)} className={btn}>Open file</button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {opened && (
        <ReferenceDetail
          db={db}
          user={user}
          refItem={opened}
          onClose={() => setOpenId(null)}
          onSaveDb={onSaveDb}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};

/* ====================================================
   1b. REFERENCE FILE DETAIL (modal)
==================================================== */
const ReferenceDetail: React.FC<{
  db: ShipERPDatabase;
  user: User;
  refItem: ReferenceItem;
  onClose: () => void;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}> = ({ db, user, refItem, onClose, onSaveDb, onNotify }) => {
  const [edit, setEdit] = useState({
    name: refItem.name,
    customer: refItem.customer,
    type: refItem.type,
    extra: refItem.extra || '0.00',
    notes: refItem.notes || '',
  });
  const [linkBk, setLinkBk] = useState('');
  const [cm, setCm] = useState<{ payee: string; payee_type: NonNullable<RefCommission['payee_type']>; basis: RefCommission['basis']; value: string; currency: string; booking_id: string; notes: string }>({
    payee: '',
    payee_type: 'agent',
    basis: 'pct_freight',
    value: '',
    currency: 'USD',
    booking_id: '',
    notes: '',
  });

  const p = computeRefProfit(db, refItem);
  const agents = (db.m?.agents || []) as any[];

  const updateRef = (patch: Partial<ReferenceItem>, audit?: string) => {
    const next = { ...db, refs: (db.refs || []).map((r) => (r.id === refItem.id ? { ...r, ...patch } : r)) };
    if (audit) logAudit(next, 'references.updated', `${refItem.no}: ${audit}`, user.email);
    onSaveDb(next);
  };

  const saveHeader = () => {
    updateRef(
      {
        name: edit.name.trim() || refItem.name,
        customer: edit.customer.trim() || refItem.customer,
        type: edit.type,
        extra: fromMinor(toMinor(edit.extra)),
        notes: edit.notes.trim() || undefined,
      },
      'details edited'
    );
    onNotify?.(`Reference ${refItem.no} saved.`);
  };

  const toggleStatus = () => {
    if (refItem.status === 'open' && (p.unpaidInvoices || p.unpaidBills)) {
      onNotify?.(`Note: ${refItem.no} still has ${p.unpaidInvoices} unpaid invoice(s) and ${p.unpaidBills} unpaid bill(s).`);
    }
    updateRef(
      refItem.status === 'open'
        ? { status: 'closed', closed_on: nowIso() }
        : { status: 'open', closed_on: undefined },
      refItem.status === 'open' ? 'closed' : 'reopened'
    );
  };

  const candidates = db.bookings.filter((b) => !refMatches(refItem, b.ref_id));
  const doLink = () => {
    if (!linkBk) return;
    const bk = db.bookings.find((b) => b.id === linkBk);
    const from = findRef(db, bk?.ref_id);
    const r = linkBookingToRef(db, linkBk, refItem.id);
    logAudit(r.db, 'references.linked', `${bk?.no} → ${refItem.no}${from ? ` (from ${from.no})` : ''}`, user.email);
    onSaveDb(r.db);
    onNotify?.(`${bk?.no} linked to ${refItem.no}; ${r.moved} related document(s) updated.`);
    setLinkBk('');
  };
  const doSync = () => {
    const r = syncRefDocuments(db, refItem.id);
    if (r.moved) logAudit(r.db, 'references.synced', `${refItem.no}: ${r.moved} document(s)`, user.email);
    onSaveDb(r.db);
    onNotify?.(r.moved ? `${r.moved} B/L, invoice, cost or container record(s) now carry ${refItem.no}.` : 'All shipment documents already carry this reference.');
  };

  const addCommission = (e: React.FormEvent) => {
    e.preventDefault();
    const v = parseFloat(cm.value);
    if (!cm.payee.trim() || !(v > 0)) {
      onNotify?.('Enter a payee and a commission value above zero.');
      return;
    }
    if (cm.basis !== 'fixed' && v > 100) {
      onNotify?.('A percentage commission cannot exceed 100%.');
      return;
    }
    const c: RefCommission = {
      id: uid(),
      payee: cm.payee.trim(),
      payee_type: cm.payee_type,
      basis: cm.basis,
      value: String(v),
      currency: cm.basis === 'fixed' ? cm.currency : undefined,
      booking_id: cm.booking_id || undefined,
      status: 'accrued',
      notes: cm.notes.trim() || undefined,
      created_at: nowIso(),
      created_by: user.email,
    };
    updateRef({ commissions: [...(refItem.commissions || []), c] }, `commission added for ${c.payee}`);
    setCm({ ...cm, payee: '', value: '', notes: '' });
  };
  // Employee commissions (hr_id) are posted to the ledger from Admin › HR › Commissions and are read-only here.
  const removeCommission = (id: string) =>
    updateRef({ commissions: (refItem.commissions || []).filter((c) => c.id !== id || c.hr_id) }, 'commission removed');
  const toggleCommissionPaid = (id: string) =>
    updateRef({
      commissions: (refItem.commissions || []).map((c) => (c.id === id && !c.hr_id ? { ...c, status: c.status === 'paid' ? 'accrued' : 'paid' } : c)),
    });

  const bkNo = (id?: string) => db.bookings.find((b) => b.id === id)?.no || '';

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center p-4 bg-black/60 overflow-y-auto" onClick={onClose}>
      <div className="relative w-full max-w-6xl my-6 bg-[var(--sf)] border border-[var(--ln)] rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--ln)]">
          <div>
            <div className="text-[11px] text-[var(--mut)] uppercase tracking-wide">Operational reference</div>
            <h3 className="text-lg font-black text-[var(--ink)] font-mono">{refItem.no} <span className={pill(refItem.status === 'open')}>{refItem.status.toUpperCase()}</span></h3>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={btn} onClick={toggleStatus}>{refItem.status === 'open' ? 'Close reference' : 'Reopen reference'}</button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-xl border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <div className="p-5 space-y-6 text-xs">
          {/* Header */}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
            <label className="font-semibold text-[var(--mut)] sm:col-span-2">Client<input className={smallInput} value={edit.customer} onChange={(e) => setEdit({ ...edit, customer: e.target.value })} /></label>
            <label className="font-semibold text-[var(--mut)] sm:col-span-2">Description<input className={smallInput} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="font-semibold text-[var(--mut)]">Category
              <select className={smallInput} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as ReferenceItem['type'] })}>
                <option value="liner">Liner</option><option value="charter">Charter</option><option value="nvocc">NVOCC</option><option value="other">Other</option>
              </select>
            </label>
            <label className="font-semibold text-[var(--mut)]">Other expenses (EGP)<input type="number" step="0.01" min="0" className={`${smallInput} font-mono`} value={edit.extra} onChange={(e) => setEdit({ ...edit, extra: e.target.value })} /></label>
            <label className="font-semibold text-[var(--mut)] sm:col-span-5">Notes<input className={smallInput} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
            <button type="button" className={btnPrimary} onClick={saveHeader}>Save details</button>
          </div>

          {/* Summary tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            {[
              ['Revenue (net of VAT)', p.revenue],
              ['Direct costs', -p.cost],
              ['Gross profit', p.gross],
              ['Commissions', -p.commission],
              ['Other expenses', -p.extra],
              ['Profit after commission', p.contribution],
            ].map(([label, v]) => (
              <div key={label as string} className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--bg)]/40">
                <div className="text-[10px] text-[var(--mut)] uppercase">{label}</div>
                <div className={`font-mono font-bold text-sm ${(v as number) < 0 ? 'text-[var(--rd)]' : 'text-[var(--ink)]'}`}>EGP {fromMinor(v as number)}</div>
              </div>
            ))}
          </div>

          {/* Shipments */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h4 className="text-sm font-bold text-[var(--ink)]">Shipments under this reference</h4>
              <div className="flex flex-wrap items-center gap-2">
                <select value={linkBk} onChange={(e) => setLinkBk(e.target.value)} className="px-2.5 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-xs text-[var(--ink)] max-w-xs">
                  <option value="">Link another booking…</option>
                  {candidates.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.no} · {b.customer} · {b.vessel} {b.voyage_no}{b.ref_id ? ` (now ${findRef(db, b.ref_id)?.no || b.ref_id})` : ''}
                    </option>
                  ))}
                </select>
                <button type="button" className={btnPrimary} onClick={doLink} disabled={!linkBk}><Link2 className="w-3.5 h-3.5" /> Link shipment</button>
                <button type="button" className={btn} onClick={doSync} title="Copy this reference onto the B/Ls, invoices, costs, container moves and ACIDs of its bookings"><RefreshCw className="w-3.5 h-3.5" /> Sync documents</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2 px-2">Booking</th><th className="py-2 px-2">Status</th><th className="py-2 px-2">Vessel / Voyage</th><th className="py-2 px-2">Route</th>
                    <th className="py-2 px-2">Equipment</th><th className="py-2 px-2">B/L(s)</th><th className="py-2 px-2">Containers</th>
                    <th className="py-2 px-2 text-right">Revenue</th><th className="py-2 px-2 text-right">Cost</th><th className="py-2 px-2 text-right">Commission</th><th className="py-2 px-2 text-right">Profit</th><th className="py-2 px-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {p.shipments.length === 0 && (
                    <tr><td colSpan={12} className="py-4 text-center text-[var(--mut)] italic">No bookings linked yet. Pick one above.</td></tr>
                  )}
                  {p.shipments.map((s) => (
                    <tr key={s.booking.id}>
                      <td className="py-2 px-2 font-mono font-bold text-[var(--ac)]">{s.booking.no}</td>
                      <td className="py-2 px-2 capitalize">{s.booking.status}</td>
                      <td className="py-2 px-2">{s.booking.vessel} {s.booking.voyage_no}</td>
                      <td className="py-2 px-2">{s.booking.pol} → {s.booking.pod}</td>
                      <td className="py-2 px-2">{equipmentOf(s.booking)}</td>
                      <td className="py-2 px-2 font-mono">{s.bls.map((b) => b.no).join(', ') || '—'}</td>
                      <td className="py-2 px-2 font-mono">{s.containers.join(', ') || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono">{fromMinor(s.revenue)}</td>
                      <td className="py-2 px-2 text-right font-mono text-[var(--rd)]">{fromMinor(s.cost)}</td>
                      <td className="py-2 px-2 text-right font-mono">{fromMinor(s.commission)}</td>
                      <td className={`py-2 px-2 text-right font-mono font-bold ${s.net >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>{fromMinor(s.net)}</td>
                      <td className="py-2 px-2 text-right"><span className={marginPill(s.marginPct)}>{s.marginPct.toFixed(1)}%</span></td>
                    </tr>
                  ))}
                  {(p.unallocated.revenue !== 0 || p.unallocated.cost !== 0) && (
                    <tr className="text-[var(--mut)] italic">
                      <td className="py-2 px-2" colSpan={7}>Reference-level documents (vendor bills and invoices / costs not tied to one booking)</td>
                      <td className="py-2 px-2 text-right font-mono">{fromMinor(p.unallocated.revenue)}</td>
                      <td className="py-2 px-2 text-right font-mono">{fromMinor(p.unallocated.cost)}</td>
                      <td colSpan={3} />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[var(--mut)]">
              <span><b className="text-[var(--ink)]">Voyages:</b> {p.links.voyages.map((v) => `${v.vessel} ${v.voyage_no}`).join(' · ') || '—'}</span>
              <span><b className="text-[var(--ink)]">Containers:</b> {p.links.containers.length}</span>
              {p.links.bls.filter((b) => !p.shipments.some((s) => s.bls.includes(b))).length > 0 && (
                <span><b className="text-[var(--ink)]">B/Ls without a booking here:</b> {p.links.bls.filter((b) => !p.shipments.some((s) => s.bls.includes(b))).map((b) => b.no).join(', ')}</span>
              )}
            </div>
          </section>

          {/* P&L breakdown + documents */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-[var(--ln)]">
              <h4 className="text-sm font-bold text-[var(--ink)] mb-2">Profit &amp; loss (EGP, net of VAT)</h4>
              <table className="w-full">
                <tbody>
                  {(Object.keys(REVENUE_LABELS) as RevenueBucket[]).filter((k) => p.rev[k]).map((k) => (
                    <tr key={k}><td className="py-1">{REVENUE_LABELS[k]}</td><td className="py-1 text-right font-mono">{fromMinor(p.rev[k])}</td></tr>
                  ))}
                  <tr className="font-bold border-t border-[var(--ln)]"><td className="py-1">Total revenue</td><td className="py-1 text-right font-mono">{fromMinor(p.revenue)}</td></tr>
                  {COST_GROUPS.filter((g) => p.costs[g]).map((g) => (
                    <tr key={g}><td className="py-1">{g}</td><td className="py-1 text-right font-mono text-[var(--rd)]">({fromMinor(p.costs[g])})</td></tr>
                  ))}
                  <tr className="font-bold border-t border-[var(--ln)]"><td className="py-1">Gross profit ({p.gpPct.toFixed(1)}%)</td><td className="py-1 text-right font-mono">{fromMinor(p.gross)}</td></tr>
                  {p.commissions.map((c) => (
                    <tr key={c.c.id}><td className="py-1">Commission: {c.c.payee}</td><td className="py-1 text-right font-mono text-[var(--rd)]">({fromMinor(c.amount)})</td></tr>
                  ))}
                  {p.extra !== 0 && <tr><td className="py-1">Other expenses</td><td className="py-1 text-right font-mono text-[var(--rd)]">({fromMinor(p.extra)})</td></tr>}
                  <tr className="font-black border-t border-[var(--ln)]"><td className="py-1">Profit after commission</td><td className={`py-1 text-right font-mono ${p.contribution >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>{fromMinor(p.contribution)}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="p-4 rounded-xl border border-[var(--ln)] space-y-2">
              <h4 className="text-sm font-bold text-[var(--ink)]">Financial documents</h4>
              <DocList title="Customer invoices" rows={p.links.invoices.map((i) => [i.no, fmtDate(i.created_at), `${i.currency} ${i.subtotal || i.amount}`, fromMinor(docToEgp(db, i.subtotal || i.amount, i.currency, i.rate, i.created_at)), i.status])} />
              <DocList title="Vendor bills" rows={p.links.bills.map((b) => [`${b.no} · ${b.vendor}`, fmtDate(b.bill_date), `${b.currency} ${b.subtotal || b.amount}`, fromMinor(docToEgp(db, b.subtotal || b.amount, b.currency, b.rate, b.bill_date)), b.status])} />
              <DocList title="Direct costs" rows={p.links.costs.map((c) => [`${c.category} · ${c.vendor}`, fmtDate(c.date), `${c.currency} ${c.amount}`, fromMinor(costRecordEgp(db, c)), bkNo(c.booking_id) || 'ref'])} />
            </div>
          </section>

          {/* Commissions */}
          <section className="p-4 rounded-xl border border-[var(--ln)]">
            <h4 className="text-sm font-bold text-[var(--ink)] mb-1 flex items-center gap-2"><Percent className="w-4 h-4 text-[var(--ac)]" /> Commissions (manual)</h4>
            <p className="text-[var(--mut)] mb-3">Agent, sales or broker commission deducted from this reference's profit. A % of gross profit is taken on revenue minus direct costs, before commission. Do not also enter the same commission as a vendor bill on this reference, or it is counted twice. Employee (sales) commissions are entered under Admin › HR › Commissions, which posts them to the ledger and shows them here marked HR.</p>
            <table className="w-full text-left border-collapse mb-3">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-1.5 px-2">Payee</th><th className="py-1.5 px-2">Type</th><th className="py-1.5 px-2">Basis</th><th className="py-1.5 px-2">Value</th><th className="py-1.5 px-2">Applies to</th>
                  <th className="py-1.5 px-2 text-right">Base (EGP)</th><th className="py-1.5 px-2 text-right">Amount (EGP)</th><th className="py-1.5 px-2">Status</th><th className="py-1.5 px-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {p.commissions.length === 0 && <tr><td colSpan={9} className="py-3 text-center text-[var(--mut)] italic">No commission on this reference.</td></tr>}
                {p.commissions.map(({ c, base, amount }) => (
                  <tr key={c.id}>
                    <td className="py-1.5 px-2 font-semibold">{c.payee}{c.notes && <div className="text-[var(--mut)] font-normal">{c.notes}</div>}</td>
                    <td className="py-1.5 px-2 capitalize">{c.payee_type || '—'}</td>
                    <td className="py-1.5 px-2">{COMMISSION_BASIS_LABELS[c.basis]}</td>
                    <td className="py-1.5 px-2 font-mono">{c.basis === 'fixed' ? `${c.currency || 'EGP'} ${c.value}` : `${c.value}%`}</td>
                    <td className="py-1.5 px-2">{c.booking_id ? bkNo(c.booking_id) || 'removed booking' : 'Whole reference'}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{c.basis === 'fixed' ? '—' : fromMinor(base)}</td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold">{fromMinor(amount)}</td>
                    {c.hr_id ? (
                      <>
                        <td className="py-1.5 px-2"><span className={pill(c.status === 'paid')} title="Employee commission, posted to the ledger">{(c.status || 'accrued').toUpperCase()}</span></td>
                        <td className="py-1.5 px-2 text-[10px] text-[var(--mut)] whitespace-nowrap" title="Edit, approve or pay it under Admin › HR › Commissions">HR</td>
                      </>
                    ) : (
                      <>
                        <td className="py-1.5 px-2"><button type="button" className={pill(c.status === 'paid')} onClick={() => toggleCommissionPaid(c.id)} title="Toggle paid / accrued">{(c.status || 'accrued').toUpperCase()}</button></td>
                        <td className="py-1.5 px-2"><button type="button" onClick={() => removeCommission(c.id)} className="text-[var(--rd)]" title="Remove"><Trash2 className="w-3.5 h-3.5" /></button></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <form onSubmit={addCommission} className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-end">
              <label className="font-semibold text-[var(--mut)] sm:col-span-2">Payee
                <input list={`ref-cm-payees-${refItem.id}`} className={smallInput} value={cm.payee} onChange={(e) => setCm({ ...cm, payee: e.target.value })} placeholder="Agent or salesperson" />
                <datalist id={`ref-cm-payees-${refItem.id}`}>
                  {agents.map((a) => <option key={a.id} value={a.name || a.code} />)}
                </datalist>
              </label>
              <label className="font-semibold text-[var(--mut)]">Type
                <select className={smallInput} value={cm.payee_type} onChange={(e) => setCm({ ...cm, payee_type: e.target.value as any })}>
                  <option value="agent">Agent</option><option value="sales">Sales</option><option value="broker">Broker</option><option value="customer">Customer rebate</option><option value="other">Other</option>
                </select>
              </label>
              <label className="font-semibold text-[var(--mut)]">Basis
                <select className={smallInput} value={cm.basis} onChange={(e) => setCm({ ...cm, basis: e.target.value as RefCommission['basis'] })}>
                  {Object.entries(COMMISSION_BASIS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="font-semibold text-[var(--mut)]">{cm.basis === 'fixed' ? 'Amount' : 'Percent'}
                <input type="number" step="0.01" min="0" className={`${smallInput} font-mono`} value={cm.value} onChange={(e) => setCm({ ...cm, value: e.target.value })} />
              </label>
              <label className="font-semibold text-[var(--mut)]">Currency
                <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} className={smallInput} value={cm.currency} disabled={cm.basis !== 'fixed'} onChange={(qv) => setCm({ ...cm, currency: qv })}>
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </QuickSelect>
              </label>
              <label className="font-semibold text-[var(--mut)]">Applies to
                <select className={smallInput} value={cm.booking_id} onChange={(e) => setCm({ ...cm, booking_id: e.target.value })}>
                  <option value="">Whole reference</option>
                  {p.links.bookings.map((b) => <option key={b.id} value={b.id}>{b.no}</option>)}
                </select>
              </label>
              <button type="submit" className={btnPrimary}><Plus className="w-3.5 h-3.5" /> Add</button>
              <label className="font-semibold text-[var(--mut)] col-span-2 sm:col-span-8">Notes
                <input className={smallInput} value={cm.notes} onChange={(e) => setCm({ ...cm, notes: e.target.value })} placeholder="Agreement, invoice no., etc." />
              </label>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

const DocList: React.FC<{ title: string; rows: string[][] }> = ({ title, rows }) => (
  <div>
    <div className="font-semibold text-[var(--mut)] mb-1">{title} ({rows.length})</div>
    {rows.length === 0 ? (
      <div className="text-[var(--mut)] italic">None</div>
    ) : (
      <table className="w-full">
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-[var(--ln)]/60">
              <td className="py-1 font-mono">{r[0]}</td>
              <td className="py-1">{r[1]}</td>
              <td className="py-1 text-right font-mono">{r[2]}</td>
              <td className="py-1 text-right font-mono">EGP {r[3]}</td>
              <td className="py-1 text-right capitalize">{r[4]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

/* ====================================================
   2. REFERENCE PROFITABILITY REPORT
==================================================== */
export const RefReportView: React.FC<RefViewProps> = ({ db, user, selectedBranch, onSaveDb, onPrintReport }) => {
  const today = new Date().toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [customerF, setCustomerF] = useState('');
  const [voyageF, setVoyageF] = useState('');
  const [branchF, setBranchF] = useState(selectedBranch);
  const [statusF, setStatusF] = useState<'all' | 'open' | 'closed'>('all');
  const [cur, setCur] = useState<'EGP' | 'USD'>('EGP');
  const [overheadPct, setOverheadPct] = useState<number>(db.rpt?.oh != null && db.rpt.oh !== '' ? Number(db.rpt.oh) : 5);
  const [taxPct, setTaxPct] = useState<number>(() => incomeTaxRateOn(db, new Date().toISOString().slice(0, 10)));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const branches = allowedBranchesOf(db, user);
  const usdRate = getRateOfForDate('USD', today, db.rates || [], db.rate_history || []) || 1;
  const fmt = (minor: number) => (cur === 'EGP' ? fromMinor(minor) : fromMinor(Math.round(minor / usdRate)));

  const branchOk = (id?: string) =>
    branchF === 'all' ? !id || branches.some((b) => b.id === id) : !id || id === branchF;

  const all = useMemo(
    () => (db.refs || []).filter((r) => branchOk(r.branch_id)).map((r) => computeRefProfit(db, r, { overheadPct, taxPct })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, branchF, overheadPct, taxPct]
  );

  const voyages = useMemo(() => {
    const s = new Set<string>();
    all.forEach((p) => p.links.voyages.forEach((v) => s.add(`${v.vessel} ${v.voyage_no}`.trim())));
    return [...s].sort();
  }, [all]);

  const rows = all.filter((p) => {
    if (statusF !== 'all' && p.ref.status !== statusF) return false;
    if (fromDate && p.date < fromDate) return false;
    if (toDate && p.date > toDate) return false;
    if (customerF.trim()) {
      const q = customerF.trim().toLowerCase();
      const names = [p.ref.customer, ...p.links.bookings.map((b) => b.customer)].join(' ').toLowerCase();
      if (!names.includes(q)) return false;
    }
    if (voyageF && !p.links.voyages.some((v) => `${v.vessel} ${v.voyage_no}`.trim() === voyageF)) return false;
    return true;
  });

  const tot = rows.reduce(
    (t, p) => ({
      revenue: t.revenue + p.revenue,
      freight: t.freight + p.rev.freight,
      cost: t.cost + p.cost,
      gross: t.gross + p.gross,
      commission: t.commission + p.commission,
      extra: t.extra + p.extra,
      overhead: t.overhead + p.overhead,
      tax: t.tax + p.tax,
      net: t.net + p.net,
    }),
    { revenue: 0, freight: 0, cost: 0, gross: 0, commission: 0, extra: 0, overhead: 0, tax: 0, net: 0 }
  );
  const totMargin = tot.revenue > 0 ? (tot.net / tot.revenue) * 100 : 0;

  const saveDefaults = () => onSaveDb({ ...db, rpt: { ...(db.rpt || {}), oh: overheadPct, tax: taxPct } });

  const filterText = [
    `Sailing/open date ${fmtDate(fromDate) || 'inception'} to ${fmtDate(toDate) || 'present'}`,
    customerF && `Customer "${customerF}"`,
    voyageF && `Voyage ${voyageF}`,
    branchF !== 'all' ? `Branch ${db.branches.find((b) => b.id === branchF)?.code || branchF}` : 'All branches',
    statusF !== 'all' && `Status ${statusF}`,
  ]
    .filter(Boolean)
    .join(' | ');

  const exportCsv = () => {
    const head = ['Level', 'Reference', 'Booking', 'Date', 'Customer', 'Vessel/Voyage', 'B/Ls', 'Containers', 'Freight', 'Total revenue', 'Direct costs', 'Gross profit', 'Commission', 'Other expenses', 'Overhead', 'Tax', 'Net profit', 'Margin %', 'Status'];
    const out: Array<Array<string | number>> = [[`Reference profitability (${cur}, net of VAT)`], [filterText], [], head];
    rows.forEach((p) => {
      out.push([
        'Reference', p.ref.no, '', fmtDate(p.date), p.ref.customer, p.links.voyages.map((v) => `${v.vessel} ${v.voyage_no}`).join('; '),
        p.links.bls.map((b) => b.no).join('; '), p.links.containers.length, fmt(p.rev.freight), fmt(p.revenue), fmt(p.cost), fmt(p.gross),
        fmt(p.commission), fmt(p.extra), fmt(p.overhead), fmt(p.tax), fmt(p.net), p.marginPct.toFixed(1), p.ref.status,
      ]);
      p.shipments.forEach((s) => {
        out.push([
          'Shipment', p.ref.no, s.booking.no, fmtDate(s.booking.etd_pol || s.booking.created_at), s.booking.customer, `${s.booking.vessel} ${s.booking.voyage_no}`,
          s.bls.map((b) => b.no).join('; '), s.containers.join(' '), fmt(s.rev.freight), fmt(s.revenue), fmt(s.cost), fmt(s.gross),
          fmt(s.commission), '', '', '', fmt(s.net), s.marginPct.toFixed(1), s.booking.status,
        ]);
      });
    });
    out.push(['Total', '', '', '', '', '', '', '', fmt(tot.freight), fmt(tot.revenue), fmt(tot.cost), fmt(tot.gross), fmt(tot.commission), fmt(tot.extra), fmt(tot.overhead), fmt(tot.tax), fmt(tot.net), totMargin.toFixed(1), '']);
    downloadCsv(`reference-profitability-${today}.csv`, out);
  };

  const printDoc = (
    <div className="bl max-w-[1100px] mx-auto bg-white text-black p-6 font-sans text-[10px]">
      <h2 className="text-base font-black uppercase m-0">{db.brand?.name || 'ShipERP'} — Reference Profitability Report</h2>
      <p className="text-gray-600 mb-3">{filterText} | Currency: {cur}{cur === 'USD' ? ` @ ${usdRate}` : ''} | Revenue net of VAT | Printed {today}</p>
      <table className="w-full border-collapse border border-black">
        <thead>
          <tr className="bg-gray-100">
            {['Ref / Booking', 'Customer', 'Vessel / Voyage', 'Revenue', 'Direct costs', 'Gross profit', 'Commission', 'Other exp.', 'Overhead', 'Tax', 'Net profit', 'Margin'].map((h) => (
              <th key={h} className="border border-black p-1 text-left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <React.Fragment key={p.ref.id}>
              <tr className="font-bold">
                <td className="border border-black p-1">{p.ref.no}</td>
                <td className="border border-black p-1">{p.ref.customer}</td>
                <td className="border border-black p-1">{p.links.voyages.map((v) => `${v.vessel} ${v.voyage_no}`).join(', ')}</td>
                {[p.revenue, p.cost, p.gross, p.commission, p.extra, p.overhead, p.tax, p.net].map((v, i) => (
                  <td key={i} className="border border-black p-1 text-right font-mono">{fmt(v)}</td>
                ))}
                <td className="border border-black p-1 text-right">{p.marginPct.toFixed(1)}%</td>
              </tr>
              {p.shipments.map((s) => (
                <tr key={s.booking.id} className="text-gray-700">
                  <td className="border border-black p-1 pl-4">{s.booking.no}</td>
                  <td className="border border-black p-1">{s.bls.map((b) => b.no).join(', ')}</td>
                  <td className="border border-black p-1">{s.booking.vessel} {s.booking.voyage_no}</td>
                  <td className="border border-black p-1 text-right font-mono">{fmt(s.revenue)}</td>
                  <td className="border border-black p-1 text-right font-mono">{fmt(s.cost)}</td>
                  <td className="border border-black p-1 text-right font-mono">{fmt(s.gross)}</td>
                  <td className="border border-black p-1 text-right font-mono">{fmt(s.commission)}</td>
                  <td className="border border-black p-1" colSpan={3} />
                  <td className="border border-black p-1 text-right font-mono">{fmt(s.net)}</td>
                  <td className="border border-black p-1 text-right">{s.marginPct.toFixed(1)}%</td>
                </tr>
              ))}
            </React.Fragment>
          ))}
          <tr className="bg-gray-100 font-black">
            <td className="border border-black p-1" colSpan={3}>TOTAL ({rows.length} references)</td>
            {[tot.revenue, tot.cost, tot.gross, tot.commission, tot.extra, tot.overhead, tot.tax, tot.net].map((v, i) => (
              <td key={i} className="border border-black p-1 text-right font-mono">{fmt(v)}</td>
            ))}
            <td className="border border-black p-1 text-right">{totMargin.toFixed(1)}%</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-gray-600">Shipment rows show invoices and direct costs tied to that booking and its own commissions; vendor bills and reference-wide commissions are counted at reference level only.</p>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-3 items-end text-xs">
        <label className="font-semibold text-[var(--mut)]">From<DateInput className={smallInput} value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></label>
        <label className="font-semibold text-[var(--mut)]">To<DateInput className={smallInput} value={toDate} onChange={(e) => setToDate(e.target.value)} /></label>
        <label className="font-semibold text-[var(--mut)]">Customer<input className={smallInput} value={customerF} onChange={(e) => setCustomerF(e.target.value)} placeholder="Any" /></label>
        <label className="font-semibold text-[var(--mut)]">Voyage
          <select className={smallInput} value={voyageF} onChange={(e) => setVoyageF(e.target.value)}>
            <option value="">All voyages</option>
            {voyages.map((v) => <option key={v}>{v}</option>)}
          </select>
        </label>
        <label className="font-semibold text-[var(--mut)]">Branch
          <select className={smallInput} value={branchF} onChange={(e) => setBranchF(e.target.value)}>
            <option value="all">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
          </select>
        </label>
        <label className="font-semibold text-[var(--mut)]">Status
          <select className={smallInput} value={statusF} onChange={(e) => setStatusF(e.target.value as any)}>
            <option value="all">All</option><option value="open">Open</option><option value="closed">Closed</option>
          </select>
        </label>
        <label className="font-semibold text-[var(--mut)]">Report currency
          <select className={smallInput} value={cur} onChange={(e) => setCur(e.target.value as any)}>
            <option value="EGP">EGP (base)</option><option value="USD">USD</option>
          </select>
        </label>
        <label className="font-semibold text-[var(--mut)]">Overhead %<input type="number" min="0" max="50" step="0.5" className={`${smallInput} font-mono`} value={overheadPct} onChange={(e) => setOverheadPct(parseFloat(e.target.value) || 0)} onBlur={saveDefaults} /></label>
        <label className="font-semibold text-[var(--mut)]">Income tax %<input type="number" min="0" max="50" step="0.5" className={`${smallInput} font-mono`} value={taxPct} onChange={(e) => setTaxPct(parseFloat(e.target.value) || 0)} onBlur={saveDefaults} /></label>
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={() => onPrintReport?.(printDoc)} disabled={!onPrintReport}><Printer className="w-3.5 h-3.5" /> Print</button>
          <button type="button" className={btn} onClick={exportCsv}><Download className="w-3.5 h-3.5" /> CSV</button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        {[
          ['Revenue', tot.revenue],
          ['Direct costs', tot.cost],
          ['Gross profit', tot.gross],
          ['Commissions', tot.commission],
          ['Net profit', tot.net],
        ].map(([l, v]) => (
          <div key={l as string} className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--sf)]">
            <div className="text-[10px] text-[var(--mut)] uppercase">{l}</div>
            <div className="font-mono font-bold text-sm text-[var(--ink)]">{cur} {fmt(v as number)}</div>
          </div>
        ))}
      </div>

      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm overflow-x-auto">
        <h3 className="text-base font-bold mb-1 text-[var(--ink)] flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[var(--ac)]" /> Reference Profitability ({cur}, net of VAT)
        </h3>
        <p className="text-[11px] text-[var(--mut)] mb-3">
          Revenue is customer invoices before VAT; costs are vendor bills and direct costs; each document is converted at its own rate, or the rate on its date. Commission is deducted before overhead and tax. Click a reference to see its shipments.
        </p>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
              <th className="py-2 px-2">Reference</th>
              <th className="py-2 px-2">Date</th>
              <th className="py-2 px-2">Customer</th>
              <th className="py-2 px-2">Shipments</th>
              <th className="py-2 px-2 text-right">Freight</th>
              <th className="py-2 px-2 text-right">Revenue</th>
              <th className="py-2 px-2 text-right">Direct costs</th>
              <th className="py-2 px-2 text-right">Gross profit</th>
              <th className="py-2 px-2 text-right">Commission</th>
              <th className="py-2 px-2 text-right">Other exp.</th>
              <th className="py-2 px-2 text-right">Overhead</th>
              <th className="py-2 px-2 text-right">Tax</th>
              <th className="py-2 px-2 text-right">Net profit</th>
              <th className="py-2 px-2 text-right">Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {rows.length === 0 && (
              <tr><td colSpan={14} className="py-6 text-center text-[var(--mut)] italic">No references match these filters.</td></tr>
            )}
            {rows.map((p: RefProfit) => (
              <React.Fragment key={p.ref.id}>
                <tr className="cursor-pointer hover:bg-[var(--bg)]/50" onClick={() => setExpanded({ ...expanded, [p.ref.id]: !expanded[p.ref.id] })}>
                  <td className="py-2 px-2 font-mono font-bold text-[var(--ac)] whitespace-nowrap">
                    {expanded[p.ref.id] ? <ChevronDown className="w-3 h-3 inline" /> : <ChevronRight className="w-3 h-3 inline" />} {p.ref.no}
                  </td>
                  <td className="py-2 px-2 font-mono">{fmtDate(p.date)}</td>
                  <td className="py-2 px-2 font-semibold">{p.ref.customer}</td>
                  <td className="py-2 px-2">{p.links.bookings.length}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmt(p.rev.freight)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmt(p.revenue)}</td>
                  <td className="py-2 px-2 text-right font-mono text-[var(--rd)]">{fmt(p.cost)}</td>
                  <td className="py-2 px-2 text-right font-mono font-semibold">{fmt(p.gross)}</td>
                  <td className="py-2 px-2 text-right font-mono">{fmt(p.commission)}</td>
                  <td className="py-2 px-2 text-right font-mono text-[var(--mut)]">{fmt(p.extra)}</td>
                  <td className="py-2 px-2 text-right font-mono text-[var(--mut)]">{fmt(p.overhead)}</td>
                  <td className="py-2 px-2 text-right font-mono text-[var(--mut)]">{fmt(p.tax)}</td>
                  <td className={`py-2 px-2 text-right font-mono font-bold ${p.net >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>{fmt(p.net)}</td>
                  <td className="py-2 px-2 text-right"><span className={marginPill(p.marginPct)}>{p.marginPct.toFixed(1)}%</span></td>
                </tr>
                {expanded[p.ref.id] && (
                  <>
                    {p.shipments.map((s) => (
                      <tr key={s.booking.id} className="bg-[var(--bg)]/40 text-[11px]">
                        <td className="py-1.5 px-2 pl-7 font-mono">{s.booking.no}</td>
                        <td className="py-1.5 px-2 font-mono">{fmtDate(s.booking.etd_pol)}</td>
                        <td className="py-1.5 px-2">{s.booking.vessel} {s.booking.voyage_no}</td>
                        <td className="py-1.5 px-2 font-mono">{s.bls.map((b) => b.no).join(', ') || '—'} · {s.containers.length} ctr</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(s.rev.freight)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(s.revenue)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(s.cost)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(s.gross)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(s.commission)}</td>
                        <td colSpan={3} />
                        <td className="py-1.5 px-2 text-right font-mono font-semibold">{fmt(s.net)}</td>
                        <td className="py-1.5 px-2 text-right">{s.marginPct.toFixed(1)}%</td>
                      </tr>
                    ))}
                    {(p.unallocated.revenue !== 0 || p.unallocated.cost !== 0) && (
                      <tr className="bg-[var(--bg)]/40 text-[11px] italic text-[var(--mut)]">
                        <td className="py-1.5 px-2 pl-7" colSpan={5}>Reference-level documents</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(p.unallocated.revenue)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(p.unallocated.cost)}</td>
                        <td colSpan={7} />
                      </tr>
                    )}
                    {p.commissions.filter((c) => !c.c.booking_id).map((c) => (
                      <tr key={c.c.id} className="bg-[var(--bg)]/40 text-[11px] italic text-[var(--mut)]">
                        <td className="py-1.5 px-2 pl-7" colSpan={8}>Commission (whole reference): {c.c.payee} · {COMMISSION_BASIS_LABELS[c.c.basis]} {c.c.basis === 'fixed' ? `${c.c.currency} ${c.c.value}` : `${c.c.value}%`}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{fmt(c.amount)}</td>
                        <td colSpan={5} />
                      </tr>
                    ))}
                  </>
                )}
              </React.Fragment>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-[var(--ln)] font-black">
                <td className="py-2 px-2" colSpan={4}>Total ({rows.length})</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.freight)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.revenue)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.cost)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.gross)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.commission)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.extra)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.overhead)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.tax)}</td>
                <td className="py-2 px-2 text-right font-mono">{fmt(tot.net)}</td>
                <td className="py-2 px-2 text-right">{totMargin.toFixed(1)}%</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
