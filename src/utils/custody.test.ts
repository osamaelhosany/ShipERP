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

import { settleCustodyFull } from './custody';

test('full settlement: excess paid from the cash box, unspent rest returned on close', () => {
  const base = issueCustody(mkDb(), { date: '2026-12-01', emp_id: 'e1', emp_name: 'Ahmed', purpose: 'Port', acct: 'cash', amount: '1000' }, 'u');
  // Spent 1,200 against 1,000: 200 paid from cash.
  assert.throws(() => settleCustodyFull(base.db, base.custody.id, { date: '2026-12-02', expenses: [{ acct: 'exp', amount: '1200', desc: 'Pilotage' }], close: true }, 'u'));
  const over = settleCustodyFull(base.db, base.custody.id, { date: '2026-12-02', expenses: [{ acct: 'exp', amount: '1200', desc: 'Pilotage' }], money_acct: 'cash', close: true }, 'u');
  assert.equal(over.excess, 20000);
  assert.equal(over.db.custodies![0].status, 'settled');
  assert.equal(custodyOpen(over.db.custodies![0]), 0);
  assert.equal(accountBalance(over.db, sysAccount(over.db, 'custody')!).closingBase, 0);
  assert.equal(accountBalance(over.db, over.db.acct!.find((a) => a.id === 'cash')!).closingBase, 1000000 - 100000 - 20000);
  // Spent 700 of 1,000 and close: 300 back to cash.
  const under = settleCustodyFull(base.db, base.custody.id, { date: '2026-12-02', expenses: [{ acct: 'exp', amount: '700', desc: 'Stamps' }], money_acct: 'cash', close: true }, 'u');
  assert.equal(under.returned, 30000);
  assert.equal(accountBalance(under.db, sysAccount(under.db, 'custody')!).closingBase, 0);
  // Spent 700, keep open: 300 stays on the custody.
  const partial = settleCustodyFull(base.db, base.custody.id, { date: '2026-12-02', expenses: [{ acct: 'exp', amount: '700', desc: 'Stamps' }], close: false }, 'u');
  assert.equal(custodyOpen(partial.db.custodies![0]), 30000);
  const tb = trialBalance(over.db);
  assert.equal(tb.debit - tb.credit, 1000000);
});

test('voiding one line of a combined settlement voids the whole settlement', () => {
  const base = issueCustody(mkDb(), { date: '2026-12-01', emp_id: 'e1', emp_name: 'Ahmed', purpose: 'Port', acct: 'cash', amount: '1000' }, 'u');
  const r = settleCustodyFull(base.db, base.custody.id, { date: '2026-12-02', expenses: [{ acct: 'exp', amount: '100', desc: 'x' }, { acct: 'exp', amount: '50', desc: 'y' }], money_acct: 'cash', close: true }, 'u');
  assert.equal(r.db.custodies![0].settlements.length, 3);
  const db2 = voidSettlement(r.db, base.custody.id, r.db.custodies![0].settlements[0].id, 'oops', 'u');
  assert.ok(db2.custodies![0].settlements.every((x) => x.void));
  assert.equal(custodyOpen(db2.custodies![0]), 100000);
  assert.equal(db2.custodies![0].status, 'open');
  assert.equal(accountBalance(db2, db2.acct!.find((a) => a.id === 'cash')!).closingBase, 900000);
});
