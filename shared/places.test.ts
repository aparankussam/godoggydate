import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  goHereLine, groupSpots, nearbyLine, spotLine, NEW_SPOT_LABEL, packDayParks, placeCityKey, placeIdFor, PLACE_CATEGORY_KEYS, PLACE_MIN_OWNERS, samePlaceName, packDayParkNamed } from './places.ts';
import { PLACE_ICONS } from './placeIcons.ts';

test('the Cloud Functions copy matches shared/places.ts', () => {
  const body = (p: string) => {
    const s = readFileSync(new URL(p, import.meta.url), 'utf8');
    return s.slice(s.search(/^export type PlaceCategory\b/m));
  };
  assert.equal(body('../firebase/functions/src/placeKeys.ts'), body('./places.ts'));
});

test('the same place typed two ways gets one id, in a city-scoped key', () => {
  const city = placeCityKey('Austin', 'TX');
  assert.equal(city, 'austin-tx');
  assert.equal(placeIdFor(city, 'vet', 'Dr. Patel'), placeIdFor(city, 'vet', ' dr  PATEL '));
  assert.equal(placeIdFor(city, 'groomer', 'Paws & Claws'), 'austin-tx__groomer__paws-and-claws');
  assert.notEqual(placeIdFor(city, 'vet', 'Dr. Patel'), placeIdFor(city, 'groomer', 'Dr. Patel'));
  assert.equal(placeCityKey('São Paulo', 'sp'), 'sao-paulo-sp');
});

test('a count shows only at the privacy threshold', () => {
  assert.equal(nearbyLine(PLACE_MIN_OWNERS - 1, 'Dr. Patel'), null);
  assert.equal(nearbyLine(undefined, 'Dr. Patel'), null);
  assert.equal(nearbyLine(12, 'Dr. Patel'), '12 dogs nearby use Dr. Patel');
});

test('Pack Day locations become parks: held counts, upcoming list, cancelled ignored', () => {
  const e = (id: string, placeName: string, startsAtMs: number, status = 'open') => ({ id, placeName, startsAtMs, status });
  const parks = packDayParks(
    [e('a', 'Zilker Park', 10), e('b', 'zilker  park', 20), e('c', 'Zilker Park', 300), e('d', 'Zilker Park', 200),
     e('x', 'Zilker Park', 5, 'cancelled'), e('f', 'Pease Park', 400), e('g', '  ', 400)],
    100,
  );
  assert.equal(parks.length, 2);
  assert.equal(parks[0].name, 'Zilker Park');
  assert.equal(parks[0].held, 2);
  assert.deepEqual(parks[0].upcoming.map((u) => u.id), ['d', 'c']);
  assert.equal(parks[1].held, 0);
});

test('places below the threshold show as a new spot', () => {
  assert.equal(spotLine(3, 'Dr. Patel'), '3 dogs nearby use Dr. Patel');
  assert.equal(spotLine(2, 'x'), 'New spot');
  assert.equal(spotLine(null, 'x'), NEW_SPOT_LABEL);
});

test('eight categories, each with an icon', () => {
  assert.equal(PLACE_CATEGORY_KEYS.length, 8);
  assert.deepEqual(Object.keys(PLACE_ICONS), PLACE_CATEGORY_KEYS);
});

test('your spots split from neighbors’, shared ones first, filtered by category', () => {
  const row = (placeId: string, ownerCount?: number, category: 'vet' | 'park' = 'vet') => ({ placeId, name: placeId, category, ownerCount });
  const rows = [row('b'), row('shared', 3), row('top', 9), row('green', 4, 'park'), row('a')];
  const tags = [row('alone'), row('shared', 3)];
  const all = groupSpots(rows, tags, null);
  assert.deepEqual(all.yours.map((r) => r.placeId), ['shared', 'alone']);
  assert.deepEqual(all.neighbors.map((r) => r.placeId), ['top', 'green', 'a', 'b']);
  const parks = groupSpots(rows, tags, 'park');
  assert.deepEqual([parks.yours.length, parks.neighbors.map((r) => r.placeId)], [0, ['green']]);
});

test('"go here" counts only from the privacy threshold', () => {
  assert.equal(goHereLine(PLACE_MIN_OWNERS), '3 go here');
  assert.equal(goHereLine(PLACE_MIN_OWNERS - 1), null);
  assert.equal(goHereLine(null), null);
});

test('place tiles use the new icons', async () => {
  const { PLACE_ICONS } = await import('./placeIcons.ts');
  assert.deepEqual(Object.values(PLACE_ICONS), ['medical-bag', 'content-cut', 'bed', 'whistle', 'tree', 'store', 'account-heart', 'map-marker']);
});

test('a park keeps its Pack Days when Apple names it more fully', () => {
  assert.equal(samePlaceName('Zilker Park', 'Zilker Metropolitan Park'), true);
  assert.equal(samePlaceName('Park', 'Zilker Park'), false);
  assert.equal(samePlaceName('Oak Park', 'Zilker Park'), false);
  const event = (id: string, placeName: string) => ({ id, placeName, status: 'open', startsAtMs: 10 });
  const park = packDayParkNamed([event('a', 'Zilker Park'), event('b', 'zilker metropolitan park'), event('c', 'Oak Park')], 'Zilker Metropolitan Park', 5);
  assert.deepEqual(park?.upcoming.map((e) => e.id), ['a', 'b']);
  assert.equal(packDayParkNamed([event('c', 'Oak Park')], 'Zilker Park', 5), undefined);
});
