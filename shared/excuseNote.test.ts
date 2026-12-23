import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExcuseNote, EXCUSE_REASONS } from './excuseNote.ts';

test('a missing owner name never leaves a sentence starting in lower case', () => {
  for (const reason of EXCUSE_REASONS) {
    const { body } = buildExcuseNote({ dogName: 'Maple', reasonId: reason.id });
    assert.doesNotMatch(body, /(^|\. )[a-z]/);
  }
});
