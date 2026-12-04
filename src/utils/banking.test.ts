import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, trialBalance } from './ledger';
import { syncInvoices, invoiceOpen } from './receivables';
import { syncBills, billOpen } from './payables';
import { postBankTx, receiveCheque, depositCheque, clearCheque, bounceCheque, issueCheque, cancelCheque, toggleCleared, clearedBalance, lockReconciliation, undoReconciliation, reconPostings } from './banking';
import { ShipERPDatabase, Invoice, VendorBill } from '../types/erp';

const mkDb = (): ShipERPDatabase => {
  const db = ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }, { code: 'USD', name: 'USD', rate: '50' }], rate_history: [],
    acct: [
      { id: 'nbe', code: '1201', name: 'NBE EGP', type: 'bank', currency: 'EGP', opening: '100000', created_at: '' },
      { id: 'usd', code: '1202', name: 'CIB USD', type: 'bank', currency: 'USD', opening: '0', created_at: '' },
      { id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '5000', created_at: '' },
    ],
  } as unknown as ShipERPDatabase);
  db.invoices = [{ id: 'i1', no: 'INV-1', booking_id: null, customer: 'ACME', currency: 'EGP', subtotal: '1000.00', tax: '0.00', amount: '1000.00', status: 'unpaid', created_at: '2026-11-01T12:00:00Z' } as Invoice];
  db.bills = [{ id: 'b1', no: 'BILL-1', vendor: 'ACT', vendor_id: 'v1', bill_date: '2026-11-01', currency: 'EGP', subtotal: '500.00', tax: '0.00', amount: '500.00', status: 'unpaid', lines: [], created_at: '' } as unknown as VendorBill];
  return syncBills(syncInvoices(db, 'u').db, 'u').db;
};
const party = { kind: 'client' as const, id: 'ACME', name: 'ACME' };

test('deposit, withdrawal and FX transfer post balanced entries', () => {
  let db = mkDb();
  db = postBankTx(db, { kind: 'deposit', date: '2026-12-01', acct: 'nbe', counter: 'cash', amount: '2000', memo: 'cash to bank' }, 'u').db;
  db = postBankTx(db, { kind: 'transfer', date: '2026-12-01', acct: 'nbe', counter: 'usd', amount: '5000', memo: 'buy USD' }, 'u').db;
  db = postBankTx(db, { kind: 'charges', date: '2026-12-01', acct: 'nbe', amount: '25', memo: 'fees' }, 'u').db;
  const nbe = db.acct!.find((a) => a.id === 'nbe')!;
  assert.equal(accountBalance(db, nbe).closingFc, (100000 + 2000 - 5000 - 25) * 100);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'usd')!).closingFc, 10000);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'cash')!).closingFc, 300000);
});

test('received cheque: under collection, cleared to bank, bounce restores receivable', () => {
  let { db, cheque } = receiveCheque(mkDb(), { party, cheque_no: '445566', bank_name: 'QNB', currency: 'EGP', amount: '1000', issue_date: '2026-12-01', due_date: '2026-12-20', allocations: [{ doc_id: 'i1', doc_kind: 'invoice', amount: '1000' }] }, 'u');
  db = syncInvoices(db, 'u').db;
  assert.equal(db.invoices[0].status, 'paid');
  assert.equal(accountBalance(db, sysAccount(db, 'cheques_receivable')!).closingBase, 100000);
  db = depositCheque(db, cheque.id, 'nbe', 'u');
  db = clearCheque(db, cheque.id, '2026-12-20', 'u');
  assert.equal(accountBalance(db, sysAccount(db, 'cheques_receivable')!).closingBase, 0);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'nbe')!).closingFc, 10100000);
  db = syncInvoices(bounceCheque(db, cheque.id, 'insufficient funds', 'u'), 'u').db;
  assert.equal(db.invoices[0].status, 'unpaid');
  assert.equal(invoiceOpen(db, db.invoices[0]), 100000);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'nbe')!).closingFc, 10000000);
  const tb = trialBalance(db);
  assert.equal(tb.debit - tb.credit, 10500000);
});

test('issued cheque: pays the bill into cheques payable, presented hits the bank, cancel restores', () => {
  let { db, cheque } = issueCheque(mkDb(), { vendor: { id: 'v1', name: 'ACT' }, cheque_no: '000123', bank_acct: 'nbe', amount: '500', issue_date: '2026-12-01', due_date: '2026-12-15', allocations: [{ doc_id: 'b1', amount: '500' }] }, 'u');
  db = syncBills(db, 'u').db;
  assert.equal(db.bills![0].status, 'paid');
  assert.equal(accountBalance(db, sysAccount(db, 'cheques_payable')!).closingBase, 50000);
  const c2 = cancelCheque(db, cheque.id, 'wrong amount', 'u');
  assert.equal(billOpen(syncBills(c2, 'u').db, syncBills(c2, 'u').db.bills![0]), 50000);
  db = clearCheque(db, cheque.id, '2026-12-15', 'u');
  assert.equal(accountBalance(db, sysAccount(db, 'cheques_payable')!).closingBase, 0);
  assert.throws(() => cancelCheque(db, cheque.id, 'late', 'u'));
});

test('reconciliation locks only when the statement agrees, and can be undone', () => {
  let db = postBankTx(mkDb(), { kind: 'deposit', date: '2026-12-01', acct: 'nbe', counter: 'cash', amount: '2000', memo: 'x' }, 'u').db;
  db = postBankTx(db, { kind: 'charges', date: '2026-12-02', acct: 'nbe', amount: '25', memo: 'fees' }, 'u').db;
  const ps = reconPostings(db, 'nbe', '2026-12-31');
  assert.equal(clearedBalance(db, 'nbe', '2026-12-31'), 10000000);
  db = toggleCleared(db, ps[0].id);
  assert.equal(clearedBalance(db, 'nbe', '2026-12-31'), 10200000);
  assert.throws(() => lockReconciliation(db, 'nbe', '2026-12-31', '101975', 'u'));
  db = lockReconciliation(db, 'nbe', '2026-12-31', '102000', 'u');
  assert.equal(reconPostings(db, 'nbe', '2026-12-31').filter((p) => p.rec).length, 1);
  db = undoReconciliation(db, 'nbe', 'u');
  assert.equal(reconPostings(db, 'nbe', '2026-12-31').filter((p) => p.rec).length, 0);
});

test('cheque book serials, withdrawal cheque for cash, FIFO vendor cheque, cancel keeps the serial', async () => {
  const { addChequeBook, nextChequeSerial, spoilChequeLeaf } = await import('./banking');
  let db = addChequeBook(mkDb(), { bank_acct: 'nbe', first: '000101', last: '000103' }, 'u');
  assert.equal(nextChequeSerial(db, 'nbe')!.serial, '000101');
  assert.throws(() => addChequeBook(db, { bank_acct: 'nbe', first: '000103', last: '000110' }, 'u'));
  const w = issueCheque(db, { purpose: 'withdrawal', bank_acct: 'nbe', counter_acct: 'cash', amount: '3000', issue_date: '2026-12-01', due_date: '2026-12-01', cashed_now: true }, 'u');
  db = w.db;
  assert.equal(w.cheque.cheque_no, '000101');
  assert.equal(w.cheque.status, 'presented');
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'cash')!).closingFc, 800000);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'nbe')!).closingFc, 9700000);
  const v = issueCheque(db, { purpose: 'vendor', bank_acct: 'nbe', vendor: { id: 'v1', name: 'ACT' }, amount: '500', issue_date: '2026-12-02', due_date: '2026-12-10', auto_allocate: true }, 'u');
  db = syncBills(v.db, 'u').db;
  assert.equal(v.cheque.cheque_no, '000102');
  assert.equal(db.bills![0].status, 'paid');
  db = syncBills(cancelCheque(db, v.cheque.id, 'error', 'u'), 'u').db;
  assert.equal(billOpen(db, db.bills![0]), 50000);
  assert.equal(db.cheques!.find((c) => c.cheque_no === '000102')!.status, 'cancelled');
  db = spoilChequeLeaf(db, 'nbe', 'torn', 'u', '2026-12-03');
  assert.equal(nextChequeSerial(db, 'nbe'), null);
  assert.throws(() => issueCheque(db, { purpose: 'other', bank_acct: 'nbe', counter_acct: 'cash', payee: 'X', amount: '1', issue_date: '2026-12-03', due_date: '' }, 'u'));
});

test('received cheque with automatic allocation to the oldest open invoice', () => {
  let { db } = receiveCheque(mkDb(), { party, cheque_no: '9', bank_name: 'QNB', currency: 'EGP', amount: '400', issue_date: '2026-12-01', due_date: '2026-12-01', auto_allocate: true }, 'u');
  db = syncInvoices(db, 'u').db;
  assert.equal(invoiceOpen(db, db.invoices[0]), 60000);
});
