import React from 'react';
import { Invoice, CompanyBrand } from '../../types/erp';
import { fromMinor, toMinor } from '../../utils/calculations';
import { DocHeader } from './MaritimeDocuments';
import { fmtDate, isoDay } from '../../utils/dates';

interface StatementDocProps {
  title: string;
  accountName: string;
  startDate?: string;
  endDate?: string;
  invoices: Invoice[];
  brand?: Partial<CompanyBrand>;
  agentCommissionPct?: number;
  creditTermsText?: string;
  creditLimitText?: string;
}

export const StatementDoc: React.FC<StatementDocProps> = ({
  title,
  accountName,
  startDate,
  endDate,
  invoices,
  brand,
  agentCommissionPct,
  creditTermsText,
  creditLimitText,
}) => {
  // Group invoices by currency
  const currencies = [...new Set(invoices.map((i) => i.currency || 'USD'))];

  return (
    <div className="bl inv max-w-[850px] mx-auto bg-white text-black p-6 border-2 border-black font-sans text-xs leading-normal relative shadow-lg">
      <DocHeader brand={brand} title={title} color="#1d5c8a" />

      <div className="grid grid-cols-12 border border-black mb-4">
        <div className="col-span-7 bx p-2 border-r border-black">
          <small>Statement For Account</small>
          <div className="font-bold text-base">{accountName}</div>
          {creditTermsText && (
            <div className="text-[11px] text-gray-700 mt-0.5">
              <strong>Payment Terms:</strong> {creditTermsText}
              {creditLimitText && ` | Limit: ${creditLimitText}`}
            </div>
          )}
        </div>
        <div className="col-span-5 bx p-2">
          <small>Statement Reporting Period</small>
          <div className="font-mono">
            {fmtDate(startDate) || 'All records'} &rarr; {fmtDate(endDate || isoDay())}
          </div>
          <div className="text-[10px] text-gray-500 mt-0.5">
            Generated: {fmtDate(isoDay())}
          </div>
        </div>
      </div>

      {currencies.map((curr) => {
        const currInvoices = invoices.filter((i) => (i.currency || 'USD') === curr);

        // Build ledger rows:
        // Debits = invoice issued
        // Credits = invoice paid
        interface LedgerRow {
          date: string;
          docNo: string;
          desc: string;
          debit: number;
          credit: number;
        }

        const ledger: LedgerRow[] = [];
        currInvoices.forEach((inv) => {
          const amtMinor = toMinor(inv.amount);
          const invDate = inv.created_at.slice(0, 10);
          ledger.push({
            date: invDate,
            docNo: inv.no,
            desc: `Invoice (${inv.fee_type ? inv.fee_type + ' fee' : 'Freight & Charges'})`,
            debit: amtMinor,
            credit: 0,
          });

          if (inv.status === 'paid') {
            ledger.push({
              date: inv.paid_on || invDate,
              docNo: inv.no,
              desc: 'Payment received & settled',
              debit: 0,
              credit: amtMinor,
            });
          }
        });

        // Sort by date
        ledger.sort((a, b) => a.date.localeCompare(b.date));

        // Filter by date range and calculate running balance
        let runningBalance = 0;
        let totalDebit = 0;
        let totalCredit = 0;

        // Aging breakdown of unpaid items
        const aging = [0, 0, 0, 0]; // 0-30, 31-60, 61-90, 90+
        const now = Date.now();
        currInvoices
          .filter((i) => i.status === 'unpaid')
          .forEach((i) => {
            const ageDays = (now - new Date(i.created_at).getTime()) / (86400 * 1000);
            const amt = toMinor(i.amount);
            if (ageDays <= 30) aging[0] += amt;
            else if (ageDays <= 60) aging[1] += amt;
            else if (ageDays <= 90) aging[2] += amt;
            else aging[3] += amt;
          });

        return (
          <div key={curr} className="mb-6">
            <div className="flex justify-between items-center bg-gray-100 p-2 border border-black font-bold text-xs uppercase mb-1">
              <span>Currency Ledger: {curr}</span>
              <span>Open Unpaid Balance: {curr} {fromMinor(aging.reduce((a, b) => a + b, 0))}</span>
            </div>

            <table className="w-full border-collapse border border-black text-xs mb-2">
              <thead>
                <tr className="bg-gray-50 border-b border-black">
                  <th className="border border-black p-1.5 text-left w-24">Date</th>
                  <th className="border border-black p-1.5 text-left w-28">Doc No.</th>
                  <th className="border border-black p-1.5 text-left">Description</th>
                  <th className="border border-black p-1.5 text-right w-24">Debit (Invoiced)</th>
                  <th className="border border-black p-1.5 text-right w-24">Credit (Paid)</th>
                  <th className="border border-black p-1.5 text-right w-24">Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((row, idx) => {
                  runningBalance += row.debit - row.credit;
                  totalDebit += row.debit;
                  totalCredit += row.credit;

                  return (
                    <tr key={idx} className="hover:bg-gray-50 border-b border-black">
                      <td className="border border-black p-1.5 font-mono text-[11px]">{fmtDate(row.date)}</td>
                      <td className="border border-black p-1.5 font-mono font-bold">{row.docNo}</td>
                      <td className="border border-black p-1.5">{row.desc}</td>
                      <td className="border border-black p-1.5 text-right font-mono">
                        {row.debit > 0 ? fromMinor(row.debit) : '-'}
                      </td>
                      <td className="border border-black p-1.5 text-right font-mono text-emerald-700">
                        {row.credit > 0 ? fromMinor(row.credit) : '-'}
                      </td>
                      <td className="border border-black p-1.5 text-right font-mono font-bold">
                        {fromMinor(runningBalance)}
                      </td>
                    </tr>
                  );
                })}
                {ledger.length === 0 && (
                  <tr>
                    <td colSpan={6} className="border border-black p-3 text-center text-gray-500 italic">
                      No transactions recorded in this currency.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="font-bold bg-gray-50 border-t-2 border-black">
                <tr>
                  <td colSpan={3} className="border border-black p-1.5 text-right">
                    Totals & Closing Balance ({curr}):
                  </td>
                  <td className="border border-black p-1.5 text-right font-mono">{fromMinor(totalDebit)}</td>
                  <td className="border border-black p-1.5 text-right font-mono text-emerald-700">{fromMinor(totalCredit)}</td>
                  <td className="border border-black p-1.5 text-right font-mono font-black">{fromMinor(runningBalance)}</td>
                </tr>
              </tfoot>
            </table>

            {/* Aging summary box */}
            <div className="grid grid-cols-4 gap-2 p-2 border border-black bg-gray-50 text-[10.5px]">
              <div className="text-center border-r border-gray-300">
                <div className="text-gray-500">Current (0-30 Days)</div>
                <div className="font-mono font-bold">{curr} {fromMinor(aging[0])}</div>
              </div>
              <div className="text-center border-r border-gray-300">
                <div className="text-gray-500">31-60 Days</div>
                <div className="font-mono font-bold text-amber-600">{curr} {fromMinor(aging[1])}</div>
              </div>
              <div className="text-center border-r border-gray-300">
                <div className="text-gray-500">61-90 Days</div>
                <div className="font-mono font-bold text-amber-700">{curr} {fromMinor(aging[2])}</div>
              </div>
              <div className="text-center">
                <div className="text-gray-500">Over 90 Days</div>
                <div className="font-mono font-bold text-red-600">{curr} {fromMinor(aging[3])}</div>
              </div>
            </div>

            {/* Agent commission breakdown if applicable */}
            {agentCommissionPct !== undefined && agentCommissionPct > 0 && (
              <div className="mt-2 p-2 bg-blue-50 border border-blue-300 text-[11px] text-blue-900 rounded">
                <strong>Agent Commission Payable ({agentCommissionPct}% of invoiced freight):</strong>{' '}
                <span className="font-mono font-bold">
                  {curr} {fromMinor(Math.round((totalDebit * agentCommissionPct) / 100))}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
