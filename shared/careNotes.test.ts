import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARE_NOTE_FIELDS, careSheetTarget, cleanCareNotes } from './careNotes.ts';

test('keeps only known, non-empty text, trimmed and cut to the limit', () => {
  assert.deepEqual(
    cleanCareNotes({ feeding: '  1 cup \n', walks: '   ', meds: 7, vet: 'x'.repeat(301), extra: 'no' }),
    { feeding: '1 cup', vet: 'x'.repeat(300) },
  );
  assert.deepEqual(cleanCareNotes(undefined), {});
});

test('the owner edits their own sheet; a household member only reads the dog\'s', () => {
  assert.deepEqual(careSheetTarget({}, 'a'), { dogId: 'a', canEdit: true });
  assert.deepEqual(careSheetTarget({ ownerId: 'a', householdMemberIds: ['s'] }, 'a'), { dogId: 'a', canEdit: true });
  assert.deepEqual(careSheetTarget({ ownerId: 'a', householdMemberIds: ['s'] }, 's'), { dogId: 'a', canEdit: false });
  assert.deepEqual(careSheetTarget({ householdMemberIds: ['s'] }, 's'), { dogId: null, canEdit: false });
  assert.deepEqual(careSheetTarget({}, null), { dogId: null, canEdit: false });
});

test('firestore.rules holds the same fields and limits', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  for (const { key, limit } of CARE_NOTE_FIELDS) {
    assert.ok(rules.includes(`okStr(d.get('${key}', null), ${limit})`), key);
  }
  assert.ok(rules.includes(`hasOnly([${CARE_NOTE_FIELDS.map((f) => `'${f.key}'`).join(', ')}])`));
});
