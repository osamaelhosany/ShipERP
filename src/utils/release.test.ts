import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger } from './ledger';
import { syncInvoices, recordReceipt, issueNote } from './receivables';
import { releaseCheck, blInvoices } from './release';
import { ShipERPDatabase, Invoice, BillOfLading } from '../types/erp';

const inv = (over: Partial<Invoice> = {}): Invoice =>
  ({ id: 'i1', no: 'INV-1', booking_id: 'bk1', customer: 'ACME', currency: 'EGP', rate: '1', subtotal: '100.00', tax: '0', amount: '100.00', status: 'unpaid', lines: [{ desc: 'Freight', qty: 1, unit: '100' }], created_at: '2026-11-10T09:00:00.000Z', ...over }) as Invoice;
const bl = { id: 'bl1', no: 'BL-1', booking_id: 'bk1', status: 'issued', freight_terms: 'prepaid' } as unknown as BillOfLading;
const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };

const mkDb = (invoices: Invoice[]): ShipERPDatabase => {
  const db = ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [bl], invoices: [], m: { customers: [{ id: 'c', name: 'ACME' }] }, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }], rate_history: [],
    acct: [{ id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '0', created_at: '' }],
  } as unknown as ShipERPDatabase);
  db.invoices = invoices;
  return syncInvoices(db, 'u').db;
};
const pay = (db: ShipERPDatabase, id: string, amount: string, kind: 'invoice' | 'debit_note' = 'invoice') =>
  syncInvoices(recordReceipt(db, { date: '2026-11-20', party, acct: 'cash', amount, allocations: [{ doc_id: id, doc_kind: kind, amount }] }, 'u').db, 'u').db;

test('no invoice: release is held', () => {
  const r = releaseCheck(mkDb([]), bl);
  assert.equal(r.ok, false);
  assert.match(r.blockers[0], /No invoice/);
});

test('every invoice on the booking must be paid, not only the first', () => {
  let db = mkDb([inv(), inv({ id: 'i2', no: 'INV-2', amount: '50.00', subtotal: '50.00', lines: [{ desc: 'THC', qty: 1, unit: '50' }] })]);
  db = pay(db, 'i1', '100');
  const r = releaseCheck(db, bl);
  assert.equal(r.ok, false);
  assert.deepEqual(r.open.map((o) => o.no), ['INV-2']);
  db = pay(db, 'i2', '50');
  assert.equal(releaseCheck(db, bl).ok, true);
});

test('an open debit note on the invoice holds the release; fee invoices on the B/L count', () => {
  let db = pay(mkDb([inv()]), 'i1', '100');
  db = issueNote(db, { kind: 'debit', date: '2026-11-21', party, invoice_id: 'i1', currency: 'EGP', lines: [{ desc: 'Detention', qty: 1, unit: '30' }], reason: 'D&D' }, 'u').db;
  const r = releaseCheck(db, bl);
  assert.equal(r.ok, false);
  assert.equal(r.open[0].kind, 'debit_note');

  const fee = inv({ id: 'f1', no: 'INV-FEE', booking_id: null });
  const db2 = mkDb([fee]);
  db2.feelog = [{ id: 'fl', type: 'bl_amend', target: 'BL-1', bl_id: 'bl1', fee: '100', currency: 'EGP', invoice_id: 'f1' } as never];
  assert.deepEqual(blInvoices(db2, bl).map((i) => i.no), ['INV-FEE']);
  assert.equal(releaseCheck(db2, bl).ok, false);
});
