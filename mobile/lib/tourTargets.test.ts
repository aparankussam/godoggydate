import test from 'node:test';
import assert from 'node:assert/strict';

import { centreDelta, getTourTopKind, notifyTourPress, onTourPress, setTourTopKind } from './tourTargetsCore.ts';

test('centreDelta scrolls a low target up to the middle', () => {
  assert.equal(centreDelta(700, 100, 800), 350);
});

test('centreDelta scrolls a high target down to the middle', () => {
  assert.equal(centreDelta(100, 50, 800), -275);
});

test('a press reaches listeners until they unsubscribe', () => {
  const heard: string[] = [];
  const off = onTourPress((id) => heard.push(id));
  notifyTourPress('drop-woof');
  off();
  notifyTourPress('drop-woof');
  assert.deepEqual(heard, ['drop-woof']);
});

test('top kind is remembered, and empty is null', () => {
  setTourTopKind('day');
  assert.equal(getTourTopKind(), 'day');
  setTourTopKind(null);
  assert.equal(getTourTopKind(), null);
});
