import test from 'node:test';
import assert from 'node:assert/strict';

import { pawTrail } from './foundingTrail.ts';

test('shows up to three taken, you, and two behind', () => {
  assert.deepEqual(pawTrail(5, 50), { numbers: [2, 3, 4, 5, 6, 7], more: 43 });
  assert.deepEqual(pawTrail(63, 150), { numbers: [60, 61, 62, 63, 64, 65], more: 85 });
});

test('never goes below #1 or past the end of the stage', () => {
  assert.deepEqual(pawTrail(1, 50), { numbers: [1, 2, 3], more: 47 });
  assert.deepEqual(pawTrail(50, 50), { numbers: [47, 48, 49, 50], more: 0 });
  assert.deepEqual(pawTrail(149, 150), { numbers: [146, 147, 148, 149, 150], more: 0 });
});
