import React, { useEffect, useMemo, useState } from 'react';
import { QuickAddSpec, QuickSelect } from '../components/MasterForm';
import { vatRateOn } from '../utils/taxRates';
import { InvoiceLine, MasterGenericItem, ShipERPDatabase, User } from '../types/erp';
import { fromMinor, toMinor } from '../utils/calculations';
import { BASE_CCY, LedgerError, fmtMoney, fxRate, isMoneyAccount } from '../utils/ledger';
import { ArNoteDoc, ReceiptVoucherDoc } from '../components/documents/FinanceDocs';
import {
  AGING_BUCKETS,
  ArParty,
  agingBucket,
  arParties,
  backfillInvoices,
  issueNote,
  openDocs,
  partyBalances,
  partyStatement,
  recordReceipt,
  voidNote,
  voidReceipt,
} from '../utils/receivables';
import { LedgerPanelProps, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls, accountLabel } from './LedgerPanels';
import { Plus, X, Printer, Ban, Wallet, FileMinus, FilePlus, AlertTriangle } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

const today = () => new Date().toISOString().slice(0, 10);
const partyKey = (p: Pick<ArParty, 'kind' | 'id'>) => `${p.kind}|${p.id}`;

export const TabBar: React.FC<{ tabs: Array<{ key: string; label: string; icon?: React.ReactNode }>; active: string; onChange: (k: string) => void }> = ({ tabs, active, onChange }) => (
  <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
    {tabs.map((t) => (
      <button
        key={t.key}
        onClick={() => onChange(t.key)}
        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
          active === t.key ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm' : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)] hover:bg-[var(--ln)]/20'
        }`}
      >
        {t.icon} {t.label}
      </button>
    ))}
  </div>
);

/** Client / agent picker. With user + onSaveDb it also offers "+ Add new client…" and "+ Add new agent…". */
export const PartySelect: React.FC<{ db: ShipERPDatabase; value: string; onChange: (key: string) => void; kinds?: Array<'client' | 'agent'>; user?: User; onSaveDb?: (db: ShipERPDatabase) => void; onNotify?: (msg: string) => void }> = ({ db, value, onChange, kinds, user, onSaveDb, onNotify }) => {
  const parties = arParties(db).filter((p) => !kinds || kinds.includes(p.kind));
  const add: QuickAddSpec[] = [
    ...(!kinds || kinds.includes('client') ? [{ category: 'customers', label: '+ Add new client…', value: (c: MasterGenericItem) => `client|${String(c.name)}` }] : []),
    ...(!kinds || kinds.includes('agent') ? [{ category: 'agents', value: (a: MasterGenericItem) => `agent|${a.id}` }] : []),
  ];
  const children = (
    <>
      <option value="">Select client or agent…</option>
      {(['client', 'agent'] as const).map((k) => {
        const list = parties.filter((p) => p.kind === k);
        return list.length ? (
          <optgroup key={k} label={k === 'client' ? 'Clients' : 'Agents'}>
            {list.map((p) => (
              <option key={partyKey(p)} value={partyKey(p)}>{p.name}</option>
            ))}
          </optgroup>
        ) : null;
      })}
    </>
  );
  return user && onSaveDb ? (
    <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={add} value={value} onChange={(v) => onChange(v)} className={inputCls}>{children}</QuickSelect>
  ) : (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>{children}</select>
  );
};

const findParty = (db: ShipERPDatabase, key: string): ArParty | undefined => arParties(db).find((p) => partyKey(p) === key);

/* ===================================================================== Receipt form */

export const ReceiptForm: React.FC<LedgerPanelProps & { initialParty?: string; initialDocId?: string; onDone?: () => void; onPosted?: (id: string) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, initialParty, initialDocId, onDone, onPosted }) => {
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group && a.active !== false);
  const [partyK, setPartyK] = useState(initialParty || '');
  const [date, setDate] = useState(today());
  const [acct, setAcct] = useState(money[0]?.id || '');
  const [method, setMethod] = useState<'transfer' | 'cash' | 'cheque'>('transfer');
  const [notes, setNotes] = useState('');
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const party = findParty(db, partyK);
  const docs = useMemo(() => (party ? openDocs(db, party) : []), [db, party?.id, party?.kind]);
  const account = money.find((a) => a.id === acct);

  useEffect(() => {
    if (!initialDocId) return;
    const d = docs.find((x) => x.id === initialDocId);
    if (d) setAlloc({ [d.id]: fromMinor(d.open) });
  }, [initialDocId, docs.length]);

  // Suggested amount in the account currency from the allocations.
  const suggested = useMemo(() => {
    if (!account) return 0;
    const accRate = fxRate(db, account.currency, date) || 1;
    return docs.reduce((s, d) => {
      const a = toMinor(alloc[d.id] || 0);
      if (!a) return s;
      if (d.currency === account.currency) return s + a;
      return s + Math.round((a * (fxRate(db, d.currency, date) || parseFloat(d.rate) || 1)) / accRate);
    }, 0);
  }, [alloc, docs, account, date]);

  useEffect(() => {
    setAmount(suggested ? fromMinor(suggested) : '');
  }, [suggested]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!party) return setError('Choose the client or agent.');
    try {
      const docMap = new Map(docs.map((d) => [d.id, d]));
      const { db: next, receipt } = recordReceipt(
        db,
        {
          date,
          party,
          acct,
          amount,
          method,
          notes: notes || undefined,
          branch_id: selectedBranch === 'all' ? undefined : selectedBranch,
          allocations: Object.entries(alloc)
            .filter(([, v]) => toMinor(v) > 0)
            .map(([id, v]) => ({ doc_id: id, doc_kind: docMap.get(id)!.kind, amount: v })),
        },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`Receipt ${receipt.no} posted: ${receipt.currency} ${receipt.amount} from ${party.name}.`);
      setAlloc({});
      setAmount('');
      setNotes('');
      onPosted?.(receipt.id);
      onDone?.();
    } catch (err) {
      setError(err instanceof LedgerError ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-3`}>
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Wallet className="w-4 h-4 text-[var(--ac)]" /> Receive payment</h3>
        {onDone && <button type="button" onClick={onDone} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <label className={`${labelCls} sm:col-span-2`}>
          Client / agent *
          <PartySelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} value={partyK} onChange={(k) => { setPartyK(k); setAlloc({}); }} />
        </label>
        <label className={labelCls}>
          Date
          <DateInput value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
        <label className={labelCls}>
          Received into *
          <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={[{ category: 'bank_accounts', initial: { type: 'bank' } }, { category: 'bank_accounts', initial: { type: 'cash' }, label: '+ Add new cash box…' }]} value={acct} onChange={(qv) => setAcct(qv)} className={inputCls}>
            {money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </QuickSelect>
        </label>
        <label className={labelCls}>
          Method
          <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className={inputCls}>
            <option value="transfer">Bank transfer</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque (cleared)</option>
          </select>
        </label>
      </div>
      {party && (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[var(--mut)] text-left border-b border-[var(--ln)]">
              <th className={thCls}>Document</th>
              <th className={thCls}>Date</th>
              <th className={thCls}>Due</th>
              <th className={`${thCls} text-right`}>Amount</th>
              <th className={`${thCls} text-right`}>Open</th>
              <th className={`${thCls} text-right w-36`}>Allocate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {docs.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-[var(--mut)] italic">No open invoices or debit notes. The whole amount will be kept as an advance.</td></tr>}
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="py-1.5 px-3 font-mono font-bold">{d.no}{d.kind === 'debit_note' && <span className="ml-1 text-[9px] text-amber-500">DN</span>}</td>
                <td className="py-1.5 px-3">{fmtDate(d.date)}</td>
                <td className={`py-1.5 px-3 ${d.due < date ? 'text-red-500 font-semibold' : ''}`}>{fmtDate(d.due)}</td>
                <td className="py-1.5 px-3 text-right font-mono">{d.currency} {fmtMoney(d.amount)}</td>
                <td className="py-1.5 px-3 text-right font-mono font-bold">{fmtMoney(d.open)}</td>
                <td className="py-1.5 px-3 text-right">
                  <div className="flex items-center gap-1 justify-end">
                    <input type="number" step="0.01" min="0" value={alloc[d.id] || ''} onChange={(e) => setAlloc((a) => ({ ...a, [d.id]: e.target.value }))} className="w-24 px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-right font-mono" />
                    <button type="button" onClick={() => setAlloc((a) => ({ ...a, [d.id]: fromMinor(d.open) }))} className="text-[10px] text-[var(--ac)] font-bold cursor-pointer">Full</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className={labelCls}>
          Amount received ({account?.currency || BASE_CCY}) *
          <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono`} required />
        </label>
        <label className={`${labelCls} sm:col-span-2`}>
          Notes / bank reference
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </label>
        <button type="submit" className={`${btnPrimary} py-2.5`}>Post receipt</button>
      </div>
      <p className="text-[10px] text-[var(--mut)] m-0">
        Allocations clear each document at its booked rate; any difference to today's rate is posted to FX gains / losses. Money not allocated stays on the account as an advance. Post-dated cheques go through Bank transactions › Cheques.
      </p>
      {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
    </form>
  );
};

/* ===================================================================== Note form */

const NoteForm: React.FC<LedgerPanelProps & { kind: 'debit' | 'credit'; onDone?: () => void; onPosted?: (id: string) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, kind, onDone, onPosted }) => {
  const [partyK, setPartyK] = useState('');
  const [date, setDate] = useState(today());
  const [invoiceId, setInvoiceId] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState('');
  const [taxable, setTaxable] = useState(false);
  const [taxRate, setTaxRate] = useState(() => vatRateOn(db, today()));
  const [reason, setReason] = useState('');
  const [refId, setRefId] = useState('');
  const [lines, setLines] = useState<InvoiceLine[]>([{ desc: '', qty: 1, unit: '', tx: false }]);
  const [error, setError] = useState('');
  const party = findParty(db, partyK);
  const invoices = party ? openDocs(db, party).filter((d) => d.kind === 'invoice') : [];
  const currencies = (db.rates || []).map((r) => r.code);
  const inv = (db.invoices || []).find((i) => i.id === invoiceId);

  useEffect(() => {
    if (inv) {
      setCurrency(inv.currency);
      setTaxable(!!inv.taxable);
      setTaxRate(String(inv.tax_rate ?? vatRateOn(db, date)));
      setRefId(inv.ref_id || '');
    }
  }, [invoiceId]);
  useEffect(() => {
    setRate(currency === BASE_CCY ? '1' : String(fxRate(db, currency, date) || ''));
  }, [currency, date]);

  let sub = 0;
  let tbase = 0;
  for (const l of lines) {
    const a = Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 0));
    sub += a;
    if (l.tx) tbase += a;
  }
  const tax = taxable ? Math.round((tbase * (parseFloat(taxRate) || 0)) / 100) : 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!party) return setError('Choose the client or agent.');
    try {
      const { db: next, note } = issueNote(
        db,
        { kind, date, party, invoice_id: invoiceId || undefined, ref_id: refId || undefined, currency, rate, lines, taxable, tax_rate: taxRate, reason, branch_id: selectedBranch === 'all' ? undefined : selectedBranch },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`${kind === 'credit' ? 'Credit' : 'Debit'} note ${note.no} issued to ${party.name}.`);
      onPosted?.(note.id);
      onDone?.();
    } catch (err) {
      setError(err instanceof LedgerError ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-3`}>
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">{kind === 'credit' ? <FileMinus className="w-4 h-4 text-[var(--ac)]" /> : <FilePlus className="w-4 h-4 text-[var(--ac)]" />} Create {kind} note</h3>
        {onDone && <button type="button" onClick={onDone} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>}
      </div>
      <p className="text-[11px] text-[var(--mut)] m-0">
        {kind === 'credit'
          ? 'Reduces what the client or agent owes (rate correction, rebate, cancelled charge). Linked to an invoice it reduces that invoice’s open balance. Posts Dr revenue / VAT output, Cr receivables.'
          : 'Adds a charge after invoicing (detention, demurrage, extra handling, under-billing). It becomes an open item to collect. Posts Dr receivables, Cr revenue / VAT output.'}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <label className={`${labelCls} sm:col-span-2`}>
          Client / agent *
          <PartySelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} value={partyK} onChange={(k) => { setPartyK(k); setInvoiceId(''); }} />
        </label>
        <label className={labelCls}>
          Date
          <DateInput value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
        <label className={labelCls}>
          {kind === 'credit' ? 'Against invoice' : 'Related invoice (optional)'}
          <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className={inputCls}>
            <option value="">{kind === 'credit' ? 'On account (no invoice)' : 'None'}</option>
            {invoices.map((d) => <option key={d.id} value={d.id}>{d.no} · open {d.currency} {fmtMoney(d.open)}</option>)}
          </select>
        </label>
        <label className={labelCls}>
          Currency
          <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'currencies' }} value={currency} onChange={(qv) => setCurrency(qv)} className={inputCls} disabled={!!inv && kind === 'credit'}>
            {currencies.map((c) => <option key={c}>{c}</option>)}
          </QuickSelect>
        </label>
        <label className={labelCls}>
          Rate to EGP
          <input value={rate} onChange={(e) => setRate(e.target.value)} className={`${inputCls} font-mono`} />
        </label>
        <label className={`${labelCls} sm:col-span-2`}>
          Reason *
          <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder={kind === 'credit' ? 'e.g. Freight rate correction per contract' : 'e.g. Container detention 5 days'} />
        </label>
      </div>
      <table className="w-full text-xs">
        <thead><tr className="text-[var(--mut)] text-left"><th className={thCls}>Description</th><th className={`${thCls} w-20`}>Qty</th><th className={`${thCls} w-32`}>Unit</th><th className={`${thCls} w-16`}>VAT</th><th className="w-8" /></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="pr-2 py-1"><input value={l.desc} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, desc: e.target.value } : x)))} className={`${inputCls} mt-0`} /></td>
              <td className="pr-2 py-1"><input type="number" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} className={`${inputCls} mt-0 font-mono`} /></td>
              <td className="pr-2 py-1"><input type="number" step="0.01" value={l.unit} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} className={`${inputCls} mt-0 font-mono text-right`} /></td>
              <td className="pr-2 py-1 text-center"><input type="checkbox" checked={!!l.tx} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, tx: e.target.checked } : x)))} /></td>
              <td>{lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-red-400 cursor-pointer"><X className="w-3.5 h-3.5" /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <button type="button" onClick={() => setLines([...lines, { desc: '', qty: 1, unit: '', tx: taxable }])} className={btnGhost}><Plus className="w-3.5 h-3.5 inline" /> Add line</button>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={taxable} onChange={(e) => setTaxable(e.target.checked)} /> VAT</label>
          {taxable && <input value={taxRate} onChange={(e) => setTaxRate(e.target.value)} className="w-14 px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] font-mono" />}
        </div>
        <div className="text-xs font-mono text-right">
          Subtotal {fmtMoney(sub)} · VAT {fmtMoney(tax)} · <b>Total {currency} {fmtMoney(sub + tax)}</b>
        </div>
        <button type="submit" className={btnPrimary}>Issue {kind} note</button>
      </div>
      {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
    </form>
  );
};

/* ===================================================================== Receipts & notes view */

export const ReceivablesView: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = (props) => {
  const { db, user, selectedBranch, onSaveDb, onNotify, onPrint } = props;
  const canWrite = canWriteFinance(user);
  const [tab, setTab] = useState<'receipts' | 'debit' | 'credit'>('receipts');
  const [formKey, setFormKey] = useState(0);
  const [posted, setPosted] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'posted' | 'void'>('all');
  const [voidId, setVoidId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const inBranch = (b?: string) => selectedBranch === 'all' || !b || b === selectedBranch;
  const term = q.trim().toLowerCase();
  const match = (...xs: Array<string | undefined>) => !term || xs.some((x) => (x || '').toLowerCase().includes(term));

  const doVoid = (fn: () => ShipERPDatabase, label: string) => {
    try {
      onSaveDb(fn());
      onNotify?.(`${label} voided and its journal reversed.`);
      setVoidId(null);
      setReason('');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : String(err));
    }
  };

  const printReceipt = (id: string, d = db) => {
    const r = (d.receipts || []).find((x) => x.id === id);
    if (r && onPrint) onPrint(<ReceiptVoucherDoc db={d} receipt={r} brand={d.brand} tpl={d.tpl} />);
  };
  const printNote = (id: string, d = db) => {
    const n = (d.arnotes || []).find((x) => x.id === id);
    if (n && onPrint) onPrint(<ArNoteDoc db={d} note={n} brand={d.brand} tpl={d.tpl} />);
  };

  const voidCell = (id: string, status: string, onVoid: () => void) =>
    status !== 'posted' ? null : !canWrite ? null : voidId === id ? (
      <span className="inline-flex items-center gap-1">
        <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[11px] w-28" />
        <button onClick={onVoid} className="px-2 py-1 rounded bg-red-500 text-white text-[10px] font-bold cursor-pointer">Void</button>
        <button onClick={() => setVoidId(null)} className="p-1 cursor-pointer text-[var(--mut)]"><X className="w-3.5 h-3.5" /></button>
      </span>
    ) : (
      <button onClick={() => setVoidId(id)} className="p-1 rounded-lg border border-[var(--ln)] text-red-400 hover:bg-red-500/20 cursor-pointer" title="Void"><Ban className="w-3.5 h-3.5" /></button>
    );
  const PrintBtn: React.FC<{ onClick: () => void }> = ({ onClick }) =>
    onPrint ? (
      <button onClick={onClick} className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)] cursor-pointer">
        <Printer className="w-3.5 h-3.5" /> <span>Print</span>
      </button>
    ) : null;
  const StatusPill: React.FC<{ s: string }> = ({ s }) => (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${s === 'void' ? 'bg-red-500/15 text-red-400 border-red-500/30' : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'}`}>{s}</span>
  );

  const receipts = (db.receipts || []).filter((r) => inBranch(r.branch_id) && (status === 'all' || r.status === status) && match(r.no, r.party_name, r.notes));
  const kindNow = tab === 'credit' ? 'credit' : 'debit';
  const notes = (db.arnotes || []).filter((n) => inBranch(n.branch_id) && n.kind === kindNow && (status === 'all' || n.status === status) && match(n.no, n.party_name, n.reason));
  const docNo = (id: string) => (db.invoices || []).find((i) => i.id === id)?.no || (db.arnotes || []).find((n) => n.id === id)?.no || id;
  const sumBy = (rows: Array<{ currency: string; amount: string; status: string }>) =>
    rows.filter((r) => r.status === 'posted').reduce<Record<string, number>>((m, r) => ({ ...m, [r.currency]: (m[r.currency] || 0) + toMinor(r.amount) }), {});
  const totals = tab === 'receipts' ? sumBy(receipts) : sumBy(notes);
  const label = tab === 'receipts' ? 'Receipts' : tab === 'debit' ? 'Debit notes' : 'Credit notes';
  const postedNo = posted ? (tab === 'receipts' ? (db.receipts || []).find((r) => r.id === posted)?.no : (db.arnotes || []).find((n) => n.id === posted)?.no) : undefined;
  const onPosted = (id: string) => {
    setPosted(id);
    setFormKey((k) => k + 1);
  };

  return (
    <div className="space-y-6">
      <TabBar
        active={tab}
        onChange={(k) => { setTab(k as typeof tab); setPosted(null); setVoidId(null); }}
        tabs={[
          { key: 'receipts', label: `Receipts (${(db.receipts || []).length})`, icon: <Wallet className="w-4 h-4" /> },
          { key: 'debit', label: `Debit notes (${(db.arnotes || []).filter((n) => n.kind === 'debit').length})`, icon: <FilePlus className="w-4 h-4" /> },
          { key: 'credit', label: `Credit notes (${(db.arnotes || []).filter((n) => n.kind === 'credit').length})`, icon: <FileMinus className="w-4 h-4" /> },
        ]}
      />

      {canWrite && (tab === 'receipts' ? <ReceiptForm key={`r${formKey}`} {...props} onPosted={onPosted} /> : <NoteForm key={`${tab}${formKey}`} {...props} kind={kindNow} onPosted={onPosted} />)}

      {posted && postedNo && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs">
          <span className="font-semibold text-[var(--ink)]">{postedNo} posted.</span>
          {onPrint && <button onClick={() => (tab === 'receipts' ? printReceipt(posted) : printNote(posted))} className={btnPrimary}><Printer className="w-3.5 h-3.5 inline -mt-0.5" /> Print {tab === 'receipts' ? 'receipt voucher' : `${kindNow} note`}</button>}
          <button onClick={() => setPosted(null)} className="ml-auto p-1 text-[var(--mut)] cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            {label} ({tab === 'receipts' ? receipts.length : notes.length})
            {Object.keys(totals).length > 0 && <span className="ml-2 text-xs font-mono text-[var(--mut)]">{Object.entries(totals).map(([c, v]) => `${c} ${fmtMoney(v)}`).join(' · ')}</span>}
          </h3>
          <div className="flex flex-wrap gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search no., name, notes" className={`${inputCls} !w-56`} />
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={`${inputCls} !w-auto`}>
              <option value="all">All</option>
              <option value="posted">Posted</option>
              <option value="void">Void</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          {tab === 'receipts' ? (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className={thCls}>Receipt no.</th><th className={thCls}>Client / agent</th><th className={thCls}>Received into</th><th className={thCls}>Settles</th><th className={`${thCls} text-right`}>Amount</th><th className={`${thCls} text-center`}>Status</th><th className={thCls}>Date</th><th className={`${thCls} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {receipts.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No receipts.</td></tr>}
                {receipts.map((r) => (
                  <tr key={r.id} className={`hover:bg-[var(--ln)]/15 ${r.status === 'void' ? 'opacity-60' : ''}`}>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--ink)]">{r.no}</td>
                    <td className="py-3 px-3"><div className="font-semibold text-[var(--ink)]">{r.party_name}</div><div className="text-[10px] text-[var(--mut)] capitalize">{r.party_kind} · {r.method || 'transfer'}</div></td>
                    <td className="py-3 px-3">{accountLabel(accById.get(r.acct))}</td>
                    <td className="py-3 px-3 text-[11px]">{r.allocations.map((a) => `${docNo(a.doc_id)} (${a.amount})`).join(', ') || <span className="text-[var(--mut)]">Advance</span>}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{r.currency} {fmtMoney(toMinor(r.amount))}</td>
                    <td className="py-3 px-3 text-center"><StatusPill s={r.status} />{r.void_reason && <div className="text-[9px] text-[var(--mut)]">{r.void_reason}</div>}</td>
                    <td className="py-3 px-3 font-mono text-[var(--mut)]">{fmtDate(r.date)}</td>
                    <td className="py-3 px-3 text-right"><div className="flex items-center justify-end gap-1.5"><PrintBtn onClick={() => printReceipt(r.id)} />{voidCell(r.id, r.status, () => doVoid(() => voidReceipt(db, r.id, reason, user.email), r.no))}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className={thCls}>Note no.</th><th className={thCls}>Client / agent</th><th className={thCls}>Invoice</th><th className={thCls}>Reason</th><th className={`${thCls} text-right`}>Total</th><th className={`${thCls} text-center`}>Status</th><th className={thCls}>Date</th><th className={`${thCls} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {notes.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No {kindNow} notes.</td></tr>}
                {notes.map((n) => (
                  <tr key={n.id} className={`hover:bg-[var(--ln)]/15 ${n.status === 'void' ? 'opacity-60' : ''}`}>
                    <td className="py-3 px-3 font-mono font-bold text-[var(--ink)]">{n.no}</td>
                    <td className="py-3 px-3"><div className="font-semibold text-[var(--ink)]">{n.party_name}</div><div className="text-[10px] text-[var(--mut)] capitalize">{n.party_kind}</div></td>
                    <td className="py-3 px-3 font-mono">{n.invoice_id ? docNo(n.invoice_id) : '—'}</td>
                    <td className="py-3 px-3">{n.reason}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{n.currency} {fmtMoney(toMinor(n.amount))}{toMinor(n.tax) > 0 && <div className="text-[9px] text-[var(--mut)]">VAT {n.tax}</div>}</td>
                    <td className="py-3 px-3 text-center"><StatusPill s={n.status} />{n.void_reason && <div className="text-[9px] text-[var(--mut)]">{n.void_reason}</div>}</td>
                    <td className="py-3 px-3 font-mono text-[var(--mut)]">{fmtDate(n.date)}</td>
                    <td className="py-3 px-3 text-right"><div className="flex items-center justify-end gap-1.5"><PrintBtn onClick={() => printNote(n.id)} />{voidCell(n.id, n.status, () => doVoid(() => voidNote(db, n.id, reason, user.email), n.no))}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

/* ===================================================================== Client & agent reports */

export const LegacyBackfillBanner: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const legacy = (db.invoices || []).filter((i) => i.legacy_gl);
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group);
  const [acct, setAcct] = useState(money[0]?.id || '');
  if (!legacy.length || !canWriteFinance(user)) return null;
  const paid = legacy.filter((i) => i.status === 'paid').length;
  const run = () => {
    try {
      const r = backfillInvoices(db, acct, user.email);
      onSaveDb(r.db);
      onNotify?.(r.errors.length ? `Posted ${r.posted} invoices; ${r.errors.length} failed: ${r.errors.join('; ')}` : `Posted ${r.posted} earlier invoices to the ledger.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center gap-3 text-xs">
      <AlertTriangle className="w-4 h-4 text-amber-500" />
      <span className="flex-1 min-w-[260px] text-[var(--ink)]">
        <b>{legacy.length} invoices</b> were created before the general ledger and are not in balances or statements yet
        {paid ? ` (${paid} are marked paid and will get a receipt into the account you choose)` : ''}.
      </span>
      {paid > 0 && (
        <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={acct} onChange={(qv) => setAcct(qv)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)]">
          {money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
        </QuickSelect>
      )}
      <button onClick={run} className={btnPrimary}>Post them to the ledger</button>
    </div>
  );
};

export const ArReportsView: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = (props) => {
  const { db, onPrint } = props;
  const [tab, setTab] = useState<'balances' | 'aging' | 'statement'>('balances');
  const [kind, setKind] = useState<'all' | 'client' | 'agent'>('all');
  const [asOf, setAsOf] = useState(today());
  const [partyK, setPartyK] = useState('');
  const [from, setFrom] = useState('');
  const [currency, setCurrency] = useState('USD');
  const brand = db.brand || {};

  const balances = partyBalances(db, kind === 'all' ? undefined : kind, asOf).filter((r) => r.fc !== 0);
  const docs = openDocs(db).filter((d) => (kind === 'all' || d.party.kind === kind) && d.date <= asOf);
  // Aging rows per party and currency.
  const aging = new Map<string, { party: ArParty; currency: string; b: number[]; total: number }>();
  for (const d of docs) {
    const k = `${partyKey(d.party)}|${d.currency}`;
    const row = aging.get(k) || { party: d.party, currency: d.currency, b: [0, 0, 0, 0, 0], total: 0 };
    row.b[agingBucket(d.due, asOf)] += d.open;
    row.total += d.open;
    aging.set(k, row);
  }
  const agingRows = [...aging.values()].sort((a, b) => a.party.name.localeCompare(b.party.name));
  const party = findParty(db, partyK);
  const partyCcys = party ? [...new Set(partyBalances(db).filter((r) => partyKey(r.party) === partyKey(party)).map((r) => r.currency))] : [];
  const stmt = party ? partyStatement(db, party, currency, from || undefined, asOf) : null;
  const stmtDocs = party ? openDocs(db, party) : [];

  const statementNode = party && stmt && (
    <div className="p-8 text-[12px] text-black bg-white">
      <div className="flex justify-between items-start border-b-2 border-black pb-3 mb-4">
        <div>
          <div className="text-xl font-extrabold">{brand.name || 'ShipERP'}</div>
          <div className="text-[10px]">{brand.address}</div>
          {brand.tax_no && <div className="text-[10px]">Tax reg. {brand.tax_no}</div>}
        </div>
        <div className="text-right">
          <div className="text-lg font-bold">STATEMENT OF ACCOUNT</div>
          <div>{party.name} ({party.kind})</div>
          <div>{fmtDate(from) || 'Beginning'} to {fmtDate(asOf)} · {currency === 'EGP*' ? 'EGP equivalent' : currency}</div>
        </div>
      </div>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Ref.</th><th>Description</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
        <tbody>
          <tr><td className="py-1" colSpan={5}><i>Opening balance</i></td><td className="text-right font-mono">{fmtMoney(stmt.opening)}</td></tr>
          {stmt.rows.map((r, i) => (
            <tr key={i} className="border-b border-gray-200"><td className="py-1">{fmtDate(r.date)}</td><td className="font-mono">{r.no}</td><td>{r.memo}</td><td className="text-right font-mono">{r.debit ? fmtMoney(r.debit) : ''}</td><td className="text-right font-mono">{r.credit ? fmtMoney(r.credit) : ''}</td><td className="text-right font-mono">{fmtMoney(r.balance)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={3} className="py-1">Closing balance {stmt.closing >= 0 ? '(due to us)' : '(in your favour)'}</td><td className="text-right font-mono">{fmtMoney(stmt.debit)}</td><td className="text-right font-mono">{fmtMoney(stmt.credit)}</td><td className="text-right font-mono">{fmtMoney(stmt.closing)}</td></tr></tfoot>
      </table>
      <p className="text-[10px] mt-6">Please report any difference within 15 days. Amounts in {currency === 'EGP*' ? 'EGP' : currency}.</p>
    </div>
  );

  return (
    <div className="space-y-5">
      <LegacyBackfillBanner {...props} />
      <TabBar active={tab} onChange={(k) => setTab(k as typeof tab)} tabs={[{ key: 'balances', label: 'Balances' }, { key: 'aging', label: 'Aging' }, { key: 'statement', label: 'Statement of account' }]} />
      <div className="flex flex-wrap items-end gap-3">
        {tab !== 'statement' && (
          <label className={labelCls}>
            Show
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputCls}>
              <option value="all">Clients and agents</option><option value="client">Clients</option><option value="agent">Agents</option>
            </select>
          </label>
        )}
        {tab === 'statement' && (
          <>
            <label className={`${labelCls} min-w-[240px]`}>Client / agent<PartySelect db={db} value={partyK} onChange={setPartyK} /></label>
            <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
            <label className={labelCls}>
              Currency
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
                {[...new Set([...partyCcys, 'USD', 'EUR', 'EGP'])].map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="EGP*">All, in EGP</option>
              </select>
            </label>
          </>
        )}
        <label className={labelCls}>As of<DateInput value={asOf} onChange={(e) => setAsOf(e.target.value)} className={inputCls} /></label>
        {tab === 'statement' && statementNode && onPrint && (
          <button onClick={() => onPrint(statementNode)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print statement</button>
        )}
      </div>

      {tab === 'balances' && (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Client / agent</th><th className={thCls}>Kind</th><th className={thCls}>Currency</th><th className={`${thCls} text-right`}>Balance</th><th className={`${thCls} text-right`}>EGP (booked)</th><th /></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {balances.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-[var(--mut)] italic">No open balances.</td></tr>}
              {balances.map((r) => (
                <tr key={`${partyKey(r.party)}|${r.currency}`}>
                  <td className="py-2.5 px-3 font-semibold">{r.party.name}</td>
                  <td className="py-2.5 px-3 capitalize">{r.party.kind}</td>
                  <td className="py-2.5 px-3 font-mono">{r.currency}</td>
                  <td className={`py-2.5 px-3 text-right font-mono font-bold ${r.fc < 0 ? 'text-[var(--ok)]' : ''}`}>{fmtMoney(r.fc)}{r.fc < 0 && <span className="text-[9px] ml-1">advance</span>}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fmtMoney(r.base)}</td>
                  <td className="py-2.5 px-3 text-right"><button className={btnGhost} onClick={() => { setPartyK(partyKey(r.party)); setCurrency(r.currency); setTab('statement'); }}>Statement</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-[var(--ln)] font-extrabold"><td colSpan={4} className="py-2.5 px-3">Total receivables (EGP)</td><td className="py-2.5 px-3 text-right font-mono">{fmtMoney(balances.reduce((s, r) => s + r.base, 0))}</td><td /></tr></tfoot>
          </table>
        </div>
      )}

      {tab === 'aging' && (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Client / agent</th><th className={thCls}>Ccy</th>{AGING_BUCKETS.map((b) => <th key={b} className={`${thCls} text-right`}>{b}</th>)}<th className={`${thCls} text-right`}>Total</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {agingRows.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">Nothing outstanding.</td></tr>}
              {agingRows.map((r) => (
                <tr key={`${partyKey(r.party)}|${r.currency}`}>
                  <td className="py-2.5 px-3 font-semibold">{r.party.name}<div className="text-[10px] text-[var(--mut)] capitalize">{r.party.kind}</div></td>
                  <td className="py-2.5 px-3 font-mono">{r.currency}</td>
                  {r.b.map((v, i) => <td key={i} className={`py-2.5 px-3 text-right font-mono ${i >= 3 && v ? 'text-red-500 font-bold' : ''}`}>{v ? fmtMoney(v) : '—'}</td>)}
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Days past due date (invoice date plus the client's or agent's credit days; cash terms are due on the invoice date). Includes open invoices and debit notes.</p>
        </div>
      )}

      {tab === 'statement' && (
        <div className={cardCls}>
          {!party ? (
            <p className="text-xs text-[var(--mut)] italic m-0">Choose a client or agent.</p>
          ) : (
            <>
              <div className="border border-[var(--ln)] rounded-xl overflow-hidden">{statementNode}</div>
              {stmtDocs.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-sm font-bold text-[var(--ink)] mb-2">Open items</h4>
                  <table className="w-full text-xs">
                    <thead><tr className="text-[var(--mut)] text-left"><th className={thCls}>Document</th><th className={thCls}>Date</th><th className={thCls}>Due</th><th className={`${thCls} text-right`}>Open</th></tr></thead>
                    <tbody>{stmtDocs.map((d) => <tr key={d.id}><td className="py-1 px-3 font-mono">{d.no}</td><td className="py-1 px-3">{fmtDate(d.date)}</td><td className={`py-1 px-3 ${d.due < asOf ? 'text-red-500' : ''}`}>{d.due}</td><td className="py-1 px-3 text-right font-mono">{d.currency} {fmtMoney(d.open)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
