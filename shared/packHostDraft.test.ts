import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Siblings are imported without an extension; same shim as shared/packGroup.test.ts.
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND' && /^\\.\\.?\\//.test(specifier)) {
      for (const suffix of ['.ts', '/index.ts']) {
        try { return await nextResolve(specifier + suffix, context); } catch {}
      }
    }
    throw err;
  }
}`),
);

const { EMPTY_DRAFT, patchDraft, draftFromPlan, draftProblem, spanLabel } = await import('./packHostDraft.ts');
const { buildPackDayPlans } = await import('./packDayPlans.ts');

const now = new Date(2026, 11, 11, 10, 0);

test('title follows the draft until the host edits it', () => {
  const d1 = patchDraft(EMPTY_DRAFT, { localDate: '2026-12-19' }, 'Rex');
  assert.equal(d1.title, "Rex's Saturday morning pack walk");
  const d2 = patchDraft(d1, { title: 'Mine', titleEdited: true }, 'Rex');
  assert.equal(patchDraft(d2, { localTime: '17:00' }, 'Rex').title, 'Mine');
  assert.equal(patchDraft(EMPTY_DRAFT, {}, 'Rex').title, '');
  // Clearing the title and leaving the field brings the written one back.
  assert.equal(patchDraft({ ...d2, title: '' }, { titleEdited: false }, 'Rex').title, "Rex's Saturday morning pack walk");
});

test('draftProblem reports the first thing to fix', () => {
  assert.equal(draftProblem(EMPTY_DRAFT, now.getTime()), 'Pick a day first');
  const plan = buildPackDayPlans({ dogName: 'Rex', dogSize: 'M', now })[0];
  const d = draftFromPlan(plan, '', 'Rex');
  assert.equal(draftProblem(d, now.getTime()), 'Pick where to meet first');
  assert.equal(draftProblem({ ...d, placeName: 'Cedar Park' }, now.getTime()), null);
  assert.equal(draftProblem({ ...d, placeName: 'Cedar Park', title: ' ' }, now.getTime()), 'Add a title.');
  assert.match(draftProblem({ ...d, placeName: 'Cedar Park' }, new Date(2027, 5, 1).getTime()) ?? '', /ahead|hour/);
  // The optional note is filtered like the title and place.
  assert.equal(EMPTY_DRAFT.note, '');
  assert.equal(draftProblem({ ...d, placeName: 'Cedar Park', note: 'Park by the north gate' }, now.getTime()), null);
  assert.notEqual(draftProblem({ ...d, placeName: 'Cedar Park', note: 'send nudes' }, now.getTime()), null);
});

test('spanLabel', () => {
  assert.equal(spanLabel('09:00', 60), '9:00 to 10:00 AM');
  assert.equal(spanLabel('11:30', 60), '11:30 AM to 12:30 PM');
});
