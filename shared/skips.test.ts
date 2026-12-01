import test from 'node:test';
import assert from 'node:assert/strict';
import { isExpiredSkip, SKIP_EXPIRY_MS, skippedBackMessage, sniffAgainLabel } from './skips.ts';

test('a skip expires after two days, a like never', () => {
  const now = 1_000_000_000_000;
  assert.equal(SKIP_EXPIRY_MS, 172_800_000);
  assert.equal(isExpiredSkip('pass', now - SKIP_EXPIRY_MS, now), true);
  assert.equal(isExpiredSkip('pass', now - SKIP_EXPIRY_MS + 1, now), false);
  assert.equal(isExpiredSkip('like', 0, now), false);
  // Pending server time, or a swipe stored without one: still skipped.
  assert.equal(isExpiredSkip('pass', null, now), false);
  assert.equal(isExpiredSkip('pass', undefined, now), false);
});

test('button and result wording', () => {
  assert.equal(sniffAgainLabel(3), 'Sniff again (3)');
  assert.equal(skippedBackMessage(0), 'No skipped dogs to bring back.');
  assert.equal(skippedBackMessage(1), '1 skipped dog is back.');
  assert.equal(skippedBackMessage(2), '2 skipped dogs are back.');
});
