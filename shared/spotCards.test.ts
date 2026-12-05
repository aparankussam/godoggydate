// shared/spotCards.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';

import { countsLine, directionsUrl, nearestIndex, scoreFrom, scoreLabel, sendVoteLabel, wagPercent } from './spotCards.ts';

const t = (wags: number, growls: number) => ({ wags, growls });

test('percent only from three votes, rounded', () => {
  assert.deepEqual([t(0, 0), t(1, 0), t(1, 1)].map(wagPercent), [null, null, null]);
  assert.deepEqual([t(24, 4), t(2, 1), t(0, 3), t(3, 0)].map(scoreLabel), ['86% wag', '67% wag', '0% wag', '100% wag']);
  assert.equal(scoreLabel(t(2, 0)), 'New');
});

test('the line beside the score', () => {
  assert.deepEqual([t(24, 4), t(0, 0), t(1, 0), t(1, 1)].map(scoreFrom), ['from 28 dogs', 'No votes yet', '1 dog so far', '2 dogs so far']);
});

test('counts, with howls only when they can be named', () => {
  assert.equal(countsLine({ ...t(24, 4), howls: 12 }), '24 wags · 4 growls · 12 howls');
  assert.equal(countsLine({ ...t(1, 1), howls: 1 }), '1 wag · 1 growl · 1 howl');
  assert.equal(countsLine({ ...t(2, 0), howls: 2 }, true), '2 wags · 0 growls');
  assert.equal(countsLine(t(2, 0)), '2 wags · 0 growls');
});

test('nearest pin', () => {
  const pins = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
  assert.equal(nearestIndex(pins, { x: 9, y: 7 }), 1);
  assert.equal(nearestIndex(pins, { x: 1, y: 2 }), 0);
  assert.equal(nearestIndex([], { x: 0, y: 0 }), -1);
});

test('directions: the Place ID, with a placeholder unless a destination is given', () => {
  assert.equal(directionsUrl('I1 &2'), 'https://maps.apple.com/directions?destination=place&destination-place-id=I1%20%262');
  assert.equal(directionsUrl('I1', '30.1,-97.7'), 'https://maps.apple.com/directions?destination=30.1%2C-97.7&destination-place-id=I1');
});

test('send button words', () => assert.deepEqual([sendVoteLabel('wag'), sendVoteLabel('growl'), sendVoteLabel(null)], ['Send wag', 'Send growl', 'Send vote']));
