import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKind, feeTiming, tariffFor, feeTotals, feeState } from './fees';
import { ShipERPDatabase, Booking, BillOfLading, FeeLogItem } from '../types/erp';

const baseDb = (over: Partial<ShipERPDatabase> = {}): ShipERPDatabase =>
  ({ schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [], ...over }) as ShipERPDatabase;

const bkg = { vessel: 'MV A', voyage_no: '01', si_cutoff: '2026-05-10', etd_pol: '2026-05-15' } as Booking;

test('legacy fee types map to the new kinds', () => {
  assert.equal(normalizeKind('bl'), 'bl_amend');
  assert.equal(normalizeKind('cancel'), 'booking_cancel');
  assert.equal(normalizeKind('manifest'), 'manifest_post_load');
  assert.equal(normalizeKind('cod'), 'cod');
});

test('timing follows cut-off, manifest and sailing', () => {
  const db = baseDb();
  assert.equal(feeTiming(db, { booking: bkg }, '2026-05-09'), 'before_cutoff');
  assert.equal(feeTiming(db, { booking: bkg }, '2026-05-11'), 'after_cutoff');
  const filed = baseDb({ voy: { 'MV A / 01': { status: 'final' } } });
  assert.equal(feeTiming(filed, { booking: bkg }, '2026-05-11'), 'after_manifest');
  assert.equal(feeTiming(db, { booking: bkg }, '2026-05-15'), 'after_sailing');
  const bl = { vessel: 'MV A', voyage_no: '01', on_board_date: '2026-05-12' } as BillOfLading;
  assert.equal(feeTiming(db, { booking: bkg, bl }, '2026-05-12'), 'after_sailing');
});

test('lane tariff beats fee defaults; validity and lane respected', () => {
  const db = baseDb({
    fees: { cur: 'USD', amend_bl: '85.00', rates: { cod: '320' } },
    m: {
      tariffs: [
        { id: '1', created_at: '', charge: 'B/L amendment fee', pol: '', pod: '', amount: '90', currency: 'USD' },
        { id: '2', created_at: '', charge: 'B/L amendment fee', pol: 'EGALY', pod: 'ITGOA', amount: '100', currency: 'EUR' },
        { id: '3', created_at: '', charge: 'B/L amendment fee', pol: 'EGALY', pod: 'ITGOA', amount: '999', valid_to: '2025-01-01' },
      ],
    },
  });
  const q = tariffFor(db, 'bl_amend', { pol: 'EGALY', pod: 'ITGOA' }, '2026-06-01');
  assert.equal(q.amount, '100.00');
  assert.equal(q.currency, 'EUR');
  assert.equal(tariffFor(db, 'bl_amend', { pol: 'EGPSD', pod: 'ITGOA' }, '2026-06-01').amount, '90.00');
  assert.equal(tariffFor(db, 'cod', {}, '2026-06-01').amount, '320.00');
  assert.equal(tariffFor(baseDb({ fees: { amend_bl: '85.00' } }), 'bl_amend', {}, '').amount, '85.00');
  assert.equal(tariffFor(baseDb(), 'switch_bl', {}, '').source, 'Fee defaults');
});

test('totals apply quantity and VAT', () => {
  assert.deepEqual(feeTotals('150', 2, true, 14), { subtotal: '300.00', tax: '42.00', total: '342.00' });
  assert.deepEqual(feeTotals('85', 1, false, 14), { subtotal: '85.00', tax: '0.00', total: '85.00' });
});

test('fee state reads the linked invoice', () => {
  const f = { id: 'f', created_at: '', type: 'bl', target: 'X', fee: '1', currency: 'USD', waived: false, by: '' } as FeeLogItem;
  assert.equal(feeState(baseDb(), f), 'approved');
  assert.equal(feeState(baseDb(), { ...f, approval: 'pending' }), 'pending');
  const db = baseDb({ invoices: [{ id: 'i', no: 'INV-1', status: 'paid' } as any] });
  assert.equal(feeState(db, { ...f, invoice_id: 'i' }), 'paid');
  assert.equal(feeState(baseDb(), { ...f, invoice_id: 'gone', waived: true }), 'waived');
});
