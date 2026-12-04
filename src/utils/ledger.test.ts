import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureLedger,
  sysAccount,
  postEntry,
  reverseEntry,
  accountBalance,
  trialBalance,
  accountDeleteBlockers,
  normalizeAccountType,
  nextAccountCode,
  createsCycle,
  accountTree,
  LedgerError,
} from './ledger';
import { ShipERPDatabase, AccountItem } from '../types/erp';

const acc = (over: Partial<AccountItem>): AccountItem =>
  ({ id: over.code || 'x', name: 'A', type: 'cash', currency: 'EGP', opening: '0', created_at: '', ...over }) as AccountItem;

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1,
    seq: {},
    branches: [],
    users: [],
    bookings: [],
    bls: [],
    invoices: [],
    m: {},
    audit: [],
    rates: [{ code: 'EGP', name: 'Egyptian pound', rate: '1' }, { code: 'USD', name: 'US dollar', rate: '50' }],
    rate_history: [],
    acct: [
      acc({ id: 'cash', code: '1010', name: 'HQ Cash Box', type: 'bank_boxes' }),
      acc({ id: 'usd', code: '1020', name: 'CIB Marine USD', type: 'bank_boxes', currency: 'USD' }),
      acc({ id: 'cust', code: '1030', name: 'Port Captain Petty Custody', type: 'bank_boxes' }),
    ],
  } as unknown as ShipERPDatabase);

test('legacy bank_boxes accounts are split into cash, bank and custody', () => {
  const db = mkDb();
  const t = Object.fromEntries((db.acct || []).map((a) => [a.id, a.type]));
  assert.equal(t.cash, 'cash');
  assert.equal(t.usd, 'bank');
  assert.equal(t.cust, 'custody');
  assert.equal(normalizeAccountType('nonsense'), 'current_assets');
});

test('system control accounts are added once', () => {
  const db = mkDb();
  const n = (db.acct || []).length;
  ensureLedger(db);
  assert.equal((db.acct || []).length, n);
  assert.ok(sysAccount(db, 'ar'));
  assert.ok(sysAccount(db, 'vat_out'));
  assert.ok(sysAccount(db, 'fx'));
});

test('manual entry must balance', () => {
  const db = mkDb();
  const rev = sysAccount(db, 'revenue')!;
  assert.throws(
    () =>
      postEntry(db, { date: '2026-12-01', memo: 'x', source: 'manual', lines: [
        { acct: 'cash', amount: '100', side: 'debit' },
        { acct: rev.id, amount: '90', side: 'credit' },
      ] }, 'u'),
    LedgerError
  );
});

test('multi-currency posting converts to EGP and balances', () => {
  const db = mkDb();
  const ar = sysAccount(db, 'ar')!;
  const rev = sysAccount(db, 'revenue')!;
  const vat = sysAccount(db, 'vat_out')!;
  const { db: d2, entry } = postEntry(db, { date: '2026-12-01', memo: 'INV-1', source: 'invoice', lines: [
    { acct: ar.id, amount: '114', currency: 'USD', side: 'debit', party_kind: 'client', party_id: 'ACME' },
    { acct: rev.id, amount: '100', currency: 'USD', side: 'credit' },
    { acct: vat.id, amount: '14', currency: 'USD', side: 'credit' },
  ] }, 'u');
  assert.equal(entry.lines[0].debit, '5700.00');
  assert.equal(entry.lines[0].amount_fc, '114.00');
  assert.match(entry.no, /^SJ-2026-00001$/);
  const tb = trialBalance(d2);
  assert.equal(tb.debit, tb.credit);
  assert.equal(accountBalance(d2, ar).closingBase, 570000);
});

test('FX difference on settlement goes to FX gains / losses', () => {
  const db = mkDb();
  const ar = sysAccount(db, 'ar')!;
  const fx = sysAccount(db, 'fx')!;
  // Receive 100 USD at 52 into the USD bank, clearing a receivable booked at 50.
  const { db: d2, entry } = postEntry(db, { date: '2026-12-02', memo: 'RV', source: 'receipt', lines: [
    { acct: 'usd', amount: '100', side: 'debit', rate: 52 },
    { acct: ar.id, amount: '100', currency: 'USD', side: 'credit', rate: 50 },
  ] }, 'u');
  const fxLine = entry.lines.find((l) => l.acct === fx.id)!;
  assert.equal(fxLine.credit, '200.00');
  assert.equal(accountBalance(d2, fx).closingBase, 20000);
});

test('reversal mirrors the entry and blocks double reversal', () => {
  const db = mkDb();
  const exp = sysAccount(db, 'expenses')!;
  const { db: d2, entry } = postEntry(db, { date: '2026-12-01', memo: 'rent', source: 'manual', lines: [
    { acct: exp.id, amount: '500', side: 'debit' },
    { acct: 'cash', amount: '500', side: 'credit' },
  ] }, 'u');
  const { db: d3 } = reverseEntry(d2, entry.id, 'typo', 'u');
  assert.equal(accountBalance(d3, exp).closingBase, 0);
  assert.equal(d3.journals!.find((j) => j.id === entry.id)!.status, 'reversed');
  assert.throws(() => reverseEntry(d3, entry.id, 'again', 'u'), LedgerError);
});

test('delete is blocked by postings, children and system role', () => {
  const db = mkDb();
  db.acct!.push(acc({ id: 'parent', code: '6000', name: 'Opex', type: 'expenses', is_group: true }));
  db.acct!.push(acc({ id: 'child', code: '6010', name: 'Rent', type: 'expenses', parent_id: 'parent' }));
  assert.deepEqual(accountDeleteBlockers(db, db.acct!.find((a) => a.id === 'child')!), []);
  assert.match(accountDeleteBlockers(db, db.acct!.find((a) => a.id === 'parent')!).join(), /sub-account/);
  assert.match(accountDeleteBlockers(db, sysAccount(db, 'ar')!).join(), /system/);
  const { db: d2 } = postEntry(db, { date: '2026-12-01', memo: 'rent', source: 'manual', lines: [
    { acct: 'child', amount: '10', side: 'debit' },
    { acct: 'cash', amount: '10', side: 'credit' },
  ] }, 'u');
  assert.match(accountDeleteBlockers(d2, d2.acct!.find((a) => a.id === 'child')!).join(), /posting/);
  // Group accounts take no postings; parent balance rolls up children.
  assert.equal(accountBalance(d2, d2.acct!.find((a) => a.id === 'parent')!).closingBase, 1000);
  assert.throws(() => postEntry(d2, { date: '2026-12-01', memo: 'x', source: 'manual', lines: [
    { acct: 'parent', amount: '10', side: 'debit' },
    { acct: 'cash', amount: '10', side: 'credit' },
  ] }, 'u'), LedgerError);
  assert.equal(createsCycle(d2, 'parent', 'child'), true);
  assert.deepEqual(accountTree(d2.acct!).filter((r) => r.acc.id === 'child').map((r) => r.depth), [1]);
});

test('next account code stays in the type range', () => {
  const db = mkDb();
  assert.equal(nextAccountCode(db, 'bank'), '1200');
  assert.equal(nextAccountCode(db, 'accounts_receivable'), '1300');
});

test('existing trade receivables / payables accounts become the control accounts', () => {
  const db = ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [],
    acct: [
      acc({ id: 'ar1', code: '1200', name: 'Trade Accounts Receivable', type: 'accounts_receivable' }),
      acc({ id: 'ap1', code: '2010', name: 'Trade Accounts Payable', type: 'accounts_payable' }),
    ],
  } as unknown as ShipERPDatabase);
  assert.equal(sysAccount(db, 'ar')!.id, 'ar1');
  assert.equal(sysAccount(db, 'ap')!.id, 'ap1');
});

test('service items link to chart accounts by code: create, list, relink, block delete', async () => {
  const { createAccount, serviceItemsUsing, relinkServiceItems, accountDeleteBlockers, ensureLedger: el } = await import('./ledger');
  const { getCategory, validateDraft } = await import('./masterData');
  let db = el({ schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [], rates: [{ code: 'EGP', name: 'EGP', rate: '1' }], acct: [] } as never);
  const r = createAccount(db, { name: 'Trucking revenue', type: 'revenue' }, 'u');
  db = r.db;
  const cat = getCategory('service_items')!;
  const bad = validateDraft(cat, { id: '', name: 'Trucking', use: 'both', gl_account: r.acc.code, created_at: '' } as never, db);
  assert.ok(bad.errors.cost_account);
  const cogs = db.acct!.find((a) => a.sys === 'cogs')!;
  const ok = validateDraft(cat, { id: '', name: 'Trucking', use: 'both', gl_account: r.acc.code, cost_account: cogs.code, created_at: '' } as never, db);
  assert.deepEqual(ok.errors, {});
  db.m.service_items = [{ id: 's1', name: 'Trucking', gl_account: r.acc.code, cost_account: cogs.code, created_at: '' }];
  assert.deepEqual(serviceItemsUsing(db, r.acc).map((x) => x.side), ['revenue']);
  assert.ok(accountDeleteBlockers(db, r.acc).some((x) => x.includes('service item')));
  db = relinkServiceItems(db, r.acc.code!, '4199');
  assert.equal(db.m.service_items![0].gl_account, '4199');
});
