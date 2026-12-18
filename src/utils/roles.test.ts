import test from 'node:test';
import assert from 'node:assert/strict';
import { canSeeView, dashboardsFor, setRoleRegistry } from './roles.ts';

test('admin sees Export, Import, Financial and Admin dashboards as tabs, in that order', () => {
  assert.deepEqual(dashboardsFor('admin'), ['export', 'import', 'finance', 'admin']);
});

test('department users see only their own dashboard', () => {
  assert.deepEqual(dashboardsFor('ops'), ['export', 'import']);
  assert.deepEqual(dashboardsFor('viewer'), ['export', 'import']);
  assert.deepEqual(dashboardsFor('finance'), ['finance']);
  // HR lives in the Admin dashboard (HR & personnel section).
  assert.deepEqual(dashboardsFor('hr'), ['admin']);
});

test('a custom role gets each dashboard it has a screen in', () => {
  setRoleRegistry([
    { id: 'acid_desk', name: 'ACID desk', permissions: ['acid.view'] },
    { id: 'docs', name: 'Documentation', permissions: ['bls.view', 'invoices.view'] },
    { id: 'it', name: 'IT', permissions: ['users.view', 'audit.view'] },
  ]);
  try {
    // NAFEZA ACID is an Egyptian import formality: it belongs to the Import dashboard.
    assert.deepEqual(dashboardsFor('acid_desk'), ['import']);
    assert.deepEqual(dashboardsFor('docs'), ['export', 'finance']);
    assert.deepEqual(dashboardsFor('it'), ['admin']);
  } finally {
    setRoleRegistry([]);
  }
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
