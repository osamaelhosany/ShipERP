import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEgyptUcr,
  validateWcoUcr,
  validateUcr,
  buildWcoUcr,
  validateEgyptTaxId,
  defaultsForBooking,
  ucrLinks,
  derivedStage,
  ucrIssues,
  ucrMatches,
  ucrCsv,
  ucrDisplay,
} from './ucr.ts';

const bk: any = { id: 'K1', no: 'BKG-1', status: 'confirmed', pol: 'EGALY Alexandria', pod: 'ITGOA Genoa', customer: 'Agro', shipper_name: 'Agro SAE', ucr_id: 'U1', vgm: { containers: [{ container_no: 'MSCU1234565', container_type: '40HC', stage: 'gated_in' }] } };
const bl: any = { id: 'B1', no: 'BL-1', booking_id: 'K1', ucr_id: 'U1', status: 'draft', pod: 'ITGOA' };
const ucr: any = { id: 'U1', no: 'UCR-ALX-2026-00001', scheme: 'eg_nafeza', direction: 'export', customs_ucr: '2026100045678912345', exporter_tax: '204518736', shipper: 'Agro SAE', stage: 'registered' };
const db: any = { bookings: [bk], bls: [bl], invoices: [{ id: 'I1', no: 'INV-1', booking_id: 'K1' }], acids: [], shipping_instructions: [], cmoves: [] };

test('UCR format validators', () => {
  assert.equal(validateEgyptUcr('2026100045678912345'), null);
  assert.ok(validateEgyptUcr('20261000456789'));
  assert.ok(validateEgyptUcr(''));
  assert.equal(validateWcoUcr('6GB123456789000-INV7781'), null);
  assert.ok(validateWcoUcr('GB123'));
  assert.ok(validateWcoUcr('6G1234'));
  assert.ok(validateWcoUcr('6GB' + 'X'.repeat(40)));
  assert.equal(validateUcr('internal', ''), null);
  assert.equal(validateEgyptTaxId('EG-204518736'), null);
  assert.ok(validateEgyptTaxId('1234'));
});

test('buildWcoUcr follows year digit + country + trader + ref', () => {
  assert.equal(buildWcoUcr(2026, 'gb', '123456789000', 'inv 7781'), '6GB123456789000-INV7781');
  assert.ok(buildWcoUcr(2026, 'DE', 'X'.repeat(50)).length <= 35);
});

test('defaults follow the Egyptian leg', () => {
  assert.deepEqual(defaultsForBooking({ pol: 'EGALY', pod: 'ITGOA' }), { scheme: 'eg_nafeza', direction: 'export' });
  assert.deepEqual(defaultsForBooking({ pol: 'CNSHA', pod: 'EGSOK' }), { scheme: 'acid', direction: 'import' });
  assert.equal(defaultsForBooking({ pol: 'CNSHA', pod: 'ITGOA' }).direction, 'cross_trade');
});

test('links, stage and checks', () => {
  const l = ucrLinks(db, ucr);
  assert.equal(l.bookings.length, 1);
  assert.equal(l.bls.length, 1);
  assert.equal(l.invoices.length, 1);
  assert.equal(l.containers[0].no, 'MSCU1234565');
  assert.equal(derivedStage(ucr, l), 'gated_in');
  const issues = ucrIssues(ucr, l);
  assert.ok(issues.some((i) => /without an export declaration/.test(i.msg)));
  const ok = ucrIssues({ ...ucr, decl_no: 'EX-1' }, l);
  assert.equal(ok.filter((i) => i.level === 'error').length, 0);
  const bad = ucrIssues({ ...ucr, customs_ucr: '123', exporter_tax: '' }, l);
  assert.ok(bad.some((i) => /19 digits/.test(i.msg)));
  assert.ok(bad.some((i) => /tax ID is missing/.test(i.msg)));
});

test('split booking is flagged for Nafeza exports', () => {
  const db2 = { ...db, bookings: [bk, { ...bk, id: 'K2', no: 'BKG-2' }] };
  assert.ok(ucrIssues(ucr, ucrLinks(db2, ucr)).some((i) => /Split booking/.test(i.msg)));
});

test('search, csv and display', () => {
  const l = ucrLinks(db, ucr);
  assert.ok(ucrMatches(ucr, l, 'msCU1234'));
  assert.ok(ucrMatches(ucr, l, 'BL-1'));
  assert.ok(!ucrMatches(ucr, l, 'nothing-here'));
  const csv = ucrCsv([{ u: ucr, l, stage: 'gated_in', issues: [] }]);
  assert.ok(csv.split('\n')[1].includes('2026100045678912345'));
  assert.equal(ucrDisplay(ucr), '2026100045678912345');
  assert.equal(ucrDisplay({ ...ucr, customs_ucr: '' }), 'UCR-ALX-2026-00001');
});
