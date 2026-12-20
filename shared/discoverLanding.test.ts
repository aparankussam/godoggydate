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
  barklePlayed, countLabel, greeting, radiusText, usesKm, validRadius, waitingLine,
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

const { pickBark, seeAllBarks, oneToy } = await import('./discoverLanding.ts');
const p = (id: string, template: 'free_lend' | 'sitter_swap' | 'ask' | 'heads_up', authorUid = 'them') => ({ id, template, authorUid });

test('the bark shown asks for an answer, else the newest', () => {
  assert.equal(pickBark([p('1', 'free_lend'), p('2', 'sitter_swap'), p('3', 'ask')], 'me')?.id, '2');
  assert.equal(pickBark([p('1', 'free_lend'), p('2', 'heads_up')], 'me')?.id, '1');
  assert.equal(pickBark([], 'me'), null);
});

test('the bark shown is never the member\'s own', () => {
  assert.equal(pickBark([p('1', 'ask', 'me'), p('2', 'free_lend')], 'me')?.id, '2');
  assert.equal(pickBark([p('1', 'ask', 'me')], 'me'), null);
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
