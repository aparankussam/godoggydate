import test from 'node:test';
import assert from 'node:assert/strict';
import { seenAllHeadline } from './seenAll.ts';

test('seenAllHeadline', () => {
  assert.equal(seenAllHeadline(1, 'within 50 mi'), 'You’ve seen the only dog within 50 mi');
  assert.equal(seenAllHeadline(3, 'near you'), 'You’ve seen all 3 dogs near you');
});
