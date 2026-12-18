/**
 * Accounts payable: vendor bill posting, bill payments, open balances, aging and statements.
 *
 * Bill entry     Dr expense / direct cost (bill account, else 5110 when tied to a reference, else 6110)
 *                Dr VAT input                Cr AP (vendor)
 * Bill payment   Dr AP at the bill rate      Cr bank / cash     (FX difference to 4900)
 */
import { AccountItem, BillPayment, ShipERPDatabase, VendorBill } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import { BASE_CCY, LedgerError, LineInput, Posting, baseMinor, fxRate, newId, normalizeAccountType, postEntry, postings, reverseEntry, sysAccount } from './ledger';
import { fmtDate } from './dates';

export interface Vendor {
  id: string;
  name: string;
}

export const billVendor = (b: Pick<VendorBill, 'vendor' | 'vendor_id'>): Vendor => ({ id: b.vendor_id || b.vendor, name: b.vendor });

export function vendorList(db: ShipERPDatabase): Vendor[] {
  const out = new Map<string, Vendor>();
  for (const v of db.m.vendors || []) out.set(String(v.id), { id: String(v.id), name: String(v.name || v.id) });
  for (const b of db.bills || []) {
    const v = billVendor(b);
    if (!out.has(v.id)) out.set(v.id, v);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function apAccount(db: ShipERPDatabase): AccountItem {
  const acc = sysAccount(db, 'ap');
  if (!acc) throw new LedgerError('Payables control account is missing.');
  return acc;
}

const COST_TYPES = ['expenses', 'cogs', 'fixed_assets', 'current_assets'];

/** Account the bill is charged to. */
export function billExpenseAccount(db: ShipERPDatabase, b: VendorBill): string {
  const own = b.account_id ? (db.acct || []).find((a) => a.id === b.account_id) : undefined;
  if (own && !own.is_group && COST_TYPES.includes(normalizeAccountType(own.type, own))) return own.id;
  const fallback = sysAccount(db, b.ref_id ? 'cogs' : 'expenses');
  if (!fallback) throw new LedgerError('Expense account is missing.');
  return fallback.id;
}

/** Cost account of a service item (its cost GL code), when it is a cost-type account. */
export function serviceCostAccount(db: ShipERPDatabase, itemId?: string): string | undefined {
  if (!itemId) return undefined;
  const item = (db.m.service_items || []).find((s) => s.id === itemId);
  const code = String(item?.cost_account || '').trim();
  if (!code) return undefined;
  const acc = (db.acct || []).find((a) => a.code === code && !a.is_group);
  return acc && COST_TYPES.includes(normalizeAccountType(acc.type, acc)) ? acc.id : undefined;
}

const billItemSig = (b: VendorBill) => (b.lines || []).filter((l) => l.item).map((l) => `${l.item}:${l.qty}:${l.unit}`).join(',');

export const billSig = (b: VendorBill) => {
  const base = [b.no, b.vendor, b.vendor_id || '', b.bill_date, b.currency, b.rate || '', b.subtotal, b.tax, b.amount, b.account_id || '', b.ref_id || '', b.branch_id || ''].join('|');
  const items = billItemSig(b);
  return items ? `${base}|${items}` : base;
};

export function billAllocated(db: ShipERPDatabase, billId: string): number {
  let n = 0;
  for (const p of db.billpays || []) {
    if (p.status !== 'posted') continue;
    for (const a of p.allocations) if (a.doc_id === billId) n += toMinor(a.amount);
  }
  return n;
}

export function billOpen(db: ShipERPDatabase, b: VendorBill): number {
  if (b.legacy_gl) return b.status === 'paid' ? 0 : toMinor(b.amount);
  return toMinor(b.amount) - billAllocated(db, b.id);
}

function billLines(db: ShipERPDatabase, b: VendorBill): LineInput[] {
  const v = billVendor(b);
  const rate = parseFloat(b.rate || '') || undefined;
  const ccy = b.currency || BASE_CCY;
  const memo = `Bill ${b.no}`;
  const tax = toMinor(b.tax || 0);
  const net = toMinor(b.amount) - tax;
  // Cost split by service item cost account; other lines go to the bill's account. Scaled to the bill's net total.
  const fallback = billExpenseAccount(db, b);
  const byAcct = new Map<string, number>();
  const priced = (b.lines || []).filter((l) => toMinor(l.unit) !== 0);
  if (priced.some((l) => serviceCostAccount(db, l.item))) {
    for (const l of priced) {
      const a = serviceCostAccount(db, l.item) || fallback;
      byAcct.set(a, (byAcct.get(a) || 0) + Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 0)));
    }
    const sum = [...byAcct.values()].reduce((x, n) => x + n, 0);
    if (sum !== net) {
      const first = byAcct.keys().next().value as string;
      byAcct.set(first, (byAcct.get(first) || 0) + net - sum);
    }
  } else byAcct.set(fallback, net);
  const out: LineInput[] = [...byAcct].filter(([, amt]) => amt !== 0).map(([acct, amt]) => ({ acct, amount: fromMinor(amt), currency: ccy, rate, side: 'debit' as const, memo }));
  if (tax) {
    const vat = sysAccount(db, 'vat_in');
    if (!vat) throw new LedgerError('VAT input account is missing.');
    out.push({ acct: vat.id, amount: fromMinor(tax), currency: ccy, rate, side: 'debit', memo: `VAT ${memo}` });
  }
  out.push({ acct: apAccount(db).id, amount: b.amount, currency: ccy, rate, side: 'credit', party_kind: 'vendor', party_id: v.id, party_name: v.name, memo });
  return out;
}

/** Posts / re-posts / reverses bill journals and sets paid status (like syncInvoices). */
export function syncBills(db: ShipERPDatabase, user: string): { db: ShipERPDatabase; errors: string[] } {
  if (!sysAccount(db, 'ap')) return { db, errors: [] };
  let next = db;
  const errors: string[] = [];
  const posted = new Map<string, string>();
  for (const j of db.journals || []) if (j.source === 'bill' && j.status === 'posted' && j.source_id) posted.set(j.source_id, j.id);
  const ids = new Set((db.bills || []).map((b) => b.id));
  for (const [billId, jId] of posted) if (!ids.has(billId)) next = reverseEntry(next, jId, 'Bill deleted', user).db;
  for (const b of db.bills || []) {
    if (b.legacy_gl) continue;
    const sig = billSig(b);
    const jId = posted.get(b.id);
    const cur = jId ? (next.journals || []).find((j) => j.id === jId) : undefined;
    if (cur && cur.sig === sig) continue;
    try {
      if (cur) next = reverseEntry(next, cur.id, 'Bill edited', user, b.bill_date).db;
      next = postEntry(next, { date: b.bill_date, memo: `Bill ${b.no} - ${b.vendor}`, source: 'bill', source_id: b.id, source_no: b.no, ref_id: b.ref_id, branch_id: b.branch_id, sig, lines: billLines(next, b) }, user).db;
    } catch (e) {
      errors.push(`${b.no}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let changed = false;
  const bills = (next.bills || []).map((b) => {
    if (b.legacy_gl) return b;
    const status: VendorBill['status'] = billOpen(next, b) <= 0 ? 'paid' : 'unpaid';
    if (status === b.status) return b;
    changed = true;
    const pays = (next.billpays || []).filter((p) => p.status === 'posted' && p.allocations.some((a) => a.doc_id === b.id));
    const last = pays.map((p) => p.date).sort().pop();
    return { ...b, status, paid_on: status === 'paid' ? last || b.paid_on : undefined, paid_account_id: status === 'paid' ? pays[pays.length - 1]?.acct || b.paid_account_id : undefined };
  });
  if (changed) next = { ...next, bills };
  return { db: next, errors };
}

export interface PaymentInput {
  date: string;
  vendor: Vendor;
  acct: string;
  amount: string;
  rate?: string;
  method?: BillPayment['method'];
  cheque_id?: string;
  allocations: Array<{ doc_id: string; amount: string }>;
  notes?: string;
  branch_id?: string;
  /** Currency paid when it differs from the account (e.g. cheques payable). */
  currency?: string;
}

/** Pays vendor bills. Unallocated money is an advance to the vendor (debit on AP). */
export function recordBillPayment(db: ShipERPDatabase, input: PaymentInput, user: string): { db: ShipERPDatabase; payment: BillPayment } {
  const acc = (db.acct || []).find((a) => a.id === input.acct);
  if (!acc) throw new LedgerError('Choose the bank or cash account paying the money.');
  const amt = toMinor(input.amount);
  if (amt <= 0) throw new LedgerError('Payment amount must be greater than zero.');
  const ccy = input.currency || acc.currency;
  const rate = parseFloat(input.rate || '') || fxRate(db, ccy, input.date);
  if (!(rate > 0)) throw new LedgerError(`No exchange rate for ${ccy} on ${fmtDate(input.date)}.`);
  const ap = apAccount(db);
  const p = { party_kind: 'vendor' as const, party_id: input.vendor.id, party_name: input.vendor.name };
  const allocs = input.allocations.filter((a) => toMinor(a.amount) > 0);
  const lines: LineInput[] = [];
  let used = 0;
  for (const a of allocs) {
    const b = (db.bills || []).find((x) => x.id === a.doc_id);
    if (!b) throw new LedgerError('Allocated bill not found.');
    if (b.legacy_gl) throw new LedgerError(`${b.no} is not in the ledger yet. Post earlier bills first.`);
    const open = billOpen(db, b);
    if (toMinor(a.amount) > open) throw new LedgerError(`Payment to ${b.no} is more than its open balance ${fromMinor(open)} ${b.currency}.`);
    const bRate = parseFloat(b.rate || '') || fxRate(db, b.currency, b.bill_date) || 1;
    lines.push({ acct: ap.id, amount: a.amount, currency: b.currency, rate: bRate, side: 'debit', ...p, memo: `Pays ${b.no}` });
    used += b.currency === ccy ? toMinor(a.amount) : Math.round(baseMinor(a.amount, fxRate(db, b.currency, input.date) || bRate) / rate);
  }
  const rest = amt - used;
  if (rest < -1) throw new LedgerError(`Allocations exceed the amount paid by ${fromMinor(-rest)} ${ccy}.`);
  if (rest > 1) lines.push({ acct: ap.id, amount: fromMinor(rest), currency: ccy, rate, side: 'debit', ...p, memo: 'Advance to vendor' });
  lines.push({ acct: acc.id, amount: input.amount, currency: ccy, rate, side: 'credit', memo: `Payment ${input.vendor.name}` });
  const id = newId();
  const { db: next, entry } = postEntry(db, { date: input.date, memo: `Payment to ${input.vendor.name}`, source: 'bill_payment', source_id: id, branch_id: input.branch_id, lines }, user);
  const payment: BillPayment = {
    id,
    no: entry.no,
    date: input.date,
    vendor_id: input.vendor.id,
    vendor_name: input.vendor.name,
    acct: acc.id,
    currency: ccy,
    amount: fromMinor(amt),
    rate: String(rate),
    method: input.method,
    cheque_id: input.cheque_id,
    allocations: allocs.map((a) => ({ doc_id: a.doc_id, doc_kind: 'bill' as const, amount: fromMinor(toMinor(a.amount)) })),
    notes: input.notes,
    journal_id: entry.id,
    status: 'posted',
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  next.journals = next.journals!.map((j) => (j.id === entry.id ? { ...j, source_no: payment.no } : j));
  return { db: { ...next, billpays: [payment, ...(db.billpays || [])] }, payment };
}

export function voidBillPayment(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  if (!String(reason || '').trim()) throw new LedgerError('Enter the reason for voiding.');
  const p = (db.billpays || []).find((x) => x.id === id);
  if (!p || p.status !== 'posted') throw new LedgerError('Payment not found or already void.');
  let next = db;
  if (p.journal_id) next = reverseEntry(next, p.journal_id, reason || `Payment ${p.no} voided`, user).db;
  return { ...next, billpays: (next.billpays || []).map((x) => (x.id === id ? { ...x, status: 'void' as const, void_reason: reason } : x)) };
}

/** Posts bills created before the ledger; paid ones get a payment from `paidAcct`. */
export function backfillBills(db: ShipERPDatabase, defaultAcct: string | undefined, user: string): { db: ShipERPDatabase; posted: number; errors: string[] } {
  const legacy = (db.bills || []).filter((b) => b.legacy_gl);
  const paid = legacy.filter((b) => b.status === 'paid');
  if (paid.some((b) => !b.paid_account_id || !(db.acct || []).some((a) => a.id === b.paid_account_id)) && !defaultAcct)
    throw new LedgerError('Choose the account that paid the bills already marked paid.');
  let next: ShipERPDatabase = { ...db, bills: (db.bills || []).map((b) => (b.legacy_gl ? { ...b, legacy_gl: false } : b)) };
  const res = syncBills(next, user);
  next = res.db;
  const errors = [...res.errors];
  for (const b of paid) {
    if (errors.some((e) => e.startsWith(`${b.no}:`))) continue;
    try {
      // A paid bill may already have a single-sided legacy movement on the bank; the payment replaces it.
      const legacyMoves = (next.txns || []).filter((t) => t.desc?.includes(`Bill ${b.no}`));
      if (legacyMoves.some((t) => t.rec)) throw new LedgerError('its old bank movement is already reconciled; post the payment manually');
      const acctId = b.paid_account_id && (db.acct || []).some((a) => a.id === b.paid_account_id) ? b.paid_account_id : defaultAcct!;
      const acc = (next.acct || []).find((a) => a.id === acctId)!;
      const date = b.paid_on || b.bill_date;
      const bRate = parseFloat(b.rate || '') || fxRate(next, b.currency, b.bill_date) || 1;
      const accRate = fxRate(next, acc.currency, date) || 1;
      const amount = acc.currency === b.currency ? b.amount : fromMinor(Math.round(baseMinor(b.amount, bRate) / accRate));
      if (legacyMoves.length) next = { ...next, txns: (next.txns || []).filter((t) => !legacyMoves.includes(t)) };
      next = recordBillPayment(next, { date, vendor: billVendor(b), acct: acc.id, amount, rate: acc.currency === b.currency ? String(bRate) : undefined, allocations: [{ doc_id: b.id, amount: b.amount }], notes: 'Backfilled from bill paid flag', branch_id: b.branch_id }, user).db;
    } catch (e) {
      errors.push(`${b.no}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const failed = new Set(errors.map((e) => e.split(':')[0]));
  if (failed.size) next = { ...next, bills: (next.bills || []).map((b) => (failed.has(b.no) && legacy.some((l) => l.id === b.id) ? { ...b, legacy_gl: true } : b)) };
  next = syncBills(next, user).db;
  return { db: next, posted: legacy.length - failed.size, errors };
}

/* ------------------------------------------------------------------ reports */

export function vendorPostings(db: ShipERPDatabase, vendorId: string, f: { from?: string; to?: string } = {}): Posting[] {
  return postings(db, { acct: apAccount(db).id, party_kind: 'vendor', party_id: vendorId, ...f });
}

/** Vendor balances per currency, credit-positive (what we owe). */
export function vendorBalances(db: ShipERPDatabase, to?: string) {
  const rows = new Map<string, { vendor: Vendor; currency: string; fc: number; base: number }>();
  for (const p of postings(db, { acct: apAccount(db).id, party_kind: 'vendor', to })) {
    if (!p.party_id) continue;
    const k = `${p.party_id}|${p.currency}`;
    const r = rows.get(k) || { vendor: { id: p.party_id, name: p.party_name || p.party_id }, currency: p.currency, fc: 0, base: 0 };
    r.fc -= p.fc;
    r.base -= p.base;
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => a.vendor.name.localeCompare(b.vendor.name));
}

export function vendorStatement(db: ShipERPDatabase, vendorId: string, currency: string, from?: string, to?: string) {
  const inBase = currency === 'EGP*';
  let opening = 0;
  let bal = 0;
  const rows: Array<{ date: string; no: string; memo: string; debit: number; credit: number; balance: number }> = [];
  for (const p of vendorPostings(db, vendorId, { to })) {
    if (!inBase && p.currency !== currency) continue;
    const v = -(inBase ? p.base : p.fc); // credit-positive
    if (from && p.date < from) {
      opening += v;
      continue;
    }
    if (!rows.length) bal = opening;
    bal += v;
    rows.push({ date: p.date, no: p.no, memo: p.memo, debit: v < 0 ? -v : 0, credit: v > 0 ? v : 0, balance: bal });
  }
  if (!rows.length) bal = opening;
  return { opening, rows, closing: bal, debit: rows.reduce((s, r) => s + r.debit, 0), credit: rows.reduce((s, r) => s + r.credit, 0) };
}

export function openBills(db: ShipERPDatabase, vendorId?: string) {
  return (db.bills || [])
    .filter((b) => !vendorId || billVendor(b).id === vendorId)
    .map((b) => ({ bill: b, open: billOpen(db, b), due: b.due_date || b.bill_date }))
    .filter((x) => x.open > 0)
    .sort((a, b) => a.due.localeCompare(b.due));
}
