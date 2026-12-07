import test from 'node:test';
import assert from 'node:assert/strict';

import { finale, stepPast, storyFill, TOUR_PAGES, TOUR_STOPS, tourFinish, tourSeenKey, tourWelcome, WOOF_STOP } from './tour.ts';

test('welcome carries the founding number as a tag', () => {
  const w = tourWelcome('Kaju', 12);
  assert.equal(w.tag, 'Founding Member #12');
  assert.equal(w.title, 'Welcome, Kaju!');
  assert.doesNotMatch(w.body, /#/);
});

test('welcome without a number, or before it arrives', () => {
  assert.equal(tourWelcome('Biscuit', null).tag, null);
  assert.equal(tourWelcome('Biscuit', null).title, 'Welcome to the pack, Biscuit!');
  assert.equal(tourWelcome('Biscuit', undefined).tag, null);
});

test('blank dog name falls back', () => {
  assert.equal(tourWelcome('  ', null).title, 'Welcome to the pack, your pup!');
  assert.equal(tourWelcome(undefined, 4).title, 'Welcome, your pup!');
});

test('finish card uses the dog name and falls back', () => {
  assert.equal(tourFinish('Kaju').title, 'You’re all set, Kaju!');
  assert.equal(tourFinish(' ').title, 'You’re all set, your pup!');
  assert.match(tourFinish('Kaju').body, /tour again/);
});

test('neighbarkhood line names lost dogs', () => {
  assert.match(TOUR_STOPS.find((s) => s.target === 'pack-feed')!.body, /lost/);
});

test('seen key is per account', () => {
  assert.notEqual(tourSeenKey('a'), tourSeenKey('b'));
});

test('never mentions the paid offer', () => {
  const all = JSON.stringify([TOUR_STOPS, WOOF_STOP, tourWelcome('x', 1), tourWelcome('x', null), tourFinish('x')]);
  assert.doesNotMatch(all, /\$39|price|buy/i);
});

// The moving tour: pages of stops, each stop pointing at a real thing on screen.

const stopFor = (target: string) => TOUR_STOPS.find((s) => s.target === target)!;

test('pages run in tab-bar order, and stops in on-screen order', () => {
  assert.deepEqual(TOUR_PAGES.map((p) => p.tab), ['discover', 'pack', 'matches', 'playroom', 'profile']);
  assert.deepEqual(TOUR_STOPS.map((s) => s.target), [
    'drop-card', 'pack-days', 'pack-feed', 'pack-spots', 'tab-matches',
    'play-barkle', 'play-zoomies', 'play-treats', 'pupfile-siren', 'pupfile-care',
  ]);
  assert.equal(TOUR_STOPS.length, 10);
});

test('flat stops know their page, part and query', () => {
  assert.deepEqual(
    { tab: TOUR_STOPS[2].tab, page: TOUR_STOPS[2].page, part: TOUR_STOPS[2].part, query: TOUR_STOPS[2].query },
    { tab: 'pack', page: 1, part: 1, query: 'view=feed' },
  );
  assert.equal(stopFor('pupfile-care').query, 'tab=care');
  assert.equal(stopFor('drop-card').query, undefined);
});

test('small bubbles stay short, large ones stay at two lines', () => {
  for (const s of [...TOUR_STOPS, WOOF_STOP]) {
    assert.ok(s.title.length > 0);
    assert.ok(s.body.length <= (s.size === 'small' ? 90 : 160), `${s.target} is too long`);
  }
});

test('the siren stop points at the siren', () => {
  assert.match(stopFor('pupfile-siren').body, /missing/);
  assert.equal(stopFor('pupfile-siren').size, 'small');
});

test('the finale stop is WOOF', () => {
  assert.equal(WOOF_STOP.target, 'drop-woof');
  assert.match(WOOF_STOP.body, /WOOF/);
});

test('story bar fills page by page, in parts', () => {
  assert.deepEqual(storyFill(0), [0, 0, 0, 0, 0]);
  assert.deepEqual(storyFill(1), [1, 0, 0, 0, 0]);
  assert.deepEqual(storyFill(2), [1, 1 / 3, 0, 0, 0]);
  assert.deepEqual(storyFill(10), [1, 1, 1, 1, 1]);
  assert.deepEqual(storyFill(11), [1, 1, 1, 1, 1]);
});

test('a missing stop is skipped in the direction of travel', () => {
  assert.equal(stepPast(8, 1, (i) => i === 9), 10);
  assert.equal(stepPast(10, -1, (i) => i === 9), 8);
  assert.equal(stepPast(10, 1, () => true), 11);
  assert.equal(stepPast(2, -1, () => true), 0);
});

test('the finale asks for a WOOF only on a first run with a dog on top', () => {
  assert.equal(finale(false, 'dog'), 'woof');
  assert.equal(finale(false, 'day'), 'card');
  assert.equal(finale(false, null), 'card');
  assert.equal(finale(true, 'dog'), 'card');
});

test('the finale drops to the card once the WOOF button is gone', () => {
  // The drop can change under the finale: a Pack Day's "I'm in" must never sit in the hole.
  assert.equal(finale(false, 'dog', true), 'woof');
  assert.equal(finale(false, 'dog', false), 'card');
});

