import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMove, moveBillingLinks, moveSoftLinks, moveFromDraft, diffMove, locationName, normCond, MoveDraft } from './containerMoves';
import type { ContainerMove, ShipERPDatabase } from '../types/erp';

const db = (extra: Partial<ShipERPDatabase> = {}): ShipERPDatabase =>
  ({
    bookings: [{ id: 'b1', no: 'BKG-1' }],
    refs: [],
    invoices: [],
    bills: [],
    m: { storage_locations: [{ id: 'L1', name: 'Alexandria Old Yard' }, { id: 'L2', name: 'Damietta Quay Depot' }] },
    cmoves: [],
    ...extra,
  }) as unknown as ShipERPDatabase;

const draft = (o: Partial<MoveDraft> = {}): MoveDraft => ({
  cno: 'MSKU9281727', ctype: '40HC', event: 'gate_in', date: '2026-12-01', loc: 'Alexandria Old Yard',
  seal: '', cond: 'normal', note: '', ...o,
});
const move = (o: Partial<ContainerMove>): ContainerMove =>
  ({ id: 'x', cno: 'MSKU9281727', event: 'gate_in', date: '2026-12-01', loc: 'Alexandria Old Yard', created_at: '', ...o }) as ContainerMove;

test('validates ISO 6346, date and location', () => {
  assert.deepEqual(validateMove(db(), draft(), null, '2026-12-04').errors, {});
  assert.match(String(validateMove(db(), draft({ cno: 'MSKU9281720' }), null, '2026-12-04').errors.cno), /check digit/);
  assert.match(String(validateMove(db(), draft({ cno: 'ABC123' }), null, '2026-12-04').errors.cno), /format/);
  assert.match(String(validateMove(db(), draft({ date: '2026-12-09' }), null, '2026-12-04').errors.date), /future/);
  assert.match(String(validateMove(db(), draft({ loc: 'Nowhere' }), null, '2026-12-04').errors.loc), /Storage locations/);
});

test('gate-out cannot precede gate-in; editing ignores its own record', () => {
  const d = db({ cmoves: [move({ id: 'in1', date: '2026-12-02' })] });
  assert.match(String(validateMove(d, draft({ event: 'gate_out', date: '2026-12-01' }), null, '2026-12-04').errors.date), /before/);
  assert.equal(validateMove(d, draft({ event: 'gate_out', date: '2026-12-03' }), null, '2026-12-04').errors.date, undefined);
  assert.equal(validateMove(d, draft({ date: '2026-12-03' }), 'in1', '2026-12-04').warnings.length, 0);
  assert.equal(validateMove(d, draft({ date: '2026-12-03' }), null, '2026-12-04').warnings.length, 1);
});

test('billing links block; booking links are soft', () => {
  const d = db({
    invoices: [{ no: 'INV-9', lines: [{ desc: 'Storage MSKU 928172 7, 5 days', qty: 5, unit: '10' }] }] as any,
  });
  assert.deepEqual(moveBillingLinks(d, { cno: 'MSKU9281727' }), ['invoice INV-9']);
  assert.deepEqual(moveBillingLinks(d, { cno: 'TGHU1234567' }), []);
  assert.deepEqual(moveSoftLinks(d, move({ booking_id: 'b1' })), ['booking BKG-1']);
});

test('edit keeps identity and stamps; diff and legacy location ids', () => {
  const before = move({ id: 'm1', created_by: 'a@x', booking_id: 'b1', loc: 'L1' });
  const after = moveFromDraft(draft({ loc: 'Damietta Quay Depot', seal: 'eg-1' }), 'b@x', before, undefined, 'T');
  assert.equal(after.id, 'm1');
  assert.equal(after.booking_id, 'b1');
  assert.equal(after.seal, 'EG-1');
  assert.equal((after as any).updated_by, 'b@x');
  assert.equal(locationName(db(), 'L1'), 'Alexandria Old Yard');
  assert.match(diffMove(db(), before, after), /location: Alexandria Old Yard → Damietta Quay Depot/);
});

test('normCond maps the old "sound" condition and blanks to "normal"', () => {
  assert.equal(normCond('sound'), 'normal');
  assert.equal(normCond(undefined), 'normal');
  assert.equal(normCond('damaged'), 'damaged');
  assert.equal(normCond('needs repair'), 'needs repair');
});
