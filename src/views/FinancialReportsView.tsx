import React, { useState } from 'react';
import { incomeTaxRateOn } from '../utils/taxRates';
import { RefReportView } from './ReferenceViews';
import { ShipERPDatabase, User } from '../types/erp';
import { fromMinor, convertToEgp } from '../utils/calculations';
import { postings as ledgerPostings, isDebitNormal, fmtMoney, lockedThrough } from '../utils/ledger';
import { profitAndLoss, balanceSheet, vatReturn, noVatSales, StatementSection, VatRow } from '../utils/statements';
import { normalizeAccountType, getAccountTypeMeta } from './AccountingView';
import {
  FileSpreadsheet,
  Printer,
  TrendingUp,
  Scale,
  BarChart3,
  Landmark,
  Receipt,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';
import { Letterhead } from '../components/documents/Letterhead';
import { docBrand } from '../components/documents/docHeaders';

interface ReportsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb?: (newDb: ShipERPDatabase) => void;
  onPrintReport?: (docElement: React.ReactNode) => void;
}

/* ----------------------------------------------------
   7. TAXES REPORTS VIEW (VAT return from the VAT accounts)
---------------------------------------------------- */
const SOURCE_NAMES: Record<string, string> = {
  invoice: 'Sales invoices',
  debit_note: 'Debit notes',
  credit_note: 'Credit notes',
  bill: 'Vendor bills',
  custody: 'Custody expense receipts',
  manual: 'Manual journals',
  reversal: 'Reversals',
  receipt: 'Receipts',
  bill_payment: 'Bill payments',
  treasury: 'Treasury',
  bank: 'Bank',
  legacy: 'Legacy movements',
};
const sourceName = (s: string) => SOURCE_NAMES[s] || s.replace(/_/g, ' ');

export const TaxesReportView: React.FC<ReportsViewProps> = ({
  db,
  user,
  selectedBranch,
  onPrintReport,
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const corpTaxPct = incomeTaxRateOn(db, toDate);

  const branchOk = (branchId?: string) => {
    if (selectedBranch === 'all') {
      return !branchId || allowedBranches.some((b) => b.id === branchId);
    }
    return !branchId || branchId === selectedBranch;
  };

  const vat = vatReturn(db, { from: fromDate || undefined, to: toDate || undefined, branchOk });
  const noVat = noVatSales(db, { from: fromDate || undefined, to: toDate || undefined, branchOk });
  const pnl = profitAndLoss(db, { from: fromDate || undefined, to: toDate || undefined, branchOk });
  const estPreTaxProfit = Math.max(0, pnl.netProfit);
  const estCorpTax = Math.round((estPreTaxProfit * corpTaxPct) / 100);
  const lockDate = lockedThrough(db);
  const periodClosed = !!lockDate && !!toDate && toDate <= lockDate;

  const registerRows = (rows: VatRow[]) =>
    rows.map((r) => (
      <tr key={r.id}>
        <td className="border border-black p-1 font-mono">{r.doc_no}</td>
        <td className="border border-black p-1">{fmtDate(r.date)}</td>
        <td className="border border-black p-1">{sourceName(r.source)}</td>
        <td className="border border-black p-1">{r.party}</td>
        <td className="border border-black p-1 text-right font-mono">{fmtMoney(r.base)}</td>
        <td className="border border-black p-1 text-right font-mono font-bold">{fmtMoney(r.vat)}</td>
      </tr>
    ));

  const printableDoc = (
    <div className="bl max-w-[920px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
      <Letterhead brand={docBrand(db, 'report')} title="VAT return worksheet" />
      <p className="text-[11px] text-gray-600 mb-4">
        Tax registration no.: {db.brand?.tax_no || '—'} | Period: {fmtDate(fromDate) || 'Inception'} to {fmtDate(toDate) || 'Present'} | Currency: EGP
        {periodClosed ? ` | Period closed through ${fmtDate(lockDate)}` : ' | Period open: figures can still change'}
      </p>

      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <tbody>
          {vat.bySource.filter((g) => g.side === 'output').map((g) => (
            <tr key={`o-${g.source}`}>
              <td className="border border-black p-1.5">Output VAT: {sourceName(g.source)} ({g.count})</td>
              <td className="border border-black p-1.5 text-right font-mono">{fmtMoney(g.vat)}</td>
            </tr>
          ))}
          <tr className="bg-gray-100 font-bold">
            <td className="border border-black p-1.5">Total output VAT (account 2210)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fmtMoney(vat.outputVat)}</td>
          </tr>
          {vat.bySource.filter((g) => g.side === 'input').map((g) => (
            <tr key={`i-${g.source}`}>
              <td className="border border-black p-1.5">Input VAT: {sourceName(g.source)} ({g.count})</td>
              <td className="border border-black p-1.5 text-right font-mono">{fmtMoney(g.vat)}</td>
            </tr>
          ))}
          <tr className="bg-gray-100 font-bold">
            <td className="border border-black p-1.5">Total input VAT (account 1510)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fmtMoney(vat.inputVat)}</td>
          </tr>
          <tr className="bg-gray-100 font-black">
            <td className="border border-black p-1.5">Net VAT payable / (credit carried forward)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fmtMoney(vat.net)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5">Estimated corporate income tax ({corpTaxPct}%) on ledger profit</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fmtMoney(estCorpTax)}</td>
          </tr>
        </tbody>
      </table>

      {(['output', 'input'] as const).map((side) => (
        <React.Fragment key={side}>
          <h3 className="font-bold uppercase text-xs mb-1">{side === 'output' ? 'Output VAT register' : 'Input VAT register'}</h3>
          <table className="w-full border-collapse border border-black mb-4 text-[10px]">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black p-1 text-left">Document</th>
                <th className="border border-black p-1 text-left">Date</th>
                <th className="border border-black p-1 text-left">Type</th>
                <th className="border border-black p-1 text-left">Party</th>
                <th className="border border-black p-1 text-right">Taxable base (EGP)</th>
                <th className="border border-black p-1 text-right">VAT (EGP)</th>
              </tr>
            </thead>
            <tbody>{registerRows(vat[side])}</tbody>
          </table>
        </React.Fragment>
      ))}
    </div>
  );

  const renderRegister = (side: 'output' | 'input') => {
    const rows = vat[side];
    return (
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          {side === 'output' ? (
            <><Receipt className="w-4 h-4 text-[var(--ac)]" /> Output VAT register: invoices, debit and credit notes ({rows.length})</>
          ) : (
            <><FileSpreadsheet className="w-4 h-4 text-[var(--ok)]" /> Input VAT register: vendor bills and custody receipts ({rows.length})</>
          )}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Document</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Party</th>
                <th className="py-2 px-3">Journal</th>
                <th className="py-2 px-3 text-right">Taxable base (EGP)</th>
                <th className="py-2 px-3 text-right">VAT (EGP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--ln)]/15">
                  <td className="py-2 px-3 font-mono font-bold text-[var(--ac)]">{r.doc_no}</td>
                  <td className="py-2 px-3 font-mono">{fmtDate(r.date)}</td>
                  <td className="py-2 px-3">{sourceName(r.source)}</td>
                  <td className="py-2 px-3 font-semibold">{r.party || '—'}</td>
                  <td className="py-2 px-3 font-mono text-[var(--mut)]">{r.no}</td>
                  <td className="py-2 px-3 text-right font-mono">{fmtMoney(r.base)}</td>
                  <td className={`py-2 px-3 text-right font-mono font-bold ${r.vat < 0 ? 'text-[var(--rd)]' : ''}`}>{fmtMoney(r.vat)}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-[var(--mut)] italic">
                    No VAT postings in the selected period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <label className="font-semibold text-[var(--mut)]">
            From Date
            <DateInput
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
            />
          </label>
          <label className="font-semibold text-[var(--mut)]">
            To Date
            <DateInput
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
            />
          </label>
          <span className={`pb-2 font-semibold ${periodClosed ? 'text-[var(--ok)]' : 'text-amber-500'}`}>
            {periodClosed ? `Period closed through ${fmtDate(lockDate)}: figures are final.` : 'Period open: close it in Accounting › Period close before filing.'}
          </span>
        </div>

        {onPrintReport && (
          <button
            onClick={() => onPrintReport(printableDoc)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print Tax Report
          </button>
        )}
      </div>

      {/* Tax Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Output VAT (account 2210)</div>
          <div className="text-2xl font-black font-mono text-[var(--ac)] mt-1">
            EGP {fmtMoney(vat.outputVat)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            Taxable sales: EGP {fmtMoney(vat.outputBase)}
          </div>
          {noVat.zeroRated !== 0 && <div className="text-[11px] text-[var(--mut)]">Zero-rated sales (0%): EGP {fmtMoney(noVat.zeroRated)}</div>}
          {noVat.exempt !== 0 && <div className="text-[11px] text-[var(--mut)]">Exempt sales: EGP {fmtMoney(noVat.exempt)}</div>}
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Input VAT (account 1510)</div>
          <div className="text-2xl font-black font-mono text-[var(--ok)] mt-1">
            EGP {fmtMoney(vat.inputVat)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            Taxable purchases: EGP {fmtMoney(vat.inputBase)}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Net VAT Payable / (Credit)</div>
          <div
            className={`text-2xl font-black font-mono mt-1 ${
              vat.net >= 0 ? 'text-[var(--rd)]' : 'text-[var(--ok)]'
            }`}
          >
            EGP {fmtMoney(vat.net)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            {vat.net >= 0 ? 'Due to the Egyptian Tax Authority' : 'Credit carried forward'}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Est. Corporate Income Tax ({corpTaxPct}%)</div>
          <div className="text-2xl font-black font-mono text-[var(--ac2)] mt-1">
            EGP {fmtMoney(estCorpTax)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            On ledger profit before tax: EGP {fmtMoney(estPreTaxProfit)}
          </div>
        </div>
      </div>

      {vat.bySource.length > 0 && (
        <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-xs">
          <div className="font-bold text-[var(--ink)] mb-2">VAT by document type</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1">
            {vat.bySource.map((g) => (
              <div key={`${g.side}-${g.source}`} className="flex justify-between gap-3">
                <span className="text-[var(--mut)]">{g.side === 'output' ? 'Output' : 'Input'}: {sourceName(g.source)} ({g.count})</span>
                <span className={`font-mono font-bold ${g.vat < 0 ? 'text-[var(--rd)]' : ''}`}>{fmtMoney(g.vat)}</span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-[var(--mut)] mt-2 mb-0">Built from postings to the VAT accounts, so the totals tie to the account balances for the same period.</p>
        </div>
      )}

      {renderRegister('output')}
      {renderRegister('input')}
    </div>
  );
};

/* ----------------------------------------------------
   8. FINANCIAL REPORTS VIEW (built from the general ledger)
---------------------------------------------------- */
export const FinancialReportsView: React.FC<ReportsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintReport,
}) => {
  const [activeTab, setActiveTab] = useState<'pnl' | 'balance' | 'trial' | 'refs'>('pnl');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [taxPct] = useState<number>(() => incomeTaxRateOn(db, new Date().toISOString().slice(0, 10)));

  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const rates = db.rates || [];
  const accounts = db.acct || [];

  const branchOk = (branchId?: string) => {
    if (selectedBranch === 'all') {
      return !branchId || allowedBranches.some((b) => b.id === branchId);
    }
    return !branchId || branchId === selectedBranch;
  };
  const dateOk = (d: string) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  // Profit & loss and balance sheet come from the ledger (journal postings by account type).
  const opts = { from: fromDate || undefined, to: toDate || undefined, branchOk };
  const pnl = profitAndLoss(db, opts);
  const bs = balanceSheet(db, opts);
  const corpTaxEgp = pnl.netProfit > 0 ? Math.round((pnl.netProfit * taxPct) / 100) : 0;
  const profitAfterTaxEgp = pnl.netProfit - corpTaxEgp;

  // Items outside the ledger, shown as notes so the gap is visible.
  const directCosts = (db.costs || []).filter((c) => branchOk(c.branch_id) && dateOk(c.date));
  const directCostsEgp = directCosts.reduce((s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates), 0);
  const legacyInvoices = db.invoices.filter((i) => i.legacy_gl && branchOk(i.branch_id));
  const legacyBills = (db.bills || []).filter((b) => b.legacy_gl && branchOk(b.branch_id));
  const lockDate = lockedThrough(db);

  // Account Balances in EGP (trial balance tab)
  const accountRows = accounts.map((acc) => {
    const normType = normalizeAccountType(acc.type);
    // Ledger postings (journal lines and legacy cash movements) in EGP at their posting rate.
    const accPostings = ledgerPostings(db, { acct: acc.id, from: fromDate || undefined, to: toDate || undefined }).filter((p) => branchOk(p.branch_id));
    const openingEgp = convertToEgp(acc.opening || '0', acc.currency, undefined, rates);
    const debitsEgp = accPostings.filter((p) => p.base > 0).reduce((s, p) => s + p.base, 0);
    const creditsEgp = accPostings.filter((p) => p.base < 0).reduce((s, p) => s - p.base, 0);
    const closingEgp = isDebitNormal(acc.type) ? openingEgp + debitsEgp - creditsEgp : openingEgp + creditsEgp - debitsEgp;
    return { acc, normType, openingEgp, debitsEgp, creditsEgp, closingEgp };
  });

  // Trial Balance Totals
  const totalTrialDebits = accountRows.reduce((s, r) => s + (r.closingEgp >= 0 ? r.closingEgp : 0), 0);
  const totalTrialCredits = accountRows.reduce((s, r) => s + (r.closingEgp < 0 ? Math.abs(r.closingEgp) : 0), 0);

  const money = (n: number) => (n < 0 ? `(${fmtMoney(-n)})` : fmtMoney(n));
  const neg = (n: number) => money(-n);

  /** Rows of a statement section: one per account, then the section total. */
  const sectionRows = (s: StatementSection, opts2: { print?: boolean; minus?: boolean } = {}) => {
    const cell = opts2.print ? 'border border-black p-1.5' : 'py-2 px-3';
    const show = (n: number) => (opts2.minus ? neg(n) : money(n));
    return (
      <>
        <tr className={opts2.print ? 'bg-gray-100 font-bold' : 'font-bold text-[var(--ink)]'}>
          <td colSpan={2} className={cell}>{s.label}</td>
        </tr>
        {s.lines.map((l) => (
          <tr key={l.acc.id}>
            <td className={`${cell} ${opts2.print ? '' : 'pl-6 text-[var(--mut)]'}`}>
              <span className="font-mono mr-2">{l.acc.code}</span>
              {l.acc.name}
            </td>
            <td className={`${cell} text-right font-mono`}>{show(l.amount)}</td>
          </tr>
        ))}
        {s.lines.length === 0 && (
          <tr>
            <td className={`${cell} ${opts2.print ? '' : 'pl-6 text-[var(--mut)] italic'}`}>No postings</td>
            <td className={`${cell} text-right font-mono`}>0.00</td>
          </tr>
        )}
        <tr className="font-semibold">
          <td className={cell}>Total {s.label.toLowerCase()}</td>
          <td className={`${cell} text-right font-mono`}>{show(s.total)}</td>
        </tr>
      </>
    );
  };

  const pnlRows = (print = false) => {
    const cell = print ? 'border border-black p-1.5' : 'py-2.5 px-3';
    const strong = print ? 'bg-gray-100 font-black' : 'bg-[var(--bg)] font-bold';
    return (
      <>
        {sectionRows(pnl.revenue, { print })}
        {sectionRows(pnl.costOfSales, { print, minus: true })}
        <tr className={strong}><td className={cell}>Gross profit</td><td className={`${cell} text-right font-mono`}>EGP {money(pnl.grossProfit)}</td></tr>
        {sectionRows(pnl.expenses, { print, minus: true })}
        <tr className={strong}><td className={cell}>Operating profit</td><td className={`${cell} text-right font-mono`}>EGP {money(pnl.operatingProfit)}</td></tr>
        {pnl.otherIncome.lines.length > 0 && sectionRows(pnl.otherIncome, { print })}
        <tr className={strong}><td className={cell}>Profit / (loss) before tax</td><td className={`${cell} text-right font-mono`}>EGP {money(pnl.netProfit)}</td></tr>
        <tr><td className={cell}>Estimated corporate income tax ({taxPct}%, not posted)</td><td className={`${cell} text-right font-mono`}>{neg(corpTaxEgp)}</td></tr>
        <tr className={print ? 'bg-gray-100 font-black' : 'bg-[var(--ac)]/10 font-black text-sm'}><td className={cell}>Profit / (loss) after estimated tax</td><td className={`${cell} text-right font-mono`}>EGP {money(profitAfterTaxEgp)}</td></tr>
      </>
    );
  };

  const bsAssetRows = (print = false) => {
    const cell = print ? 'border border-black p-1.5' : 'py-2.5 px-3';
    return (
      <>
        {bs.assets.map((s) => <React.Fragment key={s.key}>{sectionRows(s, { print })}</React.Fragment>)}
        <tr className={print ? 'bg-gray-100 font-black' : 'bg-[var(--ac)]/10 font-black text-sm'}><td className={cell}>Total assets</td><td className={`${cell} text-right font-mono`}>EGP {money(bs.totalAssets)}</td></tr>
      </>
    );
  };

  const bsLiabRows = (print = false) => {
    const cell = print ? 'border border-black p-1.5' : 'py-2.5 px-3';
    return (
      <>
        {bs.liabilities.map((s) => <React.Fragment key={s.key}>{sectionRows(s, { print })}</React.Fragment>)}
        <tr className="font-bold"><td className={cell}>Total liabilities</td><td className={`${cell} text-right font-mono`}>{money(bs.totalLiabilities)}</td></tr>
        {sectionRows(bs.equity, { print })}
        <tr><td className={cell}>Retained earnings (before the period)</td><td className={`${cell} text-right font-mono`}>{money(bs.retainedEarnings)}</td></tr>
        <tr><td className={cell}>Profit / (loss) for the period</td><td className={`${cell} text-right font-mono`}>{money(bs.currentProfit)}</td></tr>
        <tr className="font-bold"><td className={cell}>Total equity</td><td className={`${cell} text-right font-mono`}>{money(bs.totalEquity)}</td></tr>
        <tr className={print ? 'bg-gray-100 font-black' : 'bg-[var(--ac)]/10 font-black text-sm'}><td className={cell}>Total liabilities and equity</td><td className={`${cell} text-right font-mono`}>EGP {money(bs.totalLiabilities + bs.totalEquity)}</td></tr>
      </>
    );
  };

  const notes = (
    <ul className="list-disc pl-5 space-y-1 m-0">
      {bs.difference !== 0 && (
        <li className="text-amber-500 font-semibold">
          Out of balance by EGP {money(bs.difference)}. Journal postings always balance, so this comes from opening balances or legacy single-sided movements. Post the difference to "Opening balance equity" with a manual journal.
        </li>
      )}
      {directCosts.length > 0 && (
        <li>
          {directCosts.length} direct cost record(s) totalling EGP {fmtMoney(directCostsEgp)} are not posted to the ledger and are not in these statements. Record them as vendor bills to include them.
        </li>
      )}
      {(legacyInvoices.length > 0 || legacyBills.length > 0) && (
        <li>
          {legacyInvoices.length} invoice(s) and {legacyBills.length} bill(s) created before the ledger are not posted. Post them with the backfill on the Invoices and Vendor bills screens.
        </li>
      )}
      <li>Income tax is an estimate at {taxPct}% and is not posted; the balance sheet uses profit before tax.</li>
      <li>{lockDate ? `Books closed through ${fmtDate(lockDate)}.` : 'No period is closed yet: figures can still change.'}</li>
    </ul>
  );

  const printableDoc = (
    <div className="bl max-w-[920px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
      <Letterhead brand={docBrand(db, 'report')} title="Financial statements" />
      <p className="text-[11px] text-gray-600 mb-4">
        Period: {fmtDate(fromDate) || 'Inception'} to {fmtDate(toDate) || 'Present'} | Functional currency: EGP | Source: general ledger
      </p>

      <h3 className="font-bold uppercase text-xs mb-1">1. Income statement (profit &amp; loss)</h3>
      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <tbody>{pnlRows(true)}</tbody>
      </table>

      <h3 className="font-bold uppercase text-xs mb-1">2. Balance sheet at {fmtDate(bs.asOf)}</h3>
      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <tbody>
          {bsAssetRows(true)}
          {bsLiabRows(true)}
        </tbody>
      </table>
      <div className="text-[10px] text-gray-700">{notes}</div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Sub-tabs & Filter toolbar */}
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('pnl')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              activeTab === 'pnl' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Income Statement (P&amp;L)
          </button>
          <button
            onClick={() => setActiveTab('balance')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              activeTab === 'balance' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" /> Balance Sheet
          </button>
          <button
            onClick={() => setActiveTab('trial')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              activeTab === 'trial' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" /> Trial Balance
          </button>
          <button
            onClick={() => setActiveTab('refs')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
              activeTab === 'refs' ? 'bg-[var(--ac)] text-[var(--onac)]' : 'border border-[var(--ln)] text-[var(--ink)]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Reference Profitability
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <DateInput
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
          />
          <DateInput
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
          />
          {onPrintReport && (
            <button
              onClick={() => onPrintReport(printableDoc)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print Report
            </button>
          )}
        </div>
      </div>

      {/* 1. INCOME STATEMENT */}
      {activeTab === 'pnl' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Revenue (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--ac)] mt-1">{money(pnl.revenue.total)}</div>
              <div className="text-[11px] text-[var(--mut)] mt-1">{pnl.revenue.lines.length} revenue account(s)</div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Cost of sales (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--rd)] mt-1">{money(pnl.costOfSales.total)}</div>
              <div className="text-[11px] text-[var(--mut)] mt-1">Operating expenses: {money(pnl.expenses.total)}</div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Gross profit (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--ok)] mt-1">{money(pnl.grossProfit)}</div>
              <div className="text-[11px] text-[var(--mut)] mt-1">
                Margin: {pnl.revenue.total > 0 ? Math.round((pnl.grossProfit * 100) / pnl.revenue.total) : 0}%
              </div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Profit before tax (EGP)</div>
              <div className={`text-2xl font-black font-mono mt-1 ${pnl.netProfit >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>{money(pnl.netProfit)}</div>
              <div className="text-[11px] text-[var(--mut)] mt-1">Est. tax ({taxPct}%): {fmtMoney(corpTaxEgp)}</div>
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold text-[var(--ink)] mb-1">Income statement / profit &amp; loss (EGP)</h3>
            <p className="text-[11px] text-[var(--mut)] mt-0 mb-4">From postings to revenue, cost of sales and expense accounts between the dates.</p>
            <table className="w-full text-left text-xs border-collapse">
              <tbody className="divide-y divide-[var(--ln)]">{pnlRows()}</tbody>
            </table>
            <div className="text-[11px] text-[var(--mut)] mt-4">{notes}</div>
          </div>
        </div>
      )}

      {/* 2. BALANCE SHEET */}
      {activeTab === 'balance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
              <h3 className="text-base font-bold text-[var(--ink)] m-0">Assets at {fmtDate(bs.asOf)} (EGP)</h3>
              <table className="w-full text-left text-xs border-collapse">
                <tbody className="divide-y divide-[var(--ln)]">{bsAssetRows()}</tbody>
              </table>
            </div>
            <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
              <h3 className="text-base font-bold text-[var(--ink)] m-0">Liabilities &amp; equity at {fmtDate(bs.asOf)} (EGP)</h3>
              <table className="w-full text-left text-xs border-collapse">
                <tbody className="divide-y divide-[var(--ln)]">{bsLiabRows()}</tbody>
              </table>
            </div>
          </div>
          <div className={`p-4 rounded-2xl border text-xs ${bs.difference === 0 ? 'border-[var(--ok)]/40 text-[var(--ok)]' : 'border-amber-500/40 text-amber-500'} bg-[var(--sf)] font-semibold`}>
            {bs.difference === 0 ? 'Balanced: total assets equal total liabilities and equity.' : `Out of balance by EGP ${money(bs.difference)}.`}
          </div>
          <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] text-[11px] text-[var(--mut)]">{notes}</div>
        </div>
      )}

      {/* 3. TRIAL BALANCE */}
      {activeTab === 'trial' && (
        <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            Chart of Accounts Trial Balance (Consolidated EGP)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Account Name</th>
                  <th className="py-2 px-3">Account Type</th>
                  <th className="py-2 px-3 text-right">Opening (EGP)</th>
                  <th className="py-2 px-3 text-right">Debits (EGP)</th>
                  <th className="py-2 px-3 text-right">Credits (EGP)</th>
                  <th className="py-2 px-3 text-right">Closing Balance (EGP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {accountRows.map(({ acc, normType, openingEgp, debitsEgp, creditsEgp, closingEgp }) => {
                  const meta = getAccountTypeMeta(normType);
                  return (
                    <tr key={acc.id} className="hover:bg-[var(--ln)]/15">
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{acc.code || '—'}</td>
                      <td className="py-2.5 px-3 font-semibold">{acc.name}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{fromMinor(openingEgp)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ok)]">{fromMinor(debitsEgp)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">{fromMinor(creditsEgp)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{fromMinor(closingEgp)}</td>
                    </tr>
                  );
                })}
                <tr className="bg-[var(--bg)] font-black">
                  <td colSpan={4} className="py-3 px-3">Trial Balance Totals (Positive vs Negative Balances)</td>
                  <td className="py-3 px-3 text-right font-mono text-[var(--ok)]">EGP {fromMinor(totalTrialDebits)}</td>
                  <td className="py-3 px-3 text-right font-mono text-[var(--rd)]">EGP {fromMinor(totalTrialCredits)}</td>
                  <td className="py-3 px-3 text-right font-mono">EGP {fromMinor(totalTrialDebits - totalTrialCredits)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. REFERENCE PROFITABILITY (shared engine with Operations > Reference report) */}
      {activeTab === 'refs' && (
        <RefReportView
          db={db}
          user={user}
          selectedBranch={selectedBranch}
          onSaveDb={(d) => onSaveDb && onSaveDb(d)}
          onPrintReport={onPrintReport}
        />
      )}
    </div>
  );
};
