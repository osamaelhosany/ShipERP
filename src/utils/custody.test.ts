import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, trialBalance } from './ledger';
import { issueCustody, settleCustody, custodyOpen, isCustodyDue, voidSettlement, voidCustody, custodyByEmployee } from './custody';
import { ShipERPDatabase } from '../types/erp';

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [], rates: [{ code: 'EGP', name: 'EGP', rate: '1' }],
    acct: [{ id: 'cash', code: '1101', name: 'Cash', type: 'cash', currency: 'EGP', opening: '10000', created_at: '' }, { id: 'exp', code: '6150', name: 'Port expenses', type: 'expenses', currency: 'EGP', opening: '0', created_at: '' }],
  } as unknown as ShipERPDatabase);

test('custody issue, expense and return settle the advance', () => {
  let { db, custody } = issueCustody(mkDb(), { date: '2026-12-01', emp_id: 'e1', emp_name: 'Ahmed', purpose: 'Port fees', acct: 'cash', amount: '1000', due_date: '2026-12-03' }, 'u');
  assert.equal(accountBalance(db, sysAccount(db, 'custody')!).closingBase, 100000);
  assert.equal(isCustodyDue(db.custodies![0], '2026-12-04'), true);
  assert.equal(custodyByEmployee(db, '2026-12-04')[0].due, 100000);
  assert.throws(() => settleCustody(db, custody.id, { date: '2026-12-02', kind: 'expense', acct: 'exp', amount: '2000', desc: 'x' }, 'u'));
  db = settleCustody(db, custody.id, { date: '2026-12-02', kind: 'expense', acct: 'exp', amount: '600', tax: '84', desc: 'Pilotage', receipt_no: 'R-9' }, 'u');
  assert.equal(custodyOpen(db.custodies![0]), 31600);
  db = settleCustody(db, custody.id, { date: '2026-12-02', kind: 'return', acct: 'cash', amount: '316', desc: '' }, 'u');
  assert.equal(db.custodies![0].status, 'settled');
  assert.equal(accountBalance(db, sysAccount(db, 'custody')!).closingBase, 0);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'cash')!).closingBase, 1000000 - 100000 + 31600);
  assert.throws(() => voidCustody(db, custody.id, 'x', 'u'));
  const sid = db.custodies![0].settlements[1].id;
  db = voidSettlement(db, custody.id, sid, 'typo', 'u');
  assert.equal(db.custodies![0].status, 'open');
  const tb = trialBalance(db);
  assert.equal(tb.debit - tb.credit, 1000000);
});
