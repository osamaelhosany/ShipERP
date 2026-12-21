/**
 * Print data for the two money vouchers:
 *  - receipt voucher: money received from a client or agent against invoices / debit notes;
 *  - payment voucher: money paid to a vendor against vendor bills.
 * Pure (no React, no DOM) so the three print layouts and the tests share one source.
 * Amounts are minor units (cents); each settled line stays in its own document currency.
 */
import type { BillPayment, ShipERPDatabase } from '../types/erp';
import type { Receipt } from '../types/erp';
import { toMinor } from './calculations.ts';
import { fmtDate } from './dates.ts';
import { amountInWords } from './words.ts';

export type VoucherKind = 'receipt' | 'payment';

export interface VoucherLine {
  docId: string;
  no: string;
  type: string;
  date: string;
  /** Booking / shipment reference of the settled document. */
  ref: string;
  currency: string;
  total: number;
  /** Settled before this voucher: earlier vouchers and, for invoices, credit notes issued up to this voucher. */
  prior: number;
  paid: number;
  /** Open after this voucher (never below zero). */
  balance: number;
}

export interface VoucherParty {
  name: string;
  role: string;
  taxNo: string;
  address: string;
  phone: string;
  email: string;
  bank: string;
}

export interface VoucherVm {
  kind: VoucherKind;
  title: string;
  no: string;
  date: string;
  void: boolean;
  voidReason: string;
  party: VoucherParty;
  currency: string;
  amount: number;
  words: string;
  rate: string;
  method: string;
  account: string;
  cheque?: { no: string; bank: string; due: string };
  lines: VoucherLine[];
  /** Money not applied to a document (advance / on account), voucher currency; null when lines are in other currencies. */
  onAccount: number | null;
  notes: string;
  journal: string;
  branch: string;
  preparedBy: string;
  signatures: string[];
}

export const METHOD_LABEL: Record<string, string> = { cash: 'Cash', transfer: 'Bank transfer', cheque: 'Cheque' };

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v));

type MasterRow = Record<string, unknown>;
const findMaster = (db: ShipERPDatabase, cat: string, id: string, name: string): MasterRow | undefined => {
  const rows = (db.m?.[cat] || []) as unknown as MasterRow[];
  const lc = name.trim().toLowerCase();
  return rows.find((r) => s(r.id) === id) || rows.find((r) => s(r.name).trim().toLowerCase() === lc);
};

const partyOf = (row: MasterRow | undefined, name: string, role: string): VoucherParty => ({
  name: s(row?.legal) || name,
  role,
  taxNo: s(row?.tax_no),
  address: [s(row?.address), s(row?.city), s(row?.country)].filter(Boolean).join(', '),
  phone: s(row?.phone),
  email: s(row?.acc_email) || s(row?.email),
  bank: s(row?.bank_details),
});

const accountName = (db: ShipERPDatabase, id: string) => {
  const a = (db.acct || []).find((x) => x.id === id);
  return a ? `${a.code ? `${a.code} ` : ''}${a.name}` : '';
};

const chequeOf = (db: ShipERPDatabase, id?: string) => {
  const c = id ? (db.cheques || []).find((x) => x.id === id) : undefined;
  return c ? { no: c.cheque_no, bank: c.bank_name, due: fmtDate(c.due_date) } : undefined;
};

const journalNo = (db: ShipERPDatabase, id?: string) => (id ? (db.journals || []).find((j) => j.id === id)?.no || '' : '');
const branchName = (db: ShipERPDatabase, id?: string) => (id ? (db.branches || []).find((b) => b.id === id)?.name || '' : '');

/** Sum of allocations to `docId` in posted vouchers listed before index `upTo` (vouchers are kept in posting order). */
const priorAllocated = (list: Array<Receipt | BillPayment>, upTo: number, docId: string) =>
  list.slice(0, Math.max(0, upTo)).reduce((sum, v) => {
    if (v.status !== 'posted') return sum;
    return sum + v.allocations.filter((a) => a.doc_id === docId).reduce((x, a) => x + toMinor(a.amount), 0);
  }, 0);

const onAccountOf = (currency: string, amount: number, lines: VoucherLine[]) =>
  lines.every((l) => l.currency === currency) ? Math.max(0, amount - lines.reduce((x, l) => x + l.paid, 0)) : null;

export function receiptVm(db: ShipERPDatabase, r: Receipt): VoucherVm {
  const list = db.receipts || [];
  const idx = list.findIndex((x) => x.id === r.id);
  const at = idx < 0 ? list.length : idx;
  const lines: VoucherLine[] = r.allocations.map((a) => {
    const inv = (db.invoices || []).find((i) => i.id === a.doc_id);
    const note = inv ? undefined : (db.arnotes || []).find((n) => n.id === a.doc_id);
    const total = toMinor(inv?.amount ?? note?.amount ?? a.amount);
    const credits = inv
      ? (db.arnotes || [])
          .filter((n) => n.status === 'posted' && n.kind === 'credit' && n.invoice_id === inv.id && (n.created_at || '') <= (r.created_at || '\uffff'))
          .reduce((x, n) => x + toMinor(n.amount), 0)
      : 0;
    const prior = priorAllocated(list, at, a.doc_id) + credits;
    const paid = toMinor(a.amount);
    return {
      docId: a.doc_id,
      no: inv?.no || note?.no || a.doc_id,
      type: a.doc_kind === 'debit_note' || note ? 'Debit note' : inv?.doc_title === 'statement' ? 'Statement' : 'Tax invoice',
      date: fmtDate(inv?.created_at || note?.date || ''),
      ref: inv?.ref_id || note?.ref_id || '',
      currency: inv?.currency || note?.currency || r.currency,
      total,
      prior,
      paid,
      balance: Math.max(0, total - prior - paid),
    };
  });
  const amount = toMinor(r.amount);
  const master = findMaster(db, r.party_kind === 'agent' ? 'agents' : 'customers', r.party_id, r.party_name);
  return {
    kind: 'receipt',
    title: 'RECEIPT VOUCHER',
    no: r.no,
    date: fmtDate(r.date),
    void: r.status === 'void',
    voidReason: r.void_reason || '',
    party: partyOf(master, r.party_name, r.party_kind === 'agent' ? 'Agent' : 'Client'),
    currency: r.currency,
    amount,
    words: amountInWords(r.amount, r.currency),
    rate: r.rate && r.rate !== '1' ? r.rate : '',
    method: METHOD_LABEL[r.method || ''] || 'Bank / cash',
    account: accountName(db, r.acct),
    cheque: chequeOf(db, r.cheque_id),
    lines,
    onAccount: onAccountOf(r.currency, amount, lines),
    notes: r.notes || '',
    journal: journalNo(db, r.journal_id),
    branch: branchName(db, r.branch_id),
    preparedBy: r.created_by || '',
    signatures: ['Received by (cashier)', 'Accountant', 'Customer signature'],
  };
}

export function paymentVm(db: ShipERPDatabase, p: BillPayment): VoucherVm {
  const list = db.billpays || [];
  const idx = list.findIndex((x) => x.id === p.id);
  const at = idx < 0 ? list.length : idx;
  const lines: VoucherLine[] = p.allocations.map((a) => {
    const bill = (db.bills || []).find((b) => b.id === a.doc_id);
    const total = toMinor(bill?.amount ?? a.amount);
    const prior = priorAllocated(list, at, a.doc_id);
    const paid = toMinor(a.amount);
    return {
      docId: a.doc_id,
      no: bill?.no || a.doc_id,
      type: 'Vendor bill',
      date: fmtDate(bill?.bill_date || ''),
      ref: bill?.ref_id || '',
      currency: bill?.currency || p.currency,
      total,
      prior,
      paid,
      balance: Math.max(0, total - prior - paid),
    };
  });
  const amount = toMinor(p.amount);
  const master = findMaster(db, 'vendors', p.vendor_id, p.vendor_name);
  return {
    kind: 'payment',
    title: 'PAYMENT VOUCHER',
    no: p.no,
    date: fmtDate(p.date),
    void: p.status === 'void',
    voidReason: p.void_reason || '',
    party: partyOf(master, p.vendor_name, 'Vendor'),
    currency: p.currency,
    amount,
    words: amountInWords(p.amount, p.currency),
    rate: p.rate && p.rate !== '1' ? p.rate : '',
    method: METHOD_LABEL[p.method || ''] || 'Bank / cash',
    account: accountName(db, p.acct),
    cheque: chequeOf(db, p.cheque_id),
    lines,
    onAccount: onAccountOf(p.currency, amount, lines),
    notes: p.notes || '',
    journal: journalNo(db, p.journal_id),
    branch: branchName(db, p.branch_id),
    preparedBy: p.created_by || '',
    signatures: ['Prepared by', 'Approved by (finance)', 'Received by (vendor)'],
  };
}
