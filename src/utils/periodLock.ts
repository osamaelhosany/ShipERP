/**
 * Accounting period lock checks for documents that are posted to the ledger on save
 * (sales invoices and vendor bills). The ledger itself refuses postings and reversals
 * dated in a closed period (`assertOpenPeriod` in ledger.ts); this module stops the
 * document change before it is saved, so an invoice or bill in a closed month cannot be
 * added, edited or deleted and drift away from its journal.
 */
import { ShipERPDatabase } from '../types/erp';
import { fmtDate } from './dates';
import { isLockedDate, lockedThrough } from './ledger';
import { invoiceSig } from './receivables';
import { billSig } from './payables';

const invDate = (i: { created_at?: string }) => (i.created_at || '').slice(0, 10);

/**
 * Invoice and bill changes between `prev` and `next` that touch a closed period.
 * A change is blocked when the old or the new document date is on or before the close date.
 * Status-only changes (paid / unpaid, set from receipts) are not counted.
 */
export function lockedDocumentChanges(prev: ShipERPDatabase, next: ShipERPDatabase): string[] {
  const lock = { period_lock: next.period_lock || prev.period_lock };
  if (!lockedThrough(lock)) return [];
  const out: string[] = [];
  const locked = (d?: string) => !!d && isLockedDate(lock, d);

  const prevInv = new Map((prev.invoices || []).map((i) => [i.id, i]));
  const nextInv = new Map((next.invoices || []).map((i) => [i.id, i]));
  for (const [id, n] of nextInv) {
    const p = prevInv.get(id);
    if (!p) {
      if (locked(invDate(n))) out.push(`Invoice ${n.no} is dated ${fmtDate(invDate(n))}`);
    } else if (!n.legacy_gl && invoiceSig(p) !== invoiceSig(n) && (locked(invDate(p)) || locked(invDate(n)))) {
      out.push(`Invoice ${n.no} (${fmtDate(invDate(p))}) cannot be changed`);
    }
  }
  for (const [id, p] of prevInv) {
    if (!nextInv.has(id) && !p.legacy_gl && locked(invDate(p))) out.push(`Invoice ${p.no} (${fmtDate(invDate(p))}) cannot be deleted`);
  }

  const prevBills = new Map((prev.bills || []).map((b) => [b.id, b]));
  const nextBills = new Map((next.bills || []).map((b) => [b.id, b]));
  for (const [id, n] of nextBills) {
    const p = prevBills.get(id);
    if (!p) {
      if (locked(n.bill_date)) out.push(`Bill ${n.no} is dated ${fmtDate(n.bill_date)}`);
    } else if (!n.legacy_gl && billSig(p) !== billSig(n) && (locked(p.bill_date) || locked(n.bill_date))) {
      out.push(`Bill ${n.no} (${fmtDate(p.bill_date)}) cannot be changed`);
    }
  }
  for (const [id, p] of prevBills) {
    if (!nextBills.has(id) && !p.legacy_gl && locked(p.bill_date)) out.push(`Bill ${p.no} (${fmtDate(p.bill_date)}) cannot be deleted`);
  }
  return out;
}

/** Message for a save refused by the period lock. */
export function lockedMessage(db: ShipERPDatabase, issues: string[]): string {
  return `Not saved: books are closed through ${fmtDate(lockedThrough(db))}. ${issues.join('; ')}.`;
}
