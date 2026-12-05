import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// postCards imports its sibling without an extension (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { answerButtonText, isFreshAlert, liveArrivals, rowCount, rowKind, splitAnswers, tagTime } = await import('./postCards.ts');

const H = 3_600_000;
const NOW = 1_000 * H;

test('time on the tag', () => {
  assert.equal(tagTime(NOW + 5 * H + 1, NOW), '5h left');
  assert.equal(tagTime(NOW + 40 * 60_000, NOW), '40m left');
  assert.equal(tagTime(NOW + 30_000, NOW), '1m left');
  assert.equal(tagTime(NOW + 50 * H, NOW), '2d left');
  assert.equal(tagTime(NOW, NOW), null);
  assert.equal(tagTime(NOW - H, NOW), null);
});

test('All clear goes to the menu', () => {
  assert.deepEqual(splitAnswers({ row: ['seen', 'all_clear'], pink: null }), { primary: 'seen', menu: ['all_clear'] });
  assert.deepEqual(splitAnswers({ row: ['all_clear'], pink: null }), { primary: null, menu: ['all_clear'] });
  assert.deepEqual(splitAnswers({ row: [], pink: 'in' }), { primary: 'in', menu: [] });
});

test('counts keep their audience', () => {
  assert.equal(rowCount('walk_buddy', 'in', false, { in: 3 }), 3);
  assert.equal(rowCount('walk_buddy', 'in', false, {}), null);
  assert.equal(rowCount('free_lend', 'want', false, { want: 2 }), null);
  assert.equal(rowCount('free_lend', 'want', true, { want: 2 }), 2);
  assert.equal(rowCount('heads_up', 'cheer', false, { cheer: 4 }), 4);
  // An answer the post type no longer takes (Found a Dog's old 'seen') shows nowhere.
  assert.equal(rowCount('found_dog', 'seen', false, { seen: 2 }), null);
});

test('the owner row', () => {
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 0 }, true, null), 'in');
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 5 }, true, null), 'cheer');
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 0 }, false, null), null);
  assert.equal(rowKind({ template: 'walk_buddy', closedAtMs: 0 }, false, 'in'), 'in');
});

test('button text', () => {
  const p = (template: 'walk_buddy' | 'heads_up' | 'ask') => ({ template, swap: undefined });
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 3), 'I\'m in · 3 dogs');
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 1), 'I\'m in · 1 dog');
  assert.equal(answerButtonText(p('walk_buddy'), 'in', 0), 'I\'m in');
  assert.equal(answerButtonText(p('heads_up'), 'seen', 4), 'Saw it too · 4');
  assert.equal(answerButtonText(p('ask'), 'same', 4), 'Me too');
  assert.equal(answerButtonText(p('ask'), 'seen', 0), 'Remove my answer');
});

test('alerts', () => {
  assert.equal(isFreshAlert(NOW - 5 * H, NOW), true);
  assert.equal(isFreshAlert(NOW - 6 * H, NOW), false);
  assert.equal(isFreshAlert(0, NOW), false);
  assert.deepEqual(liveArrivals(null, ['a']), []);
  assert.deepEqual(liveArrivals(new Set(['a']), ['a', 'b']), ['b']);
});
