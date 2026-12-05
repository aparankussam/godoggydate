import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// feedFaces imports its sibling without an extension (as the apps' bundlers expect).
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const { previewReadLimit, seeAllText, whosInStack } = await import('./feedFaces.ts');

const dog = (name: string) => ({ uid: name, name });

test('who is in: up to three faces, two names', () => {
  assert.equal(whosInStack(0, []), null);
  assert.deepEqual(whosInStack(1, [dog('Biscuit')]), { faces: [dog('Biscuit')], more: 0, line: 'Biscuit is in' });
  assert.equal(whosInStack(2, [dog('Biscuit'), dog('Rex')])?.line, 'Biscuit and Rex are in');
  const three = whosInStack(3, [dog('Biscuit'), dog('Rex'), dog('Mo')]);
  assert.equal(three?.line, 'Biscuit, Rex and 1 more are in');
  assert.equal(three?.faces.length, 3);
  assert.equal(three?.more, 0);
  const five = whosInStack(5, [dog('Biscuit'), dog('Rex'), dog('Mo'), dog('Pip')]);
  assert.equal(five?.more, 2);
  assert.equal(five?.line, 'Biscuit, Rex and 3 more are in');
});
test('who is in before the dog cards load', () => {
  assert.deepEqual(whosInStack(3, []), { faces: [], more: 0, line: '3 dogs are in' });
  assert.equal(whosInStack(3, [dog('Biscuit')])?.line, 'Biscuit and 2 more are in');
});
test('never more names or faces than the count', () => {
  const one = whosInStack(1, [dog('Biscuit'), dog('Rex')]);
  assert.equal(one?.line, 'Biscuit is in');
  assert.equal(one?.faces.length, 1);
});
test('reply preview', () => {
  assert.equal(previewReadLimit(false), 1);
  assert.equal(previewReadLimit(true), 5);
  assert.equal(seeAllText(1, false), null);
  assert.equal(seeAllText(4, false), 'See all 4');
  assert.equal(seeAllText(4, true), 'See all replies');
});
