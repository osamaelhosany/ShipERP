import React, { useState } from 'react';
import {
  ShipERPDatabase,
  User,
  ExchangeRate,
  ExchangeRateHistoryEntry,
} from '../types/erp';
import { logAudit, uid } from '../services/db';
import {
  toMinor,
  fromMinor,
  getRateOfForDate,
} from '../utils/calculations';
import {
  BadgeDollarSign,
  Plus,
  ArrowRightLeft,
  Save,
  Calendar,
  Trash2,
  Coins,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate, fmtDateOr } from '../utils/dates';

interface FinanceExtraViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
}

export const RatesView: React.FC<FinanceExtraViewProps> = ({
  db,
  user,
  onSaveDb,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'daily' | 'currencies'>('daily');
  const todayStr = new Date().toISOString().slice(0, 10);

  // Add/Update Daily Rate state
  const [rateCode, setRateCode] = useState('USD');
  const [rateDate, setRateDate] = useState(todayStr);
  const [rateValue, setRateValue] = useState('48.50');
  const [rateNote, setRateNote] = useState('');
  const [filterCode, setFilterCode] = useState('ALL');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');

  // New Currency state
  const [newCurrCode, setNewCurrCode] = useState('');
  const [newCurrName, setNewCurrName] = useState('');
  const [newCurrSymbol, setNewCurrSymbol] = useState('');
  const [newCurrRate, setNewCurrRate] = useState('1.00');

  // Calculator state
  const [calcAmt, setCalcAmt] = useState('1000.00');
  const [calcCurr, setCalcCurr] = useState('USD');
  const [calcDate, setCalcDate] = useState(todayStr);

  const rates = db.rates || [];
  const rateHistory = db.rate_history || [];
  const canWrite = user.role === 'admin' || user.role === 'finance';

  const handleSaveDailyRate = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(rateValue);
    if (!(numeric > 0)) {
      alert('Exchange rate must be greater than zero.');
      return;
    }
    const cleanRate = numeric.toFixed(4).replace(/\.?0+$/, (m) => (m.includes('.') ? '.00' : m));
    const formattedRate = numeric.toFixed(2);

    // Update or insert into rate_history for (code, date)
    const existingIdx = rateHistory.findIndex(
      (h) => h.code === rateCode && h.date === rateDate
    );
    let nextHistory: ExchangeRateHistoryEntry[];
    if (existingIdx !== -1) {
      nextHistory = rateHistory.map((h, i) =>
        i === existingIdx
          ? { ...h, rate: formattedRate, note: rateNote.trim() || h.note, updated_by: user.email }
          : h
      );
    } else {
      nextHistory = [
        {
          id: uid(),
          code: rateCode,
          date: rateDate,
          rate: formattedRate,
          note: rateNote.trim() || 'Daily FX rate',
          updated_by: user.email,
        },
        ...rateHistory,
      ];
    }

    // Also update spot rate on currencies list with the latest dated entry
    const latestForCode = nextHistory
      .filter((h) => h.code === rateCode)
      .sort((a, b) => b.date.localeCompare(a.date))[0];

    const nextRates = rates.map((r) =>
      r.code === rateCode
        ? {
            ...r,
            rate: latestForCode ? latestForCode.rate : cleanRate,
            date: latestForCode ? latestForCode.date : rateDate,
          }
        : r
    );

    logAudit(db, 'rates.dated_updated', `${rateCode} on ${fmtDate(rateDate)} = ${formattedRate} EGP`, user.email);
    onSaveDb({ ...db, rates: nextRates, rate_history: nextHistory });
    if (onNotify) onNotify(`${rateCode} rate for ${fmtDate(rateDate)} saved (${formattedRate} EGP)`);
    setRateNote('');
  };

  const handleDeleteHistoryEntry = (id: string) => {
    const nextHistory = rateHistory.filter((h) => h.id !== id);
    onSaveDb({ ...db, rate_history: nextHistory });
    if (onNotify) onNotify('Exchange rate history entry removed.');
  };

  const handleAddCurrency = (e: React.FormEvent) => {
    e.preventDefault();
    const code = newCurrCode.trim().toUpperCase();
    if (!code || code.length < 2) return;
    if (rates.some((r) => r.code.toUpperCase() === code)) {
      alert(`Currency ${code} already exists.`);
      return;
    }

    const numeric = parseFloat(newCurrRate) || 1;
    const newCurrency: ExchangeRate = {
      code,
      name: newCurrName.trim() || code,
      symbol: newCurrSymbol.trim() || code,
      rate: numeric.toFixed(2),
      date: todayStr,
      active: true,
    };

    const nextHistory: ExchangeRateHistoryEntry[] = [
      {
        id: uid(),
        code,
        date: todayStr,
        rate: numeric.toFixed(2),
        note: 'Initial currency rate',
        updated_by: user.email,
      },
      ...rateHistory,
    ];

    logAudit(db, 'currencies.added', `${code} (${newCurrency.name})`, user.email);
    onSaveDb({ ...db, rates: [...rates, newCurrency], rate_history: nextHistory });
    if (onNotify) onNotify(`Currency ${code} added!`);
    setNewCurrCode('');
    setNewCurrName('');
    setNewCurrSymbol('');
    setNewCurrRate('1.00');
  };

  const handleToggleCurrency = (code: string) => {
    const nextRates = rates.map((r) =>
      r.code === code && !r.is_base ? { ...r, active: r.active === false } : r
    );
    onSaveDb({ ...db, rates: nextRates });
  };

  const handleDeleteCurrency = (code: string) => {
    if (code === 'EGP') return;
    const nextRates = rates.filter((r) => r.code !== code);
    logAudit(db, 'currencies.deleted', code, user.email);
    onSaveDb({ ...db, rates: nextRates });
    if (onNotify) onNotify(`Currency ${code} removed.`);
  };

  const filteredHistory = [...rateHistory]
    .filter((h) => {
      if (filterCode !== 'ALL' && h.code !== filterCode) return false;
      if (filterFromDate && h.date < filterFromDate) return false;
      if (filterToDate && h.date > filterToDate) return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));

  const effectiveCalcRate = getRateOfForDate(calcCurr, calcDate, rates, rateHistory);
  const calculatedEgpMinor = Math.round(toMinor(calcAmt) * effectiveCalcRate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('daily')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'daily'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)]'
          }`}
        >
          <Calendar className="w-4 h-4" /> Exchange Rates (Date by Date)
        </button>
        <button
          onClick={() => setActiveTab('currencies')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            activeTab === 'currencies'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)]'
          }`}
        >
          <Coins className="w-4 h-4" /> Currencies List ({rates.length})
        </button>
      </div>

      {activeTab === 'daily' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Add / Update Rate for Specific Date */}
            {canWrite && (
              <form
                onSubmit={handleSaveDailyRate}
                className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-3"
              >
                <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
                  <BadgeDollarSign className="w-5 h-5 text-[var(--ac)]" /> Record Rate for Date
                </h3>
                <p className="text-xs text-[var(--mut)] m-0">
                  Log official daily exchange rates against base currency (EGP). Invoices & bills automatically look up the rate for their document date.
                </p>

                <label className="block text-xs font-semibold text-[var(--mut)]">
                  Currency
                  <select
                    value={rateCode}
                    onChange={(e) => setRateCode(e.target.value)}
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-sm text-[var(--ink)] font-bold"
                  >
                    {rates
                      .filter((r) => r.code !== 'EGP')
                      .map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.code} — {r.name}
                        </option>
                      ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-[var(--mut)]">
                  Effective Date
                  <DateInput
                    value={rateDate}
                    onChange={(e) => setRateDate(e.target.value)}
                    required
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-sm text-[var(--ink)]"
                  />
                </label>

                <label className="block text-xs font-semibold text-[var(--mut)]">
                  Exchange Rate (1 {rateCode} = ? EGP)
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    value={rateValue}
                    onChange={(e) => setRateValue(e.target.value)}
                    required
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  />
                </label>

                <label className="block text-xs font-semibold text-[var(--mut)]">
                  Source / Note (Optional)
                  <input
                    type="text"
                    placeholder="e.g. CBE Official Closing Rate"
                    value={rateNote}
                    onChange={(e) => setRateNote(e.target.value)}
                    className="w-full mt-1 px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-sm text-[var(--ink)]"
                  />
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer shadow-sm"
                >
                  Save Daily Exchange Rate
                </button>
              </form>
            )}

            {/* Instant Date-Aware Currency Converter */}
            <div className={`p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4 ${canWrite ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-[var(--ac)]" /> Date-Aware Currency Calculator
              </h3>
              <div className="p-4 rounded-xl border border-[var(--ln)] bg-[var(--bg)] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-xs font-semibold text-[var(--mut)]">
                    Foreign Amount
                    <input
                      type="number"
                      step="0.01"
                      value={calcAmt}
                      onChange={(e) => setCalcAmt(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm font-mono text-[var(--ink)]"
                    />
                  </label>
                  <label className="text-xs font-semibold text-[var(--mut)]">
                    Currency
                    <select
                      value={calcCurr}
                      onChange={(e) => setCalcCurr(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                    >
                      {rates.map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.code} ({r.name})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-[var(--mut)]">
                    Valuation Date
                    <DateInput
                      value={calcDate}
                      onChange={(e) => setCalcDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-[var(--ln)] flex flex-wrap justify-between items-center gap-3">
                  <span className="text-xs text-[var(--mut)]">
                    Applied Rate on {fmtDate(calcDate)}: <strong className="font-mono text-[var(--ink)]">1 {calcCurr} = {effectiveCalcRate} EGP</strong>
                  </span>
                  <div className="text-2xl font-black font-mono text-[var(--ac)]">
                    EGP {fromMinor(calculatedEgpMinor)}
                  </div>
                </div>
              </div>

              {/* Latest Spot Rates Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                {rates
                  .filter((r) => r.code !== 'EGP')
                  .map((r) => (
                    <div
                      key={r.code}
                      className="p-3 rounded-xl border border-[var(--ln)] bg-[var(--bg)]/60 text-xs"
                    >
                      <div className="font-bold text-[var(--ink)]">
                        {r.code} <span className="text-[var(--mut)] font-normal">({r.symbol || r.code})</span>
                      </div>
                      <div className="text-base font-black font-mono text-[var(--ac)] mt-0.5">
                        {r.rate} EGP
                      </div>
                      <div className="text-[10px] text-[var(--mut)]">As of {fmtDateOr(r.date, '—')}</div>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {/* Date-by-Date Exchange Rate Log */}
          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h3 className="text-base font-bold text-[var(--ink)] m-0">
                Date-by-Date Exchange Rate History ({filteredHistory.length})
              </h3>
              <div className="flex flex-wrap items-end gap-2 text-xs">
                <select
                  value={filterCode}
                  onChange={(e) => setFilterCode(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                >
                  <option value="ALL">All Currencies</option>
                  {rates
                    .filter((r) => r.code !== 'EGP')
                    .map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code}
                      </option>
                    ))}
                </select>
                <DateInput
                  value={filterFromDate}
                  onChange={(e) => setFilterFromDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
                <DateInput
                  value={filterToDate}
                  onChange={(e) => setFilterToDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--bg)] text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Currency</th>
                    <th className="py-2 px-3 text-right">Rate (1 Unit = EGP)</th>
                    <th className="py-2 px-3">Note / Source</th>
                    <th className="py-2 px-3">Updated By</th>
                    {canWrite && <th className="py-2 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {filteredHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-[var(--ln)]/15">
                      <td className="py-2.5 px-3 font-mono font-semibold">{fmtDate(h.date)}</td>
                      <td className="py-2.5 px-3 font-bold text-[var(--ac)]">{h.code}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--ink)]">
                        {h.rate} EGP
                      </td>
                      <td className="py-2.5 px-3 text-[var(--mut)]">{h.note || '—'}</td>
                      <td className="py-2.5 px-3 text-[var(--mut)]">{h.updated_by || 'system'}</td>
                      {canWrite && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => handleDeleteHistoryEntry(h.id)}
                            className="p-1 rounded-lg border border-[var(--ln)] text-red-400 hover:bg-red-500/20 cursor-pointer"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--mut)] italic">
                        No historical exchange rate records matching filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CURRENCIES LIST TAB */}
      {activeTab === 'currencies' && (
        <div className="space-y-6">
          {canWrite && (
            <form
              onSubmit={handleAddCurrency}
              className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end text-xs"
            >
              <label className="font-semibold text-[var(--mut)]">
                ISO Currency Code *
                <input
                  type="text"
                  maxLength={5}
                  placeholder="e.g. $"
                  value={newCurrCode}
                  onChange={(e) => setNewCurrCode(e.target.value.toUpperCase())}
                  required
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono uppercase"
                />
              </label>
              <label className="font-semibold text-[var(--mut)] sm:col-span-2">
                Currency Name *
                <input
                  type="text"
                  placeholder="e.g. UAE Dirham"
                  value={newCurrName}
                  onChange={(e) => setNewCurrName(e.target.value)}
                  required
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>
              <label className="font-semibold text-[var(--mut)]">
                Symbol
                <input
                  type="text"
                  placeholder="e.g. $"
                  value={newCurrSymbol}
                  onChange={(e) => setNewCurrSymbol(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                />
              </label>
              <label className="font-semibold text-[var(--mut)]">
                Initial Rate to EGP
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={newCurrRate}
                  onChange={(e) => setNewCurrRate(e.target.value)}
                  required
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                />
              </label>
              <div className="sm:col-span-5 flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Add Currency
                </button>
              </div>
            </form>
          )}

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
            <h3 className="text-base font-bold text-[var(--ink)] mb-4">
              Registered Currencies List
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Currency Name</th>
                    <th className="py-2.5 px-3">Symbol</th>
                    <th className="py-2.5 px-3 text-right">Current Spot Rate (EGP)</th>
                    <th className="py-2.5 px-3">Last Updated</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    {canWrite && <th className="py-2.5 px-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {rates.map((r) => (
                    <tr key={r.code} className="hover:bg-[var(--ln)]/15">
                      <td className="py-3 px-3 font-mono font-black text-[var(--ac)]">{r.code}</td>
                      <td className="py-3 px-3 font-semibold text-[var(--ink)]">
                        {r.name}
                        {r.is_base && (
                          <span className="ml-2 px-2 py-0.5 rounded bg-[var(--ac)]/15 text-[var(--ac)] text-[10px] font-bold">
                            BASE
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono">{r.symbol || r.code}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold">{r.rate}</td>
                      <td className="py-3 px-3 text-[var(--mut)]">{fmtDateOr(r.date, '—')}</td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          disabled={!!r.is_base || !canWrite}
                          onClick={() => handleToggleCurrency(r.code)}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer ${
                            r.active !== false
                              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                              : 'bg-gray-500/15 text-gray-400 border border-gray-500/30'
                          }`}
                        >
                          {r.active !== false ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      {canWrite && (
                        <td className="py-3 px-3 text-right">
                          {!r.is_base && (
                            <button
                              onClick={() => handleDeleteCurrency(r.code)}
                              className="p-1 rounded-lg border border-[var(--ln)] text-red-400 hover:bg-red-500/20 cursor-pointer"
                              title="Remove currency"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

