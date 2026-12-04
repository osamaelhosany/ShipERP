import test from 'node:test';
import assert from 'node:assert/strict';
import {
  teuFactor,
  isReeferType,
  containerNumbers,
  manifestBls,
  manifestVoyageKeys,
  summariseManifest,
} from './manifest.ts';

const bl = (o: Record<string, any>) => ({
  id: o.no, no: o.no, status: 'issued', vessel: 'MV Nile Star', voyage_no: '042W', pol: 'EGALY Alexandria', pod: 'ITGOA Genoa',
  shipper: 'Acme', consignee: 'X', cargo: 'Cotton', freight_terms: 'prepaid', booking_id: null, bl_type: 'original', ...o,
}) as any;

test('teuFactor follows ISO 6346 size codes and trade names', () => {
  assert.equal(teuFactor('20GP'), 1);
  assert.equal(teuFactor('22G1'), 1);
  assert.equal(teuFactor('40HC'), 2);
  assert.equal(teuFactor('45G1'), 2.25);
  assert.equal(teuFactor(''), 0);
});

test('isReeferType detects ISO R groups and RF/RH names', () => {
  assert.ok(isReeferType('45R1'));
  assert.ok(isReeferType('40RH'));
  assert.ok(isReeferType('20RF'));
  assert.ok(!isReeferType('40HC'));
  assert.ok(!isReeferType('22G1'));
});

test('containerNumbers splits lists', () => {
  assert.deepEqual(containerNumbers(bl({ no: 'A', container_no: 'MSKU1234565, TGHU7654321\nCAIU1111111' })), ['MSKU1234565', 'TGHU7654321', 'CAIU1111111']);
});

test('manifestBls follows selection, and a final manifest keeps its frozen B/Ls', () => {
  const db: any = { bls: [bl({ no: 'A' }), bl({ no: 'B' }), bl({ no: 'C', status: 'draft' })], voy: {} };
  const k = 'MV Nile Star / 042W';
  assert.deepEqual(manifestBls(db, k).map((b) => b.no), ['A', 'B']);
  db.voy[k] = { bl_ids: ['B'] };
  assert.deepEqual(manifestBls(db, k).map((b) => b.no), ['B']);
  db.voy[k] = { bl_ids: ['A'], status: 'final' };
  db.bls[0].status = 'approved'; // amended after finalising
  assert.deepEqual(manifestBls(db, k).map((b) => b.no), ['A']);
  assert.deepEqual(manifestVoyageKeys(db), [k]);
});

test('summariseManifest totals containers, TEU, weight, terms, DG and reefer', () => {
  const s = summariseManifest([
    bl({ no: 'A', container_no: 'MSKU1234565', container_type: '40HC', gross_weight: '12,500', cbm: 60, dg: 'yes' }),
    bl({ no: 'B', container_no: 'TGHU1, TGHU2', container_type: '20GP', gross_weight: 20000, freight_terms: 'collect', pod: 'DEHAM' }),
    bl({ no: 'C', container_no: 'CAIU3', container_type: '45R1', gross_weight: '8000' }),
  ]);
  assert.equal(s.bls, 3);
  assert.equal(s.containers, 4);
  assert.equal(s.teu, 2 + 2 + 2.25);
  assert.equal(s.gross_kg, 40500);
  assert.equal(s.prepaid, 2);
  assert.equal(s.collect, 1);
  assert.equal(s.dg, 1);
  assert.equal(s.reefer, 1);
  assert.equal(s.byLane[0].key, 'EGALY → ITGOA');
  assert.equal(s.byType.length, 3);
});
