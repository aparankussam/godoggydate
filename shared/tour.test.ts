import test from 'node:test';
import assert from 'node:assert/strict';

import { TOUR_STEPS, tourSeenKey, tourWelcome } from './tour.ts';

test('walks the five tabs in tab-bar order', () => {
  assert.deepEqual(TOUR_STEPS.map((s) => s.tab), ['discover', 'pack', 'matches', 'playroom', 'profile']);
  for (const s of TOUR_STEPS) {
    assert.ok(s.title.length > 0);
    assert.ok(s.body.length > 0);
  }
});

test('welcome names the founding number when there is one', () => {
  assert.equal(tourWelcome('Biscuit', 23).title, 'Welcome, Biscuit!');
  assert.match(tourWelcome('Biscuit', 23).body, /Founding Member #23/);
});

test('welcome without a number, or before it arrives', () => {
  assert.equal(tourWelcome('Biscuit', null).title, 'Welcome to the pack, Biscuit!');
  assert.doesNotMatch(tourWelcome('Biscuit', undefined).body, /#/);
});

test('blank dog name falls back', () => {
  assert.equal(tourWelcome('  ', null).title, 'Welcome to the pack, your pup!');
  assert.equal(tourWelcome(undefined, 4).title, 'Welcome, your pup!');
});

test('seen key is per account', () => {
  assert.notEqual(tourSeenKey('a'), tourSeenKey('b'));
});

test('never mentions the paid offer', () => {
  const all = JSON.stringify([TOUR_STEPS, tourWelcome('x', 1), tourWelcome('x', null)]);
  assert.doesNotMatch(all, /\$39|price|buy/i);
});
