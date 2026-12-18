import React, { useState } from 'react';
import { accountBalance, descendantIds, fmtMoney, fxRate, isDebitNormal, isMoneyAccount, postings } from '../utils/ledger';
import { LedgerPanelProps, SOURCE_LABELS, btnPrimary, cardCls, inputCls, labelCls } from './LedgerPanels';
import { AccountOptions, prevDay } from './TreasuryViews';
import { Printer } from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';

const today = () => new Date().toISOString().slice(0, 10);

/** One account's ledger (debit / credit / running balance) for a period; a group account includes its sub-accounts. */
export const AccountLedgerPanel: React.FC<LedgerPanelProps & { onPrint?: (node: React.ReactNode) => void }> = ({ db, selectedBranch, onPrint }) => {
  const all = db.acct || [];
  const money = all.filter((a) => isMoneyAccount(a) && !a.is_group);
  const [acctId, setAcctId] = useState(money[0]?.id || all[0]?.id || '');
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const branch = selectedBranch;

  const acc = all.find((a) => a.id === acctId);
  const ids = acc ? [acc.id, ...descendantIds(db, acc.id)] : [];
  const sign = acc && isDebitNormal(acc.type) ? 1 : -1;
  // Opening = account opening + postings before `from`.
  const before = acc ? accountBalance(db, acc, { to: from ? prevDay(from) : undefined, branch }) : null;
  const opening = from ? before?.closingFc || 0 : before?.openingFc || 0;
  const rows = acc ? postings(db, { acct: ids, from: from || undefined, to: to || undefined, branch }) : [];
  let bal = opening;
  const lines = rows.map((p) => {
    const fc = p.currency === acc!.currency ? p.fc : Math.round(p.base / (fxRate(db, acc!.currency, p.date) || 1));
    bal += sign * fc;
    return { p, fc, bal };
  });
  const totDr = lines.reduce((s, l) => s + (l.fc > 0 ? l.fc : 0), 0);
  const totCr = lines.reduce((s, l) => s + (l.fc < 0 ? -l.fc : 0), 0);

  const ledgerNode = acc && (
    <div className="p-8 text-[12px] text-black bg-white">
      <div className="flex justify-between border-b-2 border-black pb-3 mb-4">
        <div><div className="text-xl font-extrabold">{db.brand?.name || 'ShipERP'}</div><div className="text-[10px]">General ledger</div></div>
        <div className="text-right"><div className="text-lg font-bold">{acc.code} {acc.name}</div><div>{fmtDate(from) || 'Beginning'} to {fmtDate(to)} · {acc.currency}</div></div>
      </div>
      <table className="w-full border-collapse">
        <thead><tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Voucher</th><th>Source</th><th>Description</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
        <tbody>
          <tr><td colSpan={6} className="py-1 italic">Opening balance</td><td className="text-right font-mono">{fmtMoney(opening)}</td></tr>
          {lines.map(({ p, fc, bal: b }) => (
            <tr key={p.id} className="border-b border-gray-200"><td className="py-1">{fmtDate(p.date)}</td><td className="font-mono">{p.no}</td><td>{SOURCE_LABELS[p.source] || p.source}</td><td>{[p.party_name, p.memo].filter(Boolean).join(' · ')}</td><td className="text-right font-mono">{fc > 0 ? fmtMoney(fc) : ''}</td><td className="text-right font-mono">{fc < 0 ? fmtMoney(-fc) : ''}</td><td className="text-right font-mono">{fmtMoney(b)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-black font-bold"><td colSpan={4} className="py-1">Totals / closing balance</td><td className="text-right font-mono">{fmtMoney(totDr)}</td><td className="text-right font-mono">{fmtMoney(totCr)}</td><td className="text-right font-mono">{fmtMoney(bal)}</td></tr></tfoot>
      </table>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${labelCls} min-w-[280px]`}>Account<select value={acctId} onChange={(e) => setAcctId(e.target.value)} className={inputCls}><AccountOptions accounts={all} /></select></label>
        <label className={labelCls}>From<DateInput value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></label>
        <label className={labelCls}>To<DateInput value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} /></label>
        {ledgerNode && onPrint && <button onClick={() => onPrint(ledgerNode)} className={`${btnPrimary} mb-0.5`}><Printer className="w-3.5 h-3.5 inline" /> Print</button>}
      </div>
      <div className={cardCls}>{ledgerNode ? <div className="border border-[var(--ln)] rounded-xl overflow-hidden">{ledgerNode}</div> : <p className="text-xs italic text-[var(--mut)] m-0">Choose an account.</p>}</div>
    </div>
  );
};
