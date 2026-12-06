import test from 'node:test';
import assert from 'node:assert/strict';

import { TOUR_STEPS, tourFinish, tourMove, tourSeenKey, tourWelcome } from './tour.ts';

const step = (tab: string) => TOUR_STEPS.find((s) => s.tab === tab)!;

test('walks the five tabs in tab-bar order', () => {
  assert.deepEqual(TOUR_STEPS.map((s) => s.tab), ['discover', 'pack', 'matches', 'playroom', 'profile']);
  for (const s of TOUR_STEPS) {
    assert.ok(s.title.length > 0);
    assert.ok(s.body.length > 0);
  }
});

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

test('pack step has the three chips in order', () => {
  const pack = step('pack');
  assert.deepEqual(pack.chips?.map((c) => c.view), ['days', 'feed', 'spots']);
  assert.deepEqual(pack.chips?.map((c) => c.label), ['Pack Days', 'Neighbarkhood', 'Sniff Spots']);
  assert.equal(pack.body, pack.chips?.[0].body);
  for (const c of pack.chips ?? []) assert.ok(c.body.length > 0);
});

// The iPhone shows only a red siren, so the line names the siren.
test('pupfile step points out the lost-dog siren', () => {
  assert.match(step('profile').body, /red siren/);
  // The siren opens a short form; its button sends the alert.
  assert.doesNotMatch(step('profile').body, /one tap/i);
});

test('playroom step names Barkle', () => {
  assert.match(step('playroom').body, /Barkle/);
});

test('finish card uses the dog name and falls back', () => {
  assert.equal(tourFinish('Kaju').title, 'You’re all set, Kaju!');
  assert.equal(tourFinish(' ').title, 'You’re all set, your pup!');
  assert.match(tourFinish('Kaju').body, /tour again/);
});

// 0 = welcome, 1 Discover, 2 Pack, 3 Matches, 4 Playroom, 5 Pupfile, 6 finish.
test('Next walks through the Pack views before Matches', () => {
  let pos = tourMove({ index: 1, chip: 'days' }, 1);
  assert.deepEqual(pos, { index: 2, chip: 'days' });
  pos = tourMove(pos, 1);
  assert.deepEqual(pos, { index: 2, chip: 'feed' });
  pos = tourMove(pos, 1);
  assert.deepEqual(pos, { index: 2, chip: 'spots' });
  assert.deepEqual(tourMove(pos, 1), { index: 3, chip: 'days' });
});

test('Back from Matches lands on the last Pack view, then steps back through them', () => {
  let pos = tourMove({ index: 3, chip: 'days' }, -1);
  assert.deepEqual(pos, { index: 2, chip: 'spots' });
  pos = tourMove(tourMove(pos, -1), -1);
  assert.deepEqual(pos, { index: 2, chip: 'days' });
  assert.deepEqual(tourMove(pos, -1), { index: 1, chip: 'days' });
});

test('steps without views just move', () => {
  assert.deepEqual(tourMove({ index: 0, chip: 'days' }, 1), { index: 1, chip: 'days' });
  assert.deepEqual(tourMove({ index: 5, chip: 'days' }, 1), { index: 6, chip: 'days' });
});

test('neighbarkhood line names lost dogs', () => {
  assert.match(step('pack').chips!.find((c) => c.view === 'feed')!.body, /lost/);
});

test('seen key is per account', () => {
  assert.notEqual(tourSeenKey('a'), tourSeenKey('b'));
});

test('never mentions the paid offer', () => {
  const all = JSON.stringify([TOUR_STEPS, tourWelcome('x', 1), tourWelcome('x', null), tourFinish('x')]);
  assert.doesNotMatch(all, /\$39|price|buy/i);
});
