import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCityPost } from './cityFeed.ts';
import type { CityPost } from './cityFeed.ts';
import { neighborRows } from './cityFeedGroups.ts';

const post = (id: string, over: Record<string, unknown> = {}): CityPost => toCityPost(id, { template: 'ask', ...over });
const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => post(id));
const near = { theirs: six, pinned: [], count: 6, hasMore: false, all: false, hideClosed: true, skip: [], nowMs: 0 } as const;
const ids = (r: ReturnType<typeof neighborRows>) => r.rows.map((row) => row.key);

test('neighborRows: 4, then See all', () => {
  assert.deepEqual(ids(neighborRows(near)), ['a', 'b', 'c', 'd', 'seeAll']);
  assert.deepEqual(ids(neighborRows({ ...near, all: true })), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('neighborRows: pinned lead and do not use up the 4; skipped types and closed posts stay out', () => {
  const warn = post('w', { template: 'heads_up' });
  const out = neighborRows({
    ...near, pinned: [warn], skip: ['heads_up'],
    theirs: [warn, post('h2', { template: 'heads_up' }), post('shut', { closedAtMs: 1 }), ...six],
  });
  assert.deepEqual(ids(out), ['w', 'a', 'b', 'c', 'd', 'seeAll']);
  assert.equal(out.rows[0].kind === 'post' && out.rows[0].pinned, true);
});

test('neighborRows: short while more pages could fill it; quiet only when nothing is left', () => {
  const thin = neighborRows({ ...near, theirs: six.slice(0, 1), hasMore: true });
  assert.equal(thin.short, true);
  assert.equal(neighborRows({ ...near, theirs: [], hasMore: true }).rows.some((r) => r.kind === 'quiet'), false);
  assert.deepEqual(ids(neighborRows({ ...near, theirs: [], count: 0 })), ['quiet']);
  assert.deepEqual(ids(neighborRows({ ...near, theirs: [], count: 0, pinned: [post('w')] })), ['w']);
  assert.deepEqual(neighborRows({ ...near, theirs: null }), { rows: [], short: false });
});

test('neighborRows: subheadings in their order, with unique keys', () => {
  const grouping = { order: ['need', 'offer'], of: (p: CityPost) => p.swap ?? 'need' };
  const out = neighborRows({ ...near, grouping, theirs: [post('a', { swap: 'offer' }), post('b', { swap: 'need' })], count: 2 });
  assert.deepEqual(ids(out), ['sub:need', 'b', 'sub:offer', 'a']);
});
