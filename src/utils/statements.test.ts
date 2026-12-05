import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, postEntry } from './ledger';
import { syncInvoices, issueNote } from './receivables';
import { issueCustody, settleCustody } from './custody';
import { profitAndLoss, balanceSheet, vatReturn } from './statements';
import { ShipERPDatabase, Invoice } from '../types/erp';

const inv = (over: Partial<Invoice> = {}): Invoice =>
  ({ id: 'i1', no: 'INV-1', booking_id: null, customer: 'ACME', currency: 'EGP', rate: '1', subtotal: '1000.00', tax: '140.00', amount: '1140.00', status: 'unpaid', taxable: true, tax_rate: '14', lines: [{ desc: 'Freight', qty: 1, unit: '1000', tx: true }], created_at: '2026-11-10T09:00:00.000Z', ...over }) as Invoice;

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: { customers: [{ id: 'c', name: 'ACME' }] }, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }], rate_history: [],
    acct: [
      { id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '0', created_at: '' },
      { id: 'cap', code: '3100', name: 'Share capital', type: 'equities', currency: 'EGP', opening: '0', created_at: '' },
      { id: 'exp', code: '6150', name: 'Port expenses', type: 'expenses', currency: 'EGP', opening: '0', created_at: '' },
    ],
  } as unknown as ShipERPDatabase);

const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };

function scenario() {
  let db = mkDb();
  db = postEntry(db, { date: '2026-10-01', memo: 'Capital', source: 'manual', lines: [{ acct: 'cash', amount: '5000', side: 'debit' }, { acct: 'cap', amount: '5000', side: 'credit' }] }, 'u').db;
  db.invoices = [inv()];
  db = syncInvoices(db, 'u').db;
  db = issueNote(db, { kind: 'credit', date: '2026-11-12', party, invoice_id: 'i1', currency: 'EGP', lines: [{ desc: 'Rebate', qty: 1, unit: '100', tx: true }], taxable: true, tax_rate: '14', reason: 'Rate' }, 'u').db;
  db = issueNote(db, { kind: 'debit', date: '2026-11-13', party, currency: 'EGP', lines: [{ desc: 'Detention', qty: 1, unit: '200', tx: true }], taxable: true, tax_rate: '14', reason: 'D&D' }, 'u').db;
  const c = issueCustody(db, { date: '2026-11-14', emp_id: 'e1', emp_name: 'Ahmed', purpose: 'Port', acct: 'cash', amount: '1000' }, 'u');
  db = settleCustody(c.db, c.custody.id, { date: '2026-11-15', kind: 'expense', acct: 'exp', amount: '500', tax: '70', desc: 'Pilotage', receipt_no: 'R-1' }, 'u');
  return db;
}

test('P&L comes from the ledger: notes and custody expenses included', () => {
  const p = profitAndLoss(scenario(), { from: '2026-11-01', to: '2026-11-30' });
  // Revenue 1000 - 100 credit note + 200 debit note.
  assert.equal(p.revenue.total, 110000);
  assert.equal(p.expenses.total, 50000);
  assert.equal(p.netProfit, 60000);
});

test('balance sheet balances and closes profit into equity', () => {
  const db = scenario();
  const bs = balanceSheet(db, { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(bs.difference, 0);
  assert.equal(bs.currentProfit, 60000);
  assert.equal(bs.retainedEarnings, 0);
  assert.equal(bs.totalAssets, bs.totalLiabilities + bs.totalEquity);
  // VAT output (140 - 14 + 28) is a liability; VAT input (70) an asset.
  const vatOut = bs.liabilities.flatMap((s) => s.lines).find((l) => l.acc.sys === 'vat_out')!;
  assert.equal(vatOut.amount, 15400);
  const vatIn = bs.assets.flatMap((s) => s.lines).find((l) => l.acc.sys === 'vat_in')!;
  assert.equal(vatIn.amount, 7000);
  // A later period: November profit becomes retained earnings.
  const dec = balanceSheet(db, { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(dec.retainedEarnings, 60000);
  assert.equal(dec.currentProfit, 0);
  assert.equal(dec.difference, 0);
});

test('unbalanced opening balances show as a difference, not hidden', () => {
  const db = mkDb();
  db.acct = db.acct!.map((a) => (a.id === 'cash' ? { ...a, opening: '100' } : a));
  const bs = balanceSheet(db, { to: '2026-12-31', today: '2026-12-31' });
  assert.equal(bs.difference, 10000);
});

test('VAT return includes debit / credit notes and custody receipts and ties to the accounts', () => {
  const db = scenario();
  const v = vatReturn(db, { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(v.outputVat, 14000 - 1400 + 2800);
  assert.equal(v.inputVat, 7000);
  assert.equal(v.net, 15400 - 7000);
  assert.deepEqual(v.output.map((r) => r.source).sort(), ['credit_note', 'debit_note', 'invoice']);
  assert.equal(v.input[0].source, 'custody');
  assert.equal(v.input[0].base, 50000);
  assert.equal(v.outputBase, 100000 - 10000 + 20000);
  const cn = v.output.find((r) => r.source === 'credit_note')!;
  assert.ok(cn.vat < 0 && cn.base < 0);
  assert.equal(sysAccount(db, 'vat_out')!.code, '2210');
  // Outside the period: nothing.
  assert.equal(vatReturn(db, { from: '2026-12-01', to: '2026-12-31' }).output.length, 0);
});
