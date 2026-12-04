import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, reverseEntry } from './ledger';
import { dayBookCsv, deleteTreasuryRow, editTreasuryRow, postTreasuryRow, treasuryCurrencies, treasuryDayBook, treasuryRowInput } from './treasury';
import { ShipERPDatabase } from '../types/erp';

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], invoices: [], m: {}, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }, { code: 'USD', name: 'USD', rate: '50' }],
    bookings: [{ id: 'bk1', no: 'BK-001', ref_id: 'r1' }],
    bls: [{ id: 'bl1', no: 'BL-001', booking_id: 'bk1' }],
    refs: [{ id: 'r1', no: 'REF-1' }],
    acct: [
      { id: 'cash', code: '1101', name: 'Main cash', type: 'cash', currency: 'EGP', opening: '1000', created_at: '' },
      { id: 'cash2', code: '1102', name: 'Port cash', type: 'cash', currency: 'EGP', opening: '500', created_at: '' },
      { id: 'usd', code: '1103', name: 'USD cash', type: 'cash', currency: 'USD', opening: '100', created_at: '' },
      { id: 'exp', code: '6150', name: 'Port expenses', type: 'expenses', currency: 'EGP', opening: '0', created_at: '' },
    ],
  } as unknown as ShipERPDatabase);

test('currencies come one book each, EGP first', () => {
  assert.deepEqual(treasuryCurrencies(mkDb()), ['EGP', 'USD']);
});

test('day book rows post balanced entries and keep a per-currency running balance', () => {
  let db = mkDb();
  db = postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: 'Pilotage', credit: '200', booking_id: 'bk1', bl_id: 'bl1', ref_id: 'r1', employee: { kind: 'employee', id: 'e1', name: 'Ahmed' } }, 'u').db;
  db = postTreasuryRow(db, { date: '2026-12-02', acct: 'cash2', description: 'Freight on account', debit: '300', party: { kind: 'client', id: 'ACME', name: 'ACME' } }, 'u').db;
  db = postTreasuryRow(db, { date: '2026-12-02', acct: 'usd', description: 'Agent fee', credit: '10', vendor: { kind: 'vendor', id: 'v1', name: 'Port agent' } }, 'u').db;

  const egp = treasuryDayBook(db, { currency: 'EGP' });
  assert.equal(egp.opening, 150000);
  assert.equal(egp.rows.length, 2);
  assert.deepEqual(egp.rows.map((r) => r.balance), [130000, 160000]);
  const r0 = egp.rows[0];
  assert.equal(r0.employee, 'Ahmed');
  assert.equal(r0.booking, 'BK-001');
  assert.equal(r0.bl, 'BL-001');
  assert.equal(r0.reference, 'REF-1');
  assert.equal(r0.credit, 20000);
  assert.equal(egp.rows[1].party, 'ACME');
  assert.equal(egp.closing, 160000);
  assert.equal(egp.days.length, 2);

  // The client row went to receivables, with the party on the line.
  assert.equal(accountBalance(db, sysAccount(db, 'ar')!).closingBase, -30000);
  const usd = treasuryDayBook(db, { currency: 'USD' });
  assert.equal(usd.opening, 10000);
  assert.equal(usd.closing, 9000);
  assert.equal(usd.rows[0].vendor, 'Port agent');
  // USD 10 at 50 = EGP 500 debited to payables (credit-normal, so -500).
  assert.equal(accountBalance(db, sysAccount(db, 'ap')!).closingBase, -50000);

  // Opening from a later date carries earlier movements; one box only.
  const late = treasuryDayBook(db, { currency: 'EGP', acct: 'cash', from: '2026-12-02' });
  assert.equal(late.opening, 80000);
  assert.equal(late.rows.length, 0);

  assert.match(dayBookCsv(egp, (d) => d), /BK-001/);
});

test('day book validation and reversal', () => {
  const db = mkDb();
  assert.throws(() => postTreasuryRow(db, { date: '2026-12-01', acct: 'exp', counter: 'cash', description: 'x', debit: '1' }, 'u'), /cash box/);
  assert.throws(() => postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: 'x', debit: '1', credit: '1' }, 'u'), /either/);
  assert.throws(() => postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: ' ', debit: '1' }, 'u'), /description/);
  assert.throws(() => postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', description: 'x', debit: '1' }, 'u'), /account type/);
  assert.throws(() => postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: sysAccount(db, 'ap')!.id, description: 'x', credit: '1' }, 'u'), /needs the vendor/);

  const { db: d1, entry } = postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: 'Typo', credit: '50' }, 'u');
  assert.equal(treasuryDayBook(d1, { currency: 'EGP' }).rows[0].reversible, true);
  const d2 = reverseEntry(d1, entry.id, 'typo', 'u', '2026-12-01').db;
  const book = treasuryDayBook(d2, { currency: 'EGP', history: true });
  assert.equal(book.closing, book.opening);
  assert.equal(book.rows[0].reversible, false);
});

test('editing a day book row replaces it; deleting hides it; both stay in the audit trail', () => {
  let db = mkDb();
  const a = postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: 'Pilotage', credit: '200', bl_id: 'bl1' }, 'u');
  db = a.db;
  const b = postTreasuryRow(db, { date: '2026-12-02', acct: 'cash', description: 'Fee', credit: '50', vendor: { kind: 'vendor', id: 'v1', name: 'Port agent' } }, 'u');
  db = b.db;

  const input = treasuryRowInput(db, a.entry.id);
  assert.equal(input.credit, '200.00');
  assert.equal(input.counter, 'exp');
  assert.equal(input.bl_id, 'bl1');

  // A bad edit leaves the row untouched.
  assert.throws(() => editTreasuryRow(db, a.entry.id, { ...input, description: '' }, 'u'), /description/);
  const e = editTreasuryRow(db, a.entry.id, { ...input, credit: '250', description: 'Pilotage (corrected)' }, 'u');
  db = e.db;
  let book = treasuryDayBook(db, { currency: 'EGP', acct: 'cash' });
  assert.deepEqual(book.rows.map((r) => [r.description, r.credit]), [['Pilotage (corrected)', 25000], ['Fee', 5000]]);
  assert.equal(book.closing, 100000 - 25000 - 5000);
  assert.throws(() => editTreasuryRow(db, a.entry.id, input, 'u'), /already reversed/);

  db = deleteTreasuryRow(db, b.entry.id, 'duplicate', 'u');
  book = treasuryDayBook(db, { currency: 'EGP', acct: 'cash' });
  assert.equal(book.rows.length, 1);
  assert.equal(book.closing, 75000);
  assert.equal(accountBalance(db, sysAccount(db, 'ap')!).closingBase, 0);

  const all = treasuryDayBook(db, { currency: 'EGP', acct: 'cash', history: true });
  assert.equal(all.rows.length, 5);
  assert.equal(all.closing, 75000);
  assert.ok(all.rows.some((r) => r.status === 'deleted'));
  assert.ok((db.audit || []).some((x) => x.action === 'treasury.edited'));
  assert.ok((db.audit || []).some((x) => x.action === 'treasury.deleted' && /duplicate/.test(x.detail)));
});

test('rows posted from other screens are locked in the day book', () => {
  let db = mkDb();
  const p = postTreasuryRow(db, { date: '2026-12-01', acct: 'cash', counter: 'exp', description: 'x', credit: '10' }, 'u');
  db = { ...p.db, journals: p.db.journals!.map((j) => (j.id === p.entry.id ? { ...j, source: 'receipt' as const } : j)) };
  const row = treasuryDayBook(db, { currency: 'EGP' }).rows[0];
  assert.match(row.locked, /Receipts/);
  assert.throws(() => deleteTreasuryRow(db, p.entry.id, '', 'u'), /Receipts/);
});
