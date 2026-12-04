import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, trialBalance } from './ledger';
import { syncBills, recordBillPayment, billOpen, vendorBalances, vendorStatement, backfillBills, voidBillPayment, openBills } from './payables';
import { ShipERPDatabase, VendorBill } from '../types/erp';

const bill = (over: Partial<VendorBill> = {}): VendorBill =>
  ({ id: 'b1', no: 'BILL-1', vendor: 'ACT Terminal', vendor_id: 'v1', bill_date: '2026-11-01', due_date: '2026-11-30', currency: 'USD', rate: '50', subtotal: '100.00', tax: '14.00', amount: '114.00', status: 'unpaid', taxable: true, tax_rate: '14', lines: [{ desc: 'THC', qty: 1, unit: '100', tx: true }], ref_id: 'r1', created_at: '', ...over }) as VendorBill;

const mkDb = (bills: VendorBill[] = []): ShipERPDatabase => {
  const db = ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: { vendors: [{ id: 'v1', name: 'ACT Terminal' }] }, audit: [],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }, { code: 'USD', name: 'USD', rate: '49' }], rate_history: [],
    acct: [{ id: 'bank', code: '1201', name: 'NBE USD', type: 'bank', currency: 'USD', opening: '1000', created_at: '' }],
  } as unknown as ShipERPDatabase);
  db.bills = bills;
  return db;
};

test('bill posts direct cost, VAT input and AP; payment clears with FX', () => {
  let db = syncBills(mkDb([bill()]), 'u').db;
  assert.equal(accountBalance(db, sysAccount(db, 'cogs')!).closingBase, 500000);
  assert.equal(accountBalance(db, sysAccount(db, 'vat_in')!).closingBase, 70000);
  assert.equal(accountBalance(db, sysAccount(db, 'ap')!).closingBase, 570000);
  const vendor = { id: 'v1', name: 'ACT Terminal' };
  assert.throws(() => recordBillPayment(db, { date: '2026-12-01', vendor, acct: 'bank', amount: '200', allocations: [{ doc_id: 'b1', amount: '150' }] }, 'u'));
  db = recordBillPayment(db, { date: '2026-12-01', vendor, acct: 'bank', amount: '114', allocations: [{ doc_id: 'b1', amount: '114' }] }, 'u').db;
  db = syncBills(db, 'u').db;
  assert.equal(db.bills![0].status, 'paid');
  assert.equal(billOpen(db, db.bills![0]), 0);
  assert.equal(accountBalance(db, sysAccount(db, 'ap')!).closingBase, 0);
  // Paid at 49 a bill booked at 50: FX gain 114 EGP.
  assert.equal(accountBalance(db, sysAccount(db, 'fx')!).closingBase, 11400);
  const tb = trialBalance(db);
  assert.equal(tb.debit - tb.credit, accountBalance(db, db.acct!.find((a) => a.id === 'bank')!).openingFc * 49);
  db = syncBills(voidBillPayment(db, db.billpays![0].id, 'wrong', 'u'), 'u').db;
  assert.equal(db.bills![0].status, 'unpaid');
});

test('vendor balance, statement and open bills', () => {
  let db = syncBills(mkDb([bill(), bill({ id: 'b2', no: 'BILL-2', amount: '57.00', subtotal: '50.00', tax: '7.00' })]), 'u').db;
  assert.equal(vendorBalances(db)[0].fc, 17100);
  const st = vendorStatement(db, 'v1', 'USD');
  assert.equal(st.closing, 17100);
  assert.equal(openBills(db, 'v1').length, 2);
  db = syncBills({ ...db, bills: [db.bills![0]] }, 'u').db;
  assert.equal(vendorBalances(db)[0].fc, 11400);
});

test('legacy paid bills are backfilled and their old bank movement replaced', () => {
  const db0 = mkDb([bill({ legacy_gl: true, status: 'paid', paid_on: '2026-11-15', paid_account_id: 'bank' })]);
  db0.txns = [{ id: 't', acct: 'bank', date: '2026-11-15', dir: 'out', amount: '114', desc: 'Payment for Bill BILL-1 (ACT Terminal)', created_at: '' }];
  const r = backfillBills(db0, undefined, 'u');
  assert.deepEqual(r.errors, []);
  assert.equal(r.db.txns!.length, 0);
  assert.equal(r.db.bills![0].status, 'paid');
  assert.equal(accountBalance(r.db, sysAccount(r.db, 'ap')!).closingBase, 0);
});

test('bill lines picked from service items post to each item cost account', () => {
  const db0 = mkDb([bill({ subtotal: '150.00', tax: '0.00', amount: '150.00', lines: [{ item: 's1', desc: 'Trucking', qty: 1, unit: '100' }, { desc: 'Misc', qty: 1, unit: '50' }] })]);
  db0.acct!.push({ id: 'trk', code: '5120', name: 'Trucking cost', type: 'cogs', currency: 'EGP', opening: '0', created_at: '' } as never);
  db0.m.service_items = [{ id: 's1', name: 'Trucking', cost_account: '5120', created_at: '' }];
  const db = syncBills(db0, 'u').db;
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'trk')!).closingBase, 500000);
  assert.equal(accountBalance(db, sysAccount(db, 'cogs')!).closingBase, 250000);
  assert.equal(accountBalance(db, sysAccount(db, 'ap')!).closingBase, 750000);
});
