/**
 * Cargo release check for a bill of lading.
 *
 * A B/L may be released (original surrendered, telex release or sea waybill delivery) only when
 * every charge raised for the shipment is settled: all invoices on the booking or B/L (freight,
 * local charges, fees, D&D), and the debit notes against them. A shipment with no invoice at all
 * is held too, because freight has not been billed. An admin can override with a reason
 * (credit customer, bank guarantee, letter of indemnity); the override is kept on the B/L and in the audit log.
 */
import { BillOfLading, Invoice, ShipERPDatabase } from '../types/erp';
import { fromMinor } from './calculations';
import { debitNoteOpen, invoiceOpen } from './receivables';

export interface ReleaseItem {
  id: string;
  kind: 'invoice' | 'debit_note';
  no: string;
  currency: string;
  amount: string;
  open: string;
}

export interface ReleaseCheck {
  ok: boolean;
  /** Human-readable reasons the release is held. */
  blockers: string[];
  invoices: Invoice[];
  /** Open documents (invoice or debit note) with their open balance. */
  open: ReleaseItem[];
}

/** Invoices raised for a B/L: on its booking, or linked to it through a fee. */
export function blInvoices(db: ShipERPDatabase, bl: Pick<BillOfLading, 'id' | 'booking_id'>): Invoice[] {
  const feeInvIds = new Set<string>();
  const feeInvNos = new Set<string>();
  for (const f of db.feelog || []) {
    if (f.bl_id !== bl.id && !(bl.booking_id && f.booking_id === bl.booking_id)) continue;
    if (f.invoice_id) feeInvIds.add(f.invoice_id);
    else if (f.invoice) feeInvNos.add(f.invoice);
  }
  return (db.invoices || []).filter(
    (i) => (!!bl.booking_id && i.booking_id === bl.booking_id) || feeInvIds.has(i.id) || feeInvNos.has(i.no)
  );
}

export function releaseCheck(db: ShipERPDatabase, bl: BillOfLading): ReleaseCheck {
  const invoices = blInvoices(db, bl);
  const blockers: string[] = [];
  const open: ReleaseItem[] = [];
  if (!invoices.length) {
    blockers.push(
      bl.freight_terms === 'collect'
        ? 'No invoice raised: bill freight collect and local charges to the consignee before release.'
        : 'No invoice raised: freight has not been billed for this shipment.'
    );
  }
  const invIds = new Set(invoices.map((i) => i.id));
  for (const inv of invoices) {
    const o = invoiceOpen(db, inv);
    if (o > 0) open.push({ id: inv.id, kind: 'invoice', no: inv.no, currency: inv.currency, amount: inv.amount, open: fromMinor(o) });
  }
  for (const n of db.arnotes || []) {
    if (n.kind !== 'debit' || n.status !== 'posted' || !n.invoice_id || !invIds.has(n.invoice_id)) continue;
    const o = debitNoteOpen(db, n);
    if (o > 0) open.push({ id: n.id, kind: 'debit_note', no: n.no, currency: n.currency, amount: n.amount, open: fromMinor(o) });
  }
  for (const d of open) blockers.push(`${d.kind === 'invoice' ? 'Invoice' : 'Debit note'} ${d.no} has ${d.currency} ${d.open} open.`);
  return { ok: blockers.length === 0, blockers, invoices, open };
}

/** Who may release against open items, with a reason: admin (credit control sign-off). */
export const canOverrideRelease = (role: string) => role === 'admin';
