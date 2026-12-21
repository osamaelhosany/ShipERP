import React, { useEffect, useMemo, useState } from 'react';
import { AvailableBalance } from '../components/AvailableBalance';
import { QuickSelect } from '../components/MasterForm';
import { ShipERPDatabase, User } from '../types/erp';
import { fromMinor, toMinor } from '../utils/calculations';
import { BASE_CCY, LedgerError, fmtMoney, fxRate, isMoneyAccount } from '../utils/ledger';
import { backfillBills, billVendor, openBills, recordBillPayment, vendorBalances, vendorList, vendorStatement, voidBillPayment } from '../utils/payables';
import { AGING_BUCKETS, agingBucket } from '../utils/receivables';
import { LedgerPanelProps, accountLabel, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls, thCls } from './LedgerPanels';
import { TabBar } from './ReceivablesView';
import { AlertTriangle, Ban, Printer, Wallet, X } from 'lucide-react';
import { paymentPrint } from '../components/documents/PrintLayoutDocs';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';
import { Letterhead } from '../components/documents/Letterhead';
import { docBrand } from '../components/documents/docHeaders';

const today = () => new Date().toISOString().slice(0, 10);

/** Vendor picker. With user + onSaveDb it also offers "+ Add new vendor…" (saved to All categories › Vendors). */
export const VendorSelect: React.FC<{ db: ShipERPDatabase; value: string; onChange: (id: string) => void; user?: User; onSaveDb?: (db: ShipERPDatabase) => void; onNotify?: (msg: string) => void }> = ({ db, value, onChange, user, onSaveDb, onNotify }) => {
  const options = (
    <>
      <option value="">Select vendor…</option>
      {vendorList(db).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
    </>
  );
  if (!user || !onSaveDb)
    return <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>{options}</select>;
  return (
    <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'vendors' }} value={value} onChange={(v) => onChange(v)} className={inputCls}>
      {options}
    </QuickSelect>
  );
};

/* ===================================================================== Pay bills */

export const BillPaymentForm: React.FC<LedgerPanelProps & { initialVendor?: string; initialBillId?: string; onDone?: () => void; onPosted?: (id: string) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, initialVendor, initialBillId, onDone, onPosted }) => {
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group && a.active !== false);
  const [vendorId, setVendorId] = useState(initialVendor || '');
  const [date, setDate] = useState(today());
  const [acct, setAcct] = useState(money[0]?.id || '');
  const [method, setMethod] = useState<'transfer' | 'cash' | 'cheque'>('transfer');
  const [notes, setNotes] = useState('');
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const vendor = vendorList(db).find((v) => v.id === vendorId);
  const docs = useMemo(() => (vendorId ? openBills(db, vendorId).filter((x) => !x.bill.legacy_gl) : []), [db, vendorId]);
  const account = money.find((a) => a.id === acct);

  useEffect(() => {
    if (!initialBillId) return;
    const d = docs.find((x) => x.bill.id === initialBillId);
    if (d) setAlloc({ [d.bill.id]: fromMinor(d.open) });
  }, [initialBillId, docs.length]);

  const suggested = useMemo(() => {
    if (!account) return 0;
    const r = fxRate(db, account.currency, date) || 1;
    return docs.reduce((s, d) => {
      const a = toMinor(alloc[d.bill.id] || 0);
      if (!a) return s;
      return s + (d.bill.currency === account.currency ? a : Math.round((a * (fxRate(db, d.bill.currency, date) || 1)) / r));
    }, 0);
  }, [alloc, docs, account, date]);
  useEffect(() => setAmount(suggested ? fromMinor(suggested) : ''), [suggested]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!vendor) return setError('Choose the vendor.');
    try {
      const { db: next, payment } = recordBillPayment(
        db,
        { date, vendor, acct, amount, method, notes: notes || undefined, branch_id: selectedBranch === 'all' ? undefined : selectedBranch, allocations: Object.entries(alloc).map(([doc_id, a]) => ({ doc_id, amount: a })) },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`Payment ${payment.no} posted: ${payment.currency} ${payment.amount} to ${vendor.name}.`);
      setAlloc({});
      setNotes('');
      onPosted?.(payment.id);
      onDone?.();
    } catch (err) {
      setError(err instanceof LedgerError ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-3`}>
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2"><Wallet className="w-4 h-4 text-[var(--ac)]" /> Pay bills</h3>
        {onDone && <button type="button" onClick={onDone} className={btnGhost}><X className="w-3.5 h-3.5 inline" /> Close</button>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <label className={`${labelCls} sm:col-span-2`}>Vendor *<VendorSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} value={vendorId} onChange={(v) => { setVendorId(v); setAlloc({}); }} /></label>
        <label className={labelCls}>Date<DateInput value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></label>
        <label className={labelCls}>
          Paid from *
          <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={[{ category: 'bank_accounts', initial: { type: 'bank' } }, { category: 'bank_accounts', initial: { type: 'cash' }, label: '+ Add new cash box…' }]} value={acct} onChange={(qv) => setAcct(qv)} className={inputCls}>
            {money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </QuickSelect>
          <AvailableBalance db={db} acct={account} amount={amount} />
        </label>
        <label className={labelCls}>
          Method
          <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className={inputCls}>
            <option value="transfer">Bank transfer</option><option value="cash">Cash</option><option value="cheque">Cheque (cleared)</option>
          </select>
        </label>
      </div>
      {vendor && (
        <table className="w-full text-xs">
          <thead><tr className="text-[var(--mut)] text-left border-b border-[var(--ln)]"><th className={thCls}>Bill</th><th className={thCls}>Date</th><th className={thCls}>Due</th><th className={`${thCls} text-right`}>Amount</th><th className={`${thCls} text-right`}>Open</th><th className={`${thCls} text-right w-36`}>Pay</th></tr></thead>
          <tbody className="divide-y divide-[var(--ln)]">
            {docs.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-[var(--mut)] italic">No open bills. The amount will be recorded as an advance to the vendor.</td></tr>}
            {docs.map(({ bill: b, open, due }) => (
              <tr key={b.id}>
                <td className="py-1.5 px-3 font-mono font-bold">{b.no}</td>
                <td className="py-1.5 px-3">{fmtDate(b.bill_date)}</td>
                <td className={`py-1.5 px-3 ${due < date ? 'text-red-500 font-semibold' : ''}`}>{fmtDate(due)}</td>
                <td className="py-1.5 px-3 text-right font-mono">{b.currency} {fmtMoney(toMinor(b.amount))}</td>
                <td className="py-1.5 px-3 text-right font-mono font-bold">{fmtMoney(open)}</td>
                <td className="py-1.5 px-3 text-right">
                  <div className="flex items-center gap-1 justify-end">
                    <input type="number" step="0.01" min="0" value={alloc[b.id] || ''} onChange={(e) => setAlloc((a) => ({ ...a, [b.id]: e.target.value }))} className="w-24 px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-right font-mono" />
                    <button type="button" onClick={() => setAlloc((a) => ({ ...a, [b.id]: fromMinor(open) }))} className="text-[10px] text-[var(--ac)] font-bold cursor-pointer">Full</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <label className={labelCls}>Amount paid ({account?.currency || BASE_CCY}) *<input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inputCls} font-mono`} required /></label>
        <label className={`${labelCls} sm:col-span-2`}>Notes / bank reference<input value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} /></label>
        <button type="submit" className={`${btnPrimary} py-2.5`}>Post payment</button>
      </div>
      <p className="text-[10px] text-[var(--mut)] m-0">Each bill is cleared at its booked rate; the difference to today's rate goes to FX gains / losses. Unallocated money is an advance to the vendor.</p>
      {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
    </form>
  );
};

export const BillPaymentsList: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, onPrint }) => {
  const canWrite = canWriteFinance(user);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const accById = new Map((db.acct || []).map((a) => [a.id, a]));
  const billNo = (id: string) => (db.bills || []).find((b) => b.id === id)?.no || id;
  const list = (db.billpays || []).filter((p) => selectedBranch === 'all' || !p.branch_id || p.branch_id === selectedBranch);
  return (
    <div className={cardCls}>
      <h3 className="text-base font-bold text-[var(--ink)] mt-0 mb-3">Bill payments ({list.length})</h3>
      <table className="w-full text-left text-xs border-collapse">
        <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>No.</th><th className={thCls}>Date</th><th className={thCls}>Vendor</th><th className={thCls}>From</th><th className={thCls}>Bills</th><th className={`${thCls} text-right`}>Amount</th><th className={`${thCls} text-right`}>Actions</th></tr></thead>
        <tbody className="divide-y divide-[var(--ln)]">
          {list.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-[var(--mut)] italic">No payments yet.</td></tr>}
          {list.map((p) => (
            <tr key={p.id} className={p.status === 'void' ? 'opacity-50' : ''}>
              <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{p.no}</td>
              <td className="py-2.5 px-3">{fmtDate(p.date)}</td>
              <td className="py-2.5 px-3 font-semibold">{p.vendor_name}</td>
              <td className="py-2.5 px-3">{accountLabel(accById.get(p.acct))}</td>
              <td className="py-2.5 px-3 text-[11px]">{p.allocations.map((a) => `${billNo(a.doc_id)} (${a.amount})`).join(', ') || <span className="text-[var(--mut)]">Advance</span>}</td>
              <td className="py-2.5 px-3 text-right font-mono font-bold">{p.currency} {fmtMoney(toMinor(p.amount))}</td>
              <td className="py-2.5 px-3 text-right"><span className="inline-flex items-center justify-end gap-1.5">
                {onPrint && <button onClick={() => onPrint(paymentPrint(db, p))} className={btnGhost} title="Print payment voucher"><Printer className="w-3 h-3 inline" /> Print</button>}
                {p.status !== 'posted' ? <span className="text-[10px] font-bold text-red-400">VOID</span> : !canWrite ? null : voidId === p.id ? (
                  <span className="inline-flex items-center gap-1">
                    <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="px-2 py-1 border border-[var(--ln)] rounded bg-[var(--sf)] text-[11px] w-28" />
                    <button onClick={() => { try { onSaveDb(voidBillPayment(db, p.id, reason, user.email)); onNotify?.(`${p.no} voided.`); setVoidId(null); } catch (e) { onNotify?.(e instanceof Error ? e.message : String(e)); } }} className="px-2 py-1 rounded bg-red-500 text-white text-[10px] font-bold cursor-pointer">Void</button>
                    <button onClick={() => setVoidId(null)} className="p-1 cursor-pointer text-[var(--mut)]"><X className="w-3.5 h-3.5" /></button>
                  </span>
                ) : (
                  <button onClick={() => { setVoidId(p.id); setReason(''); }} className={btnGhost}><Ban className="w-3 h-3 inline" /> Void</button>
                )}
              </span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ===================================================================== Vendor reports */

const LegacyBillsBanner: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const legacy = (db.bills || []).filter((b) => b.legacy_gl);
  const money = (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group);
  const [acct, setAcct] = useState(money[0]?.id || '');
  if (!legacy.length || !canWriteFinance(user)) return null;
  const run = () => {
    try {
      const r = backfillBills(db, acct, user.email);
      onSaveDb(r.db);
      onNotify?.(r.errors.length ? `Posted ${r.posted} bills; ${r.errors.length} failed: ${r.errors.join('; ')}` : `Posted ${r.posted} earlier bills to the ledger.`);
    } catch (e) {
      onNotify?.(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center gap-3 text-xs">
      <AlertTriangle className="w-4 h-4 text-amber-500" />
      <span className="flex-1 min-w-[260px] text-[var(--ink)]"><b>{legacy.length} vendor bills</b> were created before the general ledger. Paid ones get a payment from the account they were paid from (or the one you choose).</span>
      <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'bank' } }} value={acct} onChange={(qv) => setAcct(qv)} className="px-2 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)]">{money.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</QuickSelect>
      <button onClick={run} className={btnPrimary}>Post them to the ledger</button>
    </div>
  );
};

export const ApReportsView: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = (props) => {
  const { db, onPrint } = props;
  const [tab, setTab] = useState<'balances' | 'aging' | 'statement'>('balances');
  const [asOf, setAsOf] = useState(today());
  const [vendorId, setVendorId] = useState('');
  const [from, setFrom] = useState('');
  const [currency, setCurrency] = useState('USD');
  const balances = vendorBalances(db, asOf).filter((r) => r.fc !== 0);
  const aging = new Map<string, { name: string; currency: string; b: number[]; total: number }>();
  for (const { bill, open, due } of openBills(db)) {
    if (bill.bill_date > asOf) continue;
    const v = billVendor(bill);
    const k = `${v.id}|${bill.currency}`;
    const r = aging.get(k) || { name: v.name, currency: bill.currency, b: [0, 0, 0, 0, 0], total: 0 };
    r.b[agingBucket(due, asOf)] += open;
    r.total += open;
    aging.set(k, r);
  }
  const vendor = vendorList(db).find((v) => v.id === vendorId);
  const stmt = vendor ? vendorStatement(db, vendor.id, currency, from || undefined, asOf) : null;
  const node = vendor && stmt && (
    <div className="p-8 text-[12px] text-black bg-white">
      <Letterhead brand={docBrand(db, 'statement')} title="Vendor statement">
        <div>{vendor.name}</div><div>{fmtDate(from) || 'Beginning'} to {fmtDate(asOf)} · {currency === 'EGP*' ? 'EGP equivalent' : currency}</div>
      </Letterhead>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Ref.</th><th>Description</th><th className="text-right">Paid (Dr)</th><th className="text-right">Billed (Cr)</th><th className="text-right">Balance</th></tr></thead>
        <tbody>
          <tr><td className="py-1" colSpan={5}><i>Opening balance</i></td><td className="text-right font-mono">{fmtMoney(stmt.opening)}</td></tr>
          {stmt.rows.map((r, i) => <tr key={i} className="border-b border-gray-200"><td className="py-1">{fmtDate(r.date)}</td><td className="font-mono">{r.no}</td><td>{r.memo}</td><td className="text-right font-mono">{r.debit ? fmtMoney(r.debit) : ''}</td><td className="text-right font-mono">{r.credit ? fmtMoney(r.credit) : ''}</td><td className="text-right font-mono">{fmtMoney(r.balance)}</td></tr>)}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={3} className="py-1">Closing balance {stmt.closing >= 0 ? '(we owe)' : '(advance with vendor)'}</td><td className="text-right font-mono">{fmtMoney(stmt.debit)}</td><td className="text-right font-mono">{fmtMoney(stmt.credit)}</td><td className="text-right font-mono">{fmtMoney(stmt.closing)}</td></tr></tfoot>
      </table>
    </div>
  );
  return (
    <div className="space-y-5">
      <LegacyBillsBanner {...props} />
      <TabBar active={tab} onChange={(k) => setTab(k as typeof tab)} tabs={[{ key: 'balances', label: 'Balances' }, { key: 'aging', label: 'Aging' }, { key: 'statement', label: 'Vendor statement' }]} />
      <div className="flex flex-wrap items-end gap-3">
        {tab === 'statement' && (
          <>
            <label className={`${labelCls} min-w-[240px]`}>Vendor<VendorSelect db={db} value={vendorId} onChange={setVendorId} /></label>
            <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
            <label className={labelCls}>Currency<select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>{['USD', 'EUR', 'EGP'].map((c) => <option key={c}>{c}</option>)}<option value="EGP*">All, in EGP</option></select></label>
          </>
        )}
        <label className={labelCls}>As of<DateInput value={asOf} onChange={(e) => setAsOf(e.target.value)} className={inputCls} /></label>
        {tab === 'statement' && node && onPrint && <button onClick={() => onPrint(node)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print statement</button>}
      </div>
      {tab === 'balances' && (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Vendor</th><th className={thCls}>Currency</th><th className={`${thCls} text-right`}>We owe</th><th className={`${thCls} text-right`}>EGP (booked)</th><th /></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {balances.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[var(--mut)] italic">No open vendor balances.</td></tr>}
              {balances.map((r) => (
                <tr key={`${r.vendor.id}|${r.currency}`}>
                  <td className="py-2.5 px-3 font-semibold">{r.vendor.name}</td>
                  <td className="py-2.5 px-3 font-mono">{r.currency}</td>
                  <td className={`py-2.5 px-3 text-right font-mono font-bold ${r.fc < 0 ? 'text-[var(--ok)]' : ''}`}>{fmtMoney(r.fc)}{r.fc < 0 && <span className="text-[9px] ml-1">advance</span>}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fmtMoney(r.base)}</td>
                  <td className="py-2.5 px-3 text-right"><button className={btnGhost} onClick={() => { setVendorId(r.vendor.id); setCurrency(r.currency); setTab('statement'); }}>Statement</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-[var(--ln)] font-extrabold"><td colSpan={3} className="py-2.5 px-3">Total payables (EGP)</td><td className="py-2.5 px-3 text-right font-mono">{fmtMoney(balances.reduce((s, r) => s + r.base, 0))}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
      {tab === 'aging' && (
        <div className={cardCls}>
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-[var(--ln)] text-[var(--mut)]"><th className={thCls}>Vendor</th><th className={thCls}>Ccy</th>{AGING_BUCKETS.map((b) => <th key={b} className={`${thCls} text-right`}>{b}</th>)}<th className={`${thCls} text-right`}>Total</th></tr></thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {aging.size === 0 && <tr><td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">No open bills.</td></tr>}
              {[...aging.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, r]) => (
                <tr key={k}>
                  <td className="py-2.5 px-3 font-semibold">{r.name}</td>
                  <td className="py-2.5 px-3 font-mono">{r.currency}</td>
                  {r.b.map((v, i) => <td key={i} className={`py-2.5 px-3 text-right font-mono ${i >= 3 && v ? 'text-red-500 font-bold' : ''}`}>{v ? fmtMoney(v) : '—'}</td>)}
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{fmtMoney(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-[var(--mut)] mt-3 mb-0">Days past the bill due date.</p>
        </div>
      )}
      {tab === 'statement' && <div className={cardCls}>{node ? <div className="border border-[var(--ln)] rounded-xl overflow-hidden">{node}</div> : <p className="text-xs text-[var(--mut)] italic m-0">Choose a vendor.</p>}</div>}
    </div>
  );
};
