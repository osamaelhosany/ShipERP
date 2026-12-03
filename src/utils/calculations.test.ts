import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toMinor,
  fromMinor,
  calculateLinerFreight,
  calculateCharterFreight,
  calculateTeu,
  calculateInvoiceTotals,
  calculateNetProfit,
  calculateAcidDeadline,
  calculateKpiBonus,
} from './calculations.ts';

test('toMinor and fromMinor conversions handle currency precision', () => {
  assert.equal(toMinor('1950.50'), 195050);
  assert.equal(toMinor('0.05'), 5);
  assert.equal(toMinor(''), 0);
  assert.equal(fromMinor(195050), '1950.50');
  assert.equal(fromMinor(5), '0.05');
});

test('calculateLinerFreight computes FCL container tariff and LCL CBM correctly', () => {
  // 1 x 20GP = 950.00
  assert.equal(calculateLinerFreight('fcl', '20GP', 1), '950.00');
  // 2 x 40HC = 2 * 1750.00 = 3500.00
  assert.equal(calculateLinerFreight('fcl', '40HC', 2), '3500.00');
  // LCL 5 CBM = 5 * 85.00 = 425.00
  assert.equal(calculateLinerFreight('lcl', '', 1, 5), '425.00');
  // LCL minimum 1 CBM
  assert.equal(calculateLinerFreight('lcl', '', 1, 0.5), '85.00');
});

test('calculateCharterFreight computes daily rate * days', () => {
  assert.equal(calculateCharterFreight('12000.00', 10), '120000.00');
});

test('calculateTeu computes TEU capacity for 20ft and 40ft units', () => {
  assert.equal(calculateTeu('fcl', '20GP', 3), 3);
  assert.equal(calculateTeu('fcl', '40HC', 4), 8);
  assert.equal(calculateTeu('lcl', '20GP', 2), 0);
});

test('calculateInvoiceTotals calculates subtotal, tax on marked lines, and grand total', () => {
  const lines = [
    { qty: '2', unit: '100.00', tx: true },
    { qty: '1', unit: '50.00', tx: false },
  ];
  // Subtotal = 250.00 (25000 minor)
  // Taxable base = 200.00, 14% tax = 28.00 (2800 minor)
  // Total = 278.00 (27800 minor)
  const result = calculateInvoiceTotals(lines, true, 14);
  assert.equal(result.sub, 25000);
  assert.equal(result.tax, 2800);
  assert.equal(result.total, 27800);
});

test('calculateNetProfit correctly calculates gross profit, overhead, other expenses and tax', () => {
  // Revenue 100,000 EGP, Direct costs 60,000 EGP, Overhead 10%, Other exp 5,000 EGP, Tax 20%
  // Gross = 40,000
  // OH = 10,000
  // PreTax = 40,000 - 10,000 - 5,000 = 25,000
  // Tax = 20% of 25,000 = 5,000
  // Net = 20,000
  const res = calculateNetProfit(10000000, 6000000, 10, 500000, 20);
  assert.equal(res.gross, 4000000);
  assert.equal(res.oh, 1000000);
  assert.equal(res.preTax, 2500000);
  assert.equal(res.tx, 500000);
  assert.equal(res.net, 2000000);
});

test('calculateAcidDeadline computes short-sea (48h) and standard (72h) lead times', () => {
  const now = new Date('2026-10-10T12:00:00Z').getTime();
  // Short sea ETA in 60 hours -> deadline was 48h before ETA, which is 12 hours from now
  const etaFuture = new Date('2026-10-13T00:00:00Z').toISOString();
  const d1 = calculateAcidDeadline(etaFuture, 'short', 'verified', now);
  assert.ok(d1);
  assert.equal(d1?.overdue, false);

  // Short sea ETA in 24 hours -> deadline was 48h before ETA, which is already 24h past
  const etaPastDeadline = new Date('2026-10-11T12:00:00Z').toISOString();
  const d2 = calculateAcidDeadline(etaPastDeadline, 'short', 'verified', now);
  assert.ok(d2);
  assert.equal(d2?.overdue, true);

  // Manifest submitted / cleared -> no deadline alert
  const d3 = calculateAcidDeadline(etaPastDeadline, 'short', 'cleared', now);
  assert.equal(d3, null);
});

test('calculateKpiBonus evaluates targets and percentage thresholds', () => {
  // Target 5 done, min 80% done rate, rate 50.00 EGP (5000 minor)
  const kpi1 = calculateKpiBonus(8, 10, 5000, 80, 5);
  assert.equal(kpi1.qualified, true);
  assert.equal(kpi1.bonus, 40000); // 8 * 5000 = 40,000 minor

  // Under target
  const kpi2 = calculateKpiBonus(4, 5, 5000, 80, 5);
  assert.equal(kpi2.qualified, false);
  assert.equal(kpi2.bonus, 0);

  // Under percentage threshold (6 out of 10 = 60% < 80%)
  const kpi3 = calculateKpiBonus(6, 10, 5000, 80, 5);
  assert.equal(kpi3.qualified, false);
  assert.equal(kpi3.bonus, 0);
});
