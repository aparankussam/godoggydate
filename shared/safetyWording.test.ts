import assert from 'node:assert/strict';
import { test } from 'node:test';
import { humanName } from './safetyWording.ts';

test('names the person once, from a dog name or an already-worded one', () => {
  assert.equal(humanName('Cinnamon'), 'Cinnamon’s human');
  assert.equal(humanName(' Cinnamon’s human '), 'Cinnamon’s human');
  assert.equal(humanName("Cinnamon's human"), "Cinnamon's human");
});

test('stays empty when the name is unknown', () => {
  for (const name of [undefined, null, '', '  ']) assert.equal(humanName(name), '');
});
