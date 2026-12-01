import test from 'node:test';
import assert from 'node:assert/strict';

import { compareRanked, restoreToTop, unmeasuredLocality, viewerPlace, type Ranked } from './discoverRank.ts';

test('unmeasured dogs show only from the same state', () => {
  const viewer = viewerPlace({ location: 'Missoula, MT' });
  assert.equal(unmeasuredLocality(viewer, { city: ' missoula ', state: 'mt' }), 'city');
  assert.equal(unmeasuredLocality(viewer, { city: 'Butte', state: 'MT' }), 'state');
  assert.equal(unmeasuredLocality(viewer, { city: 'Albuquerque', state: 'NM' }), null);
  assert.equal(unmeasuredLocality(viewerPlace({}), {}), null);
});

test('limit clashes sort last, then locality, distance and score', () => {
  const dog = (o: Partial<Ranked>): Ranked => ({ cautions: 0, locality: 'near', score: 50, ...o });
  const clash = dog({ cautions: 1, distanceMiles: 0, score: 99 });
  const far = dog({ distanceMiles: 9 });
  const close = dog({ distanceMiles: 1 });
  const closeBetter = dog({ distanceMiles: 1, score: 80 });
  const city = dog({ locality: 'city' });
  assert.deepEqual([clash, city, far, close, closeBetter].sort(compareRanked), [closeBetter, close, far, city, clash]);
});

test('a returning skip sorts behind every unseen dog', () => {
  const returning: Ranked = { cautions: 0, locality: 'near', distanceMiles: 0, score: 99, returning: true };
  const unseen: Ranked = { cautions: 1, locality: 'state', score: 1 };
  assert.deepEqual([returning, unseen].sort(compareRanked), [unseen, returning]);
});

test('an undone pass goes back on top, once', () => {
  const [a, b, c] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  // Just passed `a`.
  assert.deepEqual(restoreToTop([a, b, c], 1, a), { deck: [a, b, c], index: 0 });
  // Passed it, then swiped `b` while the undo was saving.
  assert.deepEqual(restoreToTop([a, b, c], 2, a), { deck: [b, a, c], index: 1 });
  // A reload dropped it, or put it further down.
  assert.deepEqual(restoreToTop([b, c], 0, a), { deck: [a, b, c], index: 0 });
  assert.deepEqual(restoreToTop([b, a], 0, a), { deck: [a, b], index: 0 });
});
