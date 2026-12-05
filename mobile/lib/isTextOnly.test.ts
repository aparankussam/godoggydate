import test from 'node:test';
import assert from 'node:assert/strict';
import { isTextOnly } from './isTextOnly.ts';

test('interpolated text arrives as an array and still counts as text', () => {
  assert.equal(isTextOnly('hello'), true);
  assert.equal(isTextOnly(['People near ', 'Austin', ' have been alerted.']), true);
  assert.equal(isTextOnly(['🔦 ', 2, ' ', ['neighbors are'], false, null]), true);
});

test('elements are left alone', () => {
  const element = { $$typeof: Symbol.for('react.element') };
  assert.equal(isTextOnly(element), false);
  assert.equal(isTextOnly([element, false]), false);
});
