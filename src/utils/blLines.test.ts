import test from 'node:test';
import assert from 'node:assert/strict';
import { blLinesOf, blTotals, legacyFromLines, linesFromBooking, migrateBlLines, originalsText, partyBlock, validateBlLines, emptyBlLine } from './blLines.ts';
import { resolveContainers } from './printData.ts';
import { renderBlHtml } from '../components/documents/printLayouts.ts';
import type { BillOfLading, Booking } from '../types/erp';

const legacy = {
  id: 'l1', no: 'BL-1', status: 'draft', freight_terms: 'prepaid', shipper: 'A', consignee: 'B', pol: 'EGALY Alexandria', pod: 'ITGOA Genoa',
  vessel: 'V', voyage_no: '1', cargo: 'ORANGES', container_no: 'MEDU7829104', container_type: '40HC', seal_no: 'EG-99201',
  tare_weight: '3820', packages: '2400 CARTONS', gross_weight: '48500', net_weight: '44600', cbm: '136',
} as unknown as BillOfLading;

test('legacy single-container B/L becomes one line with its weights', () => {
  const l = blLinesOf(legacy);
  assert.equal(l.length, 1);
  assert.equal(l[0].container_no, 'MEDU7829104');
  assert.equal(l[0].seal_no, 'EG-99201');
  assert.equal(l[0].packages, '2400');
  assert.equal(l[0].package_kind, 'CARTONS');
  assert.equal(l[0].gross_kg, '48500');
  const bls = [{ ...legacy }];
  assert.equal(migrateBlLines(bls), 1);
  assert.equal(migrateBlLines(bls), 0, 'idempotent');
});

test('comma-separated legacy containers split into lines without weights', () => {
  const l = blLinesOf({ ...legacy, container_no: 'MSCU1234566, MEDU7829104', seal_no: 'S1, S2' });
  assert.deepEqual(l.map((x) => [x.container_no, x.seal_no, x.gross_kg]), [['MSCU1234566', 'S1', ''], ['MEDU7829104', 'S2', '']]);
});

test('totals and legacy sync', () => {
  const a = { ...emptyBlLine('40HC'), container_no: 'MSCU1234566', seal_no: 'S1', packages: '100', package_kind: 'CARTONS', gross_kg: '20000', net_kg: '19000', cbm: '60.5' };
  const b = { ...emptyBlLine('20GP'), container_no: 'MEDU7829104', seal_no: 'S2', packages: '50', package_kind: 'CARTONS', gross_kg: '10000.5', net_kg: '9000', cbm: '30' };
  const t = blTotals([a, b, emptyBlLine()]);
  assert.equal(t.count, 2);
  assert.equal(t.teu, 3);
  assert.equal(t.packages, 150);
  assert.equal(t.gross, 30000.5);
  assert.equal(t.cbm, 90.5);
  const lg = legacyFromLines([a, b, emptyBlLine()]);
  assert.equal(lg.container_no, 'MSCU1234566, MEDU7829104');
  assert.equal(lg.seal_no, 'S1, S2');
  assert.equal(lg.packages, '150 CARTONS');
  assert.equal(lg.gross_weight, '30000.5');
  assert.equal(lg.containers?.length, 2, 'empty lines dropped');
});

test('ISO 6346, duplicates and net > gross are flagged', () => {
  const e = validateBlLines([
    { ...emptyBlLine(), container_no: 'MSCU1234560', gross_kg: '1' },
    { ...emptyBlLine(), container_no: 'MEDU7829104', gross_kg: '100', net_kg: '200' },
    { ...emptyBlLine(), container_no: 'MEDU7829104' },
    { ...emptyBlLine(), container_no: 'BAD1' },
  ]);
  assert.match(e['0.container_no'], /check digit/);
  assert.match(e['1.net_kg'], /Net exceeds/);
  assert.match(e['2.container_no'], /Duplicate/);
  assert.match(e['3.container_no'], /Format/);
});

const booking = {
  id: 'bk1', no: 'BKG-1', container_type: '40HC',
  vgm: { containers: [
    { id: 'a', container_no: 'MSCU1234566', container_type: '40HC', seal_no: 'S1', cargo_weight_kg: '20000', tare_weight_kg: '3800', vgm_weight_kg: '23800' },
    { id: 'b', container_no: 'MEDU7829104', container_type: '40HC', seal_no: 'S2', cargo_weight_kg: '21000', tare_weight_kg: '3900', vgm_weight_kg: '24900' },
  ] },
} as unknown as Booking;

test('lines from booking merge SI particulars with VGM', () => {
  const fromVgm = linesFromBooking(booking);
  assert.equal(fromVgm.length, 2);
  assert.equal(fromVgm[1].vgm_kg, '24900');
  const si: any = { containers: [{ container_no: 'MEDU7829104', container_type: '40HC', seal_no: '', packages: '80', package_kind: 'pallets', cargo_weight_kg: '21000', tare_weight_kg: '', cbm: '55' }] };
  const merged = linesFromBooking(booking, si);
  assert.equal(merged.length, 2, 'SI line + remaining VGM box');
  assert.equal(merged[0].packages, '80');
  assert.equal(merged[0].package_kind, 'PALLETS');
  assert.equal(merged[0].seal_no, 'S2');
  assert.equal(merged[0].vgm_kg, '24900');
});

test('print reads the B/L lines first and fills VGM from the booking', () => {
  const bl = { ...legacy, booking_id: 'bk1', containers: [{ ...emptyBlLine('40HC'), container_no: 'MEDU7829104', seal_no: 'X9', packages: '80', package_kind: 'PALLETS', gross_kg: '21000' }] } as BillOfLading;
  const cts = resolveContainers(bl, booking);
  assert.equal(cts.length, 1, 'only this B/L’s box, not the whole booking');
  assert.equal(cts[0].seal, 'X9');
  assert.equal(cts[0].vgmKg, '24900');
  assert.equal(cts[0].pkgs, '80 PALLETS');
  const multi = { ...bl, cargo: 'LINE ONE\nLINE TWO', clauses: 'CLEAN ON BOARD', originals: '3', containers: [...bl.containers!, { ...emptyBlLine(), container_no: 'MSCU1234566', gross_kg: '20000' }] } as BillOfLading;
  for (const layout of ['A', 'B', 'C'] as const) {
    const { html } = renderBlHtml(layout, { bl: multi, booking });
    assert.match(html, /MEDU 782910 4/);
    assert.match(html, /MSCU 123456 6/);
    assert.match(html, /LINE ONE<br>LINE TWO/);
    assert.match(html, /CLEAN ON BOARD/);
  }
});

test('party block and originals text', () => {
  assert.equal(partyBlock({ name: 'Agro', legal: 'Agro Export SAE', address: '12 Port St.', city: 'Alexandria', country: 'Egypt', tax_no: '123', phone: '+20 3' }),
    'AGRO EXPORT SAE\n12 Port St.\nAlexandria, Egypt\nTAX ID: 123\nTEL: +20 3');
  assert.equal(originalsText('3'), 'THREE (3)');
  assert.equal(originalsText('THREE (3)'), 'THREE (3)');
});
