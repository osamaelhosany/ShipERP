import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_PERMISSION_KEYS, PERMISSION_MODULES, canSeeView, setRoleRegistry, upgradeRetiredPermissions } from './roles.ts';

test('retired statement and cost screens are gone from the permission matrix', () => {
  for (const k of ['stmt', 'agstmt', 'costs']) {
    assert.equal(PERMISSION_MODULES.some((m) => m.key === k), false, k);
    assert.equal(ALL_PERMISSION_KEYS.some((p) => p.startsWith(`${k}.`)), false, k);
  }
});

test('the accounting screens are grouped Accounting / Customers & agents / Vendors', () => {
  const group = (key: string) => PERMISSION_MODULES.find((m) => m.key === key)?.group;
  for (const k of ['accounting', 'treasury', 'banktx', 'bankstmt', 'bankrec']) assert.equal(group(k), 'Accounting', k);
  for (const k of ['clients', 'invoices', 'receipts', 'arreports']) assert.equal(group(k), 'Customers & agents', k);
  for (const k of ['vendors', 'bills', 'apreports']) assert.equal(group(k), 'Vendors', k);
});

test('a saved role keeps access through the replacement screen', () => {
  assert.deepEqual(upgradeRetiredPermissions(['stmt.view', 'agstmt.view', 'invoices.view']).sort(), ['arreports.view', 'invoices.view']);
  // Reports are view-only, so a stray action key on a retired report is dropped rather than invented.
  assert.deepEqual(upgradeRetiredPermissions(['stmt.edit']), []);
  assert.deepEqual(upgradeRetiredPermissions(['costs.view', 'costs.create']).sort(), ['bills.create', 'bills.view']);
  assert.deepEqual(upgradeRetiredPermissions(undefined), []);

  setRoleRegistry([{ id: 'collector', name: 'Collector', permissions: ['stmt.view'] }]);
  assert.equal(canSeeView('collector', 'arreports'), true);
  assert.equal(canSeeView('collector', 'invoices'), false);
  setRoleRegistry([]);
});
