import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAcid,
  validateImporterTax,
  validateExporterId,
  exporterNumber,
  acidValidity,
  acidChecks,
  loadingGate,
  manifestDeadline,
  voyageEta,
  egyptVoyages,
  releaseBlockers,
  pendingGateCount,
} from './nafeza.ts';

const bl: any = { id: 'B1', no: 'BL1', pod: 'EGALY', vessel: 'V', voyage_no: '1', status: 'approved', bl_type: null, acid_no: '1234567890123456789', importer_tax: '123456789', booking_id: 'K1' };
const rec: any = { id: 'A1', bl_id: 'B1', acid: '1234567890123456789', importer_tax: '123456789', exporter_cc: 'IT', exporter_id_type: '02', exporter_vat: '0192837481', status: 'issued', issued_on: '2026-11-01' };
const now = new Date('2026-12-01T12:00:00Z').getTime();

test('format validators follow the ECA ACI guide', () => {
  assert.equal(validateAcid('1234567890123456789'), null);
  assert.ok(validateAcid('12345'));
  assert.ok(validateAcid(''));
  assert.equal(validateImporterTax('EG123456789'), null);
  assert.ok(validateImporterTax('12345'));
  assert.equal(validateExporterId('IT', '02', 'X1'), null);
  assert.ok(validateExporterId('ITA', '02', 'X1'));
  assert.ok(validateExporterId('IT', '03', 'X1'));
  assert.equal(exporterNumber('US', '02', '1208614364'), 'US-02-1208614364');
  assert.equal(exporterNumber('IT', '02', 'IT0192'), 'IT-02-0192');
});

test('ACID expires 90 days after issue unless used', () => {
  const v = acidValidity(rec, new Date('2026-02-15T00:00:00Z').getTime() + 400 * 86400000);
  assert.equal(v?.expired, true);
  assert.equal(acidValidity({ ...rec, status: 'accepted' }, now + 400 * 86400000)?.expired, false);
  assert.equal(acidValidity(rec, now)?.expiresOn, '2027-01-30');
});

test('loading gate needs a valid Nafeza check', () => {
  assert.equal(loadingGate(undefined, bl, now).status, 'missing');
  assert.equal(loadingGate(rec, bl, now).status, 'blocked');
  const verified = { ...rec, checks: [{ at: '2026-12-01T10:00:00Z', user: 'u', result: 'valid' }] };
  assert.equal(loadingGate(verified, bl, now).status, 'clear');
  const bad = { ...verified, checks: [...verified.checks, { at: '2026-12-01T11:00:00Z', user: 'u', result: 'mismatch' }] };
  assert.equal(loadingGate(bad, bl, now).status, 'blocked');
  assert.equal(loadingGate({ ...rec, acid: '', exempt: 'diplomatic', exempt_ref: 'MFA-1' }, bl, now).status, 'exempt');
  assert.equal(loadingGate({ ...rec, acid: '', exempt: 'diplomatic' }, bl, now).status, 'blocked');
  // legacy record already past "verified" counts as verified
  assert.equal(acidChecks({ ...rec, status: 'on_bl' }, bl, now).find((c) => c.key === 'verified')?.ok, true);
});

test('e-manifest is due 48h before berthing', () => {
  const eta = voyageEta({ date_arr: '2026-12-04', time_arr: '12:00' });
  assert.equal(eta, '2026-12-04T12:00');
  const d = manifestDeadline('2026-12-04T12:00:00Z', now);
  assert.equal(d?.hoursLeft, 24);
  assert.equal(d?.level, 'soon');
  assert.equal(manifestDeadline('2026-12-02T12:00:00Z', now)?.level, 'overdue');
});

test('egyptVoyages groups EG-bound B/Ls and honours the manifest selection', () => {
  const b2 = { ...bl, id: 'B2' };
  const other = { ...bl, id: 'B3', pod: 'ITGOA' };
  const v = egyptVoyages([bl, b2, other], { 'V / 1': { bl_ids: ['B2'] } });
  assert.equal(v.length, 1);
  assert.deepEqual(v[0].bls.map((b) => b.id), ['B2']);
});

test('release blockers and pending gate count', () => {
  const issued = { ...bl, status: 'issued', bl_type: 'original' };
  const inv: any[] = [{ no: 'INV1', status: 'unpaid', booking_id: 'K1' }];
  const out = releaseBlockers(issued, { ...rec, status: 'accepted' }, inv as any);
  assert.ok(out.some((x) => x.includes('INV1')));
  assert.ok(out.some((x) => x.includes('Original B/L')));
  assert.equal(releaseBlockers(issued, { ...rec, status: 'accepted', release: { obl_on: '2026-12-01' } }, []).length, 0);
  assert.equal(pendingGateCount([bl, issued], [], now), 1);
});
