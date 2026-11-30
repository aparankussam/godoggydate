// shared/cityFeed.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  postEligibility,
  postExpiresAtMs,
  validatePostFields,
  isPostLive,
  responseGate,
  applyResponse,
  responseLine,
  POST_RESPONSES,
  toCityPost,
  visiblePosts,
  visibleAnswers,
  tileDetail,
  timeLeft,
  fillPage,
  POST_TEMPLATE_KEYS,
  closeOutcome,
  mainEnding,
  moreEndings,
  outcomeLine,
  isPostShown,
  validateReply,
  replyGate,
  latestActivity,
  activityLine,
  isMineNew,
  applyPostChanges,
  sortForList,
  subtractBlocked,
} from './cityFeed.ts';
import type { CategoryCounts, PostOutcome, PostTemplate } from './cityFeed.ts';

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

test('functions mirror matches shared/cityFeed.ts', () => {
  const body = (p: string) => {
    const s = readFileSync(new URL(p, import.meta.url), 'utf8');
    return s.slice(s.search(/^export type PostTemplate/m));
  };
  assert.equal(body('../firebase/functions/src/cityFeedRules.ts'), body('./cityFeed.ts'));
});

const base = { template: 'walk_buddy' as const, kind: 'in' as const, authorUid: 'a', uid: 'b',
  expiresAtMs: 10, claimed: false, closedAtMs: 0, nowMs: 5, profileComplete: true, blocked: false };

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

const mk = (id: string, authorUid: string, expiresAtMs: number) =>
  toCityPost(id, { authorUid, template: 'ask', text: id, expiresAtMs });

test('old posts and missing fields still read', () => {
  const p = toCityPost('p', { authorUid: 'a', template: 'ask', text: 'Vet?', expiresAtMs: 9 });
  assert.deepEqual(p.responseCounts, {});
  assert.equal(p.authorDogName, 'A dog');
  assert.equal(p.claimed, false);
  assert.equal(p.createdAtMs, 0);
  assert.equal('category' in p, false);
});

test('expired and blocked posts are hidden', () => {
  assert.deepEqual(visiblePosts([mk('ok', 'a', 10), mk('old', 'a', 1), mk('bad', 'x', 10)], new Set(['x']), 5).map((p) => p.id), ['ok']);
});

test('blocked members are left out of who is in', () => {
  assert.deepEqual(visibleAnswers([{ uid: 'a' }, { uid: 'x' }], new Set(['x'])), [{ uid: 'a' }]);
});

test('tile detail', () => {
  assert.equal(tileDetail('ask', 0, 0), 'Ask the first one');
  assert.equal(tileDetail('free_lend', 42, 5), '5 new');
  assert.equal(tileDetail('free_lend', 42, 0), 'Nothing new');
  assert.deepEqual(
    (['walk_buddy', 'free_lend', 'recommend', 'sitter_swap', 'ask', 'heads_up', 'found_dog'] as const).map((t) => tileDetail(t, 0, 0)),
    ['Plan the first walk', 'Give the first thing', 'Ask the first one', 'Start a swap', 'Ask the first one', 'All quiet', 'None right now'],
  );
});

test('tile detail shows the newest heads up and found dog', () => {
  const newest = toCityPost('n', { template: 'heads_up', text: 'Coyote seen by the north trail gate', place: 'Elm Park' });
  assert.equal(tileDetail('heads_up', 2, 1, newest), 'Coyote seen by the north tra…');
  assert.equal(tileDetail('heads_up', 1, 0, { ...newest, text: 'Loose dog' }), 'Loose dog');
  assert.equal(tileDetail('found_dog', 1, 0, newest), 'Near Elm Park');
  assert.equal(tileDetail('heads_up', 2, 1), '1 new'); // newest hidden (blocked author)
  assert.equal(tileDetail('heads_up', 0, 0, newest), 'All quiet');
});

test('time left', () => {
  assert.equal(timeLeft(7 * DAY - 1, 0), '6 days left');
  assert.equal(timeLeft(DAY, 0), '1 day left');
  assert.equal(timeLeft(DAY - 1, 0), '23h left');
  assert.equal(timeLeft(5 * H, 0), '5h left');
  assert.equal(timeLeft(H - 1, 0), 'ends soon');
  assert.equal(timeLeft(0, H), 'ends soon');
});

test('a page keeps fetching past batches that filter to nothing', async () => {
  const batches = [
    { posts: [mk('old', 'a', 1)], cursor: 1 },
    { posts: [mk('bad', 'x', 10)], cursor: 2 },
    { posts: [mk('ok', 'a', 10)], cursor: 3 },
  ];
  const asked: Array<number | null> = [];
  const fetch = async (cursor: number | null) => { asked.push(cursor); return batches[cursor ?? 0]; };
  const page = await fillPage(fetch, new Set(['x']), 5);
  assert.deepEqual([page.posts.map((p) => p.id), page.cursor, asked], [['ok'], 3, [null, 1, 2]]);
});

test('a page stops at the end of the list, and resumes from a cursor', async () => {
  const asked: Array<number | null> = [];
  const fetch = async (cursor: number | null) => { asked.push(cursor); return { posts: [mk('old', 'a', 1)], cursor: null }; };
  assert.deepEqual(await fillPage(fetch, new Set(), 5, 7), { posts: [], cursor: null });
  assert.deepEqual(asked, [7]);
});

const post = (over: Record<string, unknown> = {}, id = 'p') =>
  toCityPost(id, { authorUid: 'a', authorDogName: 'Otis', template: 'ask', text: 'Vet?', createdAtMs: 100, expiresAtMs: 1_000_000, ...over });
const reply = { id: 'r', uid: 'm', dogName: 'Mochi', text: 'See you there', createdAtMs: 300 };

test('old posts read without the new fields', () => {
  const p = post();
  assert.equal(p.activityAtMs, 100); assert.equal(p.answeredAtMs, 0); assert.equal(p.closedAtMs, 0);
  assert.equal(p.replyCount, 0); assert.equal(p.outcome, undefined); assert.equal(p.lastReply, undefined);
});

test('which ending fits which post', () => {
  assert.equal(closeOutcome('ask', 'answered'), 'answered');
  assert.equal(closeOutcome('recommend', 'answered'), 'answered');
  assert.equal(closeOutcome('heads_up', 'all_clear'), 'all_clear');
  assert.equal(closeOutcome('walk_buddy', 'cancel'), 'cancelled');
  assert.equal(closeOutcome('free_lend', 'claim'), 'closed');
  for (const t of POST_TEMPLATE_KEYS) assert.equal(closeOutcome(t, 'close'), 'closed');
  assert.equal(closeOutcome('walk_buddy', 'answered'), null);
  assert.equal(closeOutcome('ask', 'all_clear'), null);
  assert.equal(closeOutcome('ask', 'cancel'), null);
  assert.equal(mainEnding('ask'), 'answered'); assert.equal(mainEnding('heads_up'), 'all_clear');
  assert.equal(mainEnding('free_lend'), null);
  assert.deepEqual(moreEndings('walk_buddy'), ['close', 'cancel', 'delete']);
  assert.deepEqual(moreEndings('ask'), ['close', 'delete']);
  assert.deepEqual(['answered', 'all_clear', 'closed', 'cancelled'].map((o) => outcomeLine(o as PostOutcome)),
    ['Answered', 'All clear', 'Closed', 'Cancelled']);
  // A newer server may write an outcome this build doesn't know.
  assert.equal(outcomeLine('rehomed' as PostOutcome), 'Closed');
});

test('closed posts stay shown for a day', () => {
  assert.equal(isPostShown({ expiresAtMs: 50, closedAtMs: 50 }, 50 + DAY - 1), true);
  assert.equal(isPostShown({ expiresAtMs: 50, closedAtMs: 50 }, 50 + DAY), false);
  assert.equal(isPostShown({ expiresAtMs: 50 }, 60), false);
  assert.equal(visiblePosts([post({ closedAtMs: 10, expiresAtMs: 10 })], new Set(), 20).length, 1);
});

test('reply text and reply gate', () => {
  assert.deepEqual(validateReply('  hi   there '), { ok: true, value: 'hi there' });
  assert.deepEqual(validateReply('   '), { ok: false, message: 'Write a few words first.' });
  assert.deepEqual(validateReply('x'.repeat(281)), { ok: false, message: 'Keep it to 280 characters.' });
  assert.equal(validateReply(42).ok, false);
  const g = { expiresAtMs: 10, closedAtMs: 0, claimed: false, nowMs: 5, profileComplete: true, blocked: false };
  assert.deepEqual(replyGate(g), { ok: true });
  assert.deepEqual(replyGate({ ...g, blocked: true }), { ok: false, message: 'You can’t reply to this post.' });
  assert.deepEqual(replyGate({ ...g, closedAtMs: 4 }), { ok: false, message: 'This post has ended.' });
  assert.deepEqual(replyGate({ ...g, claimed: true }), { ok: false, message: 'This post has ended.' });
  assert.deepEqual(replyGate({ ...g, nowMs: 10 }), { ok: false, message: 'This post has expired.' });
  assert.deepEqual(replyGate({ ...g, profileComplete: false }), { ok: false, message: 'Finish your dog’s profile to reply.' });
});

test('cheer only on a closed post', () => {
  const c = { ...base, kind: 'cheer' as const };
  assert.deepEqual(responseGate({ ...c, closedAtMs: 4, expiresAtMs: 4 }), { ok: true, visibility: 'none' });
  assert.deepEqual(responseGate(c), { ok: false, message: 'You can cheer once a post has ended.' });
  assert.deepEqual(responseGate({ ...c, closedAtMs: 4, expiresAtMs: 4, profileComplete: false }),
    { ok: false, message: 'Finish your dog’s profile to answer posts.' });
  assert.equal(responseGate({ ...c, closedAtMs: 4, uid: 'a' }).ok, false);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(responseGate({ ...c, closedAtMs: 4, expiresAtMs: 4, nowMs: 3 + day }).ok, true);
  for (const nowMs of [4 + day, 5 + day]) {
    assert.deepEqual(responseGate({ ...c, closedAtMs: 4, expiresAtMs: 4, nowMs }),
      { ok: false, message: 'You can cheer once a post has ended.' });
  }
  assert.deepEqual(responseGate({ ...base, closedAtMs: 4 }), { ok: false, message: 'This post has ended.' });
  assert.equal(responseLine('cheer', 1, []), '1 cheer');
  assert.equal(responseLine('cheer', 3, []), '3 cheers');
});

test('latest activity', () => {
  assert.deepEqual(latestActivity(post(), new Set()), { kind: 'posted', actorUid: 'a', actorName: 'Otis', text: 'Vet?' });
  assert.deepEqual(latestActivity(post({ activityAtMs: 300, lastReply: reply, replyCount: 1 }), new Set()),
    { kind: 'replied', actorUid: 'm', actorName: 'Mochi', text: 'See you there' });
  assert.deepEqual(latestActivity(post({ activityAtMs: 400, closedAtMs: 400, outcome: 'answered', lastReply: reply }), new Set()),
    { kind: 'closed', actorUid: 'a', actorName: 'Otis', text: 'Answered' });
  assert.equal(latestActivity(post({ activityAtMs: 300, lastReply: reply }), new Set(['m'])), null);
  assert.equal(activityLine('posted', 'Otis'), 'Otis posted');
  assert.equal(activityLine('replied', 'Mochi'), 'Mochi replied');
  assert.equal(activityLine('closed', 'Otis'), 'Otis closed it');
});

test('mine: what counts as new', () => {
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: reply }), 'a', 200, new Set()), true);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: reply }), 'a', 300, new Set()), false);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: { ...reply, uid: 'a' } }), 'a', 200, new Set()), false);
  assert.equal(isMineNew(post({ answeredAtMs: 250 }), 'a', 200, new Set()), true);
  assert.equal(isMineNew(post({ answeredAtMs: 250 }), 'm', 200, new Set()), false);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: { ...reply, uid: 'z' } }), 'm', 200, new Set()), true);
  const fromBlocked = post({ activityAtMs: 300, lastReply: { ...reply, uid: 'z' } });
  assert.equal(isMineNew(fromBlocked, 'a', 200, new Set(['z'])), false);
  assert.equal(isMineNew(fromBlocked, 'm', 200, new Set(['z'])), false);
});

test('saves are applied over a list read', () => {
  const list = [post({}, 'a1'), post({}, 'b1'), post({}, 'c1')];
  const saved = post({ replyCount: 2 }, 'b1');
  const out = applyPostChanges(list, new Map([['b1', saved], ['c1', null], ['zz', saved]]));
  assert.deepEqual(out, [list[0], saved]);
});

test('list order', () => {
  const answered = post({ createdAtMs: 100, activityAtMs: 500, replyCount: 2 }, 'answered');
  const open = post({ createdAtMs: 200 }, 'unanswered');
  const closed = post({ createdAtMs: 300, closedAtMs: 900, expiresAtMs: 900, activityAtMs: 900 }, 'closed');
  const ids = (t: PostTemplate | 'all') => sortForList(t, [answered, open, closed], 1000).map((p) => p.id);
  assert.deepEqual(ids('ask'), ['unanswered', 'answered', 'closed']);
  assert.deepEqual(ids('free_lend'), ['unanswered', 'answered', 'closed']);
  assert.deepEqual(ids('all'), ['closed', 'answered', 'unanswered']);
});

test('blocked authors are taken out of tile counts', () => {
  const byTemplate = Object.fromEntries(POST_TEMPLATE_KEYS.map((k) => [k, { count: 0, newCount: 0 }])) as CategoryCounts['byTemplate'];
  byTemplate.ask = { count: 2, newCount: 2 }; byTemplate.heads_up = { count: 1, newCount: 0 };
  const blockedPosts = [post({ authorUid: 'x', createdAtMs: 500 }), post({ authorUid: 'x', template: 'heads_up', createdAtMs: 50 }),
    post({ authorUid: 'x', expiresAtMs: 10 })];
  const out = subtractBlocked({ all: 3, byTemplate }, blockedPosts, { ask: 100, heads_up: 100 }, 20);
  assert.equal(out.all, 1);
  assert.deepEqual(out.byTemplate.ask, { count: 1, newCount: 1 });
  assert.deepEqual(out.byTemplate.heads_up, { count: 0, newCount: 0 });
});
