import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, postEntry, reverseEntry, setPeriodLock, isLockedDate, LedgerError } from './ledger';
import { syncInvoices } from './receivables';
import { lockedDocumentChanges } from './periodLock';
import { ShipERPDatabase, Invoice } from '../types/erp';

const admin = { email: 'a@x', role: 'admin' };
const fin = { email: 'f@x', role: 'finance' };
const inv = (over: Partial<Invoice> = {}): Invoice =>
  ({ id: 'i1', no: 'INV-1', booking_id: null, customer: 'ACME', currency: 'EGP', rate: '1', subtotal: '100.00', tax: '0', amount: '100.00', status: 'unpaid', lines: [{ desc: 'Freight', qty: 1, unit: '100' }], created_at: '2026-10-15T09:00:00.000Z', ...over }) as Invoice;

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: { customers: [{ id: 'c', name: 'ACME' }] }, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }], rate_history: [],
    acct: [
      { id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '0', created_at: '' },
      { id: 'cap', code: '3100', name: 'Capital', type: 'equities', currency: 'EGP', opening: '0', created_at: '' },
    ],
  } as unknown as ShipERPDatabase);
const entry = (date: string) => ({ date, memo: 'x', source: 'manual' as const, lines: [{ acct: 'cash', amount: '10', side: 'debit' as const }, { acct: 'cap', amount: '10', side: 'credit' as const }] });

test('closed period refuses postings and reversals dated in it', () => {
  let db = postEntry(mkDb(), entry('2026-10-10'), 'u').db;
  db = setPeriodLock(db, '2026-10-31', fin, 'October closed', '2026-12-05');
  assert.equal(isLockedDate(db, '2026-10-31'), true);
  assert.equal(isLockedDate(db, '2026-11-01'), false);
  assert.throws(() => postEntry(db, entry('2026-10-20'), 'u'), LedgerError);
  assert.doesNotThrow(() => postEntry(db, entry('2026-11-01'), 'u'));
  const id = db.journals![0].id;
  assert.throws(() => reverseEntry(db, id, 'x', 'u', '2026-10-31'), LedgerError);
  // Reversing an October entry in the open period is allowed.
  assert.doesNotThrow(() => reverseEntry(db, id, 'x', 'u', '2026-11-02'));
});

test('only admin reopens, with a reason; no closing in the future', () => {
  let db = setPeriodLock(mkDb(), '2026-10-31', fin, '', '2026-12-05');
  assert.throws(() => setPeriodLock(db, '2026-09-30', fin, 'oops', '2026-12-05'), /admin/);
  assert.throws(() => setPeriodLock(db, '2026-09-30', admin, '', '2026-12-05'), /reason/);
  assert.throws(() => setPeriodLock(db, '2026-12-31', fin, '', '2026-12-05'), /up to today/);
  assert.throws(() => setPeriodLock(db, '2026-10-31', { email: 'o', role: 'ops' }, '', '2026-12-05'), /finance or admin/);
  db = setPeriodLock(db, '2026-09-30', admin, 'Late bill', '2026-12-05');
  assert.equal(db.period_lock!.through, '2026-09-30');
  assert.equal(db.period_lock!.history![0].through, '2026-10-31');
  db = setPeriodLock(db, '', admin, 'Remove', '2026-12-05');
  assert.equal(db.period_lock, undefined);
});

test('invoices dated in a closed period cannot be added, edited or deleted', () => {
  let db = mkDb();
  db.invoices = [inv()];
  db = syncInvoices(db, 'u').db;
  db = setPeriodLock(db, '2026-10-31', fin, '', '2026-12-05');
  const edited = { ...db, invoices: [inv({ amount: '120.00', subtotal: '120.00', lines: [{ desc: 'Freight', qty: 1, unit: '120' }] })] };
  assert.equal(lockedDocumentChanges(db, edited).length, 1);
  assert.equal(lockedDocumentChanges(db, { ...db, invoices: [] }).length, 1);
  assert.equal(lockedDocumentChanges(db, { ...db, invoices: [...db.invoices, inv({ id: 'i2', no: 'INV-2' })] }).length, 1);
  // Paid status changes and invoices in the open period are fine.
  assert.equal(lockedDocumentChanges(db, { ...db, invoices: [{ ...db.invoices[0], status: 'paid' }] }).length, 0);
  assert.equal(lockedDocumentChanges(db, { ...db, invoices: [...db.invoices, inv({ id: 'i3', no: 'INV-3', created_at: '2026-11-02T00:00:00Z' })] }).length, 0);
  // Moving an open-period invoice back into the closed month is refused too.
  const db2 = { ...db, invoices: [...db.invoices, inv({ id: 'i3', no: 'INV-3', created_at: '2026-11-02T00:00:00Z' })] };
  assert.equal(lockedDocumentChanges(db2, { ...db2, invoices: [db2.invoices[0], inv({ id: 'i3', no: 'INV-3', created_at: '2026-10-30T00:00:00Z' })] }).length, 1);
});
