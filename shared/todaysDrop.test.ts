import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// todaysDrop imports its siblings without an extension (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { rankDropDogs, dropReason, dropSticker, dropPackDays, packDayWhenWord, nextDrop, dropLeft, dropTotal, dropState, toDropRecord } = await import('./todaysDrop.ts');

const dog = (id: string, score: number, cautions = 0) => ({ id, compat: { score, warnings: [], limits: { cautionCount: cautions } as never } });

test('tripped limits sink, then best fit', () => {
  assert.deepEqual(rankDropDogs([dog('a', 90, 1), dog('b', 60), dog('c', 80)]).map((d) => d.id), ['c', 'b', 'a']);
});

test('the reason is about the dogs, else the breed', () => {
  assert.equal(dropReason(['Both marked vaccinated', 'Same energy level'], 'Corgi'), 'Same energy level');
  assert.equal(dropReason(['Biscuit is marked vaccinated', 'Vet check on file', 'Very close by'], 'Corgi'), 'Corgi');
});

test('sticker', () => {
  assert.equal(dropSticker('puppy', 0.4, false), 'Pup · Under 1 mi');
  assert.equal(dropSticker('adult', 10, true), 'Adult · 16 km');
  assert.equal(dropSticker('adult', 0.3, true), 'Adult · Under 1 km');
  assert.equal(dropSticker('senior', undefined, false), 'Senior');
  assert.equal(dropSticker(undefined, -1, false), '');
});

const NOW = new Date(2026, 11, 5, 12).getTime();
const viewer = { uid: 'me', city: 'Austin', state: 'TX', smallDog: false, blocked: new Set<string>() };
const day = (over: Record<string, unknown> = {}) => ({
  id: 'x', hostUid: 'h', city: 'Austin', state: 'TX', status: 'open', startsAtMs: NOW + 3_600_000, durationMinutes: 60,
  capacity: 3, attendeeUids: ['h'], ...over,
}) as never;

test('only Pack Days the member can join', () => {
  assert.equal(dropPackDays([day()], viewer, NOW).length, 1);
  for (const over of [
    { status: 'cancelled' }, { startsAtMs: NOW - 2 * 3_600_000 }, { city: 'Waco' }, { state: 'NY' }, { hostUid: 'me' },
    { attendeeUids: ['h', 'me'] }, { attendeeUids: ['h', 'a', 'b'] }, { smallDogsOnly: true },
  ]) assert.equal(dropPackDays([day(over)], viewer, NOW).length, 0, JSON.stringify(over));
  assert.equal(dropPackDays([day()], { ...viewer, blocked: new Set(['h']) }, NOW).length, 0);
  assert.equal(dropPackDays([day({ smallDogsOnly: true })], { ...viewer, smallDog: true }, NOW).length, 1);
  const two = dropPackDays([day({ id: 'late', startsAtMs: NOW + 9_000_000 }), day({ id: 'soon' })], viewer, NOW);
  assert.deepEqual(two.map((d) => d.id), ['soon', 'late']);
});

test('when word', () => {
  const now = new Date(2026, 11, 5, 23, 0);
  assert.equal(packDayWhenWord('2026-12-05', now), 'today');
  assert.equal(packDayWhenWord('2026-12-06', now), 'tomorrow');
  assert.equal(packDayWhenWord('2026-12-12', now), 'Sat');
});

test('the drop holds five dogs and two Pack Days, and stays that way all day', () => {
  const first = nextDrop(null, 'd1', ['a', 'b', 'c', 'd', 'e', 'f'], ['x', 'y', 'z']);
  assert.deepEqual(first.ids, ['dog:a', 'dog:b', 'dog:c', 'dog:d', 'dog:e', 'day:x', 'day:y']);
  const used = ['dog:a', 'dog:b', 'dog:c', 'dog:d', 'dog:e', 'day:x', 'day:y'];
  const later = nextDrop(first, 'd1', ['f'], [], used);
  assert.deepEqual(later.ids, first.ids);
  assert.equal(dropTotal(later, ['f'], []), 7);
  assert.deepEqual(dropLeft(later, ['f'], []), []);
});

test('free places fill later; an undone dog returns to its place', () => {
  const first = nextDrop(null, 'd1', ['a', 'b'], []);
  const grown = nextDrop(first, 'd1', ['b', 'n'], [], ['dog:a']);
  assert.deepEqual(grown.ids, ['dog:a', 'dog:b', 'dog:n']);
  assert.deepEqual(dropLeft(grown, ['n', 'a', 'b'], []), ['dog:a', 'dog:b', 'dog:n']);
});

test('dogs come before Pack Days even when added later', () => {
  const record = nextDrop(nextDrop(null, 'd1', [], ['x']), 'd1', ['a'], ['x']);
  assert.deepEqual(dropLeft(record, ['a'], ['x']), ['dog:a', 'day:x']);
});

test('a new day starts over; a hidden Pack Day stays out of today only', () => {
  const old = { day: 'd1', ids: ['dog:a', 'day:x'], hidden: ['x'] };
  assert.deepEqual(dropLeft(old, ['a'], ['x']), ['dog:a']);
  assert.deepEqual(nextDrop(old, 'd1', ['a'], ['x']).ids, old.ids);
  assert.deepEqual(nextDrop(old, 'd2', ['a'], ['x']), { day: 'd2', ids: ['dog:a', 'day:x'], hidden: [] });
});

test('a stored record that is not one is ignored', () => {
  assert.equal(toDropRecord(null), null);
  assert.equal(toDropRecord({ day: 'd1', ids: 'a', hidden: [] }), null);
  assert.deepEqual(toDropRecord({ day: 'd1', ids: ['dog:a', 5], hidden: [] }), { day: 'd1', ids: ['dog:a'], hidden: [] });
});

test('cards that left without being used free their places and their bars', () => {
  // Five farther dogs, then a dog turns up in range and the farther ones drop out.
  const far = nextDrop(null, 'd1', ['a', 'b', 'c', 'd', 'e'], []);
  const near = nextDrop(far, 'd1', ['n'], []);
  assert.deepEqual(dropLeft(near, ['n'], []), ['dog:n']);
  assert.equal(dropTotal(near, ['n'], []), 1);
  // One of the five had been swiped: it keeps its bar.
  const swiped = nextDrop(far, 'd1', ['n'], [], ['dog:a']);
  assert.equal(dropTotal(swiped, ['n'], []), 2);
  // If the others come back after a refill, the drop still holds five.
  const full = nextDrop(far, 'd1', ['p', 'q', 'r', 's'], [], ['dog:a']);
  assert.equal(dropLeft(full, ['b', 'c', 'd', 'e', 'p', 'q', 'r', 's'], []).length, 4);
});

test('end states', () => {
  assert.equal(dropState({ total: 3, left: 1, moreDogs: 0, seen: 0 }), 'card');
  assert.equal(dropState({ total: 3, left: 0, moreDogs: 4, seen: 3 }), 'finished');
  assert.equal(dropState({ total: 3, left: 0, moreDogs: 0, seen: 3 }), 'sniffed');
  assert.equal(dropState({ total: 0, left: 0, moreDogs: 0, seen: 7 }), 'sniffed');
  assert.equal(dropState({ total: 0, left: 0, moreDogs: 0, seen: 0 }), 'first');
});
