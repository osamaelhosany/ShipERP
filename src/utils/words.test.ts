import test from 'node:test';
import assert from 'node:assert/strict';
import { amountInWords, numberInWords } from './words';

test('amount in words', () => {
  assert.equal(numberInWords(1250300), 'ONE MILLION TWO HUNDRED FIFTY THOUSAND THREE HUNDRED');
  assert.equal(amountInWords('1200.50', 'EGP'), 'EGP ONE THOUSAND TWO HUNDRED AND 50/100 ONLY');
  assert.equal(amountInWords('0', 'USD'), 'USD ZERO ONLY');
});
