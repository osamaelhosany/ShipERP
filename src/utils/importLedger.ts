/**
 * Import department ↔ accounting.
 *  - Local charges and D&D invoices post through the normal invoice flow (SJ) and are paid with receipts (RV).
 *  - Container deposit received: Dr bank / cash, Cr 2410 Container deposits held (ID journal).
 *  - Deposit refund: open D&D / charges are set off by a receipt from 2410 allocated to the invoice (RV);
 *    the rest is paid back: Dr 2410, Cr bank / cash (ID journal).
 */
import type { ShipERPDatabase, Invoice } from '../types/erp';
import type { ImportFile } from './imports';
import { stageIndex } from './imports';
import { postEntry, sysAccount, isMoneyAccount, fxRate, ensureLedger } from './ledger';
import { recordReceipt, syncInvoices, invoiceOpen, invoiceParty } from './receivables';
import { fromMinor, toMinor } from './calculations';

export const moneyAccounts = (db: ShipERPDatabase) => (db.acct || []).filter((a) => isMoneyAccount(a) && !a.is_group && a.active !== false);

const usdRate = (db: ShipERPDatabase, date: string) => fxRate(db, 'USD', date) || 48.5;

const replaceFile = (db: ShipERPDatabase, f: ImportFile): ShipERPDatabase => ({ ...db, imports: (db.imports || []).map((x) => (x.id === f.id ? f : x)) });

/** Posts the deposit receipt. Returns the new database and the updated file. */
export function postDepositReceived(db: ShipERPDatabase, f: ImportFile, acctId: string, date: string, user: string): { db: ShipERPDatabase; file: ImportFile } {
  const held = sysAccount(db, 'import_deposits');
  if (!held) throw new Error('Account 2410 Container deposits held is missing.');
  const acc = (db.acct || []).find((a) => a.id === acctId);
  if (!acc) throw new Error('Choose the bank or cash account receiving the deposit.');
  const amount = f.deposit_amount || '0';
  const rate = usdRate(db, date);
  const party = { party_kind: 'client' as const, party_id: f.consignee, party_name: f.consignee };
  const { db: next, entry } = postEntry(db, {
    date, memo: `Container deposit ${f.no} / B/L ${f.bl_no} - ${f.consignee}`, source: 'import_deposit', source_id: f.id, source_no: f.no, branch_id: f.branch_id,
    lines: [
      { acct: acc.id, amount, currency: 'USD', rate, side: 'debit', memo: `Deposit ${f.no}` },
      { acct: held.id, amount, currency: 'USD', rate, side: 'credit', ...party, memo: `Deposit held ${f.no}` },
    ],
  }, user);
  const file = { ...f, deposit_received_on: date, deposit_acct: acc.id, deposit_journal_id: entry.id, deposit_currency: 'USD' as const };
  return { db: replaceFile(next, file), file };
}

/** Sets off open import invoices against the deposit and pays back the rest. */
export function postDepositRefund(db: ShipERPDatabase, f: ImportFile, acctId: string, date: string, user: string): { db: ShipERPDatabase; file: ImportFile; setoff: number; paid: number } {
  const held = sysAccount(db, 'import_deposits');
  if (!held) throw new Error('Account 2410 Container deposits held is missing.');
  const acc = (db.acct || []).find((a) => a.id === acctId);
  if (!acc) throw new Error('Choose the bank or cash account paying the refund.');
  const dep = toMinor(f.deposit_amount);
  let next = db;
  let setoff = 0;
  let receiptId: string | undefined;
  const open = [f.dnd_invoice_id, f.invoice_id]
    .map((id) => (next.invoices || []).find((i) => i.id === id))
    .filter((i): i is Invoice => !!i && invoiceOpen(next, i) > 0);
  if (open.length) {
    const allocs: Array<{ doc_id: string; doc_kind: 'invoice'; amount: string }> = [];
    let left = dep;
    for (const inv of open) {
      const a = Math.min(left, invoiceOpen(next, inv));
      if (a <= 0) break;
      allocs.push({ doc_id: inv.id, doc_kind: 'invoice', amount: fromMinor(a) });
      left -= a;
      setoff += a;
    }
    if (allocs.length) {
      const r = recordReceipt(next, { date, party: invoiceParty(next, open[0]), acct: held.id, amount: fromMinor(setoff), currency: 'USD', rate: String(usdRate(next, date)), method: 'transfer', allocations: allocs, notes: `Set off from container deposit ${f.no}`, branch_id: f.branch_id }, user);
      next = r.db;
      receiptId = r.receipt.id;
    }
  }
  const paid = dep - setoff;
  let journalId: string | undefined;
  if (paid > 0) {
    const rate = usdRate(next, date);
    const res = postEntry(next, {
      date, memo: `Container deposit refund ${f.no} - ${f.consignee}`, source: 'import_deposit', source_id: f.id, source_no: f.no, branch_id: f.branch_id,
      lines: [
        { acct: held.id, amount: fromMinor(paid), currency: 'USD', rate, side: 'debit', party_kind: 'client', party_id: f.consignee, party_name: f.consignee, memo: `Refund ${f.no}` },
        { acct: acc.id, amount: fromMinor(paid), currency: 'USD', rate, side: 'credit', memo: `Deposit refund ${f.no}` },
      ],
    }, user);
    next = res.db;
    journalId = res.entry.id;
  }
  const file = { ...f, deposit_refunded_on: date, refund_acct: acc.id, refund_amount: fromMinor(paid), refund_setoff: fromMinor(setoff), refund_journal_id: journalId, setoff_receipt_id: receiptId };
  return { db: replaceFile(next, file), file, setoff, paid };
}

/** Pays an import invoice in full into a bank / cash account (receipt allocated to it). */
export function payImportInvoice(db: ShipERPDatabase, inv: Invoice, acctId: string, date: string, user: string): ShipERPDatabase {
  const open = invoiceOpen(db, inv);
  if (open <= 0) return db;
  const acc = (db.acct || []).find((a) => a.id === acctId);
  const ccyOk = acc && (acc.currency || 'EGP') === inv.currency;
  const amount = ccyOk ? fromMinor(open) : fromMinor(Math.round((open * (parseFloat(inv.rate || '') || usdRate(db, date))) / (fxRate(db, acc?.currency || 'EGP', date) || 1)));
  return recordReceipt(db, { date, party: invoiceParty(db, inv), acct: acctId, amount, method: 'transfer', allocations: [{ doc_id: inv.id, doc_kind: 'invoice', amount: fromMinor(open) }], notes: `Import ${inv.no}`, branch_id: inv.branch_id }, user).db;
}

/**
 * One-time link of the demo import files to the ledger: demo invoices (seeded before posting) are posted,
 * paid ones get their receipt, and held / refunded deposits get their journals. Idempotent.
 */
export function linkImportsToLedger(db: ShipERPDatabase, user = 'system'): { db: ShipERPDatabase; changed: boolean } {
  if (!db.imports?.length) return { db, changed: false };
  let next: ShipERPDatabase = ensureLedger({ ...db });
  let changed = false;
  const ids = new Set(db.imports.flatMap((f) => [f.invoice_id, f.dnd_invoice_id]).filter(Boolean) as string[]);
  const legacyPaid = new Map<string, string>();
  if ((next.invoices || []).some((i) => ids.has(i.id) && i.legacy_gl)) {
    next = { ...next, invoices: next.invoices.map((i) => {
      if (!ids.has(i.id) || !i.legacy_gl) return i;
      if (i.status === 'paid') legacyPaid.set(i.id, (i.paid_on || (i.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10)) as string);
      const { legacy_gl, ...rest } = i as any;
      return { ...rest, status: 'unpaid', paid_on: undefined };
    }) };
    next = syncInvoices(next, user).db;
    changed = true;
  }
  const money = moneyAccounts(next);
  const usdAcc = money.find((a) => a.currency === 'USD') || money[0];
  if (!usdAcc) return { db: next, changed };
  for (const [invId, date] of legacyPaid) {
    const inv = next.invoices.find((i) => i.id === invId);
    if (inv) {
      try { next = payImportInvoice(next, inv, usdAcc.id, date, user); } catch { /* closed period: leave open */ }
    }
  }
  for (const f0 of next.imports || []) {
    let f = f0;
    try {
      if (f.deposit_received_on && !f.deposit_journal_id) {
        if (!f.deposit_amount) f = { ...f, deposit_amount: '0' };
        const r = postDepositReceived(next, f, usdAcc.id, f.deposit_received_on as string, user);
        next = r.db; f = r.file; changed = true;
      }
      if (f.deposit_refunded_on && !f.refund_journal_id && !f.setoff_receipt_id && stageIndex(f.stage) >= stageIndex('empty_returned')) {
        const r = postDepositRefund(next, f, usdAcc.id, f.deposit_refunded_on, user);
        next = r.db; changed = true;
      }
    } catch { /* closed period or missing account: leave for the user */ }
  }
  return { db: next, changed };
}
