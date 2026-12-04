import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtDateOr, isDayPast, parseDmy, toIsoDate } from './dates.ts';

test('fmtDate shows dd/mm/yyyy and never a time', () => {
  assert.equal(fmtDate('2026-12-13'), '13/12/2026');
  assert.equal(fmtDate('2026-12-13T18:00'), '13/12/2026');
  assert.equal(fmtDate('2026-01-05T09:30:00'), '05/01/2026');
  assert.match(fmtDate('2026-06-15T10:00:00.000Z'), /^1[45]\/06\/2026$/);
  assert.equal(fmtDate(''), '');
  assert.equal(fmtDate(undefined), '');
  assert.equal(fmtDate('TBA'), 'TBA');
  assert.equal(fmtDateOr('', '-'), '-');
});

test('parseDmy reads typed dd/mm/yyyy into ISO and rejects impossible dates', () => {
  assert.equal(parseDmy('13/12/2026'), '2026-12-13');
  assert.equal(parseDmy('5/1/2026'), '2026-01-05');
  assert.equal(parseDmy('05-01-26'), '2026-01-05');
  assert.equal(parseDmy('05012026'), '2026-01-05');
  assert.equal(parseDmy('29/02/2028'), '2028-02-29');
  assert.equal(parseDmy('29/02/2027'), '');
  assert.equal(parseDmy('13/13/2026'), '');
  assert.equal(parseDmy('2026-12-13'), '');
});

test('toIsoDate and isDayPast work on the calendar day', () => {
  assert.equal(toIsoDate('2026-12-13T18:00'), '2026-12-13');
  assert.equal(isDayPast('2026-12-13T18:00', '2026-12-13'), false);
  assert.equal(isDayPast('2026-12-13', '2026-12-14'), true);
  assert.equal(isDayPast('', '2026-12-14'), false);
});
