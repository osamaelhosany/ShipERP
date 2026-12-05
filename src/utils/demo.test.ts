import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_MODE, tempPassword } from './demo';
import { seedDemoUsers } from '../services/db';
import { ShipERPDatabase } from '../types/erp';

test('demo users are not seeded outside a demo build', async () => {
  assert.equal(DEMO_MODE, false);
  const db = { users: [], branches: [] } as unknown as ShipERPDatabase;
  assert.equal(await seedDemoUsers(db), false);
  assert.equal(db.users.length, 0);
  assert.equal(await seedDemoUsers(db, true), true);
  assert.equal(db.users.length, 3);
});

test('one-time passwords are 12 characters with every character class', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i += 1) {
    const p = tempPassword();
    assert.equal(p.length, 12);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[a-z]/);
    assert.match(p, /[0-9]/);
    assert.match(p, /[@#$%&*!?]/);
    seen.add(p);
  }
  assert.ok(seen.size > 45);
});
