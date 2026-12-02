import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCityPost } from './cityFeed.ts';
import type { CityPost } from './cityFeed.ts';
import { buildFeedRows, FEED_OPEN_AT_FIRST, neighborRows } from './cityFeedGroups.ts';
import type { FeedRow } from './cityFeedGroups.ts';

const post = (id: string, over: Record<string, unknown> = {}): CityPost => toCityPost(id, { template: 'ask', ...over });
const base = { noun: 'posts', mine: { posts: [], past: [] }, theirs: [], theirCount: 0, hasMore: false, open: FEED_OPEN_AT_FIRST, nowMs: 0 };
const shape = (rows: FeedRow[]) => rows.map((r) => (r.kind === 'section' || r.kind === 'sub' ? r.title : r.key));

test('yours then neighbors, with a line when either is empty', () => {
  assert.deepEqual(shape(buildFeedRows(base)), ['Your posts (0)', 'noneMine', 'Neighbors’ posts (0)', 'noneNeighbors']);
});

test('neighbors show the first few, then See all', () => {
  const theirs = ['a', 'b', 'c', 'd'].map((id) => post(id));
  assert.deepEqual(shape(buildFeedRows({ ...base, theirs, theirCount: 4 })).slice(2), ['Neighbors’ posts (4)', 'a', 'b', 'c', 'seeAll']);
  const all = buildFeedRows({ ...base, theirs, open: { ...FEED_OPEN_AT_FIRST, all: true } });
  assert.deepEqual(shape(all).slice(2), ['Neighbors’ posts (4)', 'a', 'b', 'c', 'd']);
  // One loaded but more to come: the counted number, and See all.
  const paged = buildFeedRows({ ...base, theirs: theirs.slice(0, 1), theirCount: 40, hasMore: true });
  assert.deepEqual(shape(paged).slice(2), ['Neighbors’ posts (40)', 'a', 'seeAll']);
});

test('Past sits under yours, closed until tapped, and headings collapse', () => {
  const mine = { posts: [post('m')], past: [post('old')] };
  assert.deepEqual(shape(buildFeedRows({ ...base, mine })).slice(0, 3), ['Your posts (1)', 'm', 'Past (1)']);
  const open = buildFeedRows({ ...base, mine, open: { ...FEED_OPEN_AT_FIRST, past: true } });
  assert.equal(shape(open)[3], 'old');
  const shut = buildFeedRows({ ...base, mine, open: { ...FEED_OPEN_AT_FIRST, yours: false, neighbors: false } });
  assert.deepEqual(shape(shut), ['Your posts (1)', 'Neighbors’ posts (0)']);
});

test('subheadings repeat inside each group, in their order', () => {
  const grouping = { order: ['need', 'offer'], of: (p: CityPost) => p.swap ?? 'need' };
  const rows = buildFeedRows({
    ...base, grouping, mine: { posts: [post('m', { swap: 'offer' })], past: [] },
    theirs: [post('a', { swap: 'offer' }), post('b', { swap: 'need' })],
  });
  assert.deepEqual(shape(rows), ['Your posts (1)', 'offer', 'm', 'Neighbors’ posts (2)', 'need', 'b', 'offer', 'a']);
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
});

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
