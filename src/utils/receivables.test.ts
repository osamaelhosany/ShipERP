import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, trialBalance } from './ledger';
import { syncInvoices, recordReceipt, issueNote, invoiceOpen, partyStatement, partyBalances, openDocs, backfillInvoices, voidReceipt, agingBucket } from './receivables';
import { ShipERPDatabase, Invoice } from '../types/erp';

const inv = (over: Partial<Invoice> = {}): Invoice =>
  ({ id: 'i1', no: 'INV-1', booking_id: null, customer: 'ACME', currency: 'USD', rate: '50', subtotal: '100.00', tax: '14.00', amount: '114.00', status: 'unpaid', taxable: true, tax_rate: '14', lines: [{ desc: 'Freight', qty: 1, unit: '100', tx: true }], created_at: '2026-11-01T12:00:00.000Z', ...over }) as Invoice;

const mkDb = (invoices: Invoice[] = []): ShipERPDatabase => {
  const db = ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: { customers: [{ id: 'c', name: 'ACME', credit_type: 'credit', credit_days: '30' }] }, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }, { code: 'USD', name: 'USD', rate: '52' }], rate_history: [],
    acct: [{ id: 'bank', code: '1201', name: 'NBE USD', type: 'bank', currency: 'USD', opening: '0', created_at: '' }, { id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '0', created_at: '' }],
  } as unknown as ShipERPDatabase);
  db.invoices = invoices;
  return db;
};

test('new invoice posts AR, revenue and VAT; edit re-posts; delete reverses', () => {
  let db = syncInvoices(mkDb([inv()]), 'u').db;
  const ar = sysAccount(db, 'ar')!;
  assert.equal(accountBalance(db, ar).closingBase, 570000);
  assert.equal(accountBalance(db, sysAccount(db, 'vat_out')!).closingBase, 70000);
  db = syncInvoices(db, 'u').db; // idempotent
  assert.equal(db.journals!.length, 1);
  db = { ...db, invoices: [inv({ subtotal: '200.00', tax: '28.00', amount: '228.00', lines: [{ desc: 'Freight', qty: 2, unit: '100', tx: true }] })] };
  db = syncInvoices(db, 'u').db;
  assert.equal(accountBalance(db, ar).closingBase, 1140000);
  db = syncInvoices({ ...db, invoices: [] }, 'u').db;
  assert.equal(accountBalance(db, ar).closingBase, 0);
  const tb = trialBalance(db);
  assert.equal(tb.debit, tb.credit);
});

test('receipt at a new rate clears the invoice and books FX gain', () => {
  let db = syncInvoices(mkDb([inv()]), 'u').db;
  const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };
  db = recordReceipt(db, { date: '2026-12-01', party, acct: 'bank', amount: '114', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '114' }] }, 'u').db;
  db = syncInvoices(db, 'u').db;
  assert.equal(db.invoices[0].status, 'paid');
  assert.equal(invoiceOpen(db, db.invoices[0]), 0);
  assert.equal(accountBalance(db, sysAccount(db, 'ar')!).closingBase, 0);
  assert.equal(accountBalance(db, sysAccount(db, 'fx')!).closingBase, 114 * 2 * 100);
  db = syncInvoices(voidReceipt(db, db.receipts![0].id, 'bounced', 'u'), 'u').db;
  assert.equal(db.invoices[0].status, 'unpaid');
});

test('over-allocation is refused; unallocated money stays as an advance', () => {
  let db = syncInvoices(mkDb([inv()]), 'u').db;
  const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };
  assert.throws(() => recordReceipt(db, { date: '2026-12-01', party, acct: 'bank', amount: '200', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '150' }] }, 'u'));
  db = recordReceipt(db, { date: '2026-12-01', party, acct: 'bank', amount: '200', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '114' }] }, 'u').db;
  const st = partyStatement(db, party, 'USD');
  assert.equal(st.closing, -8600);
  assert.equal(partyBalances(db)[0].fc, -8600);
});

test('credit note reduces the invoice, debit note opens a new item', () => {
  let db = syncInvoices(mkDb([inv()]), 'u').db;
  const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };
  db = issueNote(db, { kind: 'credit', date: '2026-11-05', party, invoice_id: 'i1', currency: 'USD', lines: [{ desc: 'Rebate', qty: 1, unit: '10', tx: true }], taxable: true, tax_rate: '14', reason: 'Rate correction' }, 'u').db;
  assert.equal(invoiceOpen(db, db.invoices[0]), 11400 - 1140);
  assert.throws(() => issueNote(db, { kind: 'credit', date: '2026-11-05', party, invoice_id: 'i1', currency: 'USD', lines: [{ desc: 'x', qty: 1, unit: '500' }], reason: 'too much' }, 'u'));
  db = issueNote(db, { kind: 'debit', date: '2026-11-06', party, currency: 'USD', rate: '50', lines: [{ desc: 'Detention', qty: 1, unit: '40' }], reason: 'Detention 4 days' }, 'u').db;
  const docs = openDocs(db, party);
  assert.equal(docs.length, 2);
  assert.equal(docs[1].kind, 'debit_note');
  assert.equal(docs[0].due, '2026-12-01');
  const tb = trialBalance(db);
  assert.equal(tb.debit, tb.credit);
});

test('legacy invoices are posted only on backfill, paid ones with a receipt', () => {
  const db0 = mkDb();
  db0.invoices = [inv({ legacy_gl: true, status: 'paid', paid_on: '2026-11-10' }), inv({ id: 'i2', no: 'INV-2', legacy_gl: true })];
  let db = syncInvoices(db0, 'u').db;
  assert.equal(db.journals!.length, 0);
  assert.throws(() => backfillInvoices(db, undefined, 'u'));
  const r = backfillInvoices(db, 'bank', 'u');
  db = r.db;
  assert.deepEqual(r.errors, []);
  assert.equal(db.invoices.find((i) => i.id === 'i1')!.status, 'paid');
  assert.equal(db.invoices.find((i) => i.id === 'i2')!.status, 'unpaid');
  assert.equal(accountBalance(db, sysAccount(db, 'ar')!).closingBase, 570000);
});

test('aging buckets', () => {
  assert.equal(agingBucket('2026-12-10', '2026-12-04'), 0);
  assert.equal(agingBucket('2026-11-20', '2026-12-04'), 1);
  assert.equal(agingBucket('2026-08-01', '2026-12-04'), 4);
});
