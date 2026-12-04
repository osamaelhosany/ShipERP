import test from 'node:test';
import assert from 'node:assert/strict';
import { ShipERPDatabase } from '../types/erp';
import { checkTaxRate, ensureTaxRates, incomeTaxRateOn, vatRateOn } from './taxRates';

test('documents take the tax rate in force on their date', () => {
  const db = ensureTaxRates({ rpt: { tax: 20 } } as unknown as ShipERPDatabase);
  assert.equal(vatRateOn(db, '2026-12-01'), '14');
  assert.equal(incomeTaxRateOn(db, '2026-12-31'), 20);
  const vat = db.taxrates!.find((t) => t.kind === 'vat')!;
  const next = { ...vat, id: 'v15', rate: '15', from: '2027-07-01' };
  assert.match(checkTaxRate(db, next)!, /already the default/);
  vat.to = '2027-06-30';
  assert.equal(checkTaxRate(db, next), null);
  db.taxrates!.push(next);
  assert.equal(vatRateOn(db, '2027-06-30'), '14');
  assert.equal(vatRateOn(db, '2027-07-01'), '15');
});
