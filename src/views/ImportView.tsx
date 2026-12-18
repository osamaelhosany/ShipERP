import React, { useMemo, useState } from 'react';
import { ShipERPDatabase, User, Invoice } from '../types/erp';
import { ViewKey } from '../components/Sidebar';
import { seq, uid, nowIso, logAudit, getBranchCode } from '../services/db';
import { invoiceOpen } from '../utils/receivables';
import { vatRateOn } from '../utils/taxRates';
import { getRateOfForDate } from '../utils/calculations';
import { checkContainerNo } from '../utils/iso6346';
import { fmtDate, fmtDateOr, isoDay } from '../utils/dates';
import { DateInput } from '../components/DateInput';
import { ReceiptForm } from './ReceivablesView';
import { moneyAccounts, postDepositReceived, postDepositRefund } from '../utils/importLedger';
import { invoiceParty } from '../utils/receivables';
import { docBrand } from '../components/documents/docHeaders';
import {
  IMPORT_DOCS, IMPORT_DESIGNS, DesignCtx, ImportDesign, ImportDocKey, ArrivalNoticeDoc, DeliveryOrderDoc, GatePassDoc, EirDoc, DndStatementDoc, DepositReceiptDoc, DepositRefundDoc, JobSheetDoc,
} from '../components/documents/ImportDocs';
import {
  ImportFile, ImportContainer, ImportStage, IMPORT_STAGES, RELEASE_TYPES, IMPORT_TARIFF, DND_TARIFF, DEPOSIT_PER_CONTAINER,
  stageIndex, stageLabel, nextStage, stageBlockers, doChecks, dndFor, lastFreeDay, importChargeLines, requiredDeposit,
  importAlerts, sizeKey,
} from '../utils/imports';
import {
  Ship, Plus, Search, ArrowRight, CheckCircle2, AlertTriangle, Printer, FileText, X, Trash2, Lock, Unlock, Receipt, Boxes, Clock,
} from 'lucide-react';

type Tab = 'imp_files' | 'imp_do' | 'imp_dnd' | 'imp_reports';

interface Props {
  tab: Tab;
  db: ShipERPDatabase;
  user: User;
  onSaveDb: (db: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onNavigate?: (v: ViewKey) => void;
  onPrint?: (title: string, content: React.ReactNode) => void;
  onPrintInvoice?: (inv: Invoice) => void;
}

const card = 'p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm';
const inp = 'w-full mt-1 p-2 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)] text-xs';
const btn = 'inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-bold border border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30 disabled:opacity-40';
const btnP = 'inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--ac)] text-white hover:opacity-90 disabled:opacity-40';
const th = 'py-2 px-3 text-start text-[10px] font-bold uppercase tracking-wide text-[var(--mut)]';
const td = 'py-2 px-3 text-xs text-[var(--ink)]';
const usd = (cents: number) => `USD ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const stageTone = (s: ImportStage) => {
  const i = stageIndex(s);
  if (s === 'closed') return 'border-[var(--ln)] text-[var(--mut)]';
  if (i <= 2) return 'border-[var(--ac2)] text-[var(--ac2)] bg-[var(--ac2)]/10';
  if (i <= 5) return 'border-amber-500 text-amber-600 bg-amber-500/10';
  return 'border-[var(--ok)] text-[var(--ok)] bg-[var(--ok)]/10';
};
const Badge: React.FC<{ s: ImportStage }> = ({ s }) => (
  <span className={`inline-block whitespace-nowrap px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${stageTone(s)}`}>{stageLabel(s).toUpperCase()}</span>
);

const blank = (db: ShipERPDatabase): ImportFile => ({
  id: uid(),
  no: '',
  branch_id: db.branches?.[0]?.id,
  created_at: nowIso(),
  stage: 'pre_alert',
  bl_no: '',
  release_type: 'original',
  freight_term: 'prepaid',
  shipper: '',
  consignee: '',
  vessel: '',
  voyage: '',
  pol: '',
  pod: 'EGALY',
  eta: isoDay(),
  commodity: '',
  containers: [{ cno: '', type: '40HC' }],
  dem_free: DND_TARIFF.demFree,
  det_free: DND_TARIFF.detFree,
  hist: [],
});

export const ImportView: React.FC<Props> = ({ tab, db, user, onSaveDb, onNotify, onNavigate, onPrint, onPrintInvoice }) => {
  const today = isoDay();
  const readOnly = user.role === 'viewer';
  const files = db.imports || [];
  const open = (inv: Invoice) => invoiceOpen(db, inv);
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ImportFile | null>(null);
  const [q, setQ] = useState('');
  const [stageF, setStageF] = useState<ImportStage | 'all' | 'active'>('active');
  const sel = files.find((f) => f.id === selId) || null;
  const [msg, setMsg] = useState<{ tone: 'bad' | 'ok'; text: string } | null>(null);
  const [payInvId, setPayInvId] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const cashAccts = useMemo(() => moneyAccounts(db), [db]);
  const [depAcct, setDepAcct] = useState('');
  const [depDate, setDepDate] = useState(isoDay(new Date()));
  const acctSel = cashAccts.find((a) => a.id === depAcct) ? depAcct : (cashAccts.find((a) => a.currency === 'USD') || cashAccts[0])?.id || '';
  const jno = (id?: string) => (db.journals || []).find((j: any) => j.id === id)?.no || '';
  const postDeposit = (f: ImportFile) => {
    try {
      const r = postDepositReceived(db, { ...f, deposit_amount: String(requiredDeposit(f)), deposit_currency: 'USD' }, acctSel, depDate, user.email);
      logAudit(r.db, 'import.deposit', `${f.no} deposit USD ${r.file.deposit_amount} received, posted to 2410`, user.email);
      onSaveDb(r.db); setMsg({ tone: 'ok', text: `Deposit posted to accounting (Dr bank / Cr 2410 Container deposits held).` });
    } catch (e: any) { say(e?.message || 'Could not post the deposit.'); }
  };
  const refundDeposit = (f: ImportFile) => {
    try {
      const r = postDepositRefund(db, f, acctSel, depDate, user.email);
      logAudit(r.db, 'import.deposit_refund', `${f.no} deposit refunded: set off USD ${(r.setoff / 100).toFixed(2)}, paid USD ${(r.paid / 100).toFixed(2)}`, user.email);
      onSaveDb(r.db); setArmed(null);
      setMsg({ tone: 'ok', text: `Deposit refund posted: USD ${(r.setoff / 100).toFixed(2)} set off against open invoices, USD ${(r.paid / 100).toFixed(2)} paid back.` });
    } catch (e: any) { say(e?.message || 'Could not post the refund.'); }
  };
  const say = (text: string, tone: 'bad' | 'ok' = 'bad') => setMsg({ tone, text });
  const [sorts, setSorts] = useState<Record<string, { k: string; d: 1 | -1 }>>({});
  const Sth = (t: string, k: string, label: React.ReactNode) => {
    const cur = sorts[t];
    return (
      <th key={k} className={`${th} cursor-pointer select-none hover:text-[var(--ink)] whitespace-nowrap`} title="Sort"
        onClick={() => setSorts((x) => ({ ...x, [t]: { k, d: x[t]?.k === k ? (-x[t].d as 1 | -1) : 1 } }))}>
        {label} {cur?.k === k ? (cur.d === 1 ? '▲' : '▼') : ''}
      </th>
    );
  };
  const sortRows = <T,>(t: string, rows: T[], get: Record<string, (r: T) => any>): T[] => {
    const cur = sorts[t];
    if (!cur || !get[cur.k]) return rows;
    return [...rows].sort((x, y) => {
      const a = get[cur.k](x) ?? '';
      const b = get[cur.k](y) ?? '';
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true })) * cur.d;
    });
  };
  const deleteFile = (f: ImportFile) => {
    if (readOnly) return;
    const linked = [invOf(f.invoice_id), invOf(f.dnd_invoice_id)].filter(Boolean) as Invoice[];
    if (f.deposit_journal_id || f.refund_journal_id) {
      say(`${f.no} cannot be deleted: its container deposit is posted to the ledger (journal ${jno(f.deposit_journal_id)}). Reverse the journal in Chart of accounts › Journal entries first.`);
      return;
    }
    if (linked.length) {
      say(`${f.no} cannot be deleted: invoice ${linked.map((i) => i.no).join(', ')} is posted to the ledger. Delete or credit the invoice in Customers & agents › Invoices first.`);
      return;
    }
    if (f.do_no && armed !== 'del' + f.id) {
      setArmed('del' + f.id);
      say(`${f.no} already has delivery order ${f.do_no}. Click Delete again to delete the file and void the D/O.`);
      return;
    }
    if (!f.do_no && armed !== 'del' + f.id) {
      setArmed('del' + f.id);
      say(`Click Delete again to delete ${f.no} (B/L ${f.bl_no}). This cannot be undone.`);
      return;
    }
    setArmed(null);
    const d: ShipERPDatabase = { ...db, imports: files.filter((x) => x.id !== f.id) };
    logAudit(d, 'import.deleted', `${f.no} (B/L ${f.bl_no}) deleted`, user.email);
    onSaveDb(d);
    if (selId === f.id) setSelId(null);
    setMsg(null);
    onNotify?.(`${f.no} deleted`);
  };
  const alerts = useMemo(() => importAlerts(files, today), [files, today]);

  const commit = (f: ImportFile, what: string, extra?: (d: ShipERPDatabase) => void) => {
    const d: ShipERPDatabase = { ...db, imports: [...files], invoices: [...(db.invoices || [])] };
    const rec = { ...f, hist: [{ at: nowIso(), by: user.email, what }, ...(f.hist || [])] };
    const i = d.imports!.findIndex((x) => x.id === f.id);
    if (i >= 0) d.imports![i] = rec;
    else d.imports!.unshift(rec);
    extra?.(d);
    // the extra step may have changed the record (invoice ids)
    logAudit(d, 'import.' + what.split(' ')[0].toLowerCase(), `${rec.no}: ${what}`, user.email);
    onSaveDb(d);
    setMsg(null);
    onNotify?.(`${rec.no}: ${what}`);
  };

  /* ---------------- actions ---------------- */
  const saveDraft = () => {
    if (!draft) return;
    const errs: string[] = [];
    if (!draft.bl_no.trim()) errs.push('B/L number');
    if (!draft.consignee.trim()) errs.push('consignee');
    if (!draft.vessel.trim() || !draft.voyage.trim()) errs.push('vessel / voyage');
    if (!draft.pol.trim()) errs.push('port of loading');
    if (!/^EG/i.test(draft.pod)) errs.push('Egyptian port of discharge (EG…)');
    const badC = draft.containers.filter((c) => checkContainerNo(c.cno) !== 'ok').map((c) => c.cno || '(blank)');
    if (badC.length) errs.push(`valid ISO 6346 container numbers (${badC.join(', ')})`);
    if (draft.acid && !/^\d{19}$/.test(draft.acid)) errs.push('ACID of 19 digits');
    const dup = files.find((f) => f.id !== draft.id && f.bl_no.trim().toUpperCase() === draft.bl_no.trim().toUpperCase());
    if (dup) errs.push(`a unique B/L (already on ${dup.no})`);
    if (errs.length) {
      say('Please enter: ' + errs.join('; '));
      return;
    }
    const isNew = !files.some((f) => f.id === draft.id);
    const f = { ...draft, containers: draft.containers.map((c) => ({ ...c, cno: c.cno.toUpperCase().replace(/\s/g, '') })) };
    if (isNew) {
      const d0 = { ...db };
      f.no = seq(d0, 'IMP', getBranchCode(d0, f.branch_id));
      db.seq = d0.seq;
    }
    commit(f, isNew ? 'Created from pre-alert' : 'File details updated');
    setSelId(f.id);
    setDraft(null);
  };

  const advance = (f: ImportFile) => {
    const n = nextStage(f);
    if (!n) return;
    const b = stageBlockers(f, db, open, today);
    if (b.length) {
      say('Cannot move on yet: ' + b.join('; '));
      return;
    }
    const upd: ImportFile = { ...f, stage: n };
    if (n === 'arrival_notice' && !f.arrival_notice_on) upd.arrival_notice_on = today;
    if (n === 'cleared' && !f.cleared_on) upd.cleared_on = today;
    if (n === 'closed') upd.closed_on = today;
    commit(upd, `Moved to ${stageLabel(n)}`);
  };

  const issueInvoice = (f: ImportFile) => {
    if (f.invoice_id) return;
    const lines = importChargeLines(f);
    const vat = Number(vatRateOn(db, today)) || 14;
    const sub = lines.reduce((s, l) => s + Math.round(Number(l.unit) * 100) * l.qty, 0);
    const tax = lines.filter((l) => l.tx).reduce((s, l) => s + Math.round((Number(l.unit) * 100 * l.qty * vat) / 100), 0);
    const rate = getRateOfForDate('USD', today, db.rates || [], db.rate_history || []);
    commit({ ...f }, 'Import charges invoiced', (d) => {
      const inv: Invoice = {
        id: uid(),
        no: seq(d, 'INV', getBranchCode(d, f.branch_id)),
        booking_id: null,
        branch_id: f.branch_id,
        customer: f.consignee,
        currency: 'USD',
        rate: rate > 0 ? String(rate) : '48.50',
        taxable: true,
        tax_rate: vat,
        lines,
        subtotal: (sub / 100).toFixed(2),
        tax: (tax / 100).toFixed(2),
        amount: ((sub + tax) / 100).toFixed(2),
        status: 'unpaid',
        created_at: nowIso(),
        created_by: user.email,
      };
      d.invoices.push(inv);
      const r = d.imports!.find((x) => x.id === f.id)!;
      r.invoice_id = inv.id;
      if (r.stage === 'discharged') r.stage = 'invoiced';
    });
  };

  const markPaid = (invId?: string) => {
    if (!invId) return;
    const inv = invOf(invId);
    if (inv?.legacy_gl) {
      const f = files.find((x) => x.invoice_id === invId || x.dnd_invoice_id === invId)!;
      commit({ ...f }, `Invoice ${inv.no} marked paid`, (d) => {
        d.invoices = d.invoices.map((i) => (i.id === invId ? { ...i, status: 'paid', paid_on: today } : i));
      });
      return;
    }
    setPayInvId(invId);
  };

  const issueDo = (f: ImportFile) => {
    const fails = doChecks(f, db, open).filter((c) => !c.ok);
    if (fails.length) {
      say('Delivery order blocked: ' + fails.map((c) => c.label).join('; '));
      return;
    }
    const d0 = { ...db };
    const no = seq(d0, 'DO', getBranchCode(d0, f.branch_id));
    db.seq = d0.seq;
    const valid = new Date(today + 'T00:00:00Z');
    valid.setUTCDate(valid.getUTCDate() + 14);
    commit({ ...f, do_no: no, do_on: today, do_valid_until: valid.toISOString().slice(0, 10), stage: 'do_released' }, `Delivery order ${no} issued`);
  };

  const invoiceDnd = (f: ImportFile) => {
    const lines = dndFor(f, today).filter((l) => l.amount > 0);
    const dmg = f.containers.filter((c) => Number(c.damage_amount) > 0);
    if (!lines.length && !dmg.length) {
      say('No demurrage, detention or damage to invoice.');
      return;
    }
    if (lines.some((l) => l.running) && armed !== 'dnd' + f.id) {
      setArmed('dnd' + f.id);
      say('Some clocks are still running. Click Invoice D&D again to invoice up to today.');
      return;
    }
    setArmed(null);
    const rate = getRateOfForDate('USD', today, db.rates || [], db.rate_history || []);
    const invLines = [
      ...lines.map((l) => ({ item: l.kind === 'demurrage' ? 'DEM' : 'DET', desc: `${l.kind === 'demurrage' ? 'Demurrage' : 'Detention'} ${l.cno} ${fmtDate(l.from)}-${fmtDate(l.to)}: ${l.days} d, ${l.free} free, ${l.chargeable} chargeable`, qty: 1, unit: (l.amount / 100).toFixed(2), tx: false })),
      ...dmg.map((c) => ({ item: 'DMG', desc: `Container repair ${c.cno}: ${c.damage}`, qty: 1, unit: Number(c.damage_amount).toFixed(2), tx: true })),
    ];
    const vat = Number(vatRateOn(db, today)) || 14;
    const sub = invLines.reduce((s, l) => s + Math.round(Number(l.unit) * 100), 0);
    const tax = invLines.filter((l) => l.tx).reduce((s, l) => s + Math.round((Number(l.unit) * 100 * vat) / 100), 0);
    commit({ ...f }, 'Demurrage & detention invoiced', (d) => {
      const inv: Invoice = {
        id: uid(), no: seq(d, 'INV', getBranchCode(d, f.branch_id)), booking_id: null, branch_id: f.branch_id, customer: f.consignee, currency: 'USD',
        rate: rate > 0 ? String(rate) : '48.50', taxable: tax > 0, tax_rate: vat, lines: invLines, subtotal: (sub / 100).toFixed(2), tax: (tax / 100).toFixed(2),
        amount: ((sub + tax) / 100).toFixed(2), status: 'unpaid', created_at: nowIso(), created_by: user.email,
      };
      d.invoices.push(inv);
      d.imports!.find((x) => x.id === f.id)!.dnd_invoice_id = inv.id;
    });
  };

  const toggleHold = (f: ImportFile, h: string) => {
    const holds = f.holds || [];
    const on = holds.includes(h);
    commit({ ...f, holds: on ? holds.filter((x) => x !== h) : [...holds, h] }, `${on ? 'Released' : 'Placed'} ${h} hold`);
  };

  const setField = (f: ImportFile, patch: Partial<ImportFile>, what: string) => commit({ ...f, ...patch }, what);
  const setCont = (f: ImportFile, i: number, patch: Partial<ImportContainer>, what: string) => {
    const cs = f.containers.map((c, k) => (k === i ? { ...c, ...patch } : c));
    commit({ ...f, containers: cs }, what);
  };

  /* ---------------- prints ---------------- */
  const brand = docBrand(db, 'import');
  const design: ImportDesign = db.print_layouts?.import || 'classic';
  const setDesign = (k: ImportDesign) => {
    if (readOnly) return;
    onSaveDb({ ...db, print_layouts: { ...(db.print_layouts || {}), import: k } });
    onNotify?.(`Import documents now print in the ${IMPORT_DESIGNS.find((x) => x.key === k)?.label} design`);
  };
  const printDoc = (f: ImportFile, key: ImportDocKey) => {
    const meta = IMPORT_DOCS.find((d) => d.key === key)!;
    const vat = Number(vatRateOn(db, today)) || 14;
    const invs = [
      [f.invoice_id, 'Import local charges'],
      [f.dnd_invoice_id, 'Demurrage & detention'],
    ]
      .map(([id, label]) => ({ inv: invOf(id), label: label as string }))
      .filter((x) => x.inv)
      .map(({ inv, label }) => ({ no: inv!.no, amount: inv!.amount, status: open(inv!) <= 0 ? 'Paid' : 'Open', label }));
    const dinv = invOf(f.dnd_invoice_id);
    const content =
      key === 'arrival' ? <ArrivalNoticeDoc f={f} brand={brand} vat={vat} />
      : key === 'do' ? <DeliveryOrderDoc f={f} brand={brand} />
      : key === 'gatepass' ? <GatePassDoc f={f} brand={brand} />
      : key === 'eir' ? <EirDoc f={f} brand={brand} />
      : key === 'dnd' ? <DndStatementDoc f={f} brand={brand} today={today} />
      : key === 'deposit' ? <DepositReceiptDoc f={f} brand={brand} />
      : key === 'refund' ? <DepositRefundDoc f={f} brand={brand} today={today} dndOpen={dinv ? open(dinv) : 0} />
      : <JobSheetDoc f={f} brand={brand} invoices={invs} />;
    onPrint?.(`${meta.label} — ${f.no} (${IMPORT_DESIGNS.find((x) => x.key === design)?.label} design, A4)`, <DesignCtx.Provider value={design}>{content}</DesignCtx.Provider>);
  };
  const printArrival = (f: ImportFile) => printDoc(f, 'arrival');
  const printDo = (f: ImportFile) => printDoc(f, 'do');

  /* ---------------- shared pieces ---------------- */
  const Stepper = ({ f }: { f: ImportFile }): React.ReactElement => (
    <div className="flex flex-wrap gap-1">
      {IMPORT_STAGES.map((s, i) => {
        const done = i < stageIndex(f.stage);
        const cur = s.key === f.stage;
        return (
          <div key={s.key} title={s.hint} className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold border ${cur ? 'border-[var(--ac)] bg-[var(--ac)] text-white' : done ? 'border-[var(--ok)] text-[var(--ok)]' : 'border-[var(--ln)] text-[var(--mut)]'}`}>
            {done ? <CheckCircle2 className="w-3 h-3" /> : <span>{i + 1}</span>} {s.label}
          </div>
        );
      })}
    </div>
  );

  const Checks = ({ f }: { f: ImportFile }): React.ReactElement => (
    <ul className="space-y-1">
      {doChecks(f, db, open).map((c, i) => (
        <li key={i} className={`flex items-center gap-2 text-xs ${c.ok ? 'text-[var(--ok)]' : 'text-[var(--ink)]'}`}>
          {c.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />} {c.label}
        </li>
      ))}
    </ul>
  );

  const invOf = (id?: string) => (id ? (db.invoices || []).find((i) => i.id === id) : undefined);

  /* ---------------- form ---------------- */
  const Form = () => {
    if (!draft) return null;
    const set = (p: Partial<ImportFile>) => setDraft({ ...draft, ...p });
    const F = (label: string, k: keyof ImportFile, ph = '', type = 'text') => (
      <label className="block text-xs font-semibold text-[var(--mut)]">{label}
        {type === 'date' ? <DateInput className={inp} value={(draft[k] as any) ?? ''} onChange={(e) => set({ [k]: e.target.value } as any)} /> : <input type={type} className={inp} placeholder={ph} value={(draft[k] as any) ?? ''} onChange={(e) => set({ [k]: e.target.value } as any)} />}
      </label>
    );
    return (
      <div className={`${card} space-y-4`}>
        {msg && (
          <div className={`flex items-start gap-2 p-3 rounded-xl border text-xs text-[var(--ink)] ${msg.tone === 'bad' ? 'border-red-500/50 bg-red-500/10' : 'border-[var(--ok)]/50 bg-[var(--ok)]/10'}`}>
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" /><span className="flex-1">{msg.text}</span>
            <button className={btn} onClick={() => setMsg(null)}><X className="w-3 h-3" /></button>
          </div>
        )}
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-base font-bold text-[var(--ink)] flex items-center gap-2"><Ship className="w-5 h-5 text-[var(--ac)]" /> {draft.no ? `Edit ${draft.no}` : 'New import file (pre-alert)'}</h3>
          <button className={btn} onClick={() => setDraft(null)}><X className="w-3.5 h-3.5" /> Cancel</button>
        </div>
        <div className="text-[11px] font-bold uppercase text-[var(--mut)]">B/L & parties</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {F('Carrier B/L no.', 'bl_no', 'e.g. SHA2412877301')}
          <label className="block text-xs font-semibold text-[var(--mut)]">Release type
            <select className={inp} value={draft.release_type} onChange={(e) => set({ release_type: e.target.value as any })}>{RELEASE_TYPES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
          </label>
          <label className="block text-xs font-semibold text-[var(--mut)]">Freight
            <select className={inp} value={draft.freight_term} onChange={(e) => set({ freight_term: e.target.value as any })}><option value="prepaid">Prepaid at origin</option><option value="collect">Collect at destination</option></select>
          </label>
          {draft.freight_term === 'collect' ? F('Collect freight (USD)', 'collect_freight', '0.00', 'number') : <div />}
          {F('Shipper', 'shipper')}
          {F('Consignee', 'consignee')}
          {F('Consignee tax ID (9 digits)', 'consignee_tax', '204118733')}
          {F('Notify party', 'notify')}
          {F('Customs broker', 'broker')}
          {F('Load-port agent', 'load_agent')}
          {F('ACID (19 digits)', 'acid', '0000000000000000000')}
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--mut)] mt-5"><input type="checkbox" checked={!!draft.acid_exempt} onChange={(e) => set({ acid_exempt: e.target.checked })} /> ACID exempt (diplomatic, samples…)</label>
        </div>
        <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Voyage & cargo</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {F('Vessel', 'vessel', 'MV Nile Star')}
          {F('Voyage', 'voyage', '2451E')}
          {F('Port of loading (UN/LOCODE)', 'pol', 'CNSHA')}
          {F('Port of discharge (EG…)', 'pod', 'EGALY')}
          {F('Terminal', 'terminal', 'Alexandria Container Terminal')}
          {F('Final destination', 'final_dest')}
          {F('ETA', 'eta', '', 'date')}
          {F('Commodity', 'commodity')}
          {F('HS code', 'hs_code', '8418.10')}
          {F('IMDG class (if DG)', 'imdg')}
          {F('Demurrage free days', 'dem_free', '7', 'number')}
          {F('Detention free days', 'det_free', '10', 'number')}
        </div>
        <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Containers</div>
        <table className="w-full"><thead><tr><th className={th}>Container (ISO 6346)</th><th className={th}>Type</th><th className={th}>Seal</th><th className={th}>Packages</th><th className={th}>Gross kg</th><th /></tr></thead>
          <tbody>{draft.containers.map((c, i) => {
            const setC = (p: Partial<ImportContainer>) => set({ containers: draft.containers.map((x, k) => (k === i ? { ...x, ...p } : x)) });
            const chk = c.cno ? checkContainerNo(c.cno.toUpperCase()) : 'ok';
            return (
              <tr key={i}>
                <td className="p-1"><input className={`${inp} font-mono uppercase ${chk !== 'ok' ? 'border-red-500' : ''}`} value={c.cno} onChange={(e) => setC({ cno: e.target.value })} title={chk === 'check_digit' ? 'Check digit is wrong' : chk === 'format' ? 'Format AAAU1234567' : ''} /></td>
                <td className="p-1"><select className={inp} value={c.type} onChange={(e) => setC({ type: e.target.value })}>{['20GP', '40GP', '40HC', '20RF', '40RF'].map((t) => <option key={t}>{t}</option>)}</select></td>
                <td className="p-1"><input className={inp} value={c.seal || ''} onChange={(e) => setC({ seal: e.target.value })} /></td>
                <td className="p-1"><input type="number" className={inp} value={c.pkgs ?? ''} onChange={(e) => setC({ pkgs: Number(e.target.value) })} /></td>
                <td className="p-1"><input type="number" className={inp} value={c.weight ?? ''} onChange={(e) => setC({ weight: Number(e.target.value) })} /></td>
                <td className="p-1"><button className={btn} onClick={() => set({ containers: draft.containers.filter((_, k) => k !== i) })} disabled={draft.containers.length <= 1}><Trash2 className="w-3.5 h-3.5" /></button></td>
              </tr>
            );
          })}</tbody>
        </table>
        <div className="flex justify-between">
          <button className={btn} onClick={() => set({ containers: [...draft.containers, { cno: '', type: draft.containers[0]?.type || '40HC' }] })}><Plus className="w-3.5 h-3.5" /> Add container</button>
          <button className={btnP} onClick={saveDraft}><CheckCircle2 className="w-3.5 h-3.5" /> Save file</button>
        </div>
      </div>
    );
  };

  /* ---------------- file detail ---------------- */
  const Detail = ({ f }: { f: ImportFile }): React.ReactElement => {
    const n = nextStage(f);
    const blockers = stageBlockers(f, db, open, today);
    const inv = invOf(f.invoice_id);
    const dinv = invOf(f.dnd_invoice_id);
    const dnd = dndFor(f, today);
    const dndTotal = dnd.reduce((s, l) => s + l.amount, 0);
    const locked = f.stage === 'closed' || readOnly;
    const dateIn = (v: string | undefined, onSet: (v: string) => void, dis = false) => (
      <DateInput disabled={dis || locked} className={`${inp} !mt-0 !p-1`} value={v || ''} onChange={(e) => e.target.value !== (v || '') && onSet(e.target.value)} />
    );
    return (
      <div key={f.id} className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-lg font-bold text-[var(--ink)] font-mono">{f.no} <Badge s={f.stage} /></div>
            <div className="text-xs text-[var(--mut)]">B/L {f.bl_no} · {f.vessel} / {f.voyage} · {f.pol} → {f.pod} · {f.consignee}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!locked && <button className={btn} onClick={() => setDraft({ ...f, containers: f.containers.map((c) => ({ ...c })) })}><FileText className="w-3.5 h-3.5" /> Edit</button>}
            <button className={btn} onClick={() => printArrival(f)}><Printer className="w-3.5 h-3.5" /> Arrival notice</button>
            {f.do_no && <button className={btn} onClick={() => printDo(f)}><Printer className="w-3.5 h-3.5" /> Delivery order</button>}
            {!readOnly && <button className={`${btn} ${armed === 'del' + f.id ? '!border-red-500 !text-red-500' : ''}`} onClick={() => deleteFile(f)}><Trash2 className="w-3.5 h-3.5" /> {armed === 'del' + f.id ? 'Confirm delete' : 'Delete'}</button>}
            <button className={btn} onClick={() => setSelId(null)}><X className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        {msg && (
          <div className={`flex items-start gap-2 p-3 rounded-xl border text-xs text-[var(--ink)] ${msg.tone === 'bad' ? 'border-red-500/50 bg-red-500/10' : 'border-[var(--ok)]/50 bg-[var(--ok)]/10'}`}>
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" /><span className="flex-1">{msg.text}</span>
            <button className={btn} onClick={() => setMsg(null)}><X className="w-3 h-3" /></button>
          </div>
        )}
        {Stepper({ f })}
        {payInvId && invOf(payInvId) && (
          <div className="p-3 rounded-xl border border-[var(--ac)]/50">
            <ReceiptForm db={db} user={user} selectedBranch="all" onSaveDb={onSaveDb} onNotify={onNotify} initialParty={`${invoiceParty(db, invOf(payInvId)!).kind}|${invoiceParty(db, invOf(payInvId)!).id}`} initialDocId={payInvId} onDone={() => setPayInvId(null)} />
          </div>
        )}
        {n && !readOnly && (
          <div className={`flex flex-wrap items-center gap-3 p-3 rounded-xl border ${blockers.length ? 'border-amber-500/50 bg-amber-500/10' : 'border-[var(--ok)]/50 bg-[var(--ok)]/10'}`}>
            <div className="flex-1 text-xs text-[var(--ink)]">
              <b>Next: {stageLabel(n)}.</b> {IMPORT_STAGES.find((s) => s.key === n)?.hint}
              {blockers.length > 0 && <ul className="mt-1 list-disc ps-5">{blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>}
            </div>
            {n === 'invoiced' && !f.invoice_id ? (
              <button className={btnP} onClick={() => issueInvoice(f)}><Receipt className="w-3.5 h-3.5" /> Issue import charges invoice</button>
            ) : n === 'do_released' ? (
              <button className={btnP} onClick={() => issueDo(f)}><ShieldCheckIcon /> Issue delivery order</button>
            ) : (
              <button className={btnP} onClick={() => advance(f)}>Move to {stageLabel(n)} <ArrowRight className="w-3.5 h-3.5" /></button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-2 text-xs">
            <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Customs (Nafeza)</div>
            <div>ACID: <span className={`font-mono ${f.acid_exempt || /^\d{19}$/.test(f.acid || '') ? 'text-[var(--ok)]' : 'text-red-500'}`}>{f.acid_exempt ? 'Exempt' : f.acid || 'missing'}</span></div>
            <div>Consignee tax ID: <span className="font-mono">{f.consignee_tax || '—'}</span></div>
            <label className="block">Manifest ref.<input disabled={locked} className={inp} defaultValue={f.manifest_ref || ''} onBlur={(e) => e.target.value !== (f.manifest_ref || '') && setField(f, { manifest_ref: e.target.value, manifest_on: f.manifest_on || today }, 'Manifest reference recorded')} /></label>
            <label className="block">Customs declaration no.<input disabled={locked} className={inp} defaultValue={f.customs_decl || ''} onBlur={(e) => e.target.value !== (f.customs_decl || '') && setField(f, { customs_decl: e.target.value }, 'Customs declaration recorded')} /></label>
            <label className="block">Actual arrival (ATA){dateIn(f.ata, (v) => setField(f, { ata: v }, `ATA set to ${fmtDate(v)}`))}</label>
            <div className="text-[11px] font-bold uppercase text-[var(--mut)] pt-2">Holds</div>
            <div className="flex flex-wrap gap-1">{['customs', 'line', 'port', 'quarantine'].map((h) => {
              const on = (f.holds || []).includes(h);
              return <button key={h} disabled={locked} className={`${btn} ${on ? '!border-red-500 !text-red-500' : ''}`} onClick={() => toggleHold(f, h)}>{on ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />} {h}</button>;
            })}</div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Release (D/O)</div>
            {Checks({ f })}
            {f.release_type === 'original' && (
              <label className="block">Originals surrendered
                <select disabled={locked} className={inp} value={f.obl_received || 0} onChange={(e) => setField(f, { obl_received: Number(e.target.value) }, `${e.target.value}/3 original B/L surrendered`)}>{[0, 1, 2, 3].map((x) => <option key={x} value={x}>{x}/3</option>)}</select>
              </label>
            )}
            {f.release_type === 'telex' && <label className="block">Telex release received{dateIn(f.telex_on, (v) => setField(f, { telex_on: v }, 'Telex release received'))}</label>}
            {f.deposit_received_on ? (
              <div className="p-2 rounded-lg border border-[var(--ln)]">Deposit USD {Number(f.deposit_amount || 0).toLocaleString()} received {fmtDate(f.deposit_received_on)}{f.deposit_journal_id && <> · journal <b className="font-mono">{jno(f.deposit_journal_id)}</b></>}</div>
            ) : !locked && (
              <div className="p-2 rounded-lg border border-[var(--ln)] space-y-1">
                <div>Deposit required: <b>USD {requiredDeposit(f).toLocaleString()}</b></div>
                <select className={inp} value={acctSel} onChange={(e) => setDepAcct(e.target.value)}>{cashAccts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name} ({a.currency || 'EGP'})</option>)}</select>
                {dateIn(depDate, (v) => setDepDate(v))}
                <button className={btn} onClick={() => postDeposit(f)}>Post deposit received</button>
              </div>
            )}
            {f.do_no && <div className="p-2 rounded-lg border border-[var(--ln)]">D/O <b className="font-mono">{f.do_no}</b> issued {fmtDate(f.do_on)}, valid until <span className="inline-block mt-1">{dateIn(f.do_valid_until, (v) => setField(f, { do_valid_until: v }, `D/O extended to ${fmtDate(v)}`))}</span></div>}
          </div>
          <div className="space-y-2 text-xs">
            <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Billing</div>
            {inv ? (
              <div className="p-2 rounded-lg border border-[var(--ln)]">Local charges <b className="font-mono">{inv.no}</b>: USD {inv.amount} — {open(inv) <= 0 ? <span className="text-[var(--ok)] font-bold">PAID</span> : <span className="text-amber-600 font-bold">OPEN {(open(inv) / 100).toFixed(2)}</span>}
                {open(inv) > 0 && !readOnly && <button className={`${btn} mt-1`} onClick={() => markPaid(inv.id)}>Record receipt</button>}</div>
            ) : stageIndex(f.stage) >= stageIndex('discharged') && !readOnly ? (
              <button className={btnP} onClick={() => issueInvoice(f)}><Receipt className="w-3.5 h-3.5" /> Issue import charges invoice</button>
            ) : <div className="text-[var(--mut)]">Invoice after discharge. Estimate: USD {importChargeLines(f).reduce((s, l) => s + Number(l.unit) * l.qty, 0).toFixed(2)} + VAT</div>}
            <div>D&D accrued: <b>{usd(dndTotal)}</b>{dnd.some((l) => l.running) && <span className="text-amber-600"> (running)</span>}</div>
            {dinv ? (
              <div className="p-2 rounded-lg border border-[var(--ln)]">D&D <b className="font-mono">{dinv.no}</b>: USD {dinv.amount} — {open(dinv) <= 0 ? <span className="text-[var(--ok)] font-bold">PAID</span> : <span className="text-amber-600 font-bold">OPEN</span>}
                {open(dinv) > 0 && !readOnly && <button className={`${btn} mt-1`} onClick={() => markPaid(dinv.id)}>Record receipt</button>}</div>
            ) : stageIndex(f.stage) >= stageIndex('gate_out') && !readOnly && <button className={btn} onClick={() => invoiceDnd(f)}><Receipt className="w-3.5 h-3.5" /> Invoice D&D</button>}
            {f.deposit_received_on && (
              <div className="p-2 rounded-lg border border-[var(--ln)] space-y-1">Deposit USD {Number(f.deposit_amount || 0).toLocaleString()} {f.deposit_refunded_on ? <>refunded {fmtDate(f.deposit_refunded_on)}{f.refund_setoff && Number(f.refund_setoff) > 0 && <> · set off USD {f.refund_setoff}</>}{f.refund_journal_id && <> · journal <b className="font-mono">{jno(f.refund_journal_id)}</b></>}</> : 'held in 2410'}
                {!f.deposit_refunded_on && stageIndex(f.stage) >= stageIndex('empty_returned') && !readOnly && (<>
                  <select className={inp} value={acctSel} onChange={(e) => setDepAcct(e.target.value)}>{cashAccts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name} ({a.currency || 'EGP'})</option>)}</select>
                  {dateIn(depDate, (v) => setDepDate(v))}
                  <button className={btn} onClick={() => {
                    const openUsd = [inv, dinv].filter(Boolean).reduce((s2, i: any) => s2 + Math.max(0, open(i)), 0);
                    if (openUsd > 0 && armed !== 'dep' + f.id) { setArmed('dep' + f.id); say(`USD ${(openUsd / 100).toFixed(2)} is still open on this file. Click Refund deposit again to set it off against the deposit and pay back the rest.`); return; }
                    refundDeposit(f);
                  }}>Refund deposit</button>
                </>)}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-bold uppercase text-[var(--mut)] mb-1">Containers & clocks</div>
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr><th className={th}>Container</th><th className={th}>Type</th><th className={th}>Discharged</th><th className={th}>Gate-out full</th><th className={th}>Empty returned</th><th className={th}>Depot</th><th className={th}>Damage / USD</th><th className={th}>Clock</th></tr></thead>
            <tbody>{f.containers.map((c, i) => {
              const ls = dnd.filter((l) => l.cno === c.cno);
              return (
                <tr key={c.cno} className="border-t border-[var(--ln)]">
                  <td className={`${td} font-mono font-bold`}>{c.cno}</td><td className={td}>{c.type}</td>
                  <td className="p-1">{dateIn(c.discharge_on, (v) => setCont(f, i, { discharge_on: v }, `${c.cno} discharged ${fmtDate(v)}`))}</td>
                  <td className="p-1">{dateIn(c.gate_out_on, (v) => setCont(f, i, { gate_out_on: v }, `${c.cno} gated out ${fmtDate(v)}`), !f.do_no || !f.cleared_on)}</td>
                  <td className="p-1">{dateIn(c.empty_return_on, (v) => setCont(f, i, { empty_return_on: v }, `${c.cno} empty returned ${fmtDate(v)}`), !c.gate_out_on)}</td>
                  <td className="p-1"><input disabled={locked || !c.gate_out_on} title={c.return_depot || ''} className={`${inp} !mt-0 !p-1 min-w-[7rem]`} defaultValue={c.return_depot || ''} onBlur={(e) => e.target.value !== (c.return_depot || '') && setCont(f, i, { return_depot: e.target.value }, `${c.cno} return depot set`)} /></td>
                  <td className="p-1"><div className="flex gap-1"><input disabled={locked || !c.empty_return_on} placeholder="none" title={c.damage || ''} className={`${inp} !mt-0 !p-1 min-w-[6rem]`} defaultValue={c.damage || ''} onBlur={(e) => e.target.value !== (c.damage || '') && setCont(f, i, { damage: e.target.value }, `${c.cno} damage noted`)} /><input disabled={locked || !c.empty_return_on} type="number" className={`${inp} !mt-0 !p-1 !w-20 shrink-0`} defaultValue={c.damage_amount || ''} onBlur={(e) => e.target.value !== (c.damage_amount || '') && setCont(f, i, { damage_amount: e.target.value }, `${c.cno} repair estimate set`)} /></div></td>
                  <td className={td}>{ls.length ? ls.map((l) => (
                    <div key={l.kind} className={`whitespace-nowrap ${l.chargeable > 0 ? 'text-red-500' : ''}`}>{l.kind === 'demurrage' ? 'DEM' : 'DET'} {l.days}d/{l.free} free{l.running ? ' ⏱' : ''} {l.amount > 0 ? usd(l.amount) : ''}</div>
                  )) : <span className="text-[var(--mut)]">—</span>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <p className="text-[10px] text-[var(--mut)] mt-1">Gate-out needs the D/O and customs release. Demurrage counts from discharge to gate-out, detention from gate-out to empty return, both days included.</p>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-[11px] font-bold uppercase text-[var(--mut)]">Print documents · A4</div>
            <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Print design">
              <span className="text-[10px] font-bold uppercase text-[var(--mut)] me-1">Design</span>
              {IMPORT_DESIGNS.map((d) => (
                <button key={d.key} role="radio" aria-checked={design === d.key} title={d.hint} onClick={() => setDesign(d.key)}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-bold ${design === d.key ? 'border-[var(--ac)] bg-[var(--ac)] text-white' : 'border-[var(--ln)] text-[var(--ink)] hover:bg-[var(--ln)]/30'}`}>
                  <DesignThumb k={d.key} /> {d.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-2">
            {IMPORT_DOCS.map((d) => {
              const ok = d.ready(f);
              return (
                <button key={d.key} title={ok ? d.hint : `${d.hint} (available later in the cycle)`} onClick={() => (ok ? printDoc(f, d.key) : say(`${d.label} is available once the file reaches that step: ${d.hint.toLowerCase()}.`))}
                  className={`flex items-start gap-2 p-2 rounded-lg border text-start ${ok ? 'border-[var(--ln)] hover:bg-[var(--ln)]/30' : 'border-dashed border-[var(--ln)] opacity-50'}`}>
                  <Printer className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ac)]" />
                  <span><span className="block text-xs font-bold text-[var(--ink)]">{d.label}</span><span className="block text-[10px] text-[var(--mut)]">{d.hint}</span></span>
                </button>
              );
            })}
            {[[inv, 'Local charges invoice'], [dinv, 'D&D invoice']].filter(([i]) => i).map(([i, label]: any) => (
              <button key={label} onClick={() => onPrintInvoice?.(i)} className="flex items-start gap-2 p-2 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-start">
                <Receipt className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ac)]" />
                <span><span className="block text-xs font-bold text-[var(--ink)]">{label}</span><span className="block text-[10px] text-[var(--mut)] font-mono">{i.no} · company invoice design</span></span>
              </button>
            ))}
          </div>
        </div>
        {f.notes && <div className="text-xs p-2 rounded-lg border border-[var(--ln)] bg-[var(--bg)]"><b>Notes:</b> {f.notes}</div>}
        <details><summary className="text-xs font-bold text-[var(--mut)] cursor-pointer">History ({f.hist.length})</summary>
          <ul className="mt-2 space-y-1">{f.hist.map((h, i) => <li key={i} className="text-[11px] text-[var(--ink)]"><span className="text-[var(--mut)]">{fmtDate(h.at)} {h.at.slice(11, 16)} · {h.by}</span> — {h.what}</li>)}</ul>
        </details>
      </div>
    );
  };

  /* ---------------- tabs ---------------- */
  const counts = IMPORT_STAGES.map((s) => ({ ...s, n: files.filter((f) => f.stage === s.key).length }));
  const filtered = files.filter((f) => {
    if (stageF === 'active' && f.stage === 'closed') return false;
    if (stageF !== 'all' && stageF !== 'active' && f.stage !== stageF) return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [f.no, f.bl_no, f.consignee, f.shipper, f.vessel, f.voyage, f.pol, f.acid, f.do_no, ...f.containers.map((c) => c.cno)].join(' ').toLowerCase().includes(t);
  });

  const FileTable = ({ rows: raw, extra, extraHead }: { rows: ImportFile[]; extra?: (f: ImportFile) => React.ReactNode; extraHead?: string }): React.ReactElement => {
    const tk = 'files-' + tab;
    const rows = sortRows(tk, raw, { no: (f) => f.no, bl: (f) => f.bl_no, cons: (f) => f.consignee, ves: (f) => `${f.vessel} ${f.voyage}`, route: (f) => `${f.pol} ${f.pod}`, eta: (f) => f.ata || f.eta, boxes: (f) => f.containers.length, stage: (f) => stageIndex(f.stage) });
    return (
    <div className={`${card} !p-0 overflow-x-auto`}>
      <table className="w-full">
        <thead className="bg-[var(--bg)]"><tr>{Sth(tk, 'no', 'File')}{Sth(tk, 'bl', 'B/L')}{Sth(tk, 'cons', 'Consignee')}{Sth(tk, 'ves', 'Vessel / voyage')}{Sth(tk, 'route', 'Route')}{Sth(tk, 'eta', 'ETA')}{Sth(tk, 'boxes', 'Boxes')}{Sth(tk, 'stage', 'Stage')}{extraHead && <th className={th}>{extraHead}</th>}{!readOnly && <th className={`${th} text-end`}>Actions</th>}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={11} className="p-6 text-center text-xs text-[var(--mut)]">No import files match.</td></tr>}
          {rows.map((f) => {
            const al = alerts.filter((a) => a.file === f.no);
            return (
              <tr key={f.id} onClick={() => { setSelId(f.id); setDraft(null); }} className={`border-t border-[var(--ln)] cursor-pointer hover:bg-[var(--ln)]/20 ${selId === f.id ? 'bg-[var(--ac)]/10' : ''}`}>
                <td className={`${td} font-mono font-bold whitespace-nowrap`}>{f.no}{al.length > 0 && <AlertTriangle className={`inline w-3.5 h-3.5 ms-1 ${al.some((a) => a.level === 'bad') ? 'text-red-500' : 'text-amber-500'}`} />}</td>
                <td className={`${td} font-mono whitespace-nowrap`}>{f.bl_no}</td>
                <td className={td}>{f.consignee}</td>
                <td className={td}>{f.vessel} / {f.voyage}</td>
                <td className={`${td} whitespace-nowrap`}>{f.pol} → {f.pod}</td>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(f.ata || f.eta)}</td>
                <td className={`${td} whitespace-nowrap`}>{f.containers.length} × {[...new Set(f.containers.map((c) => c.type))].join('/')}</td>
                <td className={td}><Badge s={f.stage} /></td>
                {extra && <td className={td}>{extra(f)}</td>}
                {!readOnly && (
                  <td className="py-1 px-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1">
                      <button className={btn} title="Edit" aria-label={`Edit ${f.no}`} disabled={f.stage === 'closed'} onClick={() => { setSelId(f.id); setDraft({ ...f, containers: f.containers.map((c) => ({ ...c })) }); }}><FileText className="w-3.5 h-3.5" /></button>
                      <button className={`${btn} ${armed === 'del' + f.id ? '!border-red-500 !text-red-500' : ''}`} title="Delete" aria-label={`Delete ${f.no}`} onClick={() => deleteFile(f)}><Trash2 className="w-3.5 h-3.5" />{armed === 'del' + f.id ? ' Confirm' : ''}</button>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  };

  const header = (
    <div className="grid grid-cols-2 md:grid-cols-5 xl:grid-cols-10 gap-2">
      {counts.map((s) => (
        <button key={s.key} onClick={() => { setStageF(s.key); if (tab !== 'imp_files') onNavigate?.('imp_files'); }} className={`p-2 rounded-xl border text-start ${stageF === s.key ? 'border-[var(--ac)] bg-[var(--ac)]/10' : 'border-[var(--ln)] bg-[var(--sf)]'}`}>
          <div className="text-[10px] font-bold uppercase text-[var(--mut)] truncate" title={s.hint}>{s.label}</div>
          <div className="text-xl font-bold text-[var(--ink)]">{s.n}</div>
        </button>
      ))}
    </div>
  );

  if (tab === 'imp_files') {
    return (
      <div className="space-y-4">
        {header}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]"><Search className="absolute start-2 top-2.5 w-4 h-4 text-[var(--mut)]" /><input className={`${inp} !mt-0 ps-8`} placeholder="Search file, B/L, consignee, container, ACID, D/O…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className={`${inp} !mt-0 !w-auto`} value={stageF} onChange={(e) => setStageF(e.target.value as any)}>
            <option value="active">Open files</option><option value="all">All files</option>{IMPORT_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          {!readOnly && <button className={btnP} onClick={() => { setDraft(blank(db)); setSelId(null); }}><Plus className="w-3.5 h-3.5" /> New import file</button>}
        </div>
        {msg && !draft && !sel && <div className="text-xs p-3 rounded-xl border border-red-500/50 bg-red-500/10 text-[var(--ink)]">{msg.text}</div>}
        {draft && Form()}
        {sel && !draft && Detail({ f: sel })}
        {FileTable({ rows: filtered })}
      </div>
    );
  }

  if (tab === 'imp_do') {
    const rows = files.filter((f) => stageIndex(f.stage) >= stageIndex('arrival_notice') && stageIndex(f.stage) <= stageIndex('cleared'));
    return (
      <div className="space-y-4">
        <div className={`${card} text-xs text-[var(--ink)]`}>
          <b>Release desk.</b> A delivery order is issued only when the cargo is discharged, the ACID is valid on Nafeza, the import manifest is filed, the local charges
          {` `}(and collect freight) are paid, the B/L is surrendered (3/3 originals, telex release or sea waybill), the container guarantee is received and no line hold is on. D/Os are valid 14 days and can be extended.
        </div>
        {msg && !draft && !sel && <div className="text-xs p-3 rounded-xl border border-red-500/50 bg-red-500/10 text-[var(--ink)]">{msg.text}</div>}
        {!readOnly && <div className="flex justify-end"><button className={btnP} onClick={() => { setDraft(blank(db)); setSelId(null); }}><Plus className="w-3.5 h-3.5" /> New import file</button></div>}
        {draft && Form()}
        {!draft && sel && rows.some((r) => r.id === sel.id) && Detail({ f: sel })}
        {FileTable({ rows, extraHead: 'Release checks', extra: (f) => {
          const c = doChecks(f, db, open);
          const ok = c.filter((x) => x.ok).length;
          return f.do_no ? <span className="text-[var(--ok)] font-bold">{f.do_no}</span> : <span className={ok === c.length ? 'text-[var(--ok)] font-bold' : 'text-amber-600 font-bold'}>{ok}/{c.length} met</span>;
        } })}
      </div>
    );
  }

  if (tab === 'imp_dnd') {
    const lines = files.flatMap((f) => dndFor(f, today).map((l) => ({ f, l })));
    const running = lines.filter((x) => x.l.running);
    const accrued = lines.filter((x) => !x.f.dnd_invoice_id).reduce((s, x) => s + x.l.amount, 0);
    const billed = files.reduce((s, f) => { const i = invOf(f.dnd_invoice_id); return s + (i ? Math.round(Number(i.amount) * 100) : 0); }, 0);
    const deposits = files.filter((f) => f.deposit_received_on && !f.deposit_refunded_on).reduce((s, f) => s + Number(f.deposit_amount || 0) * 100, 0);
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[['Clocks running', String(running.length), Clock], ['Over free time now', String(running.filter((x) => x.l.chargeable > 0).length), AlertTriangle], ['Accrued, not invoiced', usd(accrued), Receipt], ['Deposits held', usd(deposits), Boxes]].map(([k, v, I]: any) => (
            <div key={k} className={card}><div className="flex items-center gap-2 text-[11px] font-bold uppercase text-[var(--mut)]"><I className="w-4 h-4" /> {k}</div><div className="text-xl font-bold text-[var(--ink)] mt-1">{v}</div></div>
          ))}
        </div>
        <div className={`${card} text-xs`}>
          <b className="text-[var(--ink)]">Tariff (USD / container / day):</b>
          <div className="overflow-x-auto"><table className="mt-2"><thead><tr><th className={th}>Size</th><th className={th}>Demurrage d1-7 / 8-14 / 15+</th><th className={th}>Detention d1-7 / 8-14 / 15+</th><th className={th}>Deposit</th></tr></thead>
            <tbody>{Object.keys(DND_TARIFF.dem).map((k) => <tr key={k}><td className={td}>{k.replace('RF', "Reefer ")}{k.startsWith('RF') ? '' : "' dry"}</td><td className={td}>{DND_TARIFF.dem[k].join(' / ')}</td><td className={td}>{DND_TARIFF.det[k].join(' / ')}</td><td className={td}>{DEPOSIT_PER_CONTAINER[k]}</td></tr>)}</tbody></table></div>
          <div className="text-[var(--mut)] mt-1">Default free time: {DND_TARIFF.demFree} days demurrage, {DND_TARIFF.detFree} days detention (editable per file). D&D invoiced so far: {usd(billed)}.</div>
        </div>
        {draft && Form()}
        {!draft && sel && Detail({ f: sel })}
        <div className={`${card} !p-0 overflow-x-auto`}>
          <table className="w-full">
            <thead className="bg-[var(--bg)]"><tr>{Sth('dnd', 'file', 'File')}{Sth('dnd', 'cno', 'Container')}{Sth('dnd', 'kind', 'Kind')}{Sth('dnd', 'from', 'From')}{Sth('dnd', 'to', 'To')}{Sth('dnd', 'lfd', 'Last free day')}{Sth('dnd', 'days', 'Days')}{Sth('dnd', 'ch', 'Chargeable')}{Sth('dnd', 'amt', 'Amount')}{Sth('dnd', 'st', 'Status')}</tr></thead>
            <tbody>{sortRows('dnd', [...lines].sort((a, b) => b.l.amount - a.l.amount), { file: (x) => x.f.no, cno: (x) => x.l.cno, kind: (x) => x.l.kind, from: (x) => x.l.from, to: (x) => x.l.to, lfd: (x) => lastFreeDay(x.l.from, x.l.free), days: (x) => x.l.days, ch: (x) => x.l.chargeable, amt: (x) => x.l.amount, st: (x) => (x.f.dnd_invoice_id ? 'Invoiced' : x.l.running ? 'Running' : x.l.amount > 0 ? 'To invoice' : 'Within') }).map(({ f, l }) => (
              <tr key={f.id + l.cno + l.kind} onClick={() => setSelId(f.id)} className="border-t border-[var(--ln)] cursor-pointer hover:bg-[var(--ln)]/20">
                <td className={`${td} font-mono`}>{f.no}</td><td className={`${td} font-mono font-bold`}>{l.cno}</td><td className={td}>{l.kind}</td>
                <td className={td}>{fmtDate(l.from)}</td><td className={td}>{l.running ? <span className="text-amber-600">today ⏱</span> : fmtDate(l.to)}</td>
                <td className={td}>{lastFreeDay(l.from, l.free) ? fmtDate(lastFreeDay(l.from, l.free)) : ''}</td>
                <td className={td}>{l.days}</td><td className={`${td} ${l.chargeable > 0 ? 'text-red-500 font-bold' : ''}`}>{l.chargeable}</td><td className={td}>{usd(l.amount)}</td>
                <td className={td}>{f.dnd_invoice_id ? <span className="text-[var(--ok)] font-bold">Invoiced</span> : l.running ? 'Running' : l.amount > 0 ? <span className="text-amber-600 font-bold">To invoice</span> : 'Within free time'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    );
  }

  /* imp_reports */
  const openFiles = files.filter((f) => f.stage !== 'closed');
  const boxes = (pred: (c: ImportContainer) => boolean) => openFiles.reduce((s, f) => s + f.containers.filter(pred).length, 0);
  const lcRevenue = files.reduce((s, f) => { const i = invOf(f.invoice_id); return s + (i ? Math.round(Number(i.subtotal || i.amount) * 100) : 0); }, 0);
  const dndAll = files.reduce((s, f) => s + dndFor(f, today).reduce((a, l) => a + l.amount, 0), 0);
  const dwell = files.flatMap((f) => f.containers.filter((c) => c.discharge_on && c.gate_out_on).map((c) => Math.round((Date.parse(c.gate_out_on!) - Date.parse(c.discharge_on!)) / 86400000)));
  const avgDwell = dwell.length ? (dwell.reduce((a, b) => a + b, 0) / dwell.length).toFixed(1) : '—';
  const teu = files.reduce((s, f) => s + f.containers.reduce((a, c) => a + (sizeKey(c.type).includes('40') ? 2 : 1), 0), 0);
  const byPort: Record<string, { files: number; teu: number }> = {};
  files.forEach((f) => { const p = (byPort[f.pod] = byPort[f.pod] || { files: 0, teu: 0 }); p.files++; p.teu += f.containers.reduce((a, c) => a + (sizeKey(c.type).includes('40') ? 2 : 1), 0); });
  const max = Math.max(1, ...counts.map((c) => c.n));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          ['Open import files', String(openFiles.length)], ['TEU handled', String(teu)], ['Boxes in port', String(boxes((c) => !!c.discharge_on && !c.gate_out_on))],
          ['Boxes with consignee', String(boxes((c) => !!c.gate_out_on && !c.empty_return_on))], ['Local charges invoiced', usd(lcRevenue)], ['D&D accrued (all)', usd(dndAll)],
        ].map(([k, v]) => <div key={k} className={card}><div className="text-[11px] font-bold uppercase text-[var(--mut)]">{k}</div><div className="text-xl font-bold text-[var(--ink)] mt-1">{v}</div></div>)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={card}>
          <h3 className="m-0 mb-3 text-sm font-bold text-[var(--ink)]">Pipeline by stage</h3>
          {counts.map((s) => (
            <div key={s.key} className="flex items-center gap-2 mb-1.5 text-xs">
              <div className="w-32 text-[var(--mut)]">{s.label}</div>
              <div className="flex-1 h-4 rounded bg-[var(--bg)] overflow-hidden"><div className="h-full bg-[var(--ac)]" style={{ width: `${(s.n / max) * 100}%` }} /></div>
              <div className="w-6 text-end font-bold text-[var(--ink)]">{s.n}</div>
            </div>
          ))}
          <div className="text-[11px] text-[var(--mut)] mt-2">Average port dwell (discharge → gate-out): <b>{avgDwell} days</b></div>
        </div>
        <div className={card}>
          <h3 className="m-0 mb-3 text-sm font-bold text-[var(--ink)]">Action needed ({alerts.length})</h3>
          <ul className="space-y-1 max-h-72 overflow-y-auto">
            {alerts.length === 0 && <li className="text-xs text-[var(--mut)]">Nothing urgent.</li>}
            {alerts.map((a, i) => (
              <li key={i} className="flex items-start gap-2 text-xs cursor-pointer" onClick={() => { const f = files.find((x) => x.no === a.file); if (f) { setSelId(f.id); onNavigate?.('imp_files'); } }}>
                <AlertTriangle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${a.level === 'bad' ? 'text-red-500' : 'text-amber-500'}`} />
                <span><b className="font-mono">{a.file}</b> — {a.msg}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${card} !p-0 overflow-x-auto`}>
          <table className="w-full"><thead className="bg-[var(--bg)]"><tr>{Sth('ports', 'p', 'Discharge port')}{Sth('ports', 'f', 'Files')}{Sth('ports', 't', 'TEU')}</tr></thead>
            <tbody>{sortRows('ports', Object.entries(byPort), { p: (x) => x[0], f: (x) => x[1].files, t: (x) => x[1].teu }).map(([p, v]) => <tr key={p} className="border-t border-[var(--ln)]"><td className={`${td} font-mono`}>{p}</td><td className={td}>{v.files}</td><td className={td}>{v.teu}</td></tr>)}</tbody></table>
        </div>
        <div className={`${card} text-xs`}>
          <h3 className="m-0 mb-2 text-sm font-bold text-[var(--ink)] flex justify-between">Import local charges tariff <button className={btn} onClick={() => onNavigate?.('imp_rates')}>Edit rates</button></h3>
          <table className="w-full"><thead><tr>{Sth('tar', 'c', 'Code')}{Sth('tar', 'd', 'Charge')}{Sth('tar', 'b', 'Basis')}{Sth('tar', 'r', '20 / 40 / RF20 / RF40')}{Sth('tar', 'v', 'VAT')}</tr></thead>
            <tbody>{sortRows('tar', IMPORT_TARIFF, { c: (t) => t.code, d: (t) => t.desc, b: (t) => t.basis, r: (t) => t.rates['20'] ?? t.rates['*'], v: (t) => (t.tx ? 1 : 0) }).map((t) => <tr key={t.code}><td className={`${td} font-mono`}>{t.code}</td><td className={td}>{t.desc}</td><td className={td}>{t.basis === 'bl' ? 'per B/L' : 'per box'}</td><td className={td}>{t.basis === 'bl' ? t.rates['*'] : ['20', '40', 'RF20', 'RF40'].map((k) => t.rates[k]).join(' / ')} {t.currency}</td><td className={td}>{t.tx ? 'Yes' : 'No'}</td></tr>)}</tbody></table>
        </div>
      </div>
    </div>
  );
};

const ShieldCheckIcon = () => <CheckCircle2 className="w-3.5 h-3.5" />;

/** Tiny sketch of each import print design for the chooser. */
const DesignThumb: React.FC<{ k: ImportDesign }> = ({ k }) => (
  <span className={`inline-flex flex-col gap-[2px] w-4 h-5 p-[2px] bg-white rounded-sm ${k === 'classic' ? 'border border-black' : k === 'compact' ? 'border border-gray-600' : 'border border-gray-300'}`}>
    <span className={`h-[3px] ${k === 'modern' ? 'bg-[#1d5c8a]' : 'bg-black'}`} />
    <span className={`h-[2px] ${k === 'minimal' ? 'bg-gray-200' : 'bg-gray-400'}`} />
    <span className={`h-[2px] ${k === 'minimal' ? 'bg-gray-200' : 'bg-gray-400'}`} />
    {k === 'compact' && <span className="h-[2px] bg-gray-400" />}
  </span>
);
