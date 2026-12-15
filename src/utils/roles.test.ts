import test from 'node:test';
import assert from 'node:assert/strict';
import { canSeeView, dashboardsFor } from './roles.ts';

test('admin sees every department dashboard as tabs', () => {
  assert.deepEqual(dashboardsFor('admin'), ['ops', 'import', 'finance', 'hr']);
});

test('department users see only their own dashboard', () => {
  assert.deepEqual(dashboardsFor('ops'), ['ops', 'import']);
  assert.deepEqual(dashboardsFor('finance'), ['finance']);
  assert.deepEqual(dashboardsFor('hr'), ['hr']);
});

test('menus follow the department', () => {
  assert.equal(canSeeView('ops', 'bookings'), true);
  assert.equal(canSeeView('ops', 'invoices'), false);
  assert.equal(canSeeView('ops', 'hr'), false);
  assert.equal(canSeeView('finance', 'treasury'), true);
  assert.equal(canSeeView('finance', 'bls'), false);
  // Finance approves and invoices fees, and pays employee commissions.
  assert.equal(canSeeView('finance', 'fees'), true);
  assert.equal(canSeeView('finance', 'commissions'), true);
  assert.equal(canSeeView('ops', 'commissions'), false);
  assert.equal(canSeeView('hr', 'commissions'), false);
  assert.equal(canSeeView('viewer', 'commissions'), false);
  assert.equal(canSeeView('hr', 'hr'), true);
  assert.equal(canSeeView('hr', 'invoices'), false);
  assert.equal(canSeeView('hr', 'users'), false);
  for (const r of ['ops', 'finance', 'hr', 'viewer']) {
    assert.equal(canSeeView(r, 'dashboard'), true);
    assert.equal(canSeeView(r, 'users'), false);
  }
  assert.equal(canSeeView('admin', 'users'), true);
  assert.equal(canSeeView('viewer', 'hr'), false);
});
