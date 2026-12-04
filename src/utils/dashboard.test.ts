import test from 'node:test';
import assert from 'node:assert/strict';
import { opsDashboard, financeDashboard, hrDashboard, dueLevel, lastMonths } from './dashboard.ts';
import type { ShipERPDatabase } from '../types/erp';

const TODAY = '2026-12-04';
const NOW = Date.parse('2026-12-04T10:00:00');
const scope = { branchIds: ['b1'], today: TODAY, nowMs: NOW };

const db = (): ShipERPDatabase =>
  ({
    schema_version: 1,
    seq: {},
    branches: [{ id: 'b1', code: 'ALY', name: 'HQ', city: 'Alexandria', currency: 'EGP', active: true, created_at: '' }],
    users: [],
    rates: [{ code: 'EGP', rate: '1' }, { code: 'USD', rate: '50' }],
    rate_history: [],
    bookings: [
      // SI and VGM missing, SI cut-off already passed
      { id: 'k1', no: 'BK1', branch_id: 'b1', status: 'confirmed', service: 'liner', customer: 'Acme', vessel: 'MV Nile', voyage_no: '01E', pol: 'EGALY', pod: 'ITGOA',
        etd_pol: '2026-12-10', si_cutoff: '2026-12-03', vgm_cutoff: '2026-12-05T12:00', cargo_mode: 'fcl', container_type: '40HC', qty: 2, created_at: '2026-12-01T09:00:00Z' },
      // complete
      { id: 'k2', no: 'BK2', branch_id: 'b1', status: 'confirmed', service: 'liner', customer: 'Beta', vessel: 'MV Nile', voyage_no: '01E', pol: 'EGALY', pod: 'ITGOA',
        etd_pol: '2026-12-10', cargo_mode: 'fcl', container_type: '20GP', qty: 1, created_at: '2026-11-20T09:00:00Z',
        si_doc: { name: 'si.pdf', doc_type: 'shipping_instruction', uploaded_at: '' },
        vgm: { containers: [{ id: 'c1', container_no: 'MSCU1234565', stage: 'gated_in' }] } },
      { id: 'k3', no: 'BK3', branch_id: 'b1', status: 'requested', service: 'liner', customer: 'Acme', vessel: 'MV Sea', voyage_no: '02', pol: 'EGALY', pod: 'ITGOA', cargo_mode: 'fcl', qty: 1, created_at: '2026-12-02T09:00:00Z' },
      // other branch: ignored
      { id: 'k4', no: 'BK4', branch_id: 'b2', status: 'requested', service: 'liner', customer: 'X', vessel: 'V', voyage_no: '1', pol: 'EGALY', pod: 'ITGOA', cargo_mode: 'fcl', qty: 1, created_at: '' },
    ],
    bls: [
      { id: 'l1', no: 'BL1', branch_id: 'b1', status: 'draft', vessel: 'MV Nile', voyage_no: '01E', pol: 'EGALY', pod: 'ITGOA' },
      { id: 'l2', no: 'BL2', branch_id: 'b1', status: 'issued', vessel: 'MV Nile', voyage_no: '01E', pol: 'EGALY', pod: 'ITGOA' },
    ],
    invoices: [
      // 1000 USD net, half paid status unpaid; 61 days old with 30 credit days -> "1-30" past due bucket... created 2026-10-05
      { id: 'i1', no: 'INV1', branch_id: 'b1', booking_id: null, customer: 'Acme', currency: 'USD', rate: '50', amount: '1140', subtotal: '1000', status: 'unpaid', created_at: '2026-12-01T00:00:00Z' },
      { id: 'i2', no: 'INV2', branch_id: 'b1', booking_id: null, customer: 'Acme', currency: 'EGP', amount: '500', status: 'unpaid', created_at: '2026-08-01T00:00:00Z' },
    ],
    receipts: [],
    arnotes: [],
    bills: [{ id: 'v1', no: 'BILL1', branch_id: 'b1', vendor: 'Port', bill_date: '2026-11-01', due_date: '2026-12-01', currency: 'EGP', amount: '300', status: 'unpaid', created_at: '' }],
    billpays: [],
    acct: [],
    journals: [],
    cheques: [{ id: 'q1', no: 'CHQ1', kind: 'received', cheque_no: '1001', bank_name: 'NBE', party_kind: 'client', party_id: 'Acme', party_name: 'Acme', currency: 'EGP', amount: '200', issue_date: '2026-11-01', due_date: '2026-12-06', status: 'in_hand', created_at: '' }],
    feelog: [{ id: 'f1', type: 'bl_amendment', target: 'BL1', fee: '50', currency: 'USD', waived: false, by: 'x', created_at: '', approval: 'approved' }],
    emps: [
      { id: 'e1', no: 'E1', name: 'Ali', dept: 'Operations', status: 'active', salary: '10000', currency: 'EGP', hire_date: '2026-12-01', created_at: '' },
      { id: 'e2', no: 'E2', name: 'Mona', dept: 'Operations', status: 'on_leave', salary: '12000', currency: 'EGP', contract_end: '2026-12-20', created_at: '' },
      { id: 'e3', no: 'E3', name: 'Sami', dept: 'Accounts & finance', status: 'terminated', end_date: '2026-12-02', created_at: '' },
    ],
    empdocs: [{ id: 'd1', emp_id: 'e1', type: 'Work permit', title: 'Passport', expiry: '2026-11-30', created_at: '' }],
    kpis: [{ id: 'p1', name: 'Bookings', owner_kind: 'employee', emp_id: 'e1', emp_name: 'Ali', period_type: 'month', period: '2026-12', direction: 'higher', target: '10', actual: '8', unit: 'count', weight: '100', created_at: '' }],
    commissions: [{ id: 'c1', no: 'COM1', emp_id: 'e1', emp_name: 'Ali', period: '2026-12', date: '2026-12-01', basis: 'fixed', value: '100', amount: '100', currency: 'USD', status: 'accrued', created_at: '' }],
    custodies: [{ id: 'u1', no: 'CUS1', date: '2026-11-01', emp_id: 'e1', emp_name: 'Ali', purpose: 'Port fees', acct: 'x', currency: 'EGP', amount: '1000', rate: '1', due_date: '2026-11-15', settlements: [], status: 'open', created_at: '' }],
    m: { customers: [{ id: 'cu1', name: 'Acme', credit_type: 'credit', credit_days: 30, created_at: '' }] },
    audit: [],
  }) as unknown as ShipERPDatabase;

test('dueLevel and lastMonths', () => {
  assert.equal(dueLevel('2026-12-03', NOW), 'overdue');
  assert.equal(dueLevel('2026-12-05T12:00', NOW), 'due48');
  assert.equal(dueLevel('2026-12-20', NOW), 'later');
  assert.equal(dueLevel(undefined, NOW), 'none');
  assert.deepEqual(lastMonths('2026-02-15', 3), ['2025-12', '2026-01', '2026-02']);
});

test('operations dashboard: bookings, TEU, sailings, SI/VGM vs cut-off, branch scope', () => {
  const d = opsDashboard(db(), scope);
  assert.deepEqual(d.bookings, { requested: 1, confirmed: 2, cancelled: 0, thisMonth: 2 });
  assert.equal(d.teu.confirmed, 5);
  assert.equal(d.sailings.length, 1);
  assert.equal(d.sailings[0].bookings, 2);
  assert.equal(d.sailings[0].teu, 5);
  assert.equal(d.sailings[0].siPending, 1);
  assert.equal(d.cutoffs.siPending, 1);
  assert.equal(d.cutoffs.vgmPending, 1);
  assert.equal(d.cutoffs.items[0].kind, 'SI');
  assert.equal(d.cutoffs.items[0].level, 'overdue');
  assert.equal(d.cutoffs.items[1].level, 'due48');
  assert.deepEqual(d.bls, { draft: 1, approved: 0, issued: 1, released: 0 });
  assert.equal(d.containers.find((c) => c.stage === 'Gated in')?.count, 1);
  assert.equal(d.manifests.pending, 1);
});

test('finance dashboard: revenue in EGP, aging on open balance, payables, cheques, unbilled fees', () => {
  const d = financeDashboard(db(), scope);
  // MTD: INV1 net 1000 USD x 50
  assert.equal(d.revenue.mtd, 50000 * 100);
  assert.equal(d.revenue.ytd, (50000 + 500) * 100);
  // Open: INV1 1140 USD x 50 = 57,000 (not due), INV2 500 EGP (due 31/08, 90+ days)
  assert.equal(d.aging.total, (57000 + 500) * 100);
  assert.equal(d.aging.buckets[0].egp, 57000 * 100);
  assert.equal(d.aging.buckets[4].egp, 500 * 100);
  assert.equal(d.aging.overdue, 500 * 100);
  assert.equal(d.payables.overdue, 300 * 100);
  assert.equal(d.cheques.items.length, 1);
  assert.equal(d.cheques.receivable, 200 * 100);
  assert.equal(d.unbilledFees.count, 1);
  assert.deepEqual(d.unbilledFees.byCcy, [{ currency: 'USD', amount: 5000 }]);
});

test('HR dashboard: headcount, expiring documents, KPI, commissions, custodies', () => {
  const d = hrDashboard(db(), scope);
  assert.equal(d.headcount.total, 2);
  assert.equal(d.headcount.onLeave, 1);
  assert.equal(d.headcount.newThisMonth, 1);
  assert.equal(d.headcount.leavers, 1);
  assert.deepEqual(d.byDept, [{ dept: 'Operations', count: 2 }]);
  assert.deepEqual(d.payroll, [{ currency: 'EGP', amount: 2200000 }]);
  assert.equal(d.expiring[0].what, 'Passport');
  assert.equal(d.expiring[0].daysLeft < 0, true);
  assert.equal(d.expiring[1].what, 'Employment contract');
  assert.equal(d.kpi.period, '2026-12');
  assert.equal(d.kpi.avg, 80);
  assert.deepEqual(d.commissions, [{ currency: 'USD', accrued: 10000, approved: 0, paid: 0 }]);
  assert.equal(d.custodies.count, 1);
  assert.equal(d.custodies.overdue, 1);
});
