import React, { useMemo, useState } from 'react';
import { Download, Plus, Printer, Undo2 } from 'lucide-react';
import { LedgerError, fmtMoney, reverseEntry } from '../utils/ledger';
import { DayBookRow, Party, dayBookCsv, isCashBox, postTreasuryRow, treasuryCurrencies, treasuryDayBook } from '../utils/treasury';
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
  const branch = selectedBranch;

  const book = useMemo(() => treasuryDayBook(db, { currency, acct: boxId || undefined, from: from || undefined, to: to || undefined, branch }), [db, currency, boxId, from, to, branch]);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? book.rows.filter((x) => [x.no, x.box, x.employee, x.party, x.vendor, x.account, x.account_type, x.description, x.reference, x.booking, x.bl].join(' ').toLowerCase().includes(needle))
    : book.rows;

  const emps = (db.emps || []).filter((e) => e.status !== 'terminated');
  const parties = arParties(db);
  const vendors = vendorList(db);
  const counterAccts = (db.acct || []).filter((a) => !a.is_group && a.active !== false && a.id !== r.acct);
  const rowBox = (db.acct || []).find((a) => a.id === r.acct);

  const pickCurrency = (c: string) => {
    setCurrency(c);
    setBoxId('');
    const first = (db.acct || []).find((a) => isCashBox(a) && a.currency === c && a.active !== false);
    setR((x) => ({ ...x, acct: first?.id || '' }));
    setError('');
  };

  const post = () => {
    setError('');
    try {
      const emp = emps.find((e) => e.id === r.employee);
      const [pk, ...pid] = r.party.split('|');
      const party = parties.find((p) => p.kind === pk && p.id === pid.join('|'));
      const vendor = vendors.find((v) => v.id === r.vendor);
      const { db: next, entry } = postTreasuryRow(
        db,
        {
          date: r.date,
          acct: r.acct,
          employee: emp ? ({ kind: 'employee', id: emp.id, name: emp.name } as Party) : undefined,
          party: party ? { kind: party.kind, id: party.id, name: party.name } : undefined,
          vendor: vendor ? { kind: 'vendor', id: vendor.id, name: vendor.name } : undefined,
          counter: r.counter || undefined,
          description: r.description,
          ref_id: r.ref_id,
          booking_id: r.booking_id,
          bl_id: r.bl_id,
          debit: r.debit,
          credit: r.credit,
          branch_id: branch === 'all' ? undefined : branch,
        },
        user.email
      );
      onSaveDb(next);
      onNotify?.(`${entry.no} posted to the ${currency} day book.`);
      // Keep date and cash box so the next line of the same day is quick to type.
      setR(blank(r.date, r.acct));
    } catch (err) {
      setError(err instanceof LedgerError || err instanceof Error ? err.message : String(err));
    }
  };

  const reverse = (row: DayBookRow) => {
    if (!row.entry_id) return;
    const reason = window.prompt(`Reverse ${row.no}? Enter the reason:`);
    if (!reason?.trim()) return;
    try {
      const { db: next, entry } = reverseEntry(db, row.entry_id, reason.trim(), user.email, today());
      onSaveDb(next);
      onNotify?.(`${row.no} reversed by ${entry.no}.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : String(err));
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

  // Rows with a subtotal line after each day.
  const body: React.ReactNode[] = [];
  shown.forEach((x, i) => {
    body.push(
      <tr key={x.id} className="hover:bg-[var(--ln)]/10">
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
        <td className={`${cell} text-center`}>{canWrite && x.reversible && <button title="Reverse this row" className={btnGhost} onClick={() => reverse(x)}><Undo2 className="w-3 h-3" /></button>}</td>
      </tr>
    );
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

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault();
      post();
    }
  };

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
            <tfoot onKeyDown={onKey}>
              <tr className="bg-[var(--ac)]/5">
                <td className={cell}><DateInput value={r.date} onChange={(e) => setR({ ...r, date: e.target.value })} className={gridInput} /></td>
                <td className={cell}><select value={r.employee} onChange={(e) => setR({ ...r, employee: e.target.value })} className={gridInput}><option value="">—</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></td>
                <td className={cell}>
                  <select value={r.party} onChange={(e) => setR({ ...r, party: e.target.value })} className={gridInput}>
                    <option value="">—</option>
                    {(['client', 'agent'] as const).map((k) => {
                      const list = parties.filter((p) => p.kind === k);
                      return list.length ? <optgroup key={k} label={k === 'client' ? 'Clients' : 'Agents'}>{list.map((p) => <option key={`${p.kind}|${p.id}`} value={`${p.kind}|${p.id}`}>{p.name}</option>)}</optgroup> : null;
                    })}
                  </select>
                </td>
                <td className={cell}><select value={r.vendor} onChange={(e) => setR({ ...r, vendor: e.target.value })} className={gridInput}><option value="">—</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></td>
                <td className={cell}><select value={r.counter} onChange={(e) => setR({ ...r, counter: e.target.value })} className={gridInput}><option value="">Auto (party's account)</option><AccountOptions accounts={counterAccts} /></select></td>
                <td className={cell}><input value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} placeholder="Description *" className={gridInput} /></td>
                <td className={cell}><select value={r.ref_id} onChange={(e) => setR({ ...r, ref_id: e.target.value })} className={gridInput}><option value="">—</option>{(db.refs || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}</select></td>
                <td className={cell}>
                  <select value={r.booking_id} onChange={(e) => { const b = (db.bookings || []).find((x) => x.id === e.target.value); setR({ ...r, booking_id: e.target.value, ref_id: r.ref_id || b?.ref_id || '' }); }} className={gridInput}>
                    <option value="">—</option>{(db.bookings || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}
                  </select>
                </td>
                <td className={cell}>
                  <select value={r.bl_id} onChange={(e) => { const b = (db.bls || []).find((x) => x.id === e.target.value); setR({ ...r, bl_id: e.target.value, booking_id: r.booking_id || b?.booking_id || '', ref_id: r.ref_id || b?.ref_id || '' }); }} className={gridInput}>
                    <option value="">—</option>{(db.bls || []).map((x) => <option key={x.id} value={x.id}>{x.no}</option>)}
                  </select>
                </td>
                <td className={cell}><input type="number" step="0.01" min="0" value={r.debit} onChange={(e) => setR({ ...r, debit: e.target.value, credit: e.target.value ? '' : r.credit })} placeholder="In" className={`${gridInput} text-right font-mono`} /></td>
                <td className={cell}><input type="number" step="0.01" min="0" value={r.credit} onChange={(e) => setR({ ...r, credit: e.target.value, debit: e.target.value ? '' : r.debit })} placeholder="Out" className={`${gridInput} text-right font-mono`} /></td>
                <td className={cell}><select value={r.acct} onChange={(e) => setR({ ...r, acct: e.target.value })} title="Cash box" className={gridInput}>{boxes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                <td className={`${cell} text-center font-semibold`}>{rowBox?.currency || currency}</td>
                <td className={`${cell} text-center`}><button onClick={post} title="Post row (Enter)" data-post-row className={btnPrimary}><Plus className="w-3 h-3" /></button></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {error && <p className="text-xs font-semibold text-red-500 m-0">{error}</p>}
      <p className="text-[10px] text-[var(--mut)] m-0">
        Type a row in the last line and press Enter. Debit is money into the cash box, credit is money out; the balance column of the new line picks the cash box. With
        account type on Auto, the row posts to the party's control account (vendor: payables, client or agent: receivables, employee: custodies) as an on-account movement; use
        Receipts, Bill payments or Custodies when the amount must be matched to an invoice, bill or custody. Rows posted from other screens show here too; only rows typed in
        the day book can be reversed from it.
      </p>
    </div>
  );
};
