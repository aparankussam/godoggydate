import test from 'node:test';
import assert from 'node:assert/strict';
import { woofState } from './woof.ts';

const base = { viewerUid: 'a', dogUid: 'b', dogExists: true, dogComplete: true, memorial: false,
  viewerComplete: true, blocked: false, liked: false, matched: false };

test('woof state', () => {
  assert.equal(woofState(base), 'woof');
  assert.equal(woofState({ ...base, liked: true }), 'woofed');
  assert.equal(woofState({ ...base, liked: true, matched: true }), 'matched');
  assert.equal(woofState({ ...base, dogUid: 'a' }), 'own');
  assert.equal(woofState({ ...base, memorial: true }), 'memorial');
});

test('unavailable hides why', () => {
  for (const bad of [{ blocked: true }, { dogExists: false }, { dogComplete: false }, { dogUid: 'user_seed_3' }]) {
    assert.equal(woofState({ ...base, ...bad }), 'unavailable', JSON.stringify(bad));
  }
  assert.equal(woofState({ ...base, blocked: true, matched: true }), 'unavailable');
});

test('viewer must be complete', () => {
  assert.equal(woofState({ ...base, viewerComplete: false }), 'finish_profile');
  assert.equal(woofState({ ...base, viewerComplete: false, dogUid: 'a' }), 'own');
});
