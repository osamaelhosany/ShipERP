import React, { useState } from 'react';
import { ShipERPDatabase, User, CostRecord, ExchangeRate } from '../types/erp';
import { logAudit, uid, nowIso } from '../services/db';
import { toMinor, fromMinor, convertToEgp } from '../utils/calculations';
import { 
  BadgeDollarSign, RefreshCw, Layers, Plus, 
  Receipt, ArrowRightLeft, Image, Save, Check
} from 'lucide-react';

interface FinanceExtraViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

/* ----------------------------------------------------
   1. COSTS VIEW
---------------------------------------------------- */
export const CostsView: React.FC<FinanceExtraViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
}) => {
  const [vendor, setVendor] = useState('');
  const [category, setCategory] = useState('Stevedoring & Crane Handling');
  const [amount, setAmount] = useState('1200.00');
  const [currency, setCurrency] = useState('USD');
  const [desc, setDesc] = useState('Port container handling charges');
  const [refId, setRefId] = useState('');

  const costs = db.costs || [];
  const rates = db.rates || [];

  const filteredCosts = selectedBranch === 'all'
    ? costs
    : costs.filter(c => !c.branch_id || c.branch_id === selectedBranch);

  const handleAddCost = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmount = fromMinor(toMinor(amount));

    const newCost: CostRecord = {
      id: uid(),
      vendor: vendor.trim() || 'Alexandria Container Terminal',
      category,
      amount: cleanAmount,
      currency,
      description: desc,
      ref_id: refId.trim() || undefined,
      date: new Date().toISOString().slice(0, 10),
      branch_id: selectedBranch === 'all' ? undefined : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };

    const nextCosts = [newCost, ...costs];
    logAudit(db, 'costs.added', `${newCost.vendor} - ${newCost.currency} ${newCost.amount}`, user.email);
    onSaveDb({ ...db, costs: nextCosts });
    if (onNotify) onNotify(`Direct cost of ${newCost.currency} ${newCost.amount} saved!`);
    setVendor('');
    setDesc('');
    setAmount('1200.00');
  };

  const totalCostEgpMinor = filteredCosts.reduce((s, c) => s + convertToEgp(c.amount, c.currency, undefined, rates), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <form onSubmit={handleAddCost} className="card md:col-span-1 space-y-3">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <Plus className="w-5 h-5 text-[var(--ac)]" /> Record Direct Cost
          </h3>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Vendor / Supplier
            <input
              type="text"
              placeholder="e.g. Damietta Port Authority"
              value={vendor}
              onChange={e => setVendor(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              required
            />
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Cost Category
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            >
              <option>Stevedoring & Crane Handling</option>
              <option>Port Dues & Pilotage</option>
              <option>Feeder Haulage & Slot Charter</option>
              <option>Container Equipment Lease</option>
              <option>Customs Escort & Inspection</option>
              <option>Bunkers & Fuel</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold text-[var(--mut)]">
              Amount
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                required
              />
            </label>
            <label className="text-xs font-semibold text-[var(--mut)]">
              Currency
              <select
                value={currency}
                onChange={e => setCurrency(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              >
                <option value="USD">USD</option>
                <option value="EGP">EGP</option>
                <option value="EUR">EUR</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Reference No. (Optional)
            <input
              type="text"
              placeholder="REF-..."
              value={refId}
              onChange={e => setRefId(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            />
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Description / Memo
            <input
              type="text"
              value={desc}
              onChange={e => setDesc(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            />
          </label>

          <button type="submit" className="b w-full py-2 text-sm">
            Save Direct Cost
          </button>
        </form>

        <div className="card md:col-span-2 space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-base font-bold text-[var(--ink)] m-0">Direct Operational Costs</h3>
              <span className="text-xs text-[var(--mut)]">
                Consolidated: EGP {fromMinor(totalCostEgpMinor)}
              </span>
            </div>
            <Receipt className="w-5 h-5 text-[var(--ac)]" />
          </div>

          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Category</th>
                  <th>Ref No.</th>
                  <th>Date</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">EGP Equivalent</th>
                </tr>
              </thead>
              <tbody>
                {filteredCosts.map(c => (
                  <tr key={c.id}>
                    <td className="font-semibold">{c.vendor}</td>
                    <td><span className="tag">{c.category}</span></td>
                    <td className="font-mono text-[var(--ac)]">{c.ref_id || '—'}</td>
                    <td>{c.date}</td>
                    <td className="text-right font-mono font-bold">
                      {c.currency} {c.amount}
                    </td>
                    <td className="text-right font-mono text-[var(--mut)]">
                      EGP {fromMinor(convertToEgp(c.amount, c.currency, undefined, rates))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   2. RATES VIEW
---------------------------------------------------- */
export const RatesView: React.FC<FinanceExtraViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const [calcAmt, setCalcAmt] = useState('1000.00');
  const [calcCurr, setCalcCurr] = useState('USD');

  const rates = db.rates || [];

  const handleUpdateRate = (code: string, newRateStr: string) => {
    const nextRates = rates.map(r => {
      if (r.code === code) {
        return { ...r, rate: newRateStr, date: new Date().toISOString().slice(0, 10) };
      }
      return r;
    });

    logAudit(db, 'rates.updated', `${code} set to ${newRateStr} EGP`, user.email);
    onSaveDb({ ...db, rates: nextRates });
    if (onNotify) onNotify(`${code} rate updated to ${newRateStr} EGP`);
  };

  const calculatedEgpMinor = convertToEgp(calcAmt, calcCurr, undefined, rates);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <BadgeDollarSign className="w-5 h-5 text-[var(--ac)]" /> Commercial Currency Exchange Rates
          </h3>
          <p className="text-xs text-[var(--mut)]">
            Used for calculating Egyptian Customs VAT equivalents and local port settlements.
          </p>

          <div className="tw">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th className="text-right">Rate to 1.00 EGP</th>
                  <th>Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {rates.map(r => (
                  <tr key={r.code}>
                    <td className="font-bold text-[var(--ink)] flex items-center gap-2">
                      <span className="w-8 h-8 rounded-full bg-[var(--bg)] flex items-center justify-center font-mono text-xs">
                        {r.code}
                      </span>
                      <span>1 {r.code}</span>
                    </td>
                    <td className="text-right">
                      <input
                        type="number"
                        step="0.05"
                        defaultValue={r.rate}
                        onBlur={e => handleUpdateRate(r.code, e.target.value)}
                        className="w-24 px-2 py-1 text-xs border border-[var(--ln)] rounded text-right font-mono"
                      />
                    </td>
                    <td className="text-[var(--mut)]">{r.date || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card space-y-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-[var(--ac)]" /> Instant Currency Calculator
          </h3>
          <div className="p-4 rounded-xl border border-[var(--ln)] bg-[var(--bg)] space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-[var(--mut)]">
                Foreign Amount
                <input
                  type="number"
                  value={calcAmt}
                  onChange={e => setCalcAmt(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm font-mono text-[var(--ink)]"
                />
              </label>

              <label className="text-xs font-semibold text-[var(--mut)]">
                Currency
                <select
                  value={calcCurr}
                  onChange={e => setCalcCurr(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  {rates.map(r => (
                    <option key={r.code} value={r.code}>{r.code} ({r.name})</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="pt-3 border-t border-[var(--ln)] flex justify-between items-center">
              <span className="text-xs text-[var(--mut)]">Converted Egyptian Pounds:</span>
              <div className="text-2xl font-black font-mono text-[var(--ac)]">
                EGP {fromMinor(calculatedEgpMinor)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------
   3. INVOICE LAYOUT DESIGNER VIEW
---------------------------------------------------- */
export const InvLayoutView: React.FC<FinanceExtraViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const currentTpl = db.tpl || {
    company: 'ShipERP Maritime Shipping Line',
    title: 'Commercial Freight Tax Invoice',
    tax_no: '200-482-192',
    color: '#1d5c8a',
    address: '14 Al-Horeya Avenue, Port of Alexandria, Egypt',
    bank: 'National Bank of Egypt - IBAN: EG38000200010000000001928472',
    notes: 'Please quote invoice number on all remittances.',
    paid_stamp: true,
    stamp_pos: 'right',
    stamp_color: '#b3372f',
    cols: { qty: true, unit: true },
    L: {},
  };

  const [bank, setBank] = useState(currentTpl.bank || '');
  const [notes, setNotes] = useState(currentTpl.notes || '');
  const [paidStamp, setPaidStamp] = useState(currentTpl.paid_stamp ?? true);

  const handleSaveLayout = (e: React.FormEvent) => {
    e.preventDefault();
    const nextTpl = {
      ...currentTpl,
      bank,
      notes,
      paid_stamp: paidStamp,
    };

    logAudit(db, 'invoice.layout_saved', 'Updated invoice template formatting', user.email);
    onSaveDb({ ...db, tpl: nextTpl });
    if (onNotify) onNotify('Invoice layout configuration successfully saved!');
  };

  return (
    <div className="space-y-6">
      <div className="card">
        <h3 className="text-base font-bold text-[var(--ink)] mb-2 flex items-center gap-2">
          <Layers className="w-5 h-5 text-[var(--ac)]" /> Ocean Freight Tax Invoice Layout Customizer
        </h3>
        <p className="text-xs text-[var(--mut)] mb-4">
          Customize the remittance credentials, bank instructions, and paid maritime stamps printed on client invoices.
        </p>

        <form onSubmit={handleSaveLayout} className="space-y-4">
          <label className="block text-xs font-semibold text-[var(--mut)]">
            Bank Remittance Instructions Printed on Invoice
            <textarea
              rows={3}
              value={bank}
              onChange={e => setBank(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
            />
          </label>

          <label className="block text-xs font-semibold text-[var(--mut)]">
            Invoice Notes & Settlement Terms
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
            />
          </label>

          <div className="flex flex-wrap gap-6 pt-2">
            <label className="flex items-center gap-2 text-xs text-[var(--ink)] font-medium">
              <input
                type="checkbox"
                checked={paidStamp}
                onChange={e => setPaidStamp(e.target.checked)}
                className="rounded border-[var(--ln)]"
              />
              Include "PAID & RELEASED" Official Maritime Stamp on Settled Invoices
            </label>
          </div>

          <div className="pt-3">
            <button type="submit" className="b flex items-center gap-2 px-5 py-2 text-sm">
              <Save className="w-4 h-4" /> Save Invoice Layout
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
