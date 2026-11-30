// shared/cityFeed.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  mergeFeed,
  postEligibility,
  postExpiresAtMs,
  validatePostFields,
  isPostLive,
  responseGate,
  applyResponse,
  responseLine,
  POST_RESPONSES,
  type FeedItem,
} from './cityFeed.ts';

const H = 60 * 60 * 1000;
const DAY = 24 * H;

test('walk buddy posts expire in 24h, others per template', () => {
  assert.equal(postExpiresAtMs('walk_buddy', 1000), 1000 + 24 * H);
  assert.equal(postExpiresAtMs('ask', 0), 72 * H);
  assert.equal(isPostLive({ expiresAtMs: 5 }, 5), false);
  assert.equal(isPostLive({ expiresAtMs: 6 }, 5), true);
});

test('new accounts need a complete profile and age or a Pack Day', () => {
  assert.equal(postEligibility({ profileComplete: false, accountAgeMs: 30 * DAY, attendedPackDay: true }).ok, false);
  assert.equal(postEligibility({ profileComplete: true, accountAgeMs: DAY, attendedPackDay: false }).ok, false);
  assert.equal(postEligibility({ profileComplete: true, accountAgeMs: DAY, attendedPackDay: true }).ok, true);
  assert.equal(postEligibility({ profileComplete: true, accountAgeMs: 3 * DAY, attendedPackDay: false }).ok, true);
});

test('post fields: template, text and required place', () => {
  assert.equal(validatePostFields({ template: 'nope', text: 'hi' }).ok, false);
  assert.equal(validatePostFields({ template: 'ask', text: '  ' }).ok, false);
  assert.equal(validatePostFields({ template: 'walk_buddy', text: 'Sat 9am' }).ok, false);
  assert.equal(validatePostFields({ template: 'ask', text: 'x'.repeat(281) }).ok, false);
  const ok = validatePostFields({ template: 'walk_buddy', text: ' Sat  9am ', place: 'Dog park' });
  assert.deepEqual(ok.ok && ok.value, { template: 'walk_buddy', text: 'Sat 9am', place: 'Dog park' });
});

const post = (id: string, sortMs: number, authorUid = 'a'): FeedItem =>
  ({ kind: 'post', id, authorUid, sortMs, template: 'ask', text: id, place: '', claimed: false });
const day = (id: string, sortMs: number): FeedItem => ({ kind: 'packday', id, authorUid: 'h', sortMs });
const lost = (id: string, sortMs: number): FeedItem => ({ kind: 'lost', id, authorUid: 'l', sortMs, data: {} });

test('feed: lost first, a Pack Day leads, then posts with Pack Days woven in', () => {
  const out = mergeFeed(
    [post('p1', 5), post('p2', 4), post('p3', 3), day('d2', 20), day('d1', 10), lost('l1', 1)],
    new Set(),
  );
  assert.deepEqual(out.map((i) => i.id), ['l1', 'd1', 'p1', 'p2', 'd2', 'p3']);
});

test('feed: blocked authors are hidden, and a posts-only feed still renders', () => {
  const out = mergeFeed([post('p1', 2, 'bad'), post('p2', 1)], new Set(['bad']));
  assert.deepEqual(out.map((i) => i.id), ['p2']);
});

test('functions mirror matches shared/cityFeed.ts', () => {
  const body = (p: string) => {
    const s = readFileSync(new URL(p, import.meta.url), 'utf8');
    return s.slice(s.search(/^export type PostTemplate/m));
  };
  assert.equal(body('../firebase/functions/src/cityFeedRules.ts'), body('./cityFeed.ts'));
});

const base = { template: 'walk_buddy' as const, kind: 'in' as const, authorUid: 'a', uid: 'b',
  expiresAtMs: 10, claimed: false, nowMs: 5, profileComplete: true, blocked: false };

test('answer gate', () => {
  assert.deepEqual(responseGate(base), { ok: true, visibility: 'everyone' });
  for (const bad of [{ uid: 'a' }, { expiresAtMs: 5 }, { claimed: true }, { profileComplete: false },
    { blocked: true }, { kind: 'want' as const }, { template: 'recommend' as const }]) {
    assert.equal(responseGate({ ...base, ...bad }).ok, false, JSON.stringify(bad));
  }
});

test('who sees each answer (privacy contract)', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(POST_RESPONSES).map(([t, list]) => [t, list.map((r) => [r.kind, r.visibility])])),
    {
      walk_buddy: [['in', 'everyone']],
      free_lend: [['want', 'author']],
      sitter_swap: [['help', 'author']],
      ask: [['same', 'none']],
      heads_up: [['seen', 'none'], ['all_clear', 'none']],
      found_dog: [['mine', 'author'], ['seen', 'author']],
      recommend: [],
    },
  );
});

test('counts follow one answer per member', () => {
  assert.deepEqual(applyResponse({}, null, 'seen'), { seen: 1 });
  assert.deepEqual(applyResponse({ seen: 1 }, 'seen', 'all_clear'), { seen: 0, all_clear: 1 });
  assert.deepEqual(applyResponse({ seen: 1 }, 'seen', 'seen'), { seen: 1 });
  assert.deepEqual(applyResponse({}, 'in', null), { in: 0 });
});

test('answer line', () => {
  assert.equal(responseLine('in', 0, []), null);
  assert.equal(responseLine('in', 3, []), '3 dogs are in');
  assert.equal(responseLine('in', 1, ['Mochi']), 'Mochi is in');
  assert.equal(responseLine('in', 3, ['Mochi', 'Ziggy', 'Juno']), 'Mochi, Ziggy and Juno are in');
  assert.equal(responseLine('in', 5, ['Mochi', 'Ziggy']), 'Mochi, Ziggy and 3 others are in');
  assert.equal(responseLine('want', 1, []), '1 dog would like it');
  assert.equal(responseLine('want', 3, []), '3 dogs would like it');
  assert.equal(responseLine('help', 2, []), '2 neighbors can help');
  assert.equal(responseLine('same', 2, []), '2 have the same question');
  assert.equal(responseLine('seen', 4, []), 'Seen by 4 neighbors');
  assert.equal(responseLine('all_clear', 2, []), '2 say all clear');
  assert.equal(responseLine('mine', 1, []), '1 says it might be theirs');
  assert.equal(responseLine('in', 1, []), '1 dog is in');
  assert.equal(responseLine('in', 2, ['Mochi']), 'Mochi and 1 other are in');
  assert.equal(responseLine('help', 1, []), '1 neighbor can help');
  assert.equal(responseLine('same', 1, []), '1 has the same question');
  assert.equal(responseLine('seen', 1, []), 'Seen by 1 neighbor');
  assert.equal(responseLine('all_clear', 1, []), '1 says all clear');
  assert.equal(responseLine('mine', 2, []), '2 say it might be theirs');
});
