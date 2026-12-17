/**
 * Accounts receivable: invoice posting, receipts, debit / credit notes, open balances, aging
 * and statements for clients and agents. All postings go through utils/ledger.ts.
 *
 * Invoice entry   Dr AR (client / agent)   Cr revenue (per service item GL, else 4110)   Cr VAT output
 * Receipt         Dr bank / cash           Cr AR at the invoice rate                     (FX difference to 4900)
 * Credit note     Dr revenue, Dr VAT out   Cr AR
 * Debit note      Dr AR                    Cr revenue, Cr VAT out
 */
import { AccountItem, ArNote, Invoice, InvoiceLine, Receipt, ShipERPDatabase } from '../types/erp';
import { fromMinor, toMinor } from './calculations';
import {
  BASE_CCY,
  LedgerError,
  LineInput,
  Posting,
  fxRate,
  newId,
  postEntry,
  postings,
  reverseEntry,
  sysAccount,
  baseMinor,
  normalizeAccountType,
} from './ledger';
import { fmtDate } from './dates';

export type ArPartyKind = 'client' | 'agent';

export interface ArParty {
  kind: ArPartyKind;
  id: string;
  name: string;
}

export const invoiceParty = (db: ShipERPDatabase, inv: Pick<Invoice, 'agent_id' | 'customer'>): ArParty => {
  if (inv.agent_id) {
    const ag = (db.m.agents || []).find((a) => a.id === inv.agent_id);
    return { kind: 'agent', id: inv.agent_id, name: String(ag?.name || inv.customer || 'Agent') };
  }
  return { kind: 'client', id: inv.customer, name: inv.customer };
};

/** Every client and agent that can be billed (master data plus names used on invoices). */
export function arParties(db: ShipERPDatabase): ArParty[] {
  const clients = new Set<string>();
  for (const c of db.m.customers || []) if (c.name) clients.add(String(c.name));
  for (const i of db.invoices || []) if (!i.agent_id && i.customer) clients.add(i.customer);
  const out: ArParty[] = [...clients].sort().map((n) => ({ kind: 'client' as const, id: n, name: n }));
  for (const a of db.m.agents || []) out.push({ kind: 'agent', id: String(a.id), name: String(a.name || a.id) });
  return out;
}

export function arAccount(db: ShipERPDatabase, kind: ArPartyKind): AccountItem {
  const acc = sysAccount(db, kind === 'agent' ? 'agent_ar' : 'ar');
  if (!acc) throw new LedgerError('Receivables control account is missing.');
  return acc;
}

const docDate = (inv: Invoice) => (inv.created_at || new Date().toISOString()).slice(0, 10);

/** Revenue account for an invoice line: the service item's GL code when it is a revenue account. */
function revenueAccountFor(db: ShipERPDatabase, line: InvoiceLine): string {
  const fallback = sysAccount(db, 'revenue');
  if (!fallback) throw new LedgerError('Revenue account is missing.');
  if (!line.item) return fallback.id;
  const item = (db.m.service_items || []).find((s) => s.id === line.item);
  const code = String(item?.gl_account || '').trim();
  if (!code) return fallback.id;
  const acc = (db.acct || []).find((a) => a.code === code && !a.is_group);
  return acc && normalizeAccountType(acc.type, acc) === 'revenue' ? acc.id : fallback.id;
}

function salesLines(
  db: ShipERPDatabase,
  doc: { lines?: InvoiceLine[]; subtotal?: string; tax?: string; amount: string; currency: string; rate?: string },
  party: ArParty,
  arSide: 'debit' | 'credit',
  memo: string
): LineInput[] {
  const rate = parseFloat(String(doc.rate || 0)) || undefined;
  const ccy = doc.currency || BASE_CCY;
  const other = arSide === 'debit' ? 'credit' : 'debit';
  const out: LineInput[] = [
    { acct: arAccount(db, party.kind).id, amount: doc.amount, currency: ccy, rate, side: arSide, party_kind: party.kind, party_id: party.id, party_name: party.name, memo },
  ];
  // Revenue split by GL account; scaled so the revenue total equals the document subtotal exactly.
  const subtotal = toMinor(doc.subtotal ?? doc.amount);
  const lines = (doc.lines || []).filter((l) => toMinor(l.unit) !== 0);
  const byAcct = new Map<string, number>();
  if (lines.length) {
    for (const l of lines) {
      const amt = Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 0));
      const a = revenueAccountFor(db, l);
      byAcct.set(a, (byAcct.get(a) || 0) + amt);
    }
    const sum = [...byAcct.values()].reduce((s, n) => s + n, 0);
    if (sum !== subtotal) {
      const first = byAcct.keys().next().value as string;
      byAcct.set(first, (byAcct.get(first) || 0) + subtotal - sum);
    }
  } else {
    byAcct.set(sysAccount(db, 'revenue')!.id, subtotal);
  }
  for (const [acct, amt] of byAcct) out.push({ acct, amount: fromMinor(amt), currency: ccy, rate, side: other, memo });
  const tax = toMinor(doc.tax || 0);
  if (tax) {
    const vat = sysAccount(db, 'vat_out');
    if (!vat) throw new LedgerError('VAT output account is missing.');
    out.push({ acct: vat.id, amount: fromMinor(tax), currency: ccy, rate, side: other, memo: `VAT ${memo}` });
  }
  // Amount should equal subtotal + tax; if an older invoice stored a different total, absorb it in revenue.
  const diff = toMinor(doc.amount) - subtotal - tax;
  if (diff) out.push({ acct: sysAccount(db, 'revenue')!.id, amount: fromMinor(Math.abs(diff)), currency: ccy, rate, side: diff > 0 ? other : arSide, memo });
  return out;
}

export const invoiceSig = (inv: Invoice) =>
  [inv.no, inv.customer, inv.agent_id || '', inv.currency, inv.rate || '', inv.subtotal || '', inv.tax || '', inv.amount, docDate(inv), inv.branch_id || '', inv.ref_id || '', JSON.stringify(inv.lines || [])].join('|');

/* ------------------------------------------------------------------ open balances */

export function allocatedTo(db: ShipERPDatabase, docId: string): number {
  let n = 0;
  for (const r of db.receipts || []) {
    if (r.status !== 'posted') continue;
    for (const a of r.allocations) if (a.doc_id === docId) n += toMinor(a.amount);
  }
  return n;
}

export function creditedTo(db: ShipERPDatabase, invoiceId: string): number {
  return (db.arnotes || [])
    .filter((n) => n.status === 'posted' && n.kind === 'credit' && n.invoice_id === invoiceId)
    .reduce((s, n) => s + toMinor(n.amount), 0);
}

/** Open (unpaid) amount of an invoice in its currency, minor units. Legacy invoices use their paid flag. */
export function invoiceOpen(db: ShipERPDatabase, inv: Invoice): number {
  if (inv.legacy_gl) return inv.status === 'paid' ? 0 : toMinor(inv.amount);
  return toMinor(inv.amount) - allocatedTo(db, inv.id) - creditedTo(db, inv.id);
}

export function debitNoteOpen(db: ShipERPDatabase, n: ArNote): number {
  if (n.kind !== 'debit' || n.status !== 'posted') return 0;
  return toMinor(n.amount) - allocatedTo(db, n.id);
}

export interface OpenDoc {
  id: string;
  kind: 'invoice' | 'debit_note';
  no: string;
  date: string;
  due: string;
  party: ArParty;
  currency: string;
  rate: string;
  amount: number;
  open: number;
  ref_id?: string;
  branch_id?: string;
}

function creditDays(db: ShipERPDatabase, party: ArParty): number {
  const rec =
    party.kind === 'agent'
      ? (db.m.agents || []).find((a) => a.id === party.id)
      : (db.m.customers || []).find((c) => c.name === party.id);
  if (!rec) return 0;
  if (rec.credit_type === 'cash') return 0;
  return parseInt(String(rec.credit_days || 30), 10) || 0;
}

const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** Open invoices and debit notes, optionally for one party. */
export function openDocs(db: ShipERPDatabase, party?: Pick<ArParty, 'kind' | 'id'>): OpenDoc[] {
  const out: OpenDoc[] = [];
  for (const inv of db.invoices || []) {
    const p = invoiceParty(db, inv);
    if (party && (p.kind !== party.kind || p.id !== party.id)) continue;
    const open = invoiceOpen(db, inv);
    if (open <= 0) continue;
    const date = docDate(inv);
    out.push({ id: inv.id, kind: 'invoice', no: inv.no, date, due: addDays(date, creditDays(db, p)), party: p, currency: inv.currency, rate: inv.rate || String(fxRate(db, inv.currency, date)), amount: toMinor(inv.amount), open, ref_id: inv.ref_id, branch_id: inv.branch_id });
  }
  for (const n of db.arnotes || []) {
    if (party && (n.party_kind !== party.kind || n.party_id !== party.id)) continue;
    const open = debitNoteOpen(db, n);
    if (open <= 0) continue;
    const p = { kind: n.party_kind, id: n.party_id, name: n.party_name };
    out.push({ id: n.id, kind: 'debit_note', no: n.no, date: n.date, due: addDays(n.date, creditDays(db, p)), party: p, currency: n.currency, rate: n.rate, amount: toMinor(n.amount), open, ref_id: n.ref_id, branch_id: n.branch_id });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ------------------------------------------------------------------ sync invoices -> ledger */

/**
 * Keeps invoice journals in step with the invoices (called on every save): posts new invoices,
 * re-posts edited ones (reverse + post), reverses entries of deleted invoices, and sets each
 * invoice's paid status from receipts and credit notes. Legacy invoices are left alone.
 * Returns the (possibly new) database and any errors (e.g. a missing FX rate).
 */
export function syncInvoices(db: ShipERPDatabase, user: string): { db: ShipERPDatabase; errors: string[] } {
  if (!sysAccount(db, 'ar')) return { db, errors: [] };
  let next = db;
  const errors: string[] = [];
  const posted = new Map<string, string>();
  for (const j of db.journals || []) if (j.source === 'invoice' && j.status === 'posted' && j.source_id) posted.set(j.source_id, j.id);
  const invIds = new Set((db.invoices || []).map((i) => i.id));

  for (const [invId, jId] of posted) {
    if (!invIds.has(invId)) next = reverseEntry(next, jId, 'Invoice deleted', user).db;
  }
  for (const inv of db.invoices || []) {
    if (inv.legacy_gl) continue;
    const sig = invoiceSig(inv);
    const jId = posted.get(inv.id);
    const cur = jId ? (next.journals || []).find((j) => j.id === jId) : undefined;
    if (cur && cur.sig === sig) continue;
    try {
      if (cur) next = reverseEntry(next, cur.id, 'Invoice edited', user, docDate(inv)).db;
      const party = invoiceParty(next, inv);
      next = postEntry(
        next,
        {
          date: docDate(inv),
          memo: `Invoice ${inv.no} - ${party.name}`,
          source: 'invoice',
          source_id: inv.id,
          source_no: inv.no,
          ref_id: inv.ref_id || undefined,
          branch_id: inv.branch_id,
          sig,
          lines: salesLines(next, inv, party, 'debit', `Invoice ${inv.no}`),
        },
        user
      ).db;
    } catch (e) {
      errors.push(`${inv.no}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // Paid status from allocations.
  let changed = false;
  const invoices = (next.invoices || []).map((inv) => {
    if (inv.legacy_gl) return inv;
    const open = invoiceOpen(next, inv);
    const status: Invoice['status'] = open <= 0 ? 'paid' : 'unpaid';
    if (status === inv.status) return inv;
    changed = true;
    const lastReceipt = (next.receipts || [])
      .filter((r) => r.status === 'posted' && r.allocations.some((a) => a.doc_id === inv.id))
      .map((r) => r.date)
      .sort()
      .pop();
    return { ...inv, status, paid_on: status === 'paid' ? lastReceipt || inv.paid_on || new Date().toISOString().slice(0, 10) : undefined };
  });
  if (changed) next = { ...next, invoices };
  return { db: next, errors };
}

/* ------------------------------------------------------------------ receipts */

export interface ReceiptInput {
  date: string;
  party: ArParty;
  acct: string;
  amount: string;
  rate?: string;
  method?: Receipt['method'];
  cheque_id?: string;
  allocations: Array<{ doc_id: string; doc_kind: 'invoice' | 'debit_note'; amount: string }>;
  notes?: string;
  branch_id?: string;
  no?: string;
  /** Currency of the money received when it differs from the account (e.g. cheques under collection). */
  currency?: string;
}

function docRate(db: ShipERPDatabase, a: { doc_id: string; doc_kind: string }): { currency: string; rate: number; no: string } {
  if (a.doc_kind === 'invoice') {
    const inv = (db.invoices || []).find((i) => i.id === a.doc_id);
    if (!inv) throw new LedgerError('Allocated invoice not found.');
    const r = parseFloat(inv.rate || '') || fxRate(db, inv.currency, docDate(inv));
    return { currency: inv.currency, rate: r || 1, no: inv.no };
  }
  const n = (db.arnotes || []).find((x) => x.id === a.doc_id);
  if (!n) throw new LedgerError('Allocated debit note not found.');
  return { currency: n.currency, rate: parseFloat(n.rate) || fxRate(db, n.currency, n.date) || 1, no: n.no };
}

/**
 * Records money received. Allocations clear AR at the document's booked rate; any unallocated amount
 * stays on the party's account as an advance. FX differences go to FX gains / losses.
 */
export function recordReceipt(db: ShipERPDatabase, input: ReceiptInput, user: string): { db: ShipERPDatabase; receipt: Receipt } {
  const acc = (db.acct || []).find((a) => a.id === input.acct);
  if (!acc) throw new LedgerError('Choose the bank or cash account receiving the money.');
  const amt = toMinor(input.amount);
  if (amt <= 0) throw new LedgerError('Receipt amount must be greater than zero.');
  const ccy = input.currency || acc.currency;
  const rate = parseFloat(input.rate || '') || fxRate(db, ccy, input.date);
  if (!(rate > 0)) throw new LedgerError(`No exchange rate for ${ccy} on ${fmtDate(input.date)}.`);
  const ar = arAccount(db, input.party.kind);
  const p = { party_kind: input.party.kind, party_id: input.party.id, party_name: input.party.name };

  const allocs = input.allocations.filter((a) => toMinor(a.amount) > 0);
  const lines: LineInput[] = [{ acct: acc.id, amount: input.amount, currency: ccy, side: 'debit', rate, memo: `Receipt ${input.party.name}` }];
  let allocatedRcptCcy = 0;
  for (const a of allocs) {
    const d = docRate(db, a);
    const open =
      a.doc_kind === 'invoice'
        ? invoiceOpen(db, (db.invoices || []).find((i) => i.id === a.doc_id)!)
        : debitNoteOpen(db, (db.arnotes || []).find((n) => n.id === a.doc_id)!);
    if (toMinor(a.amount) > open) throw new LedgerError(`Allocation to ${d.no} is more than its open balance ${fromMinor(open)} ${d.currency}.`);
    lines.push({ acct: ar.id, amount: a.amount, currency: d.currency, rate: d.rate, side: 'credit', ...p, memo: `Settles ${d.no}` });
    // Value of the allocation in the receipt currency at today's rates.
    if (d.currency === ccy) allocatedRcptCcy += toMinor(a.amount);
    else allocatedRcptCcy += Math.round(baseMinor(a.amount, fxRate(db, d.currency, input.date) || d.rate) / rate);
  }
  const unallocated = amt - allocatedRcptCcy;
  if (unallocated < -1) throw new LedgerError(`Allocations exceed the amount received by ${fromMinor(-unallocated)} ${ccy}.`);
  if (unallocated > 1) {
    lines.push({ acct: ar.id, amount: fromMinor(unallocated), currency: ccy, rate, side: 'credit', ...p, memo: 'On account / advance' });
  }
  const id = newId();
  const { db: next, entry } = postEntry(
    db,
    {
      date: input.date,
      memo: `Receipt from ${input.party.name}`,
      source: 'receipt',
      source_id: id,
      branch_id: input.branch_id,
      no: input.no,
      lines,
    },
    user
  );
  const receipt: Receipt = {
    id,
    no: entry.no,
    date: input.date,
    party_kind: input.party.kind,
    party_id: input.party.id,
    party_name: input.party.name,
    acct: acc.id,
    currency: ccy,
    amount: fromMinor(amt),
    rate: String(rate),
    method: input.method,
    cheque_id: input.cheque_id,
    allocations: allocs.map((a) => ({ doc_id: a.doc_id, doc_kind: a.doc_kind, amount: fromMinor(toMinor(a.amount)) })),
    notes: input.notes,
    journal_id: entry.id,
    status: 'posted',
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  next.journals = next.journals!.map((j) => (j.id === entry.id ? { ...j, source_no: receipt.no } : j));
  return { db: { ...next, receipts: [receipt, ...(db.receipts || [])] }, receipt };
}

export function voidReceipt(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  if (!String(reason || '').trim()) throw new LedgerError('Enter the reason for voiding.');
  const r = (db.receipts || []).find((x) => x.id === id);
  if (!r || r.status !== 'posted') throw new LedgerError('Receipt not found or already void.');
  let next = db;
  if (r.journal_id) next = reverseEntry(next, r.journal_id, reason || `Receipt ${r.no} voided`, user).db;
  return { ...next, receipts: (next.receipts || []).map((x) => (x.id === id ? { ...x, status: 'void' as const, void_reason: reason } : x)) };
}

/* ------------------------------------------------------------------ debit / credit notes */

export interface NoteInput {
  kind: 'debit' | 'credit';
  date: string;
  party: ArParty;
  invoice_id?: string;
  ref_id?: string;
  currency: string;
  rate?: string;
  lines: InvoiceLine[];
  taxable?: boolean;
  tax_rate?: string;
  reason: string;
  branch_id?: string;
}

export function issueNote(db: ShipERPDatabase, input: NoteInput, user: string): { db: ShipERPDatabase; note: ArNote } {
  if (!input.reason.trim()) throw new LedgerError('Enter the reason for the note.');
  const lines = input.lines.filter((l) => l.desc.trim() && toMinor(l.unit) > 0);
  if (!lines.length) throw new LedgerError('Add at least one line with an amount.');
  let sub = 0;
  let taxable = 0;
  for (const l of lines) {
    const a = Math.round(toMinor(l.unit) * (parseFloat(String(l.qty)) || 0));
    sub += a;
    if (l.tx) taxable += a;
  }
  const tax = input.taxable ? Math.round((taxable * (parseFloat(input.tax_rate || '0') || 0)) / 100) : 0;
  const total = sub + tax;
  const rate = input.currency === BASE_CCY ? 1 : parseFloat(input.rate || '') || fxRate(db, input.currency, input.date);
  if (!(rate > 0)) throw new LedgerError(`No exchange rate for ${input.currency} on ${fmtDate(input.date)}.`);
  if (input.kind === 'credit' && input.invoice_id) {
    const inv = (db.invoices || []).find((i) => i.id === input.invoice_id);
    if (!inv) throw new LedgerError('Invoice not found.');
    if (inv.currency !== input.currency) throw new LedgerError(`A credit note against ${inv.no} must be in ${inv.currency}.`);
    const open = invoiceOpen(db, inv);
    if (total > open) throw new LedgerError(`Credit note ${fromMinor(total)} is more than the open balance of ${inv.no} (${fromMinor(open)} ${inv.currency}). Refund the difference instead.`);
  }
  const id = newId();
  const doc = { lines, subtotal: fromMinor(sub), tax: fromMinor(tax), amount: fromMinor(total), currency: input.currency, rate: String(rate) };
  const { db: next, entry } = postEntry(
    db,
    {
      date: input.date,
      memo: `${input.kind === 'credit' ? 'Credit' : 'Debit'} note - ${input.party.name}: ${input.reason}`,
      source: input.kind === 'credit' ? 'credit_note' : 'debit_note',
      source_id: id,
      ref_id: input.ref_id,
      branch_id: input.branch_id,
      lines: salesLines(db, doc, input.party, input.kind === 'debit' ? 'debit' : 'credit', input.reason),
    },
    user
  );
  const note: ArNote = {
    id,
    no: entry.no,
    kind: input.kind,
    date: input.date,
    party_kind: input.party.kind,
    party_id: input.party.id,
    party_name: input.party.name,
    invoice_id: input.invoice_id,
    ref_id: input.ref_id,
    currency: input.currency,
    rate: String(rate),
    lines,
    taxable: input.taxable,
    tax_rate: input.tax_rate,
    subtotal: doc.subtotal,
    tax: doc.tax,
    amount: doc.amount,
    reason: input.reason.trim(),
    journal_id: entry.id,
    status: 'posted',
    branch_id: input.branch_id,
    created_at: new Date().toISOString(),
    created_by: user,
  };
  next.journals = next.journals!.map((j) => (j.id === entry.id ? { ...j, source_no: note.no } : j));
  return { db: { ...next, arnotes: [note, ...(db.arnotes || [])] }, note };
}

export function voidNote(db: ShipERPDatabase, id: string, reason: string, user: string): ShipERPDatabase {
  if (!String(reason || '').trim()) throw new LedgerError('Enter the reason for voiding.');
  const n = (db.arnotes || []).find((x) => x.id === id);
  if (!n || n.status !== 'posted') throw new LedgerError('Note not found or already void.');
  if (n.kind === 'debit' && allocatedTo(db, n.id) > 0) throw new LedgerError(`${n.no} has receipts allocated; void those first.`);
  let next = db;
  if (n.journal_id) next = reverseEntry(next, n.journal_id, reason || `${n.no} voided`, user).db;
  return { ...next, arnotes: (next.arnotes || []).map((x) => (x.id === id ? { ...x, status: 'void' as const, void_reason: reason } : x)) };
}

/* ------------------------------------------------------------------ legacy backfill */

/**
 * Posts invoices created before the ledger existed. Paid ones also get a receipt into `paidAcct`
 * dated on their paid date, so the receivable is cleared.
 */
export function backfillInvoices(db: ShipERPDatabase, paidAcct: string | undefined, user: string): { db: ShipERPDatabase; posted: number; errors: string[] } {
  let next: ShipERPDatabase = { ...db, invoices: (db.invoices || []).map((i) => (i.legacy_gl ? { ...i, legacy_gl: false } : i)) };
  const legacy = (db.invoices || []).filter((i) => i.legacy_gl);
  if (legacy.some((i) => i.status === 'paid') && !paidAcct) throw new LedgerError('Choose the account that received the payments for paid invoices.');
  const res = syncInvoices(next, user);
  next = res.db;
  const errors = [...res.errors];
  // Keep paid status while posting receipts.
  for (const inv of legacy.filter((i) => i.status === 'paid')) {
    if (res.errors.some((e) => e.startsWith(`${inv.no}:`))) continue;
    try {
      const party = invoiceParty(next, inv);
      const acc = (next.acct || []).find((a) => a.id === paidAcct)!;
      const date = inv.paid_on || docDate(inv);
      const invRate = parseFloat(inv.rate || '') || fxRate(next, inv.currency, docDate(inv)) || 1;
      const accRate = fxRate(next, acc.currency, date) || 1;
      const amountInAcc = acc.currency === inv.currency ? inv.amount : fromMinor(Math.round(baseMinor(inv.amount, invRate) / accRate));
      next = recordReceipt(next, { date, party, acct: acc.id, amount: amountInAcc, rate: acc.currency === inv.currency ? String(invRate) : undefined, allocations: [{ doc_id: inv.id, doc_kind: 'invoice', amount: inv.amount }], notes: 'Backfilled from invoice paid flag', branch_id: inv.branch_id }, user).db;
    } catch (e) {
      errors.push(`${inv.no}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // Roll back the legacy flag for invoices that failed, so they can be retried.
  const failed = new Set(errors.map((e) => e.split(':')[0]));
  if (failed.size) next = { ...next, invoices: next.invoices.map((i) => (failed.has(i.no) && legacy.some((l) => l.id === i.id) ? { ...i, legacy_gl: true } : i)) };
  next = syncInvoices(next, user).db;
  return { db: next, posted: legacy.length - failed.size, errors };
}

/* ------------------------------------------------------------------ reports */

/** Ledger postings on the receivables control accounts for one party (oldest first). */
export function partyPostings(db: ShipERPDatabase, party: Pick<ArParty, 'kind' | 'id'>, f: { from?: string; to?: string } = {}): Posting[] {
  const ar = arAccount(db, party.kind);
  return postings(db, { acct: ar.id, party_kind: party.kind, party_id: party.id, ...f });
}

export interface StatementRow {
  date: string;
  no: string;
  memo: string;
  source: string;
  debit: number;
  credit: number;
  balance: number;
}

/** Statement of account in one currency (or EGP equivalent with currency 'EGP*'). */
export function partyStatement(
  db: ShipERPDatabase,
  party: Pick<ArParty, 'kind' | 'id'>,
  currency: string,
  from?: string,
  to?: string
): { opening: number; rows: StatementRow[]; closing: number; debit: number; credit: number } {
  const all = partyPostings(db, party, { to });
  const inBase = currency === 'EGP*';
  const val = (p: Posting) => (inBase ? p.base : p.currency === currency ? p.fc : 0);
  let opening = 0;
  const rows: StatementRow[] = [];
  let bal = 0;
  for (const p of all) {
    if (!inBase && p.currency !== currency) continue;
    const v = val(p);
    if (from && p.date < from) {
      opening += v;
      continue;
    }
    if (!rows.length) bal = opening;
    bal += v;
    rows.push({ date: p.date, no: p.no, memo: p.memo, source: p.source, debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0, balance: bal });
  }
  if (!rows.length) bal = opening;
  return { opening, rows, closing: bal, debit: rows.reduce((s, r) => s + r.debit, 0), credit: rows.reduce((s, r) => s + r.credit, 0) };
}

/** Balance per party and currency from the ledger. */
export function partyBalances(db: ShipERPDatabase, kind?: ArPartyKind, to?: string) {
  const rows = new Map<string, { party: ArParty; currency: string; fc: number; base: number }>();
  const accts = [sysAccount(db, 'ar')?.id, sysAccount(db, 'agent_ar')?.id].filter(Boolean) as string[];
  for (const p of postings(db, { acct: accts, to })) {
    if (!p.party_kind || !p.party_id) continue;
    if (kind && p.party_kind !== kind) continue;
    const k = `${p.party_kind}|${p.party_id}|${p.currency}`;
    const r = rows.get(k) || { party: { kind: p.party_kind as ArPartyKind, id: p.party_id, name: p.party_name || p.party_id }, currency: p.currency, fc: 0, base: 0 };
    r.fc += p.fc;
    r.base += p.base;
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => a.party.name.localeCompare(b.party.name) || a.currency.localeCompare(b.currency));
}

export const AGING_BUCKETS = ['Not due', '1-30', '31-60', '61-90', '90+'] as const;

export function agingBucket(due: string, asOf: string): number {
  const days = Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000);
  if (days <= 0) return 0;
  if (days <= 30) return 1;
  if (days <= 60) return 2;
  if (days <= 90) return 3;
  return 4;
}
