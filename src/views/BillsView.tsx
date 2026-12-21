import React, { useState, useEffect } from 'react';
import { vatRateOn } from '../utils/taxRates';
import {
  ShipERPDatabase,
  User,
  VendorBill,
  VendorBillLine,
  CostRecord,
  JournalTransaction,
  MasterGenericItem,
} from '../types/erp';
import { seq, getBranchCode, logAudit, uid, nowIso } from '../services/db';
import { MasterSelect, QuickSelect } from '../components/MasterForm';
import {
  toMinor,
  fromMinor,
  calculateInvoiceTotals,
  getRateOfForDate,
  getRateOf,
  convertToEgp,
} from '../utils/calculations';
import { serviceItemsFor } from '../utils/masterData';
import { normalizeAccountType, isMoneyAccount } from '../utils/ledger';
import { billAllocated, billVendor } from '../utils/payables';
import { BillPaymentForm, BillPaymentsList } from './PayablesView';
import {
  Receipt,
  Plus,
  X,
  Edit3,
  Trash2,
  CheckCircle2,
  Printer,
  DollarSign,
} from 'lucide-react';
import { DateInput } from '../components/DateInput';
import { fmtDate } from '../utils/dates';
import { paymentPrint } from '../components/documents/PrintLayoutDocs';

interface BillsViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onNotify?: (msg: string) => void;
  onPrintBill?: (bill: VendorBill) => void;
  /** Prints a payment voucher. */
  onPrint?: (node: React.ReactNode) => void;
}

export const BillsView: React.FC<BillsViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onNotify,
  onPrintBill,
  onPrint,
}) => {
  const [postedPay, setPostedPay] = useState<string | null>(null);
  const postedPayRec = postedPay ? (db.billpays || []).find((p) => p.id === postedPay) : undefined;
  const [activeTab, setActiveTab] = useState<'bills' | 'payments' | 'costs'>('bills');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);
  const [payModalBill, setPayModalBill] = useState<VendorBill | null>(null);

  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const canWrite = user.role === 'admin' || user.role === 'finance';
  const vendors = db.m.vendors || [];
  const rates = db.rates || [];
  const rateHistory = db.rate_history || [];
  const accounts = db.acct || [];
  const expenseAccounts = accounts.filter(
    (a) => normalizeAccountType(a.type) === 'expenses' || normalizeAccountType(a.type) === 'accounts_payable'
  );
  const bankBoxesAccounts = accounts.filter(
    (a) => isMoneyAccount(a)
  );

  // Bill Form State
  const [vendorId, setVendorId] = useState(vendors[0]?.id || '');
  const [vendorName, setVendorName] = useState(vendors[0]?.name || '');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [branchId, setBranchId] = useState(allowedBranches[0]?.id || '');
  const [refId, setRefId] = useState('');
  const [accountId, setAccountId] = useState(expenseAccounts[0]?.id || accounts[0]?.id || '');
  const [currency, setCurrency] = useState('EGP');
  const [rate, setRate] = useState('1');
  const [taxable, setTaxable] = useState(true);
  const [taxRate, setTaxRate] = useState(() => vatRateOn(db, new Date().toISOString().slice(0, 10)));
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<VendorBillLine[]>([
    {
      desc: 'Terminal Handling & Stevedoring',
      category: 'Stevedoring & Crane Handling',
      qty: 1,
      unit: '2500.00',
      tx: true,
    },
  ]);

  // Direct Cost Form State (in Direct Costs tab)
  const [costVendor, setCostVendor] = useState('');
  const [costCategory, setCostCategory] = useState('Stevedoring & Crane Handling');
  const [costAmount, setCostAmount] = useState('1200.00');
  const [costCurrency, setCostCurrency] = useState('USD');
  const [costDesc, setCostDesc] = useState('Port container handling charges');
  const [costRefId, setCostRefId] = useState('');

  useEffect(() => {
    if (!editingId) {
      const matchedRate = getRateOfForDate(currency, billDate, rates, rateHistory);
      setRate(matchedRate > 0 ? String(matchedRate) : '1');
    }
  }, [currency, billDate, rates, rateHistory, editingId]);

  // New bills take the VAT rate in force on the bill date (Accounting › Tax rates).
  useEffect(() => {
    if (!editingId) setTaxRate(vatRateOn(db, billDate));
  }, [billDate, db.taxrates, editingId]);

  const handleVendorSelect = (id: string, created?: MasterGenericItem) => {
    setVendorId(id);
    const v = created || vendors.find((x) => x.id === id);
    if (v) {
      setVendorName(v.name);
      if (v.currency) setCurrency(v.currency);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setBillNo('');
    setNotes('');
    setLines([
      {
        desc: 'Terminal Handling & Stevedoring',
        category: 'Stevedoring & Crane Handling',
        qty: 1,
        unit: '2500.00',
        tx: taxable,
      },
    ]);
  };

  const handleEditBill = (b: VendorBill) => {
    setEditingId(b.id);
    setVendorId(b.vendor_id || '');
    setVendorName(b.vendor);
    setBillNo(b.no);
    setBillDate(b.bill_date);
    setDueDate(b.due_date || b.bill_date);
    setBranchId(b.branch_id || allowedBranches[0]?.id || '');
    setRefId(b.ref_id || '');
    setAccountId(b.account_id || '');
    setCurrency(b.currency);
    setRate(b.rate || '1');
    setTaxable(!!b.taxable);
    setTaxRate(String(b.tax_rate ?? vatRateOn(db, b.bill_date)));
    setNotes(b.notes || '');
    setLines(b.lines || []);
    setActiveTab('bills');
  };

  const addLine = () => {
    setLines([
      ...lines,
      {
        desc: '',
        category: 'Port Dues & Pilotage',
        qty: 1,
        unit: '0.00',
        tx: taxable,
      },
    ]);
  };

  const removeLine = (idx: number) => {
    setLines(lines.filter((_, i) => i !== idx));
  };

  /** Fill a bill line from a service item: name, default cost (converted to the bill currency), VAT, category. */
  const handlePickServiceItem = (index: number, itemId: string, created?: MasterGenericItem) => {
    const next = [...lines];
    if (!itemId) {
      next[index] = { ...next[index], item: undefined };
      return setLines(next);
    }
    const item = created || db.m.service_items?.find((x) => x.id === itemId);
    if (!item) return;
    let cost = parseFloat(item.cost) || 0;
    if (cost && item.currency && item.currency !== currency) {
      const itemRate = getRateOf(item.currency, db.rates || []);
      const curRate = getRateOf(currency, db.rates || []);
      if (itemRate > 0 && curRate > 0) cost = (cost * itemRate) / curRate;
    }
    next[index] = {
      ...next[index],
      item: item.id,
      desc: item.name,
      category: item.category || next[index].category,
      unit: cost > 0 ? cost.toFixed(2) : next[index].unit,
      tx: taxable && item.taxable !== 'no',
    };
    setLines(next);
  };

  const updateLine = (idx: number, field: keyof VendorBillLine, val: any) => {
    const next = [...lines];
    next[idx] = { ...next[idx], [field]: val };
    setLines(next);
  };

  const totals = calculateInvoiceTotals(lines, taxable, taxRate);

  const handleSaveBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) {
      alert('Please select or enter a vendor.');
      return;
    }

    const validLines = lines.filter((l) => l.desc.trim() && toMinor(l.unit) > 0);
    if (validLines.length === 0) {
      alert('Please add at least one line item with a unit cost greater than zero.');
      return;
    }

    const bCode = getBranchCode(db, branchId);
    const assignedNo = billNo.trim() || seq(db, 'BILL', bCode);
    const existingBills = db.bills || [];

    if (editingId && billAllocated(db, editingId) > totals.total) {
      alert(`This bill already has ${fromMinor(billAllocated(db, editingId))} paid; the new total cannot be lower.`);
      return;
    }
    if (editingId) {
      const nextBills = existingBills.map((b) =>
        b.id === editingId
          ? {
              ...b,
              no: assignedNo,
              vendor: vendorName.trim(),
              vendor_id: vendorId || undefined,
              bill_date: billDate,
              due_date: dueDate,
              ref_id: refId || undefined,
              account_id: accountId || undefined,
              currency,
              rate,
              taxable,
              tax_rate: taxRate,
              lines: validLines,
              subtotal: fromMinor(totals.sub),
              tax: fromMinor(totals.tax),
              amount: fromMinor(totals.total),
              notes,
              branch_id: branchId,
            }
          : b
      );
      logAudit(db, 'bills.updated', assignedNo, user.email);
      onSaveDb({ ...db, bills: nextBills });
      if (onNotify) onNotify(`Vendor bill ${assignedNo} updated!`);
    } else {
      const newBill: VendorBill = {
        id: uid(),
        no: assignedNo,
        vendor: vendorName.trim(),
        vendor_id: vendorId || undefined,
        bill_date: billDate,
        due_date: dueDate,
        ref_id: refId || undefined,
        account_id: accountId || undefined,
        currency,
        rate,
        taxable,
        tax_rate: taxRate,
        lines: validLines,
        subtotal: fromMinor(totals.sub),
        tax: fromMinor(totals.tax),
        amount: fromMinor(totals.total),
        status: 'unpaid',
        notes,
        branch_id: branchId,
        created_at: nowIso(),
        created_by: user.email,
      };
      logAudit(db, 'bills.created', `${assignedNo} (${newBill.vendor} - ${currency} ${newBill.amount})`, user.email);
      onSaveDb({ ...db, bills: [newBill, ...existingBills] });
      if (onNotify) onNotify(`Vendor bill ${assignedNo} created!`);
    }

    resetForm();
  };

  const handleDeleteBill = (id: string) => {
    if (deleteArmId !== id) {
      setDeleteArmId(id);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }
    if (billAllocated(db, id) > 0) {
      setDeleteArmId(null);
      alert('This bill has payments. Void them first.');
      return;
    }
    const target = (db.bills || []).find((b) => b.id === id);
    onSaveDb({ ...db, bills: (db.bills || []).filter((b) => b.id !== id) });
    logAudit(db, 'bills.deleted', target?.no || id, user.email);
    setDeleteArmId(null);
    if (onNotify) onNotify(`Bill deleted.`);
  };

  const handleAddCost = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmount = fromMinor(toMinor(costAmount));
    const newCost: CostRecord = {
      id: uid(),
      vendor: costVendor.trim() || vendors[0]?.name || 'Alexandria Container Terminal',
      category: costCategory,
      amount: cleanAmount,
      currency: costCurrency,
      description: costDesc,
      ref_id: costRefId.trim() || undefined,
      date: new Date().toISOString().slice(0, 10),
      branch_id: selectedBranch === 'all' ? undefined : selectedBranch,
      created_at: nowIso(),
      created_by: user.email,
    };
    logAudit(db, 'costs.added', `${newCost.vendor} - ${newCost.currency} ${newCost.amount}`, user.email);
    onSaveDb({ ...db, costs: [newCost, ...(db.costs || [])] });
    if (onNotify) onNotify(`Direct cost of ${newCost.currency} ${newCost.amount} saved!`);
    setCostVendor('');
    setCostDesc('');
    setCostAmount('1200.00');
  };

  const bills = (db.bills || []).filter((b) => {
    const branchOk =
      selectedBranch === 'all'
        ? allowedBranches.some((br) => br.id === b.branch_id) || !b.branch_id
        : b.branch_id === selectedBranch;
    if (!branchOk) return false;
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    return true;
  });

  const filteredCosts =
    selectedBranch === 'all'
      ? db.costs || []
      : (db.costs || []).filter((c) => !c.branch_id || c.branch_id === selectedBranch);

  const totalUnpaidEgp = bills
    .filter((b) => b.status === 'unpaid')
    .reduce((s, b) => s + convertToEgp(b.amount, b.currency, b.rate, rates), 0);

  return (
    <div className="space-y-6">
      {postedPayRec && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs">
          <span className="font-semibold text-[var(--ink)]">Payment {postedPayRec.no} posted to {postedPayRec.vendor_name}.</span>
          {onPrint && (
            <button onClick={() => onPrint(paymentPrint(db, postedPayRec))} className="px-3 py-1.5 rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer">
              <Printer className="w-3.5 h-3.5 inline -mt-0.5" /> Print payment voucher
            </button>
          )}
          <button onClick={() => setPostedPay(null)} className="ml-auto p-1 text-[var(--mut)] cursor-pointer" aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-b border-[var(--ln)] pb-3">
        <button
          onClick={() => setActiveTab('bills')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'bills'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)]'
          }`}
        >
          <Receipt className="w-4 h-4" /> Vendor Bills ({(db.bills || []).length})
        </button>
        <button
          onClick={() => setActiveTab('payments')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'payments'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" /> Bill payments ({(db.billpays || []).length})
        </button>
        <button
          onClick={() => setActiveTab('costs')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'costs'
              ? 'bg-[var(--ac)] text-[var(--onac)] shadow-sm'
              : 'bg-[var(--sf)] text-[var(--ink)] border border-[var(--ln)]'
          }`}
        >
          <DollarSign className="w-4 h-4" /> Direct Operational Costs ({(db.costs || []).length})
        </button>
      </div>

      {activeTab === 'payments' && (
        <div className="space-y-5">
          {canWrite && <BillPaymentForm db={db} user={user} selectedBranch={selectedBranch} onSaveDb={onSaveDb} onNotify={onNotify} onPosted={setPostedPay} />}
          <BillPaymentsList db={db} user={user} selectedBranch={selectedBranch} onSaveDb={onSaveDb} onNotify={onNotify} onPrint={onPrint} />
        </div>
      )}

      {activeTab === 'bills' && (
        <>
          {canWrite && (
            <form
              onSubmit={handleSaveBill}
              className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
                <h3 className="text-base font-bold text-[var(--ink)] m-0">
                  {editingId ? 'Edit Vendor Bill' : 'Create Vendor Bill (Accounts Payable)'}
                </h3>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Select Registered Vendor
                  </label>
                  <MasterSelect
                    db={db}
                    user={user}
                    onSaveDb={onSaveDb}
                    onNotify={onNotify}
                    category="vendors"
                    value={vendorId}
                    onChange={handleVendorSelect}
                    emptyLabel="-- Custom / Manual Vendor --"
                    options={vendors
                      .filter((v) => v.active !== false || v.id === vendorId)
                      .map((v) => ({ value: v.id, label: `${v.name} (${v.type})` }))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Vendor Name *
                  </label>
                  <input
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Supplier legal name"
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Bill No. (Blank = Auto)
                  </label>
                  <input
                    type="text"
                    value={billNo}
                    onChange={(e) => setBillNo(e.target.value)}
                    placeholder="BILL-ALY-2026-00001"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Branch
                  </label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    {allowedBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} - {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Bill Date
                  </label>
                  <DateInput
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Due Date
                  </label>
                  <DateInput
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-bold"
                  >
                    {(rates.length > 0 ? rates : [{ code: 'EGP' }, { code: 'USD' }, { code: 'EUR' }]).map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Rate to EGP on {fmtDate(billDate)}
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Expense / AP Account
                  </label>
                  <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'gl_accounts', initial: { type: 'expenses' } }}
                    value={accountId}
                    onChange={(qv) => setAccountId(qv)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code ? `[${a.code}] ` : ''}{a.name}
                      </option>
                    ))}
                  </QuickSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Operational Reference
                  </label>
                  <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'references' }}
                    value={refId}
                    onChange={(qv) => setRefId(qv)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="">None</option>
                    {(db.refs || []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.no} ({r.name})
                      </option>
                    ))}
                  </QuickSelect>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                    Taxable (Input VAT)
                  </label>
                  <select
                    value={taxable ? 'yes' : 'no'}
                    onChange={(e) => setTaxable(e.target.value === 'yes')}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                  >
                    <option value="yes">Taxable (Input VAT)</option>
                    <option value="no">Exempt / Zero-Rated</option>
                  </select>
                </div>

                {taxable && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                      VAT Rate (%)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Bill Line Items */}
              <div className="space-y-2 pt-2 border-t border-[var(--ln)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--mut)]">
                    Bill Line Items
                  </span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Bill Line
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-[var(--ln)]/60 bg-[var(--bg)]/50 text-xs"
                  >
                    <div className="col-span-3">
                      <MasterSelect
                        db={db}
                        user={user}
                        onSaveDb={onSaveDb}
                        category="service_items"
                        value={line.item || ''}
                        options={serviceItemsFor(db, 'purchases', line.item)}
                        onChange={(v, created) => handlePickServiceItem(idx, v, created)}
                        emptyLabel="Service item..."
                        className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                      />
                      {line.item && line.category && <div className="text-[9px] text-[var(--mut)] mt-0.5 truncate">{line.category}</div>}
                    </div>
                    <div className="col-span-4">
                      <input
                        type="text"
                        placeholder="Charge description *"
                        value={line.desc}
                        onChange={(e) => updateLine(idx, 'desc', e.target.value)}
                        required
                        className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                      />
                    </div>
                    <div className="col-span-1">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={line.qty}
                        onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] text-center font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={line.unit}
                        onChange={(e) => updateLine(idx, 'unit', e.target.value)}
                        required
                        className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono text-right"
                      />
                    </div>
                    <div className="col-span-1 flex items-center justify-center">
                      <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={line.tx || false}
                          onChange={(e) => updateLine(idx, 'tx', e.target.checked)}
                        />
                        <span>VAT</span>
                      </label>
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        disabled={lines.length === 1}
                        className="p-1 rounded text-red-400 hover:bg-red-500/20 disabled:opacity-30 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between p-3 rounded-xl bg-[var(--ln)]/20 text-xs">
                  <span className="text-[var(--mut)]">
                    Subtotal: <strong>{currency} {fromMinor(totals.sub)}</strong> &bull; Input VAT: <strong>{currency} {fromMinor(totals.tax)}</strong>
                  </span>
                  <div className="text-right">
                    <span className="text-[var(--mut)] mr-2">Bill Total:</span>
                    <span className="text-base font-black text-[var(--rd)]">
                      {currency} {fromMinor(totals.total)}
                    </span>
                    {currency !== 'EGP' && parseFloat(rate) > 0 && (
                      <span className="text-xs text-[var(--mut)] ml-2">
                        (EGP {fromMinor(Math.round(totals.total * parseFloat(rate)))})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--ln)]">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional bill notes or vendor invoice reference..."
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-xs text-[var(--ink)]"
                />
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] shadow-md cursor-pointer"
                >
                  {editingId ? 'Save Bill Changes' : 'Save & Post Vendor Bill'}
                </button>
              </div>
            </form>
          )}

          {/* Bills List */}
          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--ink)] m-0">
                  Vendor Bills & Accounts Payable ({bills.length})
                </h3>
                <span className="text-xs text-[var(--mut)]">
                  Total Unpaid Payables: <strong className="text-[var(--rd)] font-mono">EGP {fromMinor(totalUnpaidEgp)}</strong>
                </span>
              </div>
              <div className="flex gap-1.5 text-xs font-bold">
                {(['all', 'unpaid', 'paid'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
                      statusFilter === st
                        ? 'bg-[var(--ac)] text-[var(--onac)]'
                        : 'border border-[var(--ln)] text-[var(--mut)]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2.5 px-3">Bill No.</th>
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Bill / Due Date</th>
                    <th className="py-2.5 px-3 text-right">Subtotal + VAT</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">EGP Equiv.</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {bills.map((b) => {
                    const egpMinor = convertToEgp(b.amount, b.currency, b.rate, rates);
                    return (
                      <tr key={b.id} className="hover:bg-[var(--ln)]/15">
                        <td className="py-3 px-3 font-mono font-bold text-[var(--ac)]">{b.no}</td>
                        <td className="py-3 px-3 font-semibold text-[var(--ink)]">{b.vendor}</td>
                        <td className="py-3 px-3 font-mono text-[11px]">
                          <div>{fmtDate(b.bill_date)}</div>
                          {b.due_date && (
                            <div className="text-[10px] text-[var(--mut)]">Due: {fmtDate(b.due_date)}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[11px] text-[var(--mut)]">
                          {b.subtotal} + {b.tax}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-[var(--ink)]">
                          {b.currency} {b.amount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[var(--mut)]">
                          EGP {fromMinor(egpMinor)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              b.status === 'paid'
                                ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {onPrintBill && (
                              <button
                                onClick={() => onPrintBill(b)}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[11px] font-semibold cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" /> Print
                              </button>
                            )}
                            {canWrite && b.status === 'unpaid' && (
                              <button
                                onClick={() => {
                                  if (b.legacy_gl) {
                                    alert('This bill was created before the general ledger. Post earlier bills first (Accounting › Vendor reports).');
                                    return;
                                  }
                                  setPayModalBill(b);
                                }}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer hover:bg-emerald-500"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Pay Bill
                              </button>
                            )}
                            {canWrite && (
                              <>
                                <button
                                  onClick={() => handleEditBill(b)}
                                  className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/20 text-[var(--mut)] cursor-pointer"
                                  title="Edit Bill"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteBill(b.id)}
                                  className={`p-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                                    deleteArmId === b.id
                                      ? 'bg-red-500 text-white border-red-500 px-2'
                                      : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                                  }`}
                                  title="Delete Bill"
                                >
                                  {deleteArmId === b.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {bills.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[var(--mut)] italic">
                        No vendor bills found. Create one above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Direct Costs Tab */}
      {activeTab === 'costs' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <form
            onSubmit={handleAddCost}
            className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm md:col-span-1 space-y-3"
          >
            <h3 className="text-base font-bold text-[var(--ink)] m-0 flex items-center gap-2">
              <Plus className="w-5 h-5 text-[var(--ac)]" /> Record Direct Cost
            </h3>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Vendor / Supplier
              <input
                type="text"
                placeholder="e.g. Damietta Port Authority"
                value={costVendor}
                onChange={(e) => setCostVendor(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                required
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Cost Category
              <select
                value={costCategory}
                onChange={(e) => setCostCategory(e.target.value)}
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
                  value={costAmount}
                  onChange={(e) => setCostAmount(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
                  required
                />
              </label>
              <label className="text-xs font-semibold text-[var(--mut)]">
                Currency
                <select
                  value={costCurrency}
                  onChange={(e) => setCostCurrency(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
                >
                  {(rates.length > 0 ? rates : [{ code: 'USD' }, { code: 'EGP' }, { code: 'EUR' }]).map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Reference No. (Optional)
              <input
                type="text"
                placeholder="REF-..."
                value={costRefId}
                onChange={(e) => setCostRefId(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)] font-mono"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--mut)]">
              Description
              <input
                type="text"
                value={costDesc}
                onChange={(e) => setCostDesc(e.target.value)}
                className="w-full mt-1 px-3 py-2 border border-[var(--ln)] rounded-lg bg-[var(--sf)] text-sm text-[var(--ink)]"
              />
            </label>
            <button
              type="submit"
              className="w-full py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] cursor-pointer"
            >
              Save Direct Cost
            </button>
          </form>

          <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm md:col-span-2 space-y-4">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">Direct Operational Costs</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                    <th className="py-2 px-3">Vendor</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Ref No.</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3 text-right">EGP Equivalent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ln)]">
                  {filteredCosts.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 px-3 font-semibold">{c.vendor}</td>
                      <td className="py-2 px-3">{c.category}</td>
                      <td className="py-2 px-3 font-mono text-[var(--ac)]">{c.ref_id || '—'}</td>
                      <td className="py-2 px-3">{fmtDate(c.date)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">
                        {c.currency} {c.amount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[var(--mut)]">
                        EGP {fromMinor(convertToEgp(c.amount, c.currency, undefined, rates))}
                      </td>
                    </tr>
                  ))}
                  {filteredCosts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--mut)] italic">
                        No direct costs logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {payModalBill && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-6 overflow-y-auto" onClick={() => setPayModalBill(null)}>
          <div className="w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <BillPaymentForm db={db} user={user} selectedBranch={selectedBranch} onSaveDb={onSaveDb} onNotify={onNotify} initialVendor={billVendor(payModalBill).id} initialBillId={payModalBill.id} onPosted={setPostedPay} onDone={() => setPayModalBill(null)} />
          </div>
        </div>
      )}
    </div>
  );
};
