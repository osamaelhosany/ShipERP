import React, { useState } from 'react';
import { ShipERPDatabase, User } from '../types/erp';
import {
  toMinor,
  fromMinor,
  convertToEgp,
  calculateNetProfit,
} from '../utils/calculations';
import {
  normalizeAccountType,
  getAccountTypeMeta,
  ACCOUNT_TYPE_OPTIONS,
} from './AccountingView';
import {
  FileSpreadsheet,
  Printer,
  TrendingUp,
  Scale,
  BarChart3,
  Landmark,
  Receipt,
} from 'lucide-react';

interface ReportsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb?: (newDb: ShipERPDatabase) => void;
  onPrintReport?: (docElement: React.ReactNode) => void;
}

/* ----------------------------------------------------
   7. TAXES REPORTS VIEW
---------------------------------------------------- */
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

  const rates = db.rates || [];
  const corpTaxPct = Number(db.rpt?.tax ?? 22.5);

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

  const invoices = db.invoices.filter(
    (inv) => branchOk(inv.branch_id) && dateOk(inv.created_at.slice(0, 10))
  );
  const bills = (db.bills || []).filter(
    (b) => branchOk(b.branch_id) && dateOk(b.bill_date)
  );
  const costs = (db.costs || []).filter(
    (c) => branchOk(c.branch_id) && dateOk(c.date)
  );

  // Output VAT from invoices
  let taxableSalesEgp = 0;
  let exemptSalesEgp = 0;
  let outputVatEgp = 0;
  const invRows = invoices.map((inv) => {
    const subStr = inv.subtotal || inv.amount;
    const taxStr = inv.tax || '0';
    const subEgp = convertToEgp(subStr, inv.currency, inv.rate, rates);
    const vatEgp = convertToEgp(taxStr, inv.currency, inv.rate, rates);
    const totalEgp = convertToEgp(inv.amount, inv.currency, inv.rate, rates);
    if (inv.taxable && vatEgp > 0) {
      taxableSalesEgp += subEgp;
      outputVatEgp += vatEgp;
    } else {
      exemptSalesEgp += totalEgp;
    }
    return { inv, subEgp, vatEgp, totalEgp };
  });

  // Input VAT from vendor bills
  let taxablePurchasesEgp = 0;
  let exemptPurchasesEgp = 0;
  let inputVatEgp = 0;
  const billRows = bills.map((b) => {
    const subEgp = convertToEgp(b.subtotal || b.amount, b.currency, b.rate, rates);
    const vatEgp = convertToEgp(b.tax || '0', b.currency, b.rate, rates);
    const totalEgp = convertToEgp(b.amount, b.currency, b.rate, rates);
    if (b.taxable && vatEgp > 0) {
      taxablePurchasesEgp += subEgp;
      inputVatEgp += vatEgp;
    } else {
      exemptPurchasesEgp += totalEgp;
    }
    return { bill: b, subEgp, vatEgp, totalEgp };
  });

  const totalCostsEgp = costs.reduce(
    (s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates),
    0
  );
  const netVatPayableEgp = outputVatEgp - inputVatEgp;
  const totalRevenueEgp = taxableSalesEgp + exemptSalesEgp;
  const totalExpensesEgp = taxablePurchasesEgp + exemptPurchasesEgp + totalCostsEgp;
  const estPreTaxProfit = Math.max(0, totalRevenueEgp - totalExpensesEgp);
  const estCorpTax = Math.round((estPreTaxProfit * corpTaxPct) / 100);

  const printableDoc = (
    <div className="bl max-w-[920px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
      <h2 className="text-lg font-black uppercase m-0 mb-1">
        {db.brand?.name || 'ShipERP'} — VAT &amp; TAX COMPLIANCE REPORT
      </h2>
      <p className="text-[11px] text-gray-600 mb-4">
        Tax ID: {db.brand?.tax_no || 'EG-928173-09'} | Period: {fromDate || 'Inception'} to {toDate || 'Present'} | Currency: EGP
      </p>

      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <tbody>
          <tr className="bg-gray-100 font-bold">
            <td className="border border-black p-1.5">Output VAT (Sales Invoices)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(outputVatEgp)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5">Input VAT (Vendor Bills Creditable)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(inputVatEgp)}</td>
          </tr>
          <tr className="bg-gray-100 font-black">
            <td className="border border-black p-1.5">Net VAT Payable / (Credit)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(netVatPayableEgp)}</td>
          </tr>
          <tr>
            <td className="border border-black p-1.5">Estimated Corporate Income Tax ({corpTaxPct}%)</td>
            <td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(estCorpTax)}</td>
          </tr>
        </tbody>
      </table>

      <h3 className="font-bold uppercase text-xs mb-1">Output VAT Ledger (Invoices)</h3>
      <table className="w-full border-collapse border border-black mb-4 text-[10px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1 text-left">Invoice No</th>
            <th className="border border-black p-1 text-left">Date</th>
            <th className="border border-black p-1 text-left">Client</th>
            <th className="border border-black p-1 text-right">Tax Rate</th>
            <th className="border border-black p-1 text-right">Subtotal (EGP)</th>
            <th className="border border-black p-1 text-right">VAT (EGP)</th>
            <th className="border border-black p-1 text-right">Total (EGP)</th>
          </tr>
        </thead>
        <tbody>
          {invRows.map(({ inv, subEgp, vatEgp, totalEgp }) => (
            <tr key={inv.id}>
              <td className="border border-black p-1 font-mono">{inv.no}</td>
              <td className="border border-black p-1">{inv.created_at.slice(0, 10)}</td>
              <td className="border border-black p-1">{inv.customer}</td>
              <td className="border border-black p-1 text-right">{inv.taxable ? `${inv.tax_rate || 14}%` : 'Exempt'}</td>
              <td className="border border-black p-1 text-right font-mono">{fromMinor(subEgp)}</td>
              <td className="border border-black p-1 text-right font-mono">{fromMinor(vatEgp)}</td>
              <td className="border border-black p-1 text-right font-mono font-bold">{fromMinor(totalEgp)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="font-bold uppercase text-xs mb-1">Input VAT Ledger (Vendor Bills)</h3>
      <table className="w-full border-collapse border border-black text-[10px]">
        <thead>
          <tr className="bg-gray-100">
            <th className="border border-black p-1 text-left">Bill No</th>
            <th className="border border-black p-1 text-left">Date</th>
            <th className="border border-black p-1 text-left">Vendor</th>
            <th className="border border-black p-1 text-right">Tax Rate</th>
            <th className="border border-black p-1 text-right">Subtotal (EGP)</th>
            <th className="border border-black p-1 text-right">Input VAT (EGP)</th>
            <th className="border border-black p-1 text-right">Total (EGP)</th>
          </tr>
        </thead>
        <tbody>
          {billRows.map(({ bill, subEgp, vatEgp, totalEgp }) => (
            <tr key={bill.id}>
              <td className="border border-black p-1 font-mono">{bill.no}</td>
              <td className="border border-black p-1">{bill.bill_date}</td>
              <td className="border border-black p-1">{bill.vendor}</td>
              <td className="border border-black p-1 text-right">{bill.taxable ? `${bill.tax_rate || 14}%` : 'Exempt'}</td>
              <td className="border border-black p-1 text-right font-mono">{fromMinor(subEgp)}</td>
              <td className="border border-black p-1 text-right font-mono">{fromMinor(vatEgp)}</td>
              <td className="border border-black p-1 text-right font-mono font-bold">{fromMinor(totalEgp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] flex flex-wrap items-end justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <label className="font-semibold text-[var(--mut)]">
            From Date
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
            />
          </label>
          <label className="font-semibold text-[var(--mut)]">
            To Date
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="block mt-1 px-3 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
            />
          </label>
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
          <div className="text-xs text-[var(--mut)]">Output VAT (Invoices)</div>
          <div className="text-2xl font-black font-mono text-[var(--ac)] mt-1">
            EGP {fromMinor(outputVatEgp)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            Taxable Sales: EGP {fromMinor(taxableSalesEgp)}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Input VAT (Vendor Bills)</div>
          <div className="text-2xl font-black font-mono text-[var(--ok)] mt-1">
            EGP {fromMinor(inputVatEgp)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            Taxable Purchases: EGP {fromMinor(taxablePurchasesEgp)}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Net VAT Payable / (Credit)</div>
          <div
            className={`text-2xl font-black font-mono mt-1 ${
              netVatPayableEgp >= 0 ? 'text-[var(--rd)]' : 'text-[var(--ok)]'
            }`}
          >
            EGP {fromMinor(netVatPayableEgp)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            {netVatPayableEgp >= 0 ? 'Due to Tax Authority' : 'Carried forward VAT credit'}
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
          <div className="text-xs text-[var(--mut)]">Est. Corporate Income Tax ({corpTaxPct}%)</div>
          <div className="text-2xl font-black font-mono text-[var(--ac2)] mt-1">
            EGP {fromMinor(estCorpTax)}
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-1">
            On Pre-Tax Profit: EGP {fromMinor(estPreTaxProfit)}
          </div>
        </div>
      </div>

      {/* Output VAT Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[var(--ac)]" /> Output VAT Register — Sales Invoices ({invRows.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Invoice No.</th>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Client</th>
                <th className="py-2 px-3">VAT Status</th>
                <th className="py-2 px-3 text-right">Subtotal (EGP)</th>
                <th className="py-2 px-3 text-right">Output VAT (EGP)</th>
                <th className="py-2 px-3 text-right">Grand Total (EGP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {invRows.map(({ inv, subEgp, vatEgp, totalEgp }) => (
                <tr key={inv.id} className="hover:bg-[var(--ln)]/15">
                  <td className="py-2 px-3 font-mono font-bold text-[var(--ac)]">{inv.no}</td>
                  <td className="py-2 px-3 font-mono">{inv.created_at.slice(0, 10)}</td>
                  <td className="py-2 px-3 font-semibold">{inv.customer}</td>
                  <td className="py-2 px-3">
                    {inv.taxable ? (
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 font-bold text-[10px]">
                        VAT {inv.tax_rate || 14}%
                      </span>
                    ) : (
                      <span className="text-[var(--mut)]">Exempt / Zero</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{fromMinor(subEgp)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[var(--ac)]">{fromMinor(vatEgp)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold">{fromMinor(totalEgp)}</td>
                </tr>
              ))}
              {invRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-[var(--mut)] italic">
                    No invoices in selected period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Input VAT Table */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
        <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[var(--ok)]" /> Input VAT Register — Vendor Bills ({billRows.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2 px-3">Bill No.</th>
                <th className="py-2 px-3">Bill Date</th>
                <th className="py-2 px-3">Vendor</th>
                <th className="py-2 px-3">VAT Status</th>
                <th className="py-2 px-3 text-right">Subtotal (EGP)</th>
                <th className="py-2 px-3 text-right">Input VAT (EGP)</th>
                <th className="py-2 px-3 text-right">Total (EGP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {billRows.map(({ bill, subEgp, vatEgp, totalEgp }) => (
                <tr key={bill.id} className="hover:bg-[var(--ln)]/15">
                  <td className="py-2 px-3 font-mono font-bold text-[var(--ac)]">{bill.no}</td>
                  <td className="py-2 px-3 font-mono">{bill.bill_date}</td>
                  <td className="py-2 px-3 font-semibold">{bill.vendor}</td>
                  <td className="py-2 px-3">
                    {bill.taxable ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                        VAT {bill.tax_rate || 14}%
                      </span>
                    ) : (
                      <span className="text-[var(--mut)]">Exempt</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{fromMinor(subEgp)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[var(--ok)]">{fromMinor(vatEgp)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold">{fromMinor(totalEgp)}</td>
                </tr>
              ))}
              {billRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-[var(--mut)] italic">
                    No vendor bills in selected period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   8. FINANCIAL REPORTS VIEW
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
  const [overheadPct, setOverheadPct] = useState<number>(Number(db.rpt?.oh) || 5);
  const [taxPct, setTaxPct] = useState<number>(Number(db.rpt?.tax) || 22.5);

  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const rates = db.rates || [];
  const accounts = db.acct || [];
  const txns = db.txns || [];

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

  const invoices = db.invoices.filter(
    (inv) => branchOk(inv.branch_id) && dateOk(inv.created_at.slice(0, 10))
  );
  const bills = (db.bills || []).filter(
    (b) => branchOk(b.branch_id) && dateOk(b.bill_date)
  );
  const costs = (db.costs || []).filter(
    (c) => branchOk(c.branch_id) && dateOk(c.date)
  );
  const periodTxns = txns.filter((t) => branchOk(t.branch_id) && dateOk(t.date));

  // Income Statement Figures (EGP minor)
  const totalRevenueEgp = invoices.reduce(
    (s, inv) => s + convertToEgp(inv.subtotal || inv.amount, inv.currency, inv.rate, rates),
    0
  );
  const paidRevenueEgp = invoices
    .filter((i) => i.status === 'paid')
    .reduce((s, inv) => s + convertToEgp(inv.subtotal || inv.amount, inv.currency, inv.rate, rates), 0);

  const billsExpenseEgp = bills.reduce(
    (s, b) => s + convertToEgp(b.subtotal || b.amount, b.currency, b.rate, rates),
    0
  );
  const directCostsEgp = costs.reduce(
    (s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates),
    0
  );
  const expenseAccountTxnsEgp = periodTxns
    .filter((t) => {
      const acc = accounts.find((a) => a.id === t.acct);
      return acc && normalizeAccountType(acc.type) === 'expenses';
    })
    .reduce((s, t) => {
      const acc = accounts.find((a) => a.id === t.acct);
      const val = convertToEgp(t.amount, acc?.currency || 'EGP', undefined, rates);
      return s + (t.dir === 'in' ? val : -val);
    }, 0);

  const totalCostOfOpsEgp = billsExpenseEgp + directCostsEgp;
  const grossProfitEgp = totalRevenueEgp - totalCostOfOpsEgp;
  const overheadEgp = Math.round((totalRevenueEgp * overheadPct) / 100);
  const operatingProfitEgp = grossProfitEgp - Math.max(0, expenseAccountTxnsEgp) - overheadEgp;
  const corpTaxEgp =
    operatingProfitEgp > 0 ? Math.round((operatingProfitEgp * taxPct) / 100) : 0;
  const netProfitEgp = operatingProfitEgp - corpTaxEgp;

  // Account Balances in EGP
  const accountRows = accounts.map((acc) => {
    const normType = normalizeAccountType(acc.type);
    const accTxns = periodTxns.filter((t) => t.acct === acc.id);
    const openingEgp = convertToEgp(acc.opening || '0', acc.currency, undefined, rates);
    const debitsEgp = accTxns
      .filter((t) => t.dir === 'in')
      .reduce((s, t) => s + convertToEgp(t.amount, acc.currency, undefined, rates), 0);
    const creditsEgp = accTxns
      .filter((t) => t.dir === 'out')
      .reduce((s, t) => s + convertToEgp(t.amount, acc.currency, undefined, rates), 0);
    const closingEgp = openingEgp + debitsEgp - creditsEgp;
    return { acc, normType, openingEgp, debitsEgp, creditsEgp, closingEgp };
  });

  // Balance Sheet Components (EGP minor)
  const bankAndBoxesEgp = accountRows
    .filter((r) => r.normType === 'bank_boxes')
    .reduce((s, r) => s + r.closingEgp, 0);
  const arControlEgp = accountRows
    .filter((r) => r.normType === 'accounts_receivable')
    .reduce((s, r) => s + r.closingEgp, 0);
  const unpaidReceivablesEgp = db.invoices
    .filter((i) => branchOk(i.branch_id) && i.status === 'unpaid')
    .reduce((s, i) => s + convertToEgp(i.amount, i.currency, i.rate, rates), 0);
  const totalArEgp = arControlEgp + unpaidReceivablesEgp;
  const fixedAssetsEgp = accountRows
    .filter((r) => r.normType === 'fixed_assets')
    .reduce((s, r) => s + r.closingEgp, 0);
  const totalAssetsEgp = bankAndBoxesEgp + totalArEgp + fixedAssetsEgp;

  const apControlEgp = accountRows
    .filter((r) => r.normType === 'accounts_payable')
    .reduce((s, r) => s + r.closingEgp, 0);
  const unpaidPayablesEgp = (db.bills || [])
    .filter((b) => branchOk(b.branch_id) && b.status === 'unpaid')
    .reduce((s, b) => s + convertToEgp(b.amount, b.currency, b.rate, rates), 0);
  const totalApEgp = apControlEgp + unpaidPayablesEgp;

  const equitiesEgp = accountRows
    .filter((r) => r.normType === 'equities')
    .reduce((s, r) => s + r.closingEgp, 0);
  const totalLiabilitiesAndEquityEgp = totalApEgp + equitiesEgp + netProfitEgp;

  // Trial Balance Totals
  const totalTrialDebits = accountRows.reduce((s, r) => s + (r.closingEgp >= 0 ? r.closingEgp : 0), 0);
  const totalTrialCredits = accountRows.reduce((s, r) => s + (r.closingEgp < 0 ? Math.abs(r.closingEgp) : 0), 0);

  const refs = (db.refs || []).filter((r) => branchOk(r.branch_id));

  const printableDoc = (
    <div className="bl max-w-[920px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs">
      <h2 className="text-lg font-black uppercase m-0 mb-1">
        {db.brand?.name || 'ShipERP'} — FINANCIAL STATEMENTS REPORT
      </h2>
      <p className="text-[11px] text-gray-600 mb-4">
        Period: {fromDate || 'Inception'} to {toDate || 'Present'} | Functional Currency: EGP
      </p>

      <h3 className="font-bold uppercase text-xs mb-1">1. Income Statement (Profit &amp; Loss)</h3>
      <table className="w-full border-collapse border border-black mb-4 text-[11px]">
        <tbody>
          <tr><td className="border border-black p-1.5">Operating Freight &amp; Service Revenue</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(totalRevenueEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Direct Costs &amp; Vendor Bills</td><td className="border border-black p-1.5 text-right font-mono">({fromMinor(totalCostOfOpsEgp)})</td></tr>
          <tr className="bg-gray-100 font-bold"><td className="border border-black p-1.5">Gross Profit</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(grossProfitEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Allocated Overhead ({overheadPct}%) &amp; Operating Expenses</td><td className="border border-black p-1.5 text-right font-mono">({fromMinor(overheadEgp + Math.max(0, expenseAccountTxnsEgp))})</td></tr>
          <tr><td className="border border-black p-1.5">Corporate Tax Provision ({taxPct}%)</td><td className="border border-black p-1.5 text-right font-mono">({fromMinor(corpTaxEgp)})</td></tr>
          <tr className="bg-gray-100 font-black"><td className="border border-black p-1.5">Net Profit / (Loss)</td><td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(netProfitEgp)}</td></tr>
        </tbody>
      </table>

      <h3 className="font-bold uppercase text-xs mb-1">2. Balance Sheet Summary</h3>
      <table className="w-full border-collapse border border-black text-[11px]">
        <tbody>
          <tr className="bg-gray-100 font-bold"><td colSpan={2} className="border border-black p-1.5">ASSETS</td></tr>
          <tr><td className="border border-black p-1.5">Bank and Boxes</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(bankAndBoxesEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Accounts Receivable</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(totalArEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Fixed Assets</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(fixedAssetsEgp)}</td></tr>
          <tr className="font-black"><td className="border border-black p-1.5">Total Assets</td><td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(totalAssetsEgp)}</td></tr>
          <tr className="bg-gray-100 font-bold"><td colSpan={2} className="border border-black p-1.5">LIABILITIES &amp; EQUITIES</td></tr>
          <tr><td className="border border-black p-1.5">Accounts Payable</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(totalApEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Share Capital &amp; Equities</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(equitiesEgp)}</td></tr>
          <tr><td className="border border-black p-1.5">Current Period Net Profit</td><td className="border border-black p-1.5 text-right font-mono">{fromMinor(netProfitEgp)}</td></tr>
          <tr className="font-black"><td className="border border-black p-1.5">Total Liabilities &amp; Equities</td><td className="border border-black p-1.5 text-right font-mono">EGP {fromMinor(totalLiabilitiesAndEquityEgp)}</td></tr>
        </tbody>
      </table>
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
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
          />
          <input
            type="date"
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
              <div className="text-xs text-[var(--mut)]">Gross Revenue (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--ac)] mt-1">
                {fromMinor(totalRevenueEgp)}
              </div>
              <div className="text-[11px] text-[var(--mut)] mt-1">Collected: {fromMinor(paidRevenueEgp)}</div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Direct Costs &amp; Bills (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--rd)] mt-1">
                {fromMinor(totalCostOfOpsEgp)}
              </div>
              <div className="text-[11px] text-[var(--mut)] mt-1">
                {bills.length} Bills + {costs.length} Direct Costs
              </div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Gross Profit (EGP)</div>
              <div className="text-2xl font-black font-mono text-[var(--ok)] mt-1">
                {fromMinor(grossProfitEgp)}
              </div>
              <div className="text-[11px] text-[var(--mut)] mt-1">
                Margin: {totalRevenueEgp > 0 ? Math.round((grossProfitEgp * 100) / totalRevenueEgp) : 0}%
              </div>
            </div>
            <div className="p-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)]">
              <div className="text-xs text-[var(--mut)]">Net Profit After Tax (EGP)</div>
              <div className={`text-2xl font-black font-mono mt-1 ${netProfitEgp >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                {fromMinor(netProfitEgp)}
              </div>
              <div className="text-[11px] text-[var(--mut)] mt-1">Tax ({taxPct}%): {fromMinor(corpTaxEgp)}</div>
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold text-[var(--ink)] mb-4">
              Income Statement / Profit &amp; Loss (EGP)
            </h3>
            <table className="w-full text-left text-xs border-collapse">
              <tbody className="divide-y divide-[var(--ln)]">
                <tr>
                  <td className="py-2.5 px-3 font-semibold">Operating Revenue (Freight, THC, Fees)</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ac)]">
                    EGP {fromMinor(totalRevenueEgp)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3">Less: Vendor Bills Subtotal</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">
                    ({fromMinor(billsExpenseEgp)})
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3">Less: Direct Operational Costs</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">
                    ({fromMinor(directCostsEgp)})
                  </td>
                </tr>
                <tr className="bg-[var(--bg)] font-bold">
                  <td className="py-3 px-3">Gross Operating Profit</td>
                  <td className="py-3 px-3 text-right font-mono">
                    EGP {fromMinor(grossProfitEgp)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3">Less: Expense Accounts Journal Entries</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">
                    ({fromMinor(Math.max(0, expenseAccountTxnsEgp))})
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3">Less: Overhead Allocation ({overheadPct}%)</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">
                    ({fromMinor(overheadEgp)})
                  </td>
                </tr>
                <tr className="bg-[var(--bg)] font-bold">
                  <td className="py-3 px-3">Pre-Tax Operating Profit</td>
                  <td className="py-3 px-3 text-right font-mono">
                    EGP {fromMinor(operatingProfitEgp)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3">Less: Estimated Corporate Tax ({taxPct}%)</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--ac2)]">
                    ({fromMinor(corpTaxEgp)})
                  </td>
                </tr>
                <tr className="bg-[var(--ac)]/10 font-black text-sm">
                  <td className="py-3.5 px-3 text-[var(--ink)]">Net Profit / (Loss)</td>
                  <td className={`py-3.5 px-3 text-right font-mono ${netProfitEgp >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                    EGP {fromMinor(netProfitEgp)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. BALANCE SHEET */}
      {activeTab === 'balance' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Assets (EGP)</h3>
            <table className="w-full text-left text-xs border-collapse">
              <tbody className="divide-y divide-[var(--ln)]">
                <tr>
                  <td className="py-3 px-2 font-semibold">Bank and Boxes (Cash, Bank &amp; Custody)</td>
                  <td className="py-3 px-2 text-right font-mono font-bold">EGP {fromMinor(bankAndBoxesEgp)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-2 font-semibold">Accounts Receivable (Open Invoices + AR Control)</td>
                  <td className="py-3 px-2 text-right font-mono font-bold">EGP {fromMinor(totalArEgp)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-2 font-semibold">Fixed Assets (Containers, Yard Equipment)</td>
                  <td className="py-3 px-2 text-right font-mono font-bold">EGP {fromMinor(fixedAssetsEgp)}</td>
                </tr>
                <tr className="bg-[var(--ac)]/10 font-black text-sm">
                  <td className="py-3.5 px-2">Total Assets</td>
                  <td className="py-3.5 px-2 text-right font-mono text-[var(--ac)]">
                    EGP {fromMinor(totalAssetsEgp)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Liabilities &amp; Equities (EGP)</h3>
            <table className="w-full text-left text-xs border-collapse">
              <tbody className="divide-y divide-[var(--ln)]">
                <tr>
                  <td className="py-3 px-2 font-semibold">Accounts Payable (Unpaid Bills + AP Control)</td>
                  <td className="py-3 px-2 text-right font-mono font-bold text-[var(--rd)]">
                    EGP {fromMinor(totalApEgp)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-2 font-semibold">Equities &amp; Share Capital</td>
                  <td className="py-3 px-2 text-right font-mono font-bold">EGP {fromMinor(equitiesEgp)}</td>
                </tr>
                <tr>
                  <td className="py-3 px-2 font-semibold">Current Period Net Profit / Retained Earnings</td>
                  <td className={`py-3 px-2 text-right font-mono font-bold ${netProfitEgp >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                    EGP {fromMinor(netProfitEgp)}
                  </td>
                </tr>
                <tr className="bg-[var(--ac)]/10 font-black text-sm">
                  <td className="py-3.5 px-2">Total Liabilities &amp; Equities</td>
                  <td className="py-3.5 px-2 text-right font-mono text-[var(--ac)]">
                    EGP {fromMinor(totalLiabilitiesAndEquityEgp)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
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

      {/* 4. REFERENCE PROFITABILITY */}
      {activeTab === 'refs' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] grid grid-cols-1 sm:grid-cols-3 gap-4 items-center text-xs">
            <label className="font-semibold text-[var(--mut)]">
              Overhead % of Gross Revenue
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={overheadPct}
                onChange={(e) => setOverheadPct(parseFloat(e.target.value) || 0)}
                onBlur={() =>
                  onSaveDb && onSaveDb({ ...db, rpt: { oh: overheadPct, tax: taxPct } })
                }
                className="w-full mt-1 px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>
            <label className="font-semibold text-[var(--mut)]">
              Corporate Income Tax %
              <input
                type="number"
                min="0"
                max="50"
                step="0.5"
                value={taxPct}
                onChange={(e) => setTaxPct(parseFloat(e.target.value) || 0)}
                onBlur={() =>
                  onSaveDb && onSaveDb({ ...db, rpt: { oh: overheadPct, tax: taxPct } })
                }
                className="w-full mt-1 px-3 py-1.5 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>
            <div className="text-[var(--mut)]">
              Profitability per operational reference file including Invoices, Vendor Bills, and Direct Costs in EGP.
            </div>
          </div>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                  <th className="py-2 px-3">Ref No.</th>
                  <th className="py-2 px-3">Client / File</th>
                  <th className="py-2 px-3 text-right">Revenue (EGP)</th>
                  <th className="py-2 px-3 text-right">Bills &amp; Costs (EGP)</th>
                  <th className="py-2 px-3 text-right">Gross Profit</th>
                  <th className="py-2 px-3 text-right">Overhead</th>
                  <th className="py-2 px-3 text-right">Tax</th>
                  <th className="py-2 px-3 text-right">Net Profit (EGP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ln)]">
                {refs.map((r) => {
                  const rInvs = db.invoices.filter((i) => i.ref_id === r.id || i.ref_id === r.no);
                  const rCosts = (db.costs || []).filter((c) => c.ref_id === r.id || c.ref_id === r.no);
                  const rBills = (db.bills || []).filter((b) => b.ref_id === r.id || b.ref_id === r.no);
                  const revMinor = rInvs.reduce(
                    (s, i) => s + convertToEgp(i.subtotal || i.amount, i.currency, i.rate, rates),
                    0
                  );
                  const costMinor =
                    rCosts.reduce((s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates), 0) +
                    rBills.reduce((s, b) => s + convertToEgp(b.subtotal || b.amount, b.currency, b.rate, rates), 0);
                  const extraMinor = toMinor(r.extra || '0');
                  const prof = calculateNetProfit(revMinor, costMinor, overheadPct, extraMinor, taxPct);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--ac)]">{r.no}</td>
                      <td className="py-2.5 px-3 font-semibold">{r.customer}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{fromMinor(revMinor)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--rd)]">{fromMinor(costMinor)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{fromMinor(prof.gross)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--mut)]">{fromMinor(prof.oh)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-[var(--ac2)]">{fromMinor(prof.tx)}</td>
                      <td className={`py-2.5 px-3 text-right font-mono font-black ${prof.net >= 0 ? 'text-[var(--ok)]' : 'text-[var(--rd)]'}`}>
                        {fromMinor(prof.net)}
                      </td>
                    </tr>
                  );
                })}
                {refs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">
                      No operational references found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
