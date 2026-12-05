// shared/spots.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import type { Spot, SpotVote } from './spots.ts';

// spots imports its siblings without extensions (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { CONTENT_FILTER_MESSAGE } = await import('./contentFilter.ts');
const {
  duplicateLine, hasWords, HOWL_MAX, HOWL_PROMPT, howlLine, rankSpots, sortHowls, SPOT_CONTACT_MESSAGE, spotVoteId, tally, validateHowl,
} = await import('./spots.ts');

test('tally moves a vote without drifting', () => {
  assert.deepEqual(tally({ wags: 1, growls: 0 }, 'wag', 'growl'), { wags: 0, growls: 1, score: -1 });
  assert.deepEqual(tally({ wags: 0, growls: 0 }, 'wag', null), { wags: 0, growls: 0, score: 0 });
  assert.deepEqual(tally({ wags: 2, growls: 1 }, 'wag', 'wag'), { wags: 2, growls: 1, score: 1 });
  assert.deepEqual(tally({ wags: 0, growls: 0 }, null, 'growl'), { wags: 0, growls: 1, score: -1 });
});

test('ranking: score, then wags, then the earlier suggestion', () => {
  const s = (id: string, wags: number, growls: number, createdAtMs: number) => ({ id, wags, growls, score: wags - growls, createdAtMs }) as Spot;
  const list = [s('late', 3, 1, 9), s('fewer', 2, 0, 1), s('early', 3, 1, 2), s('top', 5, 0, 10)];
  assert.deepEqual(rankSpots(list).map((x) => x.id), ['top', 'early', 'late', 'fewer']);
  assert.equal(list[0].id, 'late', 'does not reorder the caller’s list');
});

test('duplicate copy', () => assert.equal(duplicateLine('vet'), 'That vet has already been suggested. Cast your vote instead.'));

test('howls: most upvoted first, newest breaks a tie, wordless votes dropped', () => {
  const v = (uid: string, upvotes: number, createdAtMs: number, howl: string, edits: SpotVote['edits'] = []) =>
    ({ uid, upvotes, createdAtMs, howl, edits }) as SpotVote;
  const out = sortHowls([
    v('a', 1, 1, 'ok'), v('quiet', 9, 1, ''), v('b', 3, 1, '', [{ text: 'x', vote: 'wag', atMs: 2 }]), v('c', 1, 5, 'fine'),
  ]);
  assert.deepEqual(out.map((x) => x.uid), ['b', 'c', 'a']);
});

test('a vote has words once it carries a howl or an edit', () => {
  assert.deepEqual([{ howl: '', edits: [] }, {}, { howl: 'x' }, { howl: '', edits: [1] }].map(hasWords), [false, false, true, true]);
});

test('the list’s howl line, with and without a stored count', () => {
  assert.deepEqual(howlLine({ howls: 3, wags: 3, growls: 0 }, true), { text: 'See howls', link: true });
  const line = (howls: number | undefined, wags = 1) => howlLine({ howls, wags, growls: 0 });
  assert.deepEqual(line(0), { text: 'No howls yet', link: false });
  assert.deepEqual(line(1), { text: '1 howl · See all', link: true });
  assert.deepEqual(line(4), { text: '4 howls · See all', link: true });
  assert.deepEqual(line(undefined), { text: 'See howls', link: true });
  assert.deepEqual(line(undefined, 0), { text: 'No howls yet', link: false });
});

test('howl text is trimmed, capped and filtered', () => {
  assert.deepEqual(validateHowl('  so   kind ', HOWL_MAX), { ok: true, value: 'so kind' });
  assert.deepEqual(validateHowl(undefined, HOWL_MAX), { ok: true, value: '' });
  assert.deepEqual(validateHowl('x'.repeat(301), 300), { ok: false, message: 'Keep it to 300 characters.' });
  assert.deepEqual(validateHowl('call me 512 555 0100', HOWL_MAX), { ok: false, message: SPOT_CONTACT_MESSAGE });
  assert.deepEqual(validateHowl('you should kill yourself', HOWL_MAX), { ok: false, message: CONTENT_FILTER_MESSAGE });
});

test('exact prompt and vote ids', () => {
  assert.equal(HOWL_PROMPT, 'Leave a comment, tell the neighbarkhood your opinion:');
  assert.equal(spotVoteId('u1', 's1'), 'u1__s1');
});
