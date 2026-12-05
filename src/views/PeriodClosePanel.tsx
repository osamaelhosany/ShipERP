import React, { useState } from 'react';
import { LedgerError, fmtMoney, lockedThrough, setPeriodLock, trialBalance } from '../utils/ledger';
import { fmtDate } from '../utils/dates';
import { DateInput } from '../components/DateInput';
import { LedgerPanelProps, cardCls, inputCls, labelCls, btnPrimary, btnGhost, thCls, canWriteFinance } from './LedgerPanels';
import { Lock, Unlock } from 'lucide-react';

/** Last day of the month before `d` (YYYY-MM-DD). */
const prevMonthEnd = (d: string) => {
  const t = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  t.setUTCDate(0);
  return t.toISOString().slice(0, 10);
};

/**
 * Accounting period close. Closing the books through a date stops every posting, reversal and
 * invoice / bill change dated on or before it. Finance or admin closes; only admin reopens, with a reason.
 */
export const PeriodClosePanel: React.FC<LedgerPanelProps> = ({ db, user, onSaveDb, onNotify }) => {
  const today = new Date().toISOString().slice(0, 10);
  const cur = lockedThrough(db);
  const [through, setThrough] = useState(prevMonthEnd(today));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const canClose = canWriteFinance(user);
  const isAdmin = user.role === 'admin';

  const tb = trialBalance(db, { to: through || undefined });
  const legacyInv = (db.invoices || []).filter((i) => i.legacy_gl).length;
  const legacyBills = (db.bills || []).filter((b) => b.legacy_gl).length;
  const reopening = !!cur && !!through && through < cur;

  const apply = (date: string) => {
    setError('');
    try {
      const next = setPeriodLock(db, date, user, note);
      onSaveDb(next);
      setNote('');
      onNotify?.(date ? `Books closed through ${fmtDate(date)}.` : 'Period lock removed.');
    } catch (e) {
      setError(e instanceof LedgerError || e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-6">
      <div className={cardCls}>
        <div className="flex items-center gap-2 mb-1">
          {cur ? <Lock className="w-4 h-4 text-[var(--ok)]" /> : <Unlock className="w-4 h-4 text-amber-500" />}
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            {cur ? `Books closed through ${fmtDate(cur)}` : 'No period closed yet'}
          </h3>
        </div>
        <p className="text-xs text-[var(--mut)] mt-0 mb-4">
          Closing a period stops every journal posting and reversal dated on or before the close date, and blocks adding, editing or deleting invoices and vendor bills in it.
          Corrections go into the next open period. Finance or admin can close; only an admin can reopen, with a reason.
        </p>

        {canClose ? (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className={labelCls}>
              Close books through
              <DateInput value={through} onChange={(e) => setThrough(e.target.value)} className={inputCls} />
            </label>
            <label className={`${labelCls} sm:col-span-2`}>
              Note {reopening ? '(required to reopen)' : '(optional)'}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={reopening ? 'Why the period is reopened' : 'e.g. November 2026 VAT return filed'} className={inputCls} />
            </label>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} disabled={!through || (reopening && !isAdmin)} onClick={() => apply(through)}>
                {reopening ? 'Reopen to this date' : 'Close period'}
              </button>
              {cur && isAdmin && (
                <button type="button" className={btnGhost} onClick={() => apply('')} title="Remove the period lock">
                  Remove lock
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--mut)] m-0">Only finance or admin users can close a period.</p>
        )}
        {error && <p className="text-xs font-semibold text-[var(--rd)] mt-3 mb-0">{error}</p>}
      </div>

      <div className={cardCls}>
        <h3 className="text-sm font-bold text-[var(--ink)] mt-0 mb-3">Before you close {through ? `(through ${fmtDate(through)})` : ''}</h3>
        <ul className="text-xs space-y-1.5 m-0 pl-5 list-disc">
          <li className={tb.debit === tb.credit ? 'text-[var(--ok)]' : 'text-amber-500 font-semibold'}>
            Trial balance: {tb.debit === tb.credit ? 'debits equal credits.' : `out of balance by EGP ${fmtMoney(Math.abs(tb.debit - tb.credit))} (opening balances or legacy movements).`}
          </li>
          <li className={legacyInv + legacyBills ? 'text-amber-500 font-semibold' : 'text-[var(--ok)]'}>
            {legacyInv + legacyBills ? `${legacyInv} invoice(s) and ${legacyBills} bill(s) from before the ledger are not posted: backfill them first.` : 'All invoices and bills are posted to the ledger.'}
          </li>
          <li className="text-[var(--mut)]">Reconcile every bank account to the statement date, run depreciation for the month and accrue commissions.</li>
          <li className="text-[var(--mut)]">Review the VAT return (Tax reports) for the month; close the period once it is filed so the figures cannot change.</li>
        </ul>
      </div>

      {(db.period_lock?.history || []).length > 0 && (
        <div className={cardCls}>
          <h3 className="text-sm font-bold text-[var(--ink)] mt-0 mb-3">Earlier close dates</h3>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className={thCls}>Closed through</th>
                <th className={thCls}>By</th>
                <th className={thCls}>On</th>
                <th className={thCls}>Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {(db.period_lock?.history || []).map((h, i) => (
                <tr key={`${h.at}-${i}`}>
                  <td className="py-2 px-3 font-mono">{fmtDate(h.through)}</td>
                  <td className="py-2 px-3">{h.by}</td>
                  <td className="py-2 px-3 font-mono">{fmtDate(h.at)}</td>
                  <td className="py-2 px-3 text-[var(--mut)]">{h.note || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
