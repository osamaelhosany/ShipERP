import React, { useMemo, useState } from 'react';
import { QuickSelect } from '../components/MasterForm';
import { Check, Download, Lock, Pencil, Plus, Printer, Trash2, X } from 'lucide-react';
import { fmtMoney } from '../utils/ledger';
import { TreasuryRowInput, dayBookCsv, deleteTreasuryRow, editTreasuryRow, isCashBox, postTreasuryRow, treasuryCurrencies, treasuryDayBook, treasuryRowInput } from '../utils/treasury';
import { arParties } from '../utils/receivables';
import { vendorList } from '../utils/payables';
import { fmtDate } from '../utils/dates';
import { DateInput } from '../components/DateInput';
import { LedgerPanelProps, SOURCE_LABELS, accountLabel, btnGhost, btnPrimary, canWriteFinance, cardCls, inputCls, labelCls } from './LedgerPanels';
import { TabBar } from './ReceivablesView';
import { AccountOptions } from './TreasuryViews';

const today = () => new Date().toISOString().slice(0, 10);
const cell = 'border border-[var(--ln)] px-2 py-1.5 align-top';
const head = 'border border-[var(--ln)] px-2 py-2 text-left font-bold uppercase tracking-wide text-[10px] text-[var(--mut)] bg-[var(--sf)] sticky top-0 z-10';
const gridInput = 'w-full min-w-0 bg-transparent border border-[var(--ln)] rounded-md px-1.5 py-1 text-[11px] text-[var(--ink)] focus:outline-none focus:border-[var(--ac)]';

const blank = (date: string, acct: string) => ({ date, acct, employee: '', party: '', vendor: '', counter: '', description: '', ref_id: '', booking_id: '', bl_id: '', debit: '', credit: '' });
type Row = ReturnType<typeof blank>;
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Treasury day book: one Excel-like register per currency, rows typed in place, running balance. */
export const TreasuryDayBook: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, user, selectedBranch, onSaveDb, onNotify, onPrint }) => {
  const canWrite = canWriteFinance(user);
  const currencies = treasuryCurrencies(db);
  const [currency, setCurrency] = useState(currencies[0] || 'EGP');
  const boxes = (db.acct || []).filter((a) => isCashBox(a) && a.currency === currency && a.active !== false);
  const [boxId, setBoxId] = useState('');
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const [q, setQ] = useState('');
  const [r, setR] = useState(blank(today(), boxes[0]?.id || ''));
  const [error, setError] = useState('');
  const [history, setHistory] = useState(false);
  const [editId, setEditId] = useState('');
  const [er, setEr] = useState<Row>(blank(today(), ''));
  const [editError, setEditError] = useState('');
  const [delId, setDelId] = useState('');
  const [delReason, setDelReason] = useState('');
  const branch = selectedBranch;

  const book = useMemo(() => treasuryDayBook(db, { currency, acct: boxId || undefined, from: from || undefined, to: to || undefined, branch, history }), [db, currency, boxId, from, to, branch, history]);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? book.rows.filter((x) => [x.no, x.box, x.employee, x.party, x.vendor, x.account, x.account_type, x.description, x.reference, x.booking, x.bl].join(' ').toLowerCase().includes(needle))
    : book.rows;

  const emps = (db.emps || []).filter((e) => e.status !== 'terminated');
  const parties = arParties(db);
  const vendors = vendorList(db);

  const pickCurrency = (c: string) => {
    setCurrency(c);
    setBoxId('');
    const first = (db.acct || []).find((a) => isCashBox(a) && a.currency === c && a.active !== false);
    setR((x) => ({ ...x, acct: first?.id || '' }));
    setError('');
  };

  const toInput = (v: Row): TreasuryRowInput => {
    const emp = emps.find((e) => e.id === v.employee);
    const [pk, ...pid] = v.party.split('|');
    const party = parties.find((p) => p.kind === pk && p.id === pid.join('|'));
    const vendor = vendors.find((x) => x.id === v.vendor);
    return {
      date: v.date,
      acct: v.acct,
      employee: emp ? { kind: 'employee', id: emp.id, name: emp.name } : undefined,
      party: party ? { kind: party.kind, id: party.id, name: party.name } : undefined,
      vendor: vendor ? { kind: 'vendor', id: vendor.id, name: vendor.name } : undefined,
      counter: v.counter || undefined,
      description: v.description,
      ref_id: v.ref_id,
      booking_id: v.booking_id,
      bl_id: v.bl_id,
      debit: v.debit,
      credit: v.credit,
      branch_id: branch === 'all' ? undefined : branch,
    };
  };

  const post = () => {
    setError('');
    try {
      const { db: next, entry } = postTreasuryRow(db, toInput(r), user.email);
      onSaveDb(next);
      onNotify?.(`${entry.no} posted to the ${currency} day book.`);
      // Keep date and cash box so the next line of the same day is quick to type.
      setR(blank(r.date, r.acct));
    } catch (err) {
      setError(errText(err));
    }
  };

  const startEdit = (entryId: string) => {
    try {
      const v = treasuryRowInput(db, entryId);
      setEr({
        date: v.date,
        acct: v.acct,
        employee: v.employee?.id || '',
        party: v.party ? `${v.party.kind}|${v.party.id}` : '',
        vendor: v.vendor?.id || '',
        counter: v.counter || '',
        description: v.description,
        ref_id: v.ref_id || '',
        booking_id: v.booking_id || '',
        bl_id: v.bl_id || '',
        debit: v.debit || '',
        credit: v.credit || '',
      });
      setEditId(entryId);
      setEditError('');
      setDelId('');
    } catch (err) {
      onNotify?.(errText(err));
    }
  };

  const saveEdit = () => {
    setEditError('');
    try {
      const old = (db.journals || []).find((j) => j.id === editId);
      const { db: next, entry } = editTreasuryRow(db, editId, { ...toInput(er), branch_id: old?.branch_id }, user.email);
      onSaveDb(next);
      onNotify?.(`${old?.no || 'Row'} updated (now ${entry.no}).`);
      setEditId('');
    } catch (err) {
      setEditError(errText(err));
    }
  };

  const confirmDelete = (no: string) => {
    try {
      onSaveDb(deleteTreasuryRow(db, delId, delReason, user.email));
      onNotify?.(`${no} deleted.`);
      setDelId('');
      setDelReason('');
    } catch (err) {
      onNotify?.(errText(err));
    }
  };

  const exportCsv = () => {
    const blob = new Blob([dayBookCsv(book, fmtDate)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `treasury-daybook-${currency}-${from || 'start'}-${to || 'end'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** The input cells of an editable grid line (the new row at the bottom, or a row being edited). */
  const editorCells = (v: Row, set: (v: Row) => void, action: React.ReactNode) => {
    const others = (db.acct || []).filter((a) => !a.is_group && a.active !== false && a.id !== v.acct);
    const box = (db.acct || []).find((a) => a.id === v.acct);
    return (
      <>
        <td className={cell}><DateInput value={v.date} onChange={(e) => set({ ...v, date: e.target.value })} className={gridInput} /></td>
        <td className={cell}><QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'employees' }} value={v.employee} onChange={(qv) => set({ ...v, employee: qv })} className={gridInput}><option value="">—</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</QuickSelect></td>
        <td className={cell}>
          <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={[{ category: 'customers', value: (c) => `client|${c.name}`, label: '+ Add new client…' }, { category: 'agents', value: (a) => `agent|${a.id}` }]} value={v.party} onChange={(qv) => set({ ...v, party: qv })} className={gridInput}>
            <option value="">—</option>
            {(['client', 'agent'] as const).map((k) => {
              const list = parties.filter((p) => p.kind === k);
              return list.length ? <optgroup key={k} label={k === 'client' ? 'Clients' : 'Agents'}>{list.map((p) => <option key={`${p.kind}|${p.id}`} value={`${p.kind}|${p.id}`}>{p.name}</option>)}</optgroup> : null;
            })}
          </QuickSelect>
        </td>
        <td className={cell}><QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'vendors' }} value={v.vendor} onChange={(qv) => set({ ...v, vendor: qv })} className={gridInput}><option value="">—</option>{vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</QuickSelect></td>
        <td className={cell}><QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts' }} value={v.counter} onChange={(qv) => set({ ...v, counter: qv })} className={gridInput}><option value="">Auto (party's account)</option><AccountOptions accounts={others} /></QuickSelect></td>
        <td className={cell}><input value={v.description} onChange={(e) => set({ ...v, description: e.target.value })} placeholder="Description *" className={gridInput} /></td>
        <td className={cell}><QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'references' }} value={v.ref_id} onChange={(qv) => set({ ...v, ref_id: qv })} className={gridInput}><option value="">—</option>{(db.refs || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}</QuickSelect></td>
        <td className={cell}>
          <select value={v.booking_id} onChange={(e) => { const b = (db.bookings || []).find((x) => x.id === e.target.value); set({ ...v, booking_id: e.target.value, ref_id: v.ref_id || b?.ref_id || '' }); }} className={gridInput}>
            <option value="">—</option>{(db.bookings || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}
          </select>
        </td>
        <td className={cell}>
          <select value={v.bl_id} onChange={(e) => { const b = (db.bls || []).find((x) => x.id === e.target.value); set({ ...v, bl_id: e.target.value, booking_id: v.booking_id || b?.booking_id || '', ref_id: v.ref_id || b?.ref_id || '' }); }} className={gridInput}>
            <option value="">—</option>{(db.bls || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}
          </select>
        </td>
        <td className={cell}><input type="number" step="0.01" min="0" value={v.debit} onChange={(e) => set({ ...v, debit: e.target.value, credit: e.target.value ? '' : v.credit })} placeholder="In" className={`${gridInput} text-right font-mono`} /></td>
        <td className={cell}><input type="number" step="0.01" min="0" value={v.credit} onChange={(e) => set({ ...v, credit: e.target.value, debit: e.target.value ? '' : v.debit })} placeholder="Out" className={`${gridInput} text-right font-mono`} /></td>
        <td className={cell}><QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'bank_accounts', initial: { type: 'cash', currency }, label: '+ Add new cash box…' }} value={v.acct} onChange={(qv) => set({ ...v, acct: qv })} title="Cash box" className={gridInput}>{boxes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</QuickSelect></td>
        <td className={`${cell} text-center font-semibold`}>{box?.currency || currency}</td>
        <td className={`${cell} text-center whitespace-nowrap`}>{action}</td>
      </>
    );
  };

  const enterTo = (fn: () => void, cancel?: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && cancel) cancel();
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault();
      fn();
    }
  };

  // Rows with a subtotal line after each day.
  const body: React.ReactNode[] = [];
  shown.forEach((x, i) => {
    if (x.entry_id && x.entry_id === editId) {
      body.push(
        <tr key={x.id} className="bg-amber-500/10" onKeyDown={enterTo(saveEdit, () => setEditId(''))}>
          {editorCells(er, setEr, (
            <span className="inline-flex gap-1">
              <button onClick={saveEdit} title="Save (Enter)" data-save-row className={btnPrimary}><Check className="w-3 h-3" /></button>
              <button onClick={() => setEditId('')} title="Cancel (Esc)" className={btnGhost}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </tr>
      );
      if (editError) body.push(<tr key={`${x.id}-err`}><td colSpan={14} className={`${cell} text-xs font-semibold text-red-500`}>{editError}</td></tr>);
    } else {
      const gone = x.status !== 'posted';
      body.push(
        <tr key={x.id} className={`hover:bg-[var(--ln)]/10 ${gone ? 'opacity-60' : ''} ${x.status === 'deleted' ? 'line-through' : ''}`}>
          <td className={`${cell} whitespace-nowrap`}>{fmtDate(x.date)}<div className="text-[9px] font-mono text-[var(--mut)]">{x.no}</div></td>
          <td className={cell}>{x.employee}</td>
          <td className={cell}>{x.party}</td>
          <td className={cell}>{x.vendor}</td>
          <td className={cell}><div className="font-semibold">{x.account_type}</div><div className="text-[9px] text-[var(--mut)]">{x.account}</div></td>
          <td className={cell}>{x.description}<div className="text-[9px] text-[var(--mut)]">{[SOURCE_LABELS[x.source] || x.source, boxId ? '' : x.box].filter(Boolean).join(' · ')}</div></td>
          <td className={`${cell} font-mono text-[10px] whitespace-nowrap`}>{x.reference}</td>
          <td className={`${cell} font-mono text-[10px] whitespace-nowrap`}>{x.booking}</td>
          <td className={`${cell} font-mono text-[10px] whitespace-nowrap`}>{x.bl}</td>
          <td className={`${cell} text-right font-mono text-[var(--ok)]`}>{x.debit ? fmtMoney(x.debit) : ''}</td>
          <td className={`${cell} text-right font-mono text-red-400`}>{x.credit ? fmtMoney(x.credit) : ''}</td>
          <td className={`${cell} text-right font-mono font-semibold ${x.balance < 0 ? 'text-red-500' : ''}`}>{fmtMoney(x.balance)}</td>
          <td className={`${cell} text-center`}>{x.currency}</td>
          <td className={`${cell} text-center whitespace-nowrap`}>
            {canWrite && !x.locked && x.entry_id ? (
              <span className="inline-flex gap-1">
                <button title="Edit row" data-edit-row onClick={() => startEdit(x.entry_id!)} className={btnGhost}><Pencil className="w-3 h-3" /></button>
                <button title="Delete row" data-delete-row onClick={() => { setDelId(x.entry_id!); setDelReason(''); setEditId(''); }} className={btnGhost}><Trash2 className="w-3 h-3 text-red-500" /></button>
              </span>
            ) : canWrite && !gone ? (
              <span title={x.locked} className="inline-flex text-[var(--mut)] cursor-help"><Lock className="w-3 h-3" /></span>
            ) : null}
          </td>
        </tr>
      );
      if (x.entry_id && x.entry_id === delId)
        body.push(
          <tr key={`${x.id}-del`} className="bg-red-500/10" onKeyDown={enterTo(() => confirmDelete(x.no), () => setDelId(''))}>
            <td className={cell} colSpan={14}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-red-500">Delete {x.no}?</span>
                <span className="text-[var(--mut)]">It is reversed on its own date and kept in the audit log.</span>
                <input value={delReason} onChange={(e) => setDelReason(e.target.value)} placeholder="Reason (optional)" className={`${gridInput} !w-64`} autoFocus />
                <button onClick={() => confirmDelete(x.no)} data-confirm-delete className={`${btnPrimary} !bg-red-600`}>Delete</button>
                <button onClick={() => setDelId('')} className={btnGhost}>Cancel</button>
              </div>
            </td>
          </tr>
        );
    }
    const last = i === shown.length - 1 || shown[i + 1].date !== x.date;
    if (last && !needle) {
      const d = book.days.find((y) => y.date === x.date);
      if (d)
        body.push(
          <tr key={`day-${x.date}`} className="bg-[var(--ln)]/15 font-bold">
            <td className={cell} colSpan={9}>Total {fmtDate(x.date)}</td>
            <td className={`${cell} text-right font-mono`}>{fmtMoney(d.debit)}</td>
            <td className={`${cell} text-right font-mono`}>{fmtMoney(d.credit)}</td>
            <td className={`${cell} text-right font-mono`}>{fmtMoney(d.closing)}</td>
            <td className={`${cell} text-center`}>{currency}</td>
            <td className={cell} />
          </tr>
        );
    }
  });

  const boxName = boxId ? accountLabel((db.acct || []).find((a) => a.id === boxId)!) : `All ${currency} cash boxes`;
  const printNode = (
    <div className="p-6 text-[9px] text-black bg-white">
      <div className="flex justify-between border-b-2 border-black pb-2 mb-3">
        <div><div className="text-lg font-extrabold">{db.brand?.name || 'ShipERP'}</div><div className="text-[10px]">Treasury day book</div></div>
        <div className="text-right"><div className="text-sm font-bold">{boxName}</div><div>{fmtDate(from) || 'Beginning'} to {fmtDate(to)} · {currency}</div></div>
      </div>
      <table className="w-full border-collapse [&_td]:border [&_td]:border-gray-300 [&_td]:px-1 [&_td]:py-0.5 [&_th]:border [&_th]:border-gray-400 [&_th]:px-1 [&_th]:bg-gray-100">
        <thead><tr className="text-left"><th className="py-1">Date</th><th>Employee</th><th>Client / agent</th><th>Vendor</th><th>Account type</th><th>Description</th><th>Ref.</th><th>Booking</th><th>B/L</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th><th>Cur.</th></tr></thead>
        <tbody>
          <tr><td colSpan={11} className="py-1 italic">Opening balance</td><td className="text-right font-mono">{fmtMoney(book.opening)}</td><td>{currency}</td></tr>
          {book.rows.map((x) => (
            <tr key={x.id} className="border-b border-gray-200 align-top">
              <td className="py-0.5 whitespace-nowrap">{fmtDate(x.date)}</td><td>{x.employee}</td><td>{x.party}</td><td>{x.vendor}</td><td>{x.account_type}</td><td>{x.description}</td><td>{x.reference}</td><td>{x.booking}</td><td>{x.bl}</td>
              <td className="text-right font-mono">{x.debit ? fmtMoney(x.debit) : ''}</td><td className="text-right font-mono">{x.credit ? fmtMoney(x.credit) : ''}</td><td className="text-right font-mono">{fmtMoney(x.balance)}</td><td>{x.currency}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={9} className="py-1">Totals / closing balance</td><td className="text-right font-mono">{fmtMoney(book.debit)}</td><td className="text-right font-mono">{fmtMoney(book.credit)}</td><td className="text-right font-mono">{fmtMoney(book.closing)}</td><td>{currency}</td></tr></tfoot>
      </table>
    </div>
  );

  if (!currencies.length) return <div className={cardCls}><p className="text-xs italic text-[var(--mut)] m-0">No cash box in the chart of accounts. Add an account of type Cash first.</p></div>;

  return (
    <div className="space-y-4">
      <TabBar active={currency} onChange={pickCurrency} tabs={currencies.map((c) => ({ key: c, label: `${c} day book` }))} />
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${labelCls} min-w-[220px]`}>Cash box<select value={boxId} onChange={(e) => setBoxId(e.target.value)} className={inputCls}><option value="">All {currency} cash boxes</option>{boxes.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
        <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
        <label className={labelCls}>To<DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
        <label className={`${labelCls} min-w-[200px]`}>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, description, B/L…" className={inputCls} /></label>
        {onPrint && <button onClick={() => onPrint(printNode)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print</button>}
        <button onClick={exportCsv} className={`${btnGhost} mb-0.5`}><Download className="w-3.5 h-3.5 inline" /> Excel (CSV)</button>
        <label className="flex items-center gap-1.5 text-xs text-[var(--ink)] mb-2 cursor-pointer"><input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /> Show edited and deleted rows</label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Opening balance', book.opening, ''],
          ['Debit (money in)', book.debit, 'text-[var(--ok)]'],
          ['Credit (money out)', book.credit, 'text-red-400'],
          ['Closing balance', book.closing, book.closing < 0 ? 'text-red-500' : ''],
        ].map(([l, v, c]) => (
          <div key={l as string} className={`${cardCls} !p-3`}><div className="text-[10px] uppercase font-bold text-[var(--mut)]">{l}</div><div className={`text-lg font-mono font-bold ${c}`}>{fmtMoney(v as number)} <span className="text-[10px] text-[var(--mut)]">{currency}</span></div></div>
        ))}
      </div>

      <div className={`${cardCls} !p-0 overflow-auto max-h-[70vh]`}>
        <table className="w-full text-[11px] border-collapse min-w-[1280px]">
          <thead>
            <tr>
              <th className={`${head} w-[110px]`}>Date</th><th className={head}>Employee</th><th className={head}>Client / agent</th><th className={head}>Vendor</th><th className={`${head} w-[170px]`}>Account type</th><th className={`${head} w-[200px]`}>Description</th><th className={head}>Reference</th><th className={head}>Booking no.</th><th className={head}>B/L no.</th><th className={`${head} text-right w-[100px]`}>Debit</th><th className={`${head} text-right w-[100px]`}>Credit</th><th className={`${head} text-right w-[110px]`}>Balance</th><th className={`${head} w-[60px]`}>Currency</th><th className={`${head} w-[40px]`} />
            </tr>
          </thead>
          <tbody>
            <tr className="italic bg-[var(--ln)]/10">
              <td className={cell}>{fmtDate(from) || ''}</td>
              <td className={cell} colSpan={8}>Opening balance{boxId ? '' : ` (all ${currency} cash boxes)`}</td>
              <td className={cell} /><td className={cell} />
              <td className={`${cell} text-right font-mono font-bold`}>{fmtMoney(book.opening)}</td>
              <td className={`${cell} text-center`}>{currency}</td><td className={cell} />
            </tr>
            {body.length ? body : <tr><td className={`${cell} italic text-[var(--mut)]`} colSpan={14}>{needle ? 'No row matches the search.' : 'No movement in this period.'}</td></tr>}
          </tbody>
          {canWrite && (
            <tfoot onKeyDown={enterTo(post)}>
              <tr className="bg-[var(--ac)]/5">
                {editorCells(r, setR, <button onClick={post} title="Post row (Enter)" data-post-row className={btnPrimary}><Plus className="w-3 h-3" /></button>)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
      <p className="text-[10px] text-[var(--mut)] m-0">
        Type a row in the last line and press Enter. Debit is money into the cash box, credit is money out; the balance column of the new line picks the cash box. With
        account type on Auto, the row posts to the party's control account (vendor: payables, client or agent: receivables, employee: custodies) as an on-account movement; use
        Receipts, Bill payments or Custodies when the amount must be matched to an invoice, bill or custody. Use the pencil to edit a row in place and the bin to delete it: the
        old entry is reversed on its own date and the change is kept in the audit log ("Show edited and deleted rows" brings that history back). Rows posted from other screens
        (receipts, bill payments, custodies, cheques) show a lock: change those in their own screen. Bank-reconciled rows are locked too.
      </p>
    </div>
  );
};
