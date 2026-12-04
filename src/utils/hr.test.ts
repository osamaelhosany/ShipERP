import test from 'node:test';
import assert from 'node:assert/strict';
import { accountBalance, ensureLedger, sysAccount, trialBalance } from './ledger';
import {
  approveCommission,
  calcCommission,
  deleteCommission,
  employeeDeleteBlockers,
  kpiScore,
  parseEgyptianNationalId,
  payCommission,
  periodRange,
  saveCommission,
  scorecards,
  suggestKpiActual,
  unpayCommission,
  validateKpi,
} from './hr';
import { computeRefProfit } from './refProfit';
import { KpiRecord, ShipERPDatabase } from '../types/erp';

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1,
    seq: {},
    branches: [],
    users: [{ id: 'u1', name: 'Mona', email: 'mona@line.eg', role: 'ops', branches: [], active: true, pass: '', created_at: '' }],
    emps: [{ id: 'e1', no: 'EMP-1', name: 'Mona Adel', dept: 'Sales & commercial', title: 'Sales executive', user_id: 'u1', created_at: '' }],
    rates: [{ code: 'EGP', name: 'EGP', rate: '1' }, { code: 'USD', name: 'USD', rate: '50' }],
    refs: [{ id: 'r1', no: 'REF-1', name: 'Citrus', customer: 'Acme', type: 'liner', status: 'open', created_at: '2026-11-01T00:00:00Z' }],
    bookings: [
      { id: 'b1', no: 'BKG1', ref_id: 'r1', customer: 'Acme', status: 'confirmed', cargo_mode: 'fcl', qty: 2, container_type: '40HC', created_by: 'mona@line.eg', created_at: '2026-11-03T09:00:00Z' },
      { id: 'b2', no: 'BKG2', customer: 'Beta', status: 'confirmed', cargo_mode: 'fcl', qty: 3, container_type: '20GP', created_by: 'mona@line.eg', created_at: '2026-11-20T09:00:00Z' },
      { id: 'b3', no: 'BKG3', customer: 'Beta', status: 'cancelled', cargo_mode: 'fcl', qty: 3, container_type: '20GP', created_by: 'mona@line.eg', created_at: '2026-11-21T09:00:00Z' },
      { id: 'b4', no: 'BKG4', customer: 'Beta', status: 'confirmed', cargo_mode: 'fcl', qty: 1, container_type: '20GP', created_by: 'other@line.eg', created_at: '2026-11-21T09:00:00Z' },
    ],
    bls: [],
    invoices: [{ id: 'i1', no: 'INV1', booking_id: 'b1', customer: 'Acme', currency: 'EGP', amount: '10000', subtotal: '10000', status: 'unpaid', created_at: '2026-11-04T00:00:00Z', lines: [{ desc: 'Ocean Freight', qty: 1, unit: '10000' }] }],
    costs: [{ id: 'k1', booking_id: 'b1', category: 'Agency', vendor: 'X', description: 'slot', amount: '4000', currency: 'EGP', date: '2026-11-05' }],
    acct: [
      { id: 'bank', code: '1201', name: 'NBE EGP', type: 'bank', currency: 'EGP', opening: '100000', created_at: '' },
      { id: 'usd', code: '1202', name: 'NBE USD', type: 'bank', currency: 'USD', opening: '0', created_at: '' },
    ],
    m: {},
    audit: [],
  } as unknown as ShipERPDatabase);

test('Egyptian national ID gives birth date and gender', () => {
  assert.deepEqual(parseEgyptianNationalId('29001150101233'), { dob: '1990-01-15', gender: 'Male' });
  assert.deepEqual(parseEgyptianNationalId('30205021201242'), { dob: '2002-05-02', gender: 'Female' });
  assert.equal(parseEgyptianNationalId('29013150101233'), null);
  assert.equal(parseEgyptianNationalId('1234'), null);
});

test('periods and KPI scores', () => {
  assert.deepEqual(periodRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodRange('2026-Q4'), { from: '2026-10-01', to: '2026-12-31' });
  assert.equal(periodRange('2026-13'), null);
  assert.equal(kpiScore({ target: '40', actual: '38', direction: 'higher' }), 95);
  assert.equal(kpiScore({ target: '45', actual: '60', direction: 'lower' }), 75);
  assert.equal(kpiScore({ target: '10', actual: '100', direction: 'higher' }), 150);
  assert.equal(kpiScore({ target: '10', actual: '', direction: 'higher' }), null);
  const base = { owner_kind: 'employee', emp_id: 'e1', emp_name: 'Mona', period: '2026-11', period_type: 'month', unit: 'count', created_at: '' } as const;
  const kpis = [
    { ...base, id: 'a', name: 'TEU', direction: 'higher', target: '10', actual: '8', weight: '60' },
    { ...base, id: 'b', name: 'DSO', direction: 'lower', target: '45', actual: '45', weight: '40' },
  ] as KpiRecord[];
  assert.equal(scorecards(kpis)[0].score, 88);
  assert.deepEqual(validateKpi({ ...kpis[0], period: 'Nov' }), ['Period must look like 2026-11, 2026-Q4 or 2026.']);
});

test('KPI actuals are counted through the linked user account', () => {
  const db = mkDb();
  const k = { owner_kind: 'employee' as const, emp_id: 'e1', period: '2026-11' };
  assert.equal(suggestKpiActual(db, { ...k, metric: 'bookings' }), 2);
  assert.equal(suggestKpiActual(db, { ...k, metric: 'teu' }), 7);
  assert.equal(suggestKpiActual(db, { ...k, metric: 'dso' }), null);
  assert.equal(suggestKpiActual(db, { owner_kind: 'department', dept: 'Sales & commercial', period: '2026-12', metric: 'bookings' }), 0);
});

test('commission accrues, mirrors into the reference, is paid and undone', () => {
  let db = mkDb();
  assert.equal(calcCommission(db, { basis: 'pct_profit', value: '10', ref_id: 'r1', currency: 'EGP', date: '2026-11-30' }).amount, '600.00');
  const r = saveCommission(db, { emp_id: 'e1', period: '2026-11', date: '2026-11-30', basis: 'pct_profit', value: '10', ref_id: 'r1', currency: 'EGP' }, 'hr@x');
  db = r.db;
  const pay = sysAccount(db, 'commission_payable')!;
  const exp = sysAccount(db, 'commission_exp')!;
  assert.equal(r.commission.no, 'COM-2026-00001');
  assert.equal(accountBalance(db, exp).closingBase, 60000);
  assert.equal(accountBalance(db, pay).closingBase, 60000);
  // reference profit deducts it once, as the posted amount
  const p = computeRefProfit(db, db.refs![0]);
  assert.equal(p.commission, 60000);
  assert.equal(p.contribution, 600000 - 60000);
  // edit: re-posts and keeps one mirror line
  db = saveCommission(db, { emp_id: 'e1', period: '2026-11', date: '2026-11-30', basis: 'fixed', value: '750', ref_id: 'r1', currency: 'EGP' }, 'hr@x', r.commission.id).db;
  assert.equal(db.refs![0].commissions!.length, 1);
  assert.equal(accountBalance(db, exp).closingBase, 75000);
  assert.throws(() => payCommission(db, r.commission.id, { date: '2026-12-01', acct: 'bank' }, 'fin'), /Approve/);
  db = approveCommission(db, r.commission.id, 'mgr');
  db = payCommission(db, r.commission.id, { date: '2026-12-01', acct: 'bank' }, 'fin');
  assert.equal(db.commissions![0].status, 'paid');
  assert.equal(db.refs![0].commissions![0].status, 'paid');
  assert.equal(accountBalance(db, pay).closingBase, 0);
  assert.throws(() => deleteCommission(db, r.commission.id, 'hr'), /paid/);
  assert.deepEqual(employeeDeleteBlockers(db, 'e1'), ['1 commission(s)']);
  db = unpayCommission(db, r.commission.id, 'wrong bank', 'fin');
  assert.equal(accountBalance(db, pay).closingBase, 75000);
  db = deleteCommission(db, r.commission.id, 'hr');
  assert.equal(db.commissions!.length, 0);
  assert.equal(db.refs![0].commissions!.length, 0);
  assert.equal(accountBalance(db, exp).closingBase, 0);
  const tb = trialBalance(db);
  assert.equal(tb.debit - tb.credit, 10000000); // only the bank opening balance
});

test('USD commission paid from an EGP bank posts the FX difference', () => {
  let db = mkDb();
  const r = saveCommission(db, { emp_id: 'e1', period: '2026-11', date: '2026-11-30', basis: 'pct_revenue', value: '5', base_amount: '2000', currency: 'USD' }, 'hr');
  assert.equal(r.commission.amount, '100.00');
  db = approveCommission(r.db, r.commission.id, 'mgr');
  db = payCommission(db, r.commission.id, { date: '2026-12-01', acct: 'bank' }, 'fin');
  assert.equal(accountBalance(db, sysAccount(db, 'commission_payable')!).closingBase, 0);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'bank')!).closingBase, 10000000 - 500000);
  assert.throws(() => saveCommission(db, { emp_id: 'e1', period: '2026-11', date: '2026-11-30', basis: 'pct_revenue', value: '5', currency: 'USD' }, 'hr'), /base amount/);
});
