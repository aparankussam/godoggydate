import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// discoverLanding imports its siblings without an extension (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const {
  barklePlayed, countLabel, countLine, greeting, landingButton, radarAngles, radarDogs, radarPoint, radarRings,
  radiusText, RING_AT, toyStrip, usesKm, validRadius, waitingLine,
} = await import('./discoverLanding.ts');
const { CHARM_LIST } = await import('./charms.ts');

test('the count never claims more than was loaded', () => {
  assert.equal(countLabel(0), '0');
  assert.equal(countLabel(20), '20');
  assert.equal(countLabel(21), '20+');
  assert.equal(countLabel(99), '50+');
  assert.equal(countLabel(360), '100+');
});

test('units come from the region, values stay miles', () => {
  assert.equal(usesKm('en-US'), false);
  assert.equal(usesKm('en'), false);
  assert.equal(usesKm(undefined), false);
  assert.equal(usesKm('de-DE'), true);
  assert.equal(usesKm('zh-Hans-CN'), true);
  assert.equal(usesKm('en-US-u-ca-gregory'), false);
  assert.equal(radiusText(50, false), '50 mi');
  assert.equal(radiusText(50, true), '80 km');
});

test('rings zoom to fit', () => {
  assert.deepEqual(radarRings(null), [10, 25, 50]);
  assert.deepEqual(radarRings(0), [1, 2, 5]);
  assert.deepEqual(radarRings(7), [2, 5, 10]);
  assert.deepEqual(radarRings(30), [10, 25, 50]);
  assert.deepEqual(radarRings(90), [25, 50, 100]);
  assert.deepEqual(radarRings(160), [50, 100, 200]);
});

test('six closest measured dogs, newer on ties, the rest are +N', () => {
  const dogs = [9, 8, 7, 6, 5, 4, 3].map((d) => ({ id: String(d), distanceMiles: d }));
  const { shown, extra } = radarDogs([
    ...dogs, { id: 'new', distanceMiles: 3, joinedAt: 5 }, { id: 'unmeasured' }, { id: 'sentinel', distanceMiles: -1 },
  ]);
  assert.deepEqual(shown.map((d) => d.id), ['new', '3', '4', '5', '6', '7']);
  assert.equal(extra, 4);
});

test('bearings are random, kept, kept apart and inside the half circle', () => {
  const rings = [10, 25, 50] as const;
  const dogs = ['a', 'b', 'c'].map((id) => ({ id, distance: 20 }));
  const first = radarAngles(dogs, rings, {});
  assert.ok(Object.values(first).every((a) => a >= 18 && a <= 162));
  const at = dogs.map((d) => radarPoint(d.distance, rings, first[d.id]));
  for (let i = 0; i < at.length; i++) {
    for (let j = i + 1; j < at.length; j++) assert.ok(Math.abs(at[i].x - at[j].x) >= 0.46 || Math.abs(at[i].y - at[j].y) >= 0.37);
  }
  assert.deepEqual(radarAngles(dogs, rings, first), first);
  let n = 0;
  assert.notDeepEqual(radarAngles(dogs, rings, {}, () => 0), radarAngles(dogs, rings, {}, () => ((n += 7) % 25) / 25));
  // On top of each other: only as many as stay tappable get a place.
  const crowd = radarAngles(Array.from({ length: 6 }, (_, i) => ({ id: String(i), distance: 0 })), rings, {});
  assert.ok(Object.keys(crowd).length >= 2 && Object.keys(crowd).length < 6);
});

test('a bad early pick never leaves later dogs overlapping', () => {
  const rings = [10, 25, 50] as const;
  const dogs = ['a', 'b', 'c'].map((id) => ({ id, distance: 20 }));
  for (let run = 0; run < 2000; run++) {
    const angles = radarAngles(dogs, rings, {});
    const at = dogs.map((d) => radarPoint(d.distance, rings, angles[d.id]));
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) assert.ok(Math.abs(at[i].x - at[j].x) >= 0.46 || Math.abs(at[i].y - at[j].y) >= 0.37, `run ${run}`);
    }
  }
});

test('a dog sits between the rings its real distance falls between', () => {
  const at = (d: number) => radarPoint(d, [10, 25, 50], 90).y;
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(at(0), 0.3);
  near(at(10), RING_AT[0]);
  near(at(25), RING_AT[1]);
  near(at(50), RING_AT[2]);
  near(at(500), RING_AT[2]);
  assert.ok(at(12) > RING_AT[0] && at(12) < RING_AT[1]);
});

test('greeting and what is waiting', () => {
  assert.equal(greeting(4), 'Good evening');
  assert.equal(greeting(5), 'Good morning');
  assert.equal(greeting(12), 'Good afternoon');
  assert.equal(greeting(18), 'Good evening');
  assert.equal(waitingLine(1, 0), '1 dog to meet');
  assert.equal(waitingLine(0, 2), '2 fresh barks');
  assert.equal(waitingLine(30, 1), '20+ dogs to meet · 1 fresh bark');
  assert.equal(waitingLine(0, 0), '');
});

test('count line says "within" only of measured dogs', () => {
  const base = { within: 0, elsewhere: 0, range: 'within 50 mi', place: 'Troy', seen: 0 };
  assert.equal(countLine({ ...base, within: 5 }), '5 dogs within 50 mi');
  assert.equal(countLine({ ...base, within: 5, elsewhere: 2 }), '5 dogs within 50 mi · 2 more in Troy');
  assert.equal(countLine({ ...base, elsewhere: 1 }), '1 dog in Troy');
  assert.equal(countLine({ ...base, range: null, elsewhere: 3 }), '3 dogs in Troy');
  assert.equal(countLine(base), 'No dogs within 50 mi yet');
  assert.equal(countLine({ ...base, range: null }), 'No dogs in Troy yet');
  assert.equal(countLine({ ...base, seen: 3 }), 'You’ve seen all 3 dogs within 50 mi');
  assert.equal(countLine({ ...base, seen: 31 }), 'You’ve seen 20+ dogs within 50 mi');
});

test('button states', () => {
  const base = { dogs: 0, fartherMiles: [] as number[], radiusMiles: 10, options: [10, 25, 50, 100], waitlisted: false };
  assert.deepEqual(landingButton({ ...base, dogs: 2, waitlisted: true }), { kind: 'sniff' });
  assert.deepEqual(landingButton({ ...base, fartherMiles: [80, 30] }), { kind: 'widen', miles: 50 });
  assert.deepEqual(landingButton({ ...base, fartherMiles: [180] }), { kind: 'waitlist' });
  assert.deepEqual(landingButton(base), { kind: 'waitlist' });
  assert.deepEqual(landingButton({ ...base, waitlisted: true }), { kind: 'alerts' });
});

test('a stored radius outside the choices is ignored', () => {
  assert.equal(validRadius(25, [10, 25]), 25);
  assert.equal(validRadius(26, [10, 25]), null);
  assert.equal(validRadius('25', [10, 25]), null);
});

test('barkle is played when solved or out of tries', () => {
  assert.equal(barklePlayed(undefined, 3), false);
  assert.equal(barklePlayed({ '3': { solved: false, guesses: ['a'] } }, 3), false);
  assert.equal(barklePlayed({ '3': { solved: true, guesses: ['a'] } }, 3), true);
  assert.equal(barklePlayed({ '3': { solved: false, guesses: ['a', 'b', 'c', 'd', 'e', 'f'] } }, 3), true);
});

test('new toys strip', () => {
  const fresh = toyStrip(CHARM_LIST, [], false);
  assert.equal(fresh.title, 'New toys');
  assert.equal(fresh.cards[0].kind, 'barkle');
  assert.equal(fresh.cards.length, CHARM_LIST.length);
  const done = toyStrip(CHARM_LIST, ['snoot'], true);
  assert.equal(done.cards.at(-1)?.kind, 'barkle');
  assert.ok(!done.cards.some((c) => c.kind === 'toy' && c.toy.id === 'snoot'));
  const all = toyStrip(CHARM_LIST, CHARM_LIST.map((c) => c.id), false);
  assert.equal(all.title, 'Your toys');
  assert.equal(all.cards.at(-1)?.kind, 'playroom');
  assert.ok(all.cards.every((c) => c.kind !== 'toy' || !c.isNew));
});

const { pickBark, seeAllBarks, oneToy } = await import('./discoverLanding.ts');
const p = (id: string, template: 'free_lend' | 'sitter_swap' | 'ask' | 'heads_up') => ({ id, template });

test('the bark shown asks for an answer, else the newest', () => {
  assert.equal(pickBark([p('1', 'free_lend'), p('2', 'sitter_swap'), p('3', 'ask')])?.id, '2');
  assert.equal(pickBark([p('1', 'free_lend'), p('2', 'heads_up')])?.id, '1');
  assert.equal(pickBark([]), null);
});

test('see all barks', () => {
  assert.equal(seeAllBarks(4, false), 'See all · 4');
  assert.equal(seeAllBarks(12, true), 'See all · 12+');
});

test('one toy', () => {
  const toys = [{ id: 'barkle' }, { id: 'a' }, { id: 'b' }] as never[];
  const pick = (earned: string[], done: boolean) => oneToy(toys, earned, done) as { kind: string; toy: { id: string } } | null;
  assert.equal(pick([], false)?.kind, 'barkle');
  assert.equal(pick(['a'], true)?.toy.id, 'b');
  assert.equal(pick(['a', 'b'], true), null);
});
