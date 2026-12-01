import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listOnFailure, listOnReturn } from './listReturn.ts';

const list = { blocked: new Set<string>(), posts: ['a'] };
const blocked = new Set(['x']);

test('listOnReturn: keeps a list scrolled past page one, with the new blocks', () => {
  const next = listOnReturn({ ...list, paged: true }, blocked);
  assert.equal(next.reload, false);
  assert.deepEqual(next.list?.posts, ['a']);
  assert.equal(next.list?.blocked, blocked);
});

test('listOnReturn: reloads page one, or an empty screen', () => {
  assert.equal(listOnReturn(list, blocked).reload, true);
  assert.deepEqual(listOnReturn(null, blocked), { list: null, reload: true });
});

test('listOnFailure: keeps the list only once current blocks are applied', () => {
  assert.equal(listOnFailure(list, true), list);
  assert.equal(listOnFailure(list, false), null);
});
