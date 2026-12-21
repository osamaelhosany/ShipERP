import React, { useState, useEffect } from 'react';
import { needsCreditNote } from '../utils/bookingCancel';
import { vatRateOn } from '../utils/taxRates';
import { ShipERPDatabase, User, Invoice, InvoiceLine, MasterGenericItem } from '../types/erp';
import { MasterSelect, QuickAddButton, QuickSelect } from '../components/MasterForm';
import {
  seq,
  getBranchCode,
  logAudit,
  uid,
  nowIso,
} from '../services/db';
import {
  toMinor,
  fromMinor,
  calculateInvoiceTotals,
  getRateOf,
  getRateOfForDate,
} from '../utils/calculations';
import { ReceiptForm } from './ReceivablesView';
import { receiptPrint } from '../components/documents/PrintLayoutDocs';
import { allocatedTo, creditedTo, invoiceOpen, invoiceParty } from '../utils/receivables';
import { fmtMoney } from '../utils/ledger';
import { Printer, Edit3, Trash2, CheckCircle2, Plus, X, Receipt, FileSpreadsheet } from 'lucide-react';
import { exportInvoiceListXlsx, exportInvoiceXlsx } from '../utils/xlsxExport';
import { DateInput } from '../components/DateInput';
import { serviceItemsFor } from '../utils/masterData';
import { fmtDate } from '../utils/dates';

interface InvoicesViewProps {
  db: ShipERPDatabase;
  user: User;
  selectedBranch: string;
  onSaveDb: (newDb: ShipERPDatabase) => void;
  onPrintInvoice: (inv: Invoice) => void;
  /** Prints a receipt voucher (or another single document). */
  onPrintDoc?: (node: React.ReactNode) => void;
  onNotify?: (msg: string) => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  db,
  user,
  selectedBranch,
  onSaveDb,
  onPrintInvoice,
  onPrintDoc,
  onNotify,
}) => {
  const [payInv, setPayInv] = useState<Invoice | null>(null);
  const [postedReceipt, setPostedReceipt] = useState<string | null>(null);
  const postedReceiptRec = postedReceipt ? (db.receipts || []).find((r) => r.id === postedReceipt) : undefined;
  /** Latest posted receipt that settled this invoice. */
  const lastReceipt = (invId: string) =>
    [...(db.receipts || [])].reverse().find((r) => r.status === 'posted' && r.allocations.some((a) => a.doc_id === invId));
  const allowedBranches =
    user.role === 'admin'
      ? db.branches.filter((b) => b.active)
      : db.branches.filter((b) => b.active && user.branches.includes(b.id));

  const canWrite = user.role === 'admin' || user.role === 'finance';
  const masterProps = { db, user, onSaveDb };

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteArmId, setDeleteArmId] = useState<string | null>(null);

  // Form states
  const [customer, setCustomer] = useState('Mediterranean Agro Exports');
  const [refId, setRefId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [invNo, setInvNo] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rate, setRate] = useState('48.50');
  const [taxable, setTaxable] = useState(true);
  const [docTitle, setDocTitle] = useState<'invoice' | 'statement'>('invoice');
  const [taxRate, setTaxRate] = useState(() => vatRateOn(db, new Date().toISOString().slice(0, 10)));
  const [lines, setLines] = useState<InvoiceLine[]>([
    { desc: 'Ocean Freight 1 x 40HC', qty: 1, unit: '1750.00', tx: false },
  ]);
  const [branchId, setBranchId] = useState(allowedBranches[0]?.id || '');

  const [invDate, setInvDate] = useState(new Date().toISOString().slice(0, 10));

  // Keep exchange rate synced by date
  useEffect(() => {
    if (editingId) return;
    if (currency === 'EGP') {
      setRate('1');
    } else {
      const match = getRateOfForDate(currency, invDate, db.rates || [], db.rate_history || []);
      if (match > 0) {
        setRate(String(match));
      }
    }
  }, [currency, invDate, db.rates, db.rate_history, editingId]);

  // New invoices take the VAT rate in force on the invoice date (Accounting › Tax rates).
  useEffect(() => {
    if (!editingId) setTaxRate(vatRateOn(db, invDate));
  }, [invDate, db.taxrates, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setInvNo('');
    setLines([{ desc: 'Ocean Freight', qty: 1, unit: '1000.00', tx: false }]);
    setTaxable(true);
  };

  const handleEditClick = (inv: Invoice) => {
    setEditingId(inv.id);
    setCustomer(inv.customer);
    setRefId(inv.ref_id || '');
    setAgentId(inv.agent_id || '');
    setInvNo(inv.no);
    setCurrency(inv.currency);
    setRate(inv.rate || String(getRateOf(inv.currency, db.rates || [])) || '1');
    setTaxable(!!inv.taxable);
    setDocTitle(inv.doc_title || 'invoice');
    setTaxRate(String(inv.tax_rate ?? vatRateOn(db, inv.created_at)));
    setLines(
      inv.lines || [
        {
          desc: `Freight`,
          qty: 1,
          unit: inv.amount,
          tx: inv.taxable,
        },
      ]
    );
    setBranchId(inv.branch_id || allowedBranches[0]?.id || '');
    setInvDate(inv.created_at.slice(0, 10));
  };

  const addLine = () => {
    setLines([...lines, { desc: '', qty: 1, unit: '0.00', tx: taxable }]);
  };

  const removeLine = (index: number) => {
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, field: keyof InvoiceLine, value: any) => {
    const updated = [...lines];
    updated[index] = { ...updated[index], [field]: value };
    setLines(updated);
  };

  const handlePickServiceItem = (index: number, itemId: string, created?: MasterGenericItem) => {
    const item = created || db.m.service_items?.find((s) => s.id === itemId);
    if (!item) return;

    const updated = [...lines];
    let price = parseFloat(item.price) || 0;

    // Convert price if item currency differs
    if (item.currency && item.currency !== currency) {
      const itemRate = getRateOf(item.currency, db.rates || []);
      const curRate = getRateOf(currency, db.rates || []);
      if (itemRate > 0 && curRate > 0) {
        price = (price * itemRate) / curRate;
      }
    }

    updated[index] = {
      ...updated[index],
      item: item.id,
      desc: item.name,
      unit: price > 0 ? price.toFixed(2) : updated[index].unit,
      tx: item.taxable === 'yes',
    };
    setLines(updated);
  };

  const totals = calculateInvoiceTotals(lines, taxable, taxRate);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim()) {
      alert('Please enter customer name.');
      return;
    }

    const validLines = lines.filter((l) => l.desc.trim() && toMinor(l.unit) > 0);
    if (validLines.length === 0) {
      alert('Please add at least one line item with a price greater than zero.');
      return;
    }

    if (editingId) {
      const settled = allocatedTo(db, editingId) + creditedTo(db, editingId);
      if (settled > totals.total) {
        alert(`This invoice already has ${fromMinor(settled)} received or credited; the new total cannot be lower. Issue a credit note instead.`);
        return;
      }
      const orig = db.invoices.find((i) => i.id === editingId);
      if (settled > 0 && orig && (orig.currency !== currency || (orig.agent_id || '') !== (agentId || '') || (!orig.agent_id && orig.customer !== customer))) {
        alert('This invoice has receipts or credit notes: its currency and bill-to party cannot change. Void them first or issue a credit note.');
        return;
      }
    }
    const newDb = { ...db, invoices: [...db.invoices] };
    const bCode = getBranchCode(newDb, branchId);

    const invoiceNumber = invNo.trim() || seq(newDb, 'INV', bCode);

    if (editingId) {
      const idx = newDb.invoices.findIndex((i) => i.id === editingId);
      if (idx !== -1) {
        newDb.invoices[idx] = {
          ...newDb.invoices[idx],
          no: invoiceNumber,
          customer,
          ref_id: refId,
          agent_id: agentId,
          currency,
          rate,
          taxable,
          tax_rate: taxRate,
          doc_title: docTitle,
          lines: validLines,
          subtotal: fromMinor(totals.sub),
          tax: fromMinor(totals.tax),
          amount: fromMinor(totals.total),
          branch_id: branchId,
        };
        logAudit(newDb, 'invoice.edited', invoiceNumber, user.email);
      }
    } else {
      const newInv: Invoice = {
        id: uid(),
        no: invoiceNumber,
        booking_id: null,
        branch_id: branchId,
        customer,
        ref_id: refId,
        agent_id: agentId,
        currency,
        rate,
        taxable,
        tax_rate: taxRate,
        doc_title: docTitle,
        lines: validLines,
        subtotal: fromMinor(totals.sub),
        tax: fromMinor(totals.tax),
        amount: fromMinor(totals.total),
        status: 'unpaid',
        created_at: invDate ? `${invDate}T12:00:00.000Z` : nowIso(),
        created_by: user.email,
      };
      newDb.invoices.unshift(newInv);
      logAudit(newDb, 'invoice.created', invoiceNumber, user.email);
    }

    onSaveDb(newDb);
    resetForm();
  };

  const handlePayInvoice = (inv: Invoice) => {
    if (inv.legacy_gl) {
      alert('This invoice was created before the general ledger. Post earlier invoices first (Accounting › Client & agent reports).');
      return;
    }
    setPayInv(inv);
  };

  const handleDeleteInvoice = (invId: string) => {
    if (deleteArmId !== invId) {
      setDeleteArmId(invId);
      setTimeout(() => setDeleteArmId(null), 3000);
      return;
    }

    if (allocatedTo(db, invId) + creditedTo(db, invId) > 0) {
      setDeleteArmId(null);
      alert('This invoice has receipts or credit notes. Void them first, or issue a credit note instead of deleting.');
      return;
    }
    const newDb = { ...db };
    const target = newDb.invoices.find((i) => i.id === invId);
    newDb.invoices = newDb.invoices.filter((i) => i.id !== invId);
    logAudit(newDb, 'invoice.deleted', target?.no || invId, user.email);
    setDeleteArmId(null);
    onSaveDb(newDb);
  };

  const filteredInvoices = db.invoices.filter((i) => {
    if (selectedBranch === 'all') {
      return allowedBranches.some((br) => br.id === i.branch_id);
    }
    return i.branch_id === selectedBranch;
  });

  return (
    <div className="space-y-6">
      {postedReceiptRec && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs">
          <span className="font-semibold text-[var(--ink)]">Receipt {postedReceiptRec.no} posted.</span>
          {onPrintDoc && (
            <button onClick={() => onPrintDoc(receiptPrint(db, postedReceiptRec))} className="px-3 py-1.5 rounded-lg bg-[var(--ac)] text-[var(--onac)] font-semibold cursor-pointer">
              <Printer className="w-3.5 h-3.5 inline -mt-0.5" /> Print receipt voucher
            </button>
          )}
          <button onClick={() => setPostedReceipt(null)} className="ml-auto p-1 text-[var(--mut)] cursor-pointer" aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {/* Creation / Edit Form */}
      {canWrite && (
        <form
          onSubmit={handleSubmit}
          className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[var(--ln)] pb-3">
            <h3 className="text-base font-bold text-[var(--ink)] m-0">
              {editingId ? 'Edit Invoice Particulars' : 'Create Tax Invoice'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs px-2.5 py-1 rounded-lg border border-[var(--ln)] text-[var(--mut)] hover:text-[var(--ink)]"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--mut)] mb-1">
                <span>Customer / Billed Party *</span>
                <QuickAddButton {...masterProps} category="customers" prefill={{ name: customer }} onCreated={setCustomer} />
              </label>
              <input
                type="text"
                list="shiperp-customers-list"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                required
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-semibold"
              />
              <datalist id="shiperp-customers-list">
                {(db.m.customers || []).filter((c) => c.active !== false).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Invoice No. (Blank = Automatic)</label>
              <input
                type="text"
                value={invNo}
                onChange={(e) => setInvNo(e.target.value)}
                placeholder="INV-XXX-2026-00001"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Invoice Date (FX Lookup)</label>
              <DateInput
                value={invDate}
                onChange={(e) => setInvDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-bold"
              >
                {(db.rates && db.rates.length > 0
                  ? db.rates.filter((r) => r.active !== false).map((r) => r.code)
                  : ['USD', 'EGP', 'EUR', 'SAR', 'GBP']
                ).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">
                Rate to EGP (1 {currency} = ? EGP)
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
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Print as</label>
              <select
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value as 'invoice' | 'statement')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="invoice">Invoice</option>
                <option value="statement">Statement</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Taxable Status</label>
              <select
                value={taxable ? 'yes' : 'no'}
                onChange={(e) => setTaxable(e.target.value === 'yes')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="no">Non-Taxable</option>
                <option value="yes">Taxable (VAT)</option>
              </select>
              {!taxable && <p className="mt-1 text-[10px] text-amber-500 font-semibold">Non-Taxable: no VAT is charged on this invoice. Check this is right.</p>}
            </div>

            {taxable && (
              <div>
                <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">VAT Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Reference</label>
              <QuickSelect db={db} user={user} onSaveDb={onSaveDb} onNotify={onNotify} add={{ category: 'references', initial: { customer } }}
                value={refId}
                onChange={(qv) => setRefId(qv)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              >
                <option value="">None</option>
                {db.refs?.map((r) => (
                  <option key={r.id} value={r.id}>{r.no} ({r.name})</option>
                ))}
              </QuickSelect>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--mut)] mb-1">Agent (for Commission)</label>
              <MasterSelect
                {...masterProps}
                category="agents"
                value={agentId}
                onChange={setAgentId}
                emptyLabel="Direct Client (No Agent)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2 pt-2 border-t border-[var(--ln)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--mut)]">
                Line Items
              </span>
              <button
                type="button"
                onClick={addLine}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] text-xs text-[var(--ink)] hover:bg-[var(--ln)]/30 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item Line</span>
              </button>
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-[var(--ln)]/60 bg-[var(--bg)]/50 text-xs"
                >
                  <div className="col-span-3">
                    <MasterSelect
                      {...masterProps}
                      category="service_items"
                      value={line.item || ''}
                      options={serviceItemsFor(db, 'sales', line.item)}
                      onChange={(v, created) => handlePickServiceItem(idx, v, created)}
                      emptyLabel="Predefined service..."
                      className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)]"
                    />
                  </div>

                  <div className="col-span-4">
                    <input
                      type="text"
                      placeholder="Item description *"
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
                      placeholder="Qty"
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
                      placeholder="Price"
                      value={line.unit}
                      onChange={(e) => updateLine(idx, 'unit', e.target.value)}
                      required
                      className="w-full px-2 py-1.5 rounded border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] font-mono text-right"
                    />
                  </div>

                  <div className="col-span-1 flex flex-col items-center justify-center gap-0.5">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px]">
                      <input
                        type="checkbox"
                        checked={line.tx || false}
                        onChange={(e) => updateLine(idx, 'tx', e.target.checked)}
                      />
                      <span>VAT</span>
                    </label>
                    {!(taxable && line.tx) && (
                      <select
                        value={line.no_vat || 'zero_rated'}
                        onChange={(e) => updateLine(idx, 'no_vat' as any, e.target.value)}
                        aria-label="No-VAT code"
                        title="VAT treatment of a line with no VAT: zero-rated (exports, international transport) or exempt"
                        className="w-full rounded border border-[var(--ln)] bg-[var(--sf)] px-0.5 py-0.5 text-[9px] text-[var(--ink)]"
                      >
                        <option value="zero_rated">0% zero-rated</option>
                        <option value="exempt">Exempt</option>
                      </select>
                    )}
                  </div>

                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      disabled={lines.length === 1}
                      className="p-1 rounded text-red-400 hover:bg-red-500/20 disabled:opacity-30"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Live Recalculation footer */}
            <div className="flex flex-wrap items-center justify-between p-3 rounded-xl bg-[var(--ln)]/20 text-xs">
              <span className="text-[var(--mut)]">
                Subtotal: <strong>{currency} {fromMinor(totals.sub)}</strong> &bull; VAT: <strong>{currency} {fromMinor(totals.tax)}</strong>
              </span>
              <div className="text-right">
                <span className="text-[var(--mut)] mr-2">Total Amount:</span>
                <span className="text-base font-black text-[var(--ac)]">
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

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer"
            >
              {editingId ? 'Save Invoice Changes' : 'Issue Invoice'}
            </button>
          </div>
        </form>
      )}

      {/* Invoice list */}
      <div className="p-6 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[var(--ink)] m-0">
            Invoices & Receivables ({filteredInvoices.length})
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--mut)]">
              Invoices are created automatically when bookings are confirmed or manually via the form above.
            </span>
            <button
              onClick={() => exportInvoiceListXlsx(db, filteredInvoices)}
              disabled={!filteredInvoices.length}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)] whitespace-nowrap disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export to Excel
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mut)]">
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Invoice No.</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Customer / Agent</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Amount</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-center">Status</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider">Issue Date</th>
                <th className="py-2.5 px-3 font-semibold uppercase text-[10px] tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ln)]">
              {filteredInvoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-[var(--ln)]/15 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-[var(--ink)]">
                    <div>{inv.no}</div>
                    {inv.fee_type && (
                      <span className="text-[10px] uppercase font-bold text-amber-500">
                        ({inv.fee_type} fee)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-[var(--ink)]">{inv.customer}</div>
                    {inv.agent_id && (
                      <div className="text-[10px] text-[var(--mut)]">
                        Via Agent: {db.m.agents?.find((a) => a.id === inv.agent_id)?.name}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[var(--ink)]">
                    {inv.currency} {inv.amount}
                    {inv.status === 'unpaid' && !inv.legacy_gl && invoiceOpen(db, inv) !== toMinor(inv.amount) && (
                      <div className="text-[9px] text-amber-500">open {fmtMoney(invoiceOpen(db, inv))}</div>
                    )}
                    {inv.legacy_gl && <div className="text-[9px] text-[var(--mut)]">not in ledger</div>}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        inv.status === 'paid'
                          ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                      }`}
                    >
                      {inv.status}
                    </span>
                    {inv.paid_on && (
                      <div className="text-[9px] text-[var(--mut)]">on {fmtDate(inv.paid_on)}</div>
                    )}
                    {needsCreditNote(db, inv) && (
                      <div className="text-[10px] font-semibold text-amber-500" title="The booking is cancelled but this invoice is still unpaid">Needs credit note</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-[var(--mut)] font-mono">
                    {fmtDate(inv.created_at)}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        onClick={() => onPrintInvoice(inv)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print</span>
                      </button>
                      <button
                        onClick={() => exportInvoiceXlsx(db, inv)}
                        title="Download this invoice as an Excel file (.xlsx)"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel</span>
                      </button>
                      {onPrintDoc && lastReceipt(inv.id) && (
                        <button
                          onClick={() => onPrintDoc(receiptPrint(db, lastReceipt(inv.id)!))}
                          title={`Print receipt voucher ${lastReceipt(inv.id)!.no}`}
                          aria-label={`Print receipt voucher ${lastReceipt(inv.id)!.no}`}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-xs font-semibold text-[var(--ink)]"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span className="sr-only">Receipt</span>
                        </button>
                      )}

                      {canWrite && inv.status === 'unpaid' && (
                        <button
                          onClick={() => handlePayInvoice(inv)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-xs shadow-sm hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Receive payment</span>
                        </button>
                      )}

                      {canWrite && (
                        <>
                          <button
                            onClick={() => handleEditClick(inv)}
                            className="p-1 rounded-lg border border-[var(--ln)] hover:bg-[var(--ln)]/30 text-[var(--mut)] hover:text-[var(--ink)]"
                            title="Edit Invoice"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteInvoice(inv.id)}
                            className={`p-1 rounded-lg border text-xs font-bold ${
                              deleteArmId === inv.id
                                ? 'bg-red-500 text-white border-red-500 px-2'
                                : 'border-[var(--ln)] text-red-400 hover:bg-red-500/20'
                            }`}
                            title="Delete Invoice"
                          >
                            {deleteArmId === inv.id ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredInvoices.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-[var(--mut)] italic">
                    No invoices generated yet. Confirm a booking to automatically issue its freight invoice.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {payInv && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-6 overflow-y-auto" onClick={() => setPayInv(null)}>
          <div className="w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <ReceiptForm
              db={db}
              user={user}
              selectedBranch={selectedBranch}
              onSaveDb={onSaveDb}
              onNotify={onNotify}
              initialParty={`${invoiceParty(db, payInv).kind}|${invoiceParty(db, payInv).id}`}
              initialDocId={payInv.id}
              onPosted={setPostedReceipt}
              onDone={() => setPayInv(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
