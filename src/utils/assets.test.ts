import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureLedger, sysAccount, accountBalance, trialBalance } from './ledger';
import { registerAsset, runDepreciation, depreciationDue, disposeAsset, schedule, netBookValue } from './assets';
import { ShipERPDatabase } from '../types/erp';

const mkDb = (): ShipERPDatabase =>
  ensureLedger({
    schema_version: 1, seq: {}, branches: [], users: [], bookings: [], bls: [], invoices: [], m: {}, audit: [], rates: [{ code: 'EGP', name: 'EGP', rate: '1' }],
    acct: [
      { id: 'bank', code: '1201', name: 'NBE', type: 'bank', currency: 'EGP', opening: '0', created_at: '' },
      { id: 'veh', code: '1610', name: 'Vehicles', type: 'fixed_assets', currency: 'EGP', opening: '0', created_at: '' },
    ],
  } as unknown as ShipERPDatabase);

test('straight-line: acquisition, monthly runs, no double charge, full schedule', () => {
  let { db, asset } = registerAsset(mkDb(), { name: 'Reach stacker', acquired: '2026-01-15', cost: '1200000', salvage: '0', life_months: 60, method: 'straight_line', asset_acct: 'veh', paid_from: 'bank' }, 'u');
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'veh')!).closingBase, 120000000);
  assert.equal(depreciationDue(db, asset, '2026-03').amount, 3 * 2000000);
  db = runDepreciation(db, '2026-03', 'u').db;
  assert.equal(accountBalance(db, sysAccount(db, 'depreciation')!).closingBase, 6000000);
  assert.equal(accountBalance(db, sysAccount(db, 'accum_dep')!).closingBase, -6000000);
  assert.throws(() => runDepreciation(db, '2026-03', 'u'));
  db = runDepreciation(db, '2026-04', 'u').db;
  assert.equal(db.assets![0].dep_to, '2026-04');
  assert.equal(netBookValue(db, db.assets![0]), 120000000 - 8000000);
  assert.equal(schedule(db, db.assets![0]).length, 60);
  const tb = trialBalance(db);
  assert.equal(tb.debit, tb.credit);
});

test('declining balance never goes below salvage', () => {
  const { db, asset } = registerAsset(mkDb(), { name: 'PC', acquired: '2026-01-01', cost: '30000', salvage: '3000', life_months: 36, method: 'declining', asset_acct: 'veh' }, 'u');
  const s = schedule(db, asset);
  assert.equal(s[0].charge, Math.round((3000000 * 2) / 36));
  assert.ok(s[s.length - 1].nbv >= 300000);
});

test('disposal books the gain or loss and needs depreciation first', () => {
  let { db, asset } = registerAsset(mkDb(), { name: 'Truck', acquired: '2026-01-01', cost: '120000', life_months: 12, method: 'straight_line', asset_acct: 'veh', paid_from: 'bank' }, 'u');
  assert.throws(() => disposeAsset(db, asset.id, '2026-06-30', '80000', 'bank', 'u'));
  db = runDepreciation(db, '2026-06', 'u').db;
  db = disposeAsset(db, asset.id, '2026-06-30', '70000', 'bank', 'u');
  // NBV 60,000, proceeds 70,000: gain 10,000.
  assert.equal(accountBalance(db, sysAccount(db, 'asset_disposal')!).closingBase, 1000000);
  assert.equal(accountBalance(db, db.acct!.find((a) => a.id === 'veh')!).closingBase, 0);
  assert.equal(accountBalance(db, sysAccount(db, 'accum_dep')!).closingBase, 0);
  assert.equal(db.assets![0].status, 'disposed');
});
