import test from 'node:test';
import assert from 'node:assert/strict';
import { exportDashboard, nafezaAlerts, financeDashboard, hrDashboard, adminDashboard, openMonthsSince, dueLevel, lastMonths } from './dashboard.ts';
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

test('export dashboard: bookings, TEU, sailings, SI/VGM vs cut-off, branch scope', () => {
  const d = exportDashboard(db(), scope);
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
  // Employee custodies are cash advances on the ledger: they sit on the Financial tab.
  assert.equal(d.custodies.count, 1);
  assert.equal(d.custodies.overdue, 1);
  assert.deepEqual(d.period, { through: null, openMonths: 0 });
  const locked = financeDashboard({ ...db(), period_lock: { through: '2026-10-31', by: 'a@x', at: '2026-11-03T10:00:00Z' } } as ShipERPDatabase, scope);
  assert.deepEqual(locked.period, { through: '2026-10-31', openMonths: 1 });
});

test('Nafeza alerts only look at Egypt-bound B/Ls', () => {
  // Test B/Ls discharge at ITGOA: nothing for the ACID gate or the Egyptian e-manifest.
  assert.deepEqual(nafezaAlerts(db(), scope), { missingAcid: 0, acidExpiring: 0, acidExpired: 0, manifestDue: [] });
});

test('openMonthsSince counts full months left open after the period lock', () => {
  assert.equal(openMonthsSince('2026-11-30', TODAY), 0);
  assert.equal(openMonthsSince('2026-10-31', TODAY), 1);
  assert.equal(openMonthsSince('2026-11-15', TODAY), 1);
  assert.equal(openMonthsSince('2025-12-31', TODAY), 11);
  assert.equal(openMonthsSince(null, TODAY), 0);
});

test('admin dashboard: users, roles, branches, open problems by severity, audit', () => {
  const base = db();
  const d = adminDashboard(
    {
      ...base,
      users: [
        { id: 'u1', name: 'Admin', email: 'a@x', pass: '', role: 'admin', branches: [], active: true, created_at: '' },
        { id: 'u2', name: 'Ops', email: 'o@x', pass: '', role: 'ops', branches: ['b1'], active: true, must_change: true, created_at: '' },
        { id: 'u3', name: 'Ops 2', email: 'o2@x', pass: '', role: 'ops', branches: ['b1'], active: true, created_at: '' },
        { id: 'u4', name: 'Old', email: 'x@x', pass: '', role: 'finance', branches: [], active: false, must_change: true, created_at: '' },
      ],
      roles: [{ id: 'ops', name: 'Operations', builtin: true, permissions: [] }, { id: 'acid_desk', name: 'ACID desk', permissions: ['acid.view'] }],
      problems: [
        { id: 'p1', no: 'PR-1', screen: 'Bookings', action: 'Save', type: 'business_logic', severity: 'medium', description: '', files: [], status: 'new', reported_by: 'o@x', created_at: '2026-12-01T09:00:00Z' },
        { id: 'p2', no: 'PR-2', screen: 'Invoices', action: 'Print', type: 'ui_ux', severity: 'critical', description: '', files: [], status: 'in_progress', reported_by: 'f@x', created_at: '2026-11-20T09:00:00Z' },
        { id: 'p3', no: 'PR-3', screen: 'B/L', action: 'Issue', type: 'other', severity: 'high', description: '', files: [], status: 'fixed', reported_by: 'o@x', created_at: '2026-12-02T09:00:00Z' },
      ],
      audit: [
        { at: '2026-12-03T10:00:00Z', user: 'o@x', action: 'booking.created', detail: 'BK1' },
        { at: '2026-12-01T10:00:00Z', user: 'o@x', action: 'booking.edited', detail: 'BK1' },
        { at: '2026-11-10T10:00:00Z', user: 'a@x', action: 'user.created', detail: 'o@x' },
      ],
    } as unknown as ShipERPDatabase,
    scope,
  );
  assert.deepEqual(d.users, { total: 4, active: 3, inactive: 1, mustChange: 1, byRole: [{ role: 'ops', count: 2 }, { role: 'admin', count: 1 }] });
  assert.deepEqual(d.roles, { builtin: 5, custom: 1 });
  assert.deepEqual(d.branches, { active: 1, total: 1 });
  assert.equal(d.problems.open, 2);
  assert.deepEqual(d.problems.items.map((p) => p.no), ['PR-2', 'PR-1']);
  assert.equal(d.problems.bySeverity.critical, 1);
  assert.equal(d.audit.last7, 2);
  assert.equal(d.audit.recent[0].action, 'booking.created');
  assert.deepEqual(d.audit.byUser, [{ user: 'o@x', count: 2 }, { user: 'a@x', count: 1 }]);
});

test('HR section of the Admin dashboard: headcount, expiring documents, KPI, commissions', () => {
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
});
