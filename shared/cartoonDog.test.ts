import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coatFor, dogScale, isNewDog, meaningfulMove, nextIdle, DOG_MOVES } from './cartoonDog.ts';

test('coat and size', () => {
  assert.deepEqual(coatFor('abc'), coatFor('abc'));
  assert.ok(dogScale('S') < dogScale('M') && dogScale('M') < dogScale('L') && dogScale('L') < dogScale('XL'));
  assert.equal(dogScale(undefined), dogScale('M'));
});

test('new means joined within a week, and a missing date is not new', () => {
  const now = 100 * 86_400_000;
  assert.equal(isNewDog(now - 6 * 86_400_000, now), true);
  assert.equal(isNewDog(now - 8 * 86_400_000, now), false);
  assert.equal(isNewDog(undefined, now), false);
  assert.equal(isNewDog(0, now), false);
});

test('idle alternates a pause and a move', () => {
  const move = nextIdle('rest', () => 0.99);
  assert.equal(move.move, 'zoom');
  assert.equal(nextIdle(move.move).move, 'rest');
  assert.ok(Object.keys(DOG_MOVES).includes(nextIdle('rest').move));
});

test('meaning beats idle', () => {
  assert.equal(meaningfulMove({ matched: true, walking: true }), 'wag');
  assert.equal(meaningfulMove({ walking: true }), 'trot');
  assert.equal(meaningfulMove({}), null);
});
