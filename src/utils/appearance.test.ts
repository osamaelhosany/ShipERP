import test from 'node:test';
import assert from 'node:assert/strict';
import { getFontStack } from './appearance.ts';

test('getFontStack maps saved font ids to CSS font stacks', () => {
  assert.equal(getFontStack('inter'), 'Inter, sans-serif');
  assert.equal(getFontStack('ibm'), '"IBM Plex Sans", sans-serif');
  assert.equal(getFontStack('merriweather'), 'Merriweather, serif');
});

test('getFontStack falls back to the system stack for unknown ids', () => {
  assert.equal(getFontStack('unknown'), 'system-ui, -apple-system, sans-serif');
});
