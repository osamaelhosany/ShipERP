import test from 'node:test';
import assert from 'node:assert/strict';
import { tierSplit, dndFor, demoImportFiles, stageBlockers, doChecks, importChargeLines, isoCno, lastFreeDay } from './imports';
import { checkContainerNo } from './iso6346';

const today = '2026-12-11';
const open = (inv: any) => (inv.status === 'paid' ? 0 : 100);

test('tier split after free time', () => {
  assert.deepEqual(tierSplit(5, 7), [0, 0, 0]);
  assert.deepEqual(tierSplit(10, 7), [3, 0, 0]);
  assert.deepEqual(tierSplit(25, 7), [7, 7, 4]);
});

test('demurrage counts discharge to gate-out inclusive', () => {
  const f = demoImportFiles(today)[0];
  f.containers = [{ cno: 'X', type: '20GP', discharge_on: '2026-12-01', gate_out_on: '2026-12-10' }];
  f.dem_free = 7;
  const [l] = dndFor(f, today);
  assert.equal(l.days, 10);
  assert.equal(l.chargeable, 3);
  assert.equal(l.amount, 3 * 20 * 100);
  assert.equal(lastFreeDay('2026-12-01', 7), '2026-12-07');
});

test('demo containers pass ISO 6346', () => {
  for (const f of demoImportFiles(today)) for (const c of f.containers) assert.equal(checkContainerNo(c.cno), 'ok', c.cno);
  assert.equal(checkContainerNo(isoCno('MSKU', '771540')), 'ok');
});

test('D/O blocked until paid and B/L surrendered', () => {
  const f = demoImportFiles(today).find((x) => x.stage === 'invoiced')!;
  f.invoice_id = 'i1';
  const db: any = { invoices: [{ id: 'i1', status: 'unpaid', amount: '1' }] };
  const fails = doChecks(f, db, open).filter((c) => !c.ok).map((c) => c.label);
  assert.ok(fails.some((x) => x.includes('paid')));
  assert.ok(fails.some((x) => x.includes('1/3')));
  assert.ok(stageBlockers(f, db, open, today).length > 0);
});

test('collect freight is billed with local charges', () => {
  const f = demoImportFiles(today).find((x) => x.freight_term === 'collect')!;
  assert.equal(importChargeLines(f)[0].item, 'OFC');
});
