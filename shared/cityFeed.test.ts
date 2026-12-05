import type { UpdateRow } from './cityFeed.ts';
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
  tileLabel,
  timeLeft,
  fillPage,
  POST_TEMPLATE_KEYS,
  closeOutcome,
  mainEnding,
  moreEndings,
  outcomeLine,
  isPostShown,
  isPastPost,
  PAST_KEPT_MS,
  pastPostData,
  splitOwnPosts,
  replyButtonLabel,
  cardAnswers,
  validateReply,
  replyGate,
  latestActivity,
  activityLine,
  isMineNew,
  applyPostChanges,
  sortForList,
  subtractBlocked,
  subtractOwnUnseen,
  pickEnding,
  pickLabel,
  postOutcomeLine,
  pickWaiting,
  pickConfirm,
  toCityChat,
  validateChatMessage,
  chatGate,
  chatClosedLine,
  chatOther,
  isChatNew,
  hasContactDetails,
  walkStartProblem,
  walkStartMs,
  walkWhen,
  briefLine,
  walkGroup,
  clockLabel,
  responseLabel,
  countsTowardLimit,
  isTileEmpty,
  POST_TEMPLATES,
  PHOTO_TEMPLATES,
  walkDayTime,
  joinedActivity,
  updateRows,
  markSeen,
  readUpTo,
  newLines,
  pinnedSafety,
  asPastView,
  isNeighbarkhoodPost,
  GRID_ORDER,
  gridNewTotal,
  filterTitle,
  allFeed,
  feedTabs,
  openingTab,
  newByTab,
  orderOwnPosts,
  cardActions,
} from './cityFeed.ts';
import type { CategoryCounts, CityAnswer, CityChat, CityPost, JoinedPost, PostOutcome, PostTemplate } from './cityFeed.ts';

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
  expiresAtMs: 10, claimed: false, pickedAtMs: 0, closedAtMs: 0, nowMs: 5, profileComplete: true, blocked: false };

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
      found_dog: [['mine', 'author']],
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

test('own posts are never new to their author', () => {
  const byTemplate = Object.fromEntries(POST_TEMPLATE_KEYS.map((k) => [k, { count: 0, newCount: 0 }])) as CategoryCounts['byTemplate'];
  byTemplate.ask = { count: 3, newCount: 2 }; byTemplate.heads_up = { count: 1, newCount: 1 };
  const own = [post({ createdAtMs: 500 }), post({ createdAtMs: 50 }), post({ template: 'heads_up', createdAtMs: 500, expiresAtMs: 10 })];
  const out = subtractOwnUnseen({ all: 4, byTemplate }, own, { ask: 100, heads_up: 100 }, 20);
  assert.equal(out.all, 4);
  assert.deepEqual(out.byTemplate.ask, { count: 3, newCount: 1 }); // the seen one and the expired one don't count
  assert.deepEqual(out.byTemplate.heads_up, { count: 1, newCount: 1 });
});

const chatData = { postId: 'p', template: 'free_lend', postText: 'Crate', posterUid: 'a', posterDogName: 'Otis',
  pickedUid: 'm', pickedDogName: 'Mochi', memberUids: ['a', 'm'], pickedAtMs: 100, expiresAtMs: 100 + 7 * DAY,
  postExpiresAtMs: 5000, endedAtMs: 0 };
const chat = (over: Record<string, unknown> = {}) => toCityChat('c', { ...chatData, ...over });

test('pick endings and outcome lines', () => {
  assert.equal(pickEnding('free_lend'), 'gifted'); assert.equal(pickEnding('sitter_swap'), 'sorted');
  assert.equal(pickEnding('found_dog'), 'reunited'); assert.equal(pickEnding('ask'), null);
  assert.equal(closeOutcome('free_lend', 'gifted'), 'gifted');
  assert.equal(closeOutcome('sitter_swap', 'gifted'), null);
  assert.equal(closeOutcome('ask', 'reunited'), null);
  assert.equal(outcomeLine('gifted', 'Mochi'), 'Gifted to Mochi'); assert.equal(outcomeLine('gifted'), 'Gifted');
  assert.equal(outcomeLine('sorted'), 'Sorted'); assert.equal(outcomeLine('reunited'), 'Reunited');
  const gifted = post({ template: 'free_lend', closedAtMs: 400, activityAtMs: 400, outcome: 'gifted', giftedTo: { uid: 'm', dogName: 'Mochi' } });
  assert.equal(postOutcomeLine(gifted, new Set()), 'Gifted to Mochi');
  assert.equal(postOutcomeLine(gifted, new Set(['m'])), 'Gifted');
  assert.equal(latestActivity(gifted, new Set(['m']))?.text, 'Gifted');
});

test('old posts read without pick fields', () => {
  const p = post();
  assert.equal(p.pickedAtMs, 0); assert.equal(p.chatId, undefined); assert.equal(p.giftedTo, undefined);
  assert.equal(post({ chatId: null }).chatId, undefined);
});

test('pick waiting', () => {
  const asked = { template: 'free_lend', responseCounts: { want: 1 } };
  assert.equal(pickWaiting(post(asked), 50), true);
  assert.equal(pickWaiting(post({ ...asked, pickedAtMs: 40, chatId: 'c' }), 50), false);
  assert.equal(pickWaiting(post({ template: 'free_lend', responseCounts: {} }), 50), false);
  assert.equal(pickWaiting(post({ template: 'found_dog', responseCounts: { seen: 2 } }), 50), false);
  assert.equal(pickWaiting(post({ ...asked, closedAtMs: 40, expiresAtMs: 40 }), 50), false);
  assert.deepEqual(pickConfirm('Mochi', 'Rex'), { title: 'Pick Mochi?',
    body: 'Your chat with Rex closes, and a new one opens with Mochi’s human.', confirm: 'Pick' });
  assert.deepEqual(pickConfirm('Mochi', null), { title: 'Pick Mochi?',
    body: 'A private chat opens with their human. Everyone else sees the post as claimed, without a name.', confirm: 'Pick' });
});

test('chat text and chat gate', () => {
  assert.deepEqual(validateChatMessage(' see  you '), { ok: true, value: 'see you' });
  assert.deepEqual(validateChatMessage('x'.repeat(501)), { ok: false, message: 'Keep it to 500 characters.' });
  assert.deepEqual(validateChatMessage(''), { ok: false, message: 'Write a few words first.' });
  const g = { chat: chat(), uid: 'm', nowMs: 200, blocked: false };
  assert.deepEqual(chatGate(g), { ok: true });
  assert.deepEqual(chatGate({ ...g, uid: 'z' }), { ok: false, message: 'This chat isn’t yours.' });
  assert.deepEqual(chatGate({ ...g, blocked: true }), { ok: false, message: 'You can’t message this member.' });
  assert.deepEqual(chatGate({ ...g, chat: chat({ endedAtMs: 150, endedReason: 'repicked' }) }), { ok: false, message: 'This chat is closed.' });
  assert.deepEqual(chatGate({ ...g, nowMs: 5000 }), { ok: false, message: 'This chat is closed.' });
  assert.equal(chatClosedLine(chat(), 'a', 200), null);
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'repicked' }), 'm', 200), 'The poster picked someone else, so this chat is closed.');
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'repicked' }), 'a', 200), 'You picked someone else, so this chat is closed.');
  assert.equal(chatClosedLine(chat({ endedAtMs: 150, endedReason: 'closed' }), 'a', 200), 'This post has ended, so the chat is read-only.');
  assert.deepEqual(chatOther(chat(), 'a'), { uid: 'm', dogName: 'Mochi' });
});

test('chat: what counts as new', () => {
  const msg = { id: 'x', uid: 'a', dogName: 'Otis', text: 'Hi', createdAtMs: 300 };
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'm', 200), true);
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'a', 200), false);
  assert.equal(isChatNew(chat({ lastMessage: msg }), 'm', 300), false);
  assert.equal(isChatNew(chat(), 'm', 50), true);
  assert.equal(isChatNew(chat(), 'a', 50), false);
});

test('contact details, however they are spaced', () => {
  for (const t of ['(555) 123-4567', '+44 7911 123456', '5 5 5 1 2 3 4 5 6 7', '555.123.4567', 'call 5551234567',
    'www.example.com', 'me@example.com', 'https://x.y']) assert.equal(hasContactDetails(t), true, t);
  for (const t of ['meet 6:00-7:30', 'June 5 at 10', 'Sat 9am, $25 or best offer', '3 dogs, 2 leashes', 'Back 12/25',
    'Crate 24 x 18 in, 2 years old', 'Between 9:30 and 11:45 (ish)']) assert.equal(hasContactDetails(t), false, t);
});

test('a standing pick stops new answers, except on Found a Dog', () => {
  const g = { authorUid: 'a', uid: 'z', expiresAtMs: 10, closedAtMs: 0, claimed: false, pickedAtMs: 3, nowMs: 5, profileComplete: true, blocked: false };
  const taken = { ok: false, message: 'This one is already taken care of.' };
  assert.deepEqual(responseGate({ ...g, template: 'free_lend', kind: 'want' }), taken);
  assert.deepEqual(responseGate({ ...g, template: 'sitter_swap', kind: 'help' }), taken);
  assert.deepEqual(responseGate({ ...g, template: 'found_dog', kind: 'mine' }), { ok: true, visibility: 'author' });
  assert.deepEqual(responseGate({ ...g, template: 'found_dog', kind: 'mine', claimed: true }), taken);
});

test('the pick button is named for the post', () => {
  assert.deepEqual((['free_lend', 'sitter_swap', 'found_dog'] as const).map(pickLabel),
    ['Pick who gets it', 'Pick a sitter swap', 'Pick the owner']);
});

const HOUR = H;
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // December 2026
const walk = (over: Record<string, unknown> = {}, id = 'p') => post({ template: 'walk_buddy', ...over }, id);

test('walk start problems and expiry', () => {
  const now = at(1, 9);
  assert.equal(walkStartProblem(now, now), 'Pick a time that hasn’t passed.');
  assert.equal(walkStartProblem(at(9, 8), now), null);
  assert.equal(walkStartProblem(at(9, 10), now), 'Walks can be planned up to 7 days ahead.');
  assert.equal(postExpiresAtMs('walk_buddy', now, at(1, 17)), at(1, 19));
  assert.equal(postExpiresAtMs('walk_buddy', now), now + 24 * HOUR);
  assert.equal(postExpiresAtMs('recommend', now), now + 7 * DAY);
});

test('walk fields', () => {
  const start = { template: 'walk_buddy', text: '', place: 'Zilker', startsAtMs: 5, localDate: '2026-12-01', localTime: '17:30' };
  assert.equal(validatePostFields(start).ok, true);
  assert.deepEqual(validatePostFields({ ...start, localTime: '5pm' }), { ok: false, message: 'Pick a day and a time.' });
  assert.deepEqual(validatePostFields({ ...start, startsAtMs: undefined, localDate: undefined, localTime: undefined }),
    { ok: false, message: 'Write a few words first.' });
  const onAsk = validatePostFields({ ...start, template: 'ask', text: 'Vet?' });
  assert.equal(onAsk.ok && onAsk.value.startsAtMs, undefined);
  const swap = validatePostFields({ template: 'sitter_swap', text: 'Fri night', place: '', swap: 'offer' });
  assert.equal(swap.ok && swap.value.swap, 'offer');
  const badSwap = validatePostFields({ template: 'sitter_swap', text: 'Fri night', place: '', swap: 'maybe' });
  assert.equal(badSwap.ok && badSwap.value.swap, undefined);
});

test('walk time words, groups and order', () => {
  const now = at(1, 9);
  const today = walk({ startsAtMs: at(1, 17, 30), localDate: '2026-12-01', localTime: '17:30' }, 't');
  const tomorrow = walk({ startsAtMs: at(2, 8), localDate: '2026-12-02', localTime: '08:00' }, 'm');
  const sat = walk({ startsAtMs: at(5, 9), localDate: '2026-12-05', localTime: '09:00' }, 's');
  assert.equal(walkWhen(today, now), 'Today 5:30 PM');
  assert.equal(walkWhen(tomorrow, now), 'Tomorrow 8:00 AM');
  assert.equal(walkWhen(sat, now), 'Sat 9:00 AM');
  assert.deepEqual([today, tomorrow, sat].map((p) => walkGroup(p, now)), ['Today', 'Tomorrow', 'This week']);
  assert.equal(clockLabel('00:15'), '12:15 AM'); assert.equal(clockLabel('x'), '');
  assert.equal(walkDayTime('2026-12-05', '09:00'), 'Sat 9:00 AM'); assert.equal(walkDayTime('2026-12-05', '9am'), '');
  assert.equal(tileDetail('walk_buddy', 3, 0, today, now), 'Next: Today 5:30 PM');
  assert.deepEqual(sortForList('walk_buddy', [sat, today, tomorrow], now).map((p) => p.id), ['t', 'm', 's']);
});

test('walks without a start time', () => {
  const now = at(1, 9);
  const old = walk({ createdAtMs: at(1, 7), expiresAtMs: at(2, 7) });
  assert.equal(walkStartMs(old), at(1, 7));
  assert.equal(walkGroup(old, now), 'Today');
  assert.equal(walkWhen(old, now), '');
  assert.equal(tileDetail('walk_buddy', 1, 1, old, now), '1 new');
});

test('sitter swap labels, asks, photos and tiles', () => {
  assert.equal(POST_TEMPLATES.recommend.label, 'Sniff Spots'); assert.equal(POST_TEMPLATES.walk_buddy.label, 'Walkies');
  assert.equal(responseLabel({ template: 'sitter_swap', swap: 'offer' }, 'help'), 'Yes please');
  assert.equal(responseLabel({ template: 'sitter_swap' }, 'help'), 'I can help');
  assert.equal(responseLine('help', 2, [], 'offer'), '2 neighbors say yes please');
  assert.equal(responseLine('help', 1, [], 'offer'), '1 neighbor says yes please');
  assert.equal(countsTowardLimit(post({ fromAsk: true })), false); assert.equal(countsTowardLimit(post()), true);
  assert.deepEqual(PHOTO_TEMPLATES, ['free_lend', 'found_dog']);
  assert.equal(tileDetail('recommend', 2, 0, undefined, 0, 12), '12 places · 2 asking');
  assert.equal(tileDetail('recommend', 0, 0, undefined, 0, 1), '1 place · 0 asking');
  assert.equal(tileDetail('recommend', 0, 0, undefined, 0, 0), 'Ask the first one');
  assert.equal(isTileEmpty('recommend', 0, 1), false); assert.equal(isTileEmpty('ask', 0), true);
  const picked = post({ template: 'free_lend', createdAtMs: 300, pickedAtMs: 310, chatId: 'c' }, 'picked');
  const free = post({ template: 'free_lend', createdAtMs: 200 }, 'free');
  assert.deepEqual(sortForList('free_lend', [picked, free], 1000).map((p) => p.id), ['free', 'picked']);
});

test('new post fields read safely', () => {
  const p = post({ startsAtMs: 'x', localDate: 5, localTime: '17:30', swap: 'maybe', photoUrl: 'https://p', fromAsk: 'yes' });
  assert.equal(p.startsAtMs, 0); assert.equal(p.localDate, undefined); assert.equal(p.localTime, '17:30');
  assert.equal(p.swap, undefined); assert.equal(p.photoUrl, 'https://p'); assert.equal(p.fromAsk, false);
  assert.equal(post({ swap: 'need', startsAtMs: 7 }).swap, 'need');
  assert.equal(post({ startsAtMs: 7 }).startsAtMs, 7);
});

// ── Updates ──

const U_NOW = 1_000_000_000;
const uPost = (id: string, over: Partial<CityPost> = {}): CityPost => ({
  ...toCityPost(id, { authorUid: 'me', authorDogName: 'Rosie', template: 'ask', createdAtMs: 1, expiresAtMs: U_NOW + DAY }),
  ...over,
});
const uSaid = (uid: string, dogName: string, createdAtMs: number) => ({ id: `r${createdAtMs}`, uid, dogName, text: 'hi', createdAtMs });
const uChat = (id: string, over: Partial<CityChat> = {}): CityChat => ({
  ...toCityChat(id, { postId: 'px', template: 'sitter_swap', posterUid: 'sam', posterDogName: 'Sam', pickedUid: 'me',
    pickedDogName: 'Rosie', memberUids: ['sam', 'me'], pickedAtMs: 1, expiresAtMs: U_NOW + DAY, postExpiresAtMs: U_NOW + DAY }),
  ...over,
});
const uJoined = (p: CityPost, over: Partial<JoinedPost> = {}): JoinedPost =>
  ({ post: p, kind: null, answeredAtMs: 0, repliedAtMs: 0, ...over });
const uRows = (over: Partial<Parameters<typeof updateRows>[0]> = {}) => updateRows(
  { uid: 'me', posts: [], answers: new Map(), joined: [], chats: [], blocked: new Set<string>(), seenAtMs: 0, seen: {}, nowMs: U_NOW, ...over });
const uHelpers = (...uids: string[]): CityAnswer[] => uids.map((uid, i) => ({ uid, kind: 'help', createdAtMs: 100 + i }));

test('joinedActivity merges answers and replies per post', () => {
  const m = joinedActivity(
    [{ postId: 'p1', kind: 'in', createdAtMs: 5 }, { postId: 'p2', kind: 'cheer', createdAtMs: 9 }],
    [{ postId: 'p1', createdAtMs: 8 }, { postId: 'p1', createdAtMs: 3 }]);
  assert.equal(m.size, 1);
  assert.deepEqual(m.get('p1'), { kind: 'in', answeredAtMs: 5, repliedAtMs: 8 });
});

test('updateRows: one row per type, newest first', () => {
  const swap = uPost('p2', { template: 'sitter_swap', swap: 'need' });
  const out = uRows({
    posts: [uPost('p1', { lastReply: uSaid('maya', 'Maya', 500) }), swap],
    answers: new Map([['p2', [{ uid: 'a', kind: 'help', createdAtMs: 400 }, { uid: 'b', kind: 'help', createdAtMs: 300 }]]]),
    joined: [uJoined(uPost('p3', { authorUid: 'dev', lastReply: uSaid('dev', 'Dev', 200) }), { repliedAtMs: 150 })],
    chats: [uChat('c1', { pickedAtMs: 250 }), uChat('c2', { pickedAtMs: 1, lastMessage: uSaid('sam', 'Sam', 100) })],
    seenAtMs: 250,
  });
  assert.deepEqual(out.map((r) => r.text), ['Maya replied to your post', '2 neighbors offered to sit Rosie',
    'You were picked by Sam', 'Dev replied after you', 'New message from Sam']);
  assert.deepEqual(out.map((r) => r.postId ?? r.chatId), ['p1', 'p2', 'c1', 'p3', 'c2']);
  assert.deepEqual(out.map((r) => r.unread), [true, true, false, false, false]);
  assert.equal(new Set(out.map((r) => r.key)).size, 5);
});

test('updateRows: answer wording per category', () => {
  const line = (over: Partial<CityPost>, kind: CityAnswer['kind'], n: number) => uRows({
    posts: [uPost('p', over)],
    answers: new Map([['p', ['a', 'b'].slice(0, n).map((uid) => ({ uid, kind, createdAtMs: 5 }))]]),
  })[0]?.text;
  const claimed = { pickedAtMs: 1 };
  for (const [over, kind, one, two] of [
    [{ template: 'sitter_swap', swap: 'need', ...claimed }, 'help', '1 neighbor offered to sit Rosie', '2 neighbors offered to sit Rosie'],
    [{ template: 'sitter_swap', swap: 'offer', ...claimed }, 'help', '1 neighbor says yes please', '2 neighbors say yes please'],
    [{ template: 'free_lend', ...claimed }, 'want', '1 dog would like it', '2 dogs would like it'],
    [{ template: 'walk_buddy' }, 'in', '1 neighbor in for your walk', '2 neighbors in for your walk'],
    [{ template: 'found_dog', ...claimed }, 'mine', '1 neighbor answered about the dog you found', '2 neighbors answered about the dog you found'],
  ] as const) {
    assert.equal(line(over, kind, 1), one);
    assert.equal(line(over, kind, 2), two);
  }
});

test('updateRows: blocked latest reply or message gives no row', () => {
  const bad = uSaid('x', 'Xo', 500);
  assert.deepEqual(uRows({
    blocked: new Set(['x']),
    posts: [uPost('p1', { lastReply: bad })],
    joined: [uJoined(uPost('p2', { authorUid: 'dev', lastReply: bad }), { repliedAtMs: 1 }),
      uJoined(uPost('p3', { authorUid: 'x', lastReply: uSaid('dev', 'Dev', 500) }), { repliedAtMs: 1 })],
    chats: [uChat('c1', { lastMessage: bad }), uChat('c2', { posterUid: 'x' })],
  }), []);
});

test('updateRows: anonymous and blocked answerers make no row', () => {
  assert.deepEqual(uRows({
    blocked: new Set(['x']),
    posts: [uPost('p1'), uPost('p2', { template: 'sitter_swap', pickedAtMs: 1 })],
    answers: new Map([
      ['p1', [{ uid: 'a', kind: 'same', createdAtMs: 5 }]],
      ['p2', [{ uid: 'b', kind: 'seen', createdAtMs: 5 }, { uid: 'x', kind: 'help', createdAtMs: 6 }, ...uHelpers('me')]],
    ] as Array<[string, CityAnswer[]]>),
  }), []);
});

test('updateRows: nothing after your own reply or answer', () => {
  const p = uPost('p', { authorUid: 'dev', lastReply: uSaid('dev', 'Dev', 200) });
  assert.deepEqual(uRows({ joined: [uJoined(p, { repliedAtMs: 201 })] }), []);
  assert.deepEqual(uRows({ joined: [uJoined(p, { kind: 'in', answeredAtMs: 201 })] }), []);
  assert.equal(uRows({ joined: [uJoined(p, { kind: 'in', answeredAtMs: 1 })] })[0].text, 'Dev replied on a post you answered');
  assert.deepEqual(uRows({ posts: [uPost('mine', { lastReply: uSaid('me', 'Rosie', 5) })] }), []);
});

test('updateRows: closed, expired and ended items give no row', () => {
  const lastReply = uSaid('dev', 'Dev', 200);
  assert.deepEqual(uRows({
    posts: [uPost('p1', { lastReply, closedAtMs: U_NOW - 1 }), uPost('p2', { lastReply, expiresAtMs: U_NOW })],
    joined: [uJoined(uPost('p3', { authorUid: 'dev', lastReply, closedAtMs: U_NOW - 1 }), { repliedAtMs: 1 })],
    chats: [uChat('c1', { expiresAtMs: U_NOW, lastMessage: lastReply }), uChat('c2', { endedAtMs: 1 })],
  }), []);
});

test('updateRows: pick waiting stays unread', () => {
  const swap = (over: Partial<CityPost>) => uRows({
    posts: [uPost('p', { template: 'sitter_swap', swap: 'need', responseCounts: { help: 1 }, ...over })],
    answers: new Map([['p', uHelpers('a')]]), seenAtMs: U_NOW,
  })[0];
  assert.equal(swap({}).unread, true);
  assert.match(swap({}).text, / · Pick waiting$/);
  assert.equal(swap({ pickedAtMs: 1 }).unread, false);
});

test('updateRows: chat with messages shows only New message', () => {
  const out = uRows({ chats: [uChat('c', { lastMessage: uSaid('sam', 'Sam', 100) })] });
  assert.deepEqual(out.map((r) => r.kind), ['message']);
  assert.deepEqual(uRows({ chats: [uChat('c', { lastMessage: uSaid('me', 'Rosie', 100) })] }), []);
});

test('tileLabel: says the new count when the detail line replaces it', () => {
  assert.equal(tileLabel('Walks', 2, 'Next: Sat', 1), 'Walks, 2 posts, Next: Sat, 1 new');
  assert.equal(tileLabel('Ask', 1, '1 new', 1), 'Ask, 1 post, 1 new');
  assert.equal(tileLabel('Ask', 3, 'Nothing new', 0), 'Ask, 3 posts, Nothing new');
  assert.equal(tileLabel('Sniff Spots', undefined, '', 0), 'Sniff Spots');
});

test('updateRows: a blocked answer of the pick kind is no pick waiting', () => {
  const rows = uRows({
    posts: [uPost('p', { template: 'found_dog', responseCounts: { mine: 1, seen: 1 } })],
    answers: new Map([['p', [
      { uid: 'blocked', kind: 'mine', createdAtMs: 5 },
      { uid: 'a', kind: 'seen', createdAtMs: 6 },
    ]]]),
    blocked: new Set(['blocked']),
    seenAtMs: U_NOW,
  });
  // The stored 'seen' answer is from before that answer was dropped: no row at all.
  assert.deepEqual(rows, []);
});


test('past posts: author keeps them 30 days, without place or walk time', () => {
  const ended = { expiresAtMs: 1000 };
  assert.equal(isPastPost(ended, 999), false);
  assert.equal(isPastPost(ended, 1000), true);
  assert.equal(isPastPost(ended, 1000 + PAST_KEPT_MS), false);
  // A closed post is still the neighbors' to see for a day.
  assert.equal(isPastPost({ expiresAtMs: 1000, closedAtMs: 1000 }, 1000 + DAY - 1), false);

  const walk = { template: 'walk_buddy', text: walkDayTime('2026-12-05', '09:00'), place: 'Zilker', startsAtMs: 5, localDate: '2026-12-05', localTime: '09:00' };
  assert.deepEqual(pastPostData(walk), { template: 'walk_buddy', text: '', place: '', past: true });
  assert.equal(pastPostData({ ...walk, text: 'Bring water' }).text, 'Bring water');
  assert.equal(toCityPost('p', pastPostData(walk)).past, true);

  const own = splitOwnPosts([
    toCityPost('live', { template: 'ask', expiresAtMs: 2000, activityAtMs: 1 }),
    toCityPost('old', { template: 'ask', expiresAtMs: 100 }),
    toCityPost('old', { template: 'ask', expiresAtMs: 100 }),
    toCityPost('newer', { template: 'ask', expiresAtMs: 200 }),
  ], 1000);
  assert.deepEqual([own.posts.map((p) => p.id), own.past.map((p) => p.id)], [['live'], ['newer', 'old']]);
});

test('the reply button names a count only when no block could skew it', () => {
  assert.equal(replyButtonLabel(0, false, false), 'Reply');
  assert.equal(replyButtonLabel(1, false, false), '1 reply');
  assert.equal(replyButtonLabel(3, false, true), '3 replies');
  assert.equal(replyButtonLabel(3, true, false), 'Reply');
  assert.equal(replyButtonLabel(0, false, true), 'See replies');
});

test('card answers: one in the bar, Heads Up on its own row, Cheer once closed', () => {
  const live = { claimed: false, pickedAtMs: 0, closedAtMs: 0 };
  const other = { own: false, past: false, mine: null };
  assert.deepEqual(cardAnswers({ ...other, post: { ...live, template: 'ask' } }), { row: [], pink: 'same' });
  assert.deepEqual(cardAnswers({ ...other, post: { ...live, template: 'found_dog' } }), { row: [], pink: 'mine' });
  assert.deepEqual(cardAnswers({ ...other, post: { ...live, template: 'heads_up' } }), { row: ['seen', 'all_clear'], pink: null });
  assert.deepEqual(cardAnswers({ ...other, post: { ...live, template: 'recommend' } }), { row: [], pink: null });
  assert.deepEqual(cardAnswers({ ...other, own: true, post: { ...live, template: 'heads_up' } }), { row: [], pink: null });
  assert.deepEqual(cardAnswers({ ...other, post: { ...live, template: 'recommend', closedAtMs: 5 } }), { row: [], pink: 'cheer' });
  const picked = { ...live, template: 'free_lend' as const, pickedAtMs: 3 };
  assert.deepEqual(cardAnswers({ ...other, post: picked }), { row: [], pink: null });
  assert.deepEqual(cardAnswers({ ...other, mine: 'want', post: picked }), { row: [], pink: 'want' });
  // A stored 'seen' on Found a Dog, from before it was dropped.
  assert.deepEqual(cardAnswers({ ...other, mine: 'seen', post: { ...live, template: 'found_dog' } }), { row: [], pink: 'mine' });
  assert.equal(responseLabel({ template: 'found_dog' }, 'seen'), '');
  assert.equal(responseLabel({ template: 'ask' }, 'same'), 'Me too');
  assert.equal(responseLabel({ template: 'heads_up' }, 'seen'), 'Saw it too');
});

test('updateRows: a row clears once its own post is opened, others stay', () => {
  const out = uRows({
    posts: [uPost('a', { lastReply: uSaid('maya', 'Maya', 100) }), uPost('b', { lastReply: uSaid('maya', 'Maya', 100) })],
    seen: { a: 150 },
  });
  assert.deepEqual(Object.fromEntries(out.map((r) => [r.postId, r.unread])), { a: false, b: true });
});

test('updateRows: activity before the old Updates visit stays read', () => {
  const out = uRows({ posts: [uPost('a', { lastReply: uSaid('maya', 'Maya', 100) })], seenAtMs: 200 });
  assert.equal(out[0].unread, false);
});

const uWaiting = () => uPost('w', { template: 'free_lend', responseCounts: { want: 1 }, lastReply: uSaid('maya', 'Maya', 50) });
const uWant = new Map<string, CityAnswer[]>([['w', [{ uid: 'a', kind: 'want', createdAtMs: 40 }]]]);

test('updateRows: a waiting pick stays new after opening', () => {
  const rows = uRows({ posts: [uWaiting()], answers: uWant, seen: { w: U_NOW } });
  assert.deepEqual(rows.filter((r) => r.unread).map((r) => [r.kind, r.waiting]), [['answers', true]]);
});

test('newLines: one per post, waiting first', () => {
  const lines = newLines(uRows({
    posts: [uWaiting()], answers: uWant,
    chats: [uChat('c', { lastMessage: uSaid('sam', 'Sam', 900) })],
  }));
  assert.deepEqual(lines.map((r) => [r.postId ?? r.chatId, r.waiting]), [['w', true], ['c', false]]);
});

test('newLines: a blocked member makes no line', () => {
  assert.deepEqual(newLines(uRows({ posts: [uPost('a', { lastReply: uSaid('x', 'Xo', 100) })], blocked: new Set(['x']) })), []);
});

test('markSeen sets the id and drops entries older than 60 days', () => {
  const now = 61 * DAY;
  assert.deepEqual(markSeen({ old: 0, recent: now - DAY }, 'p', now), { recent: now - DAY, p: now });
});

const live = (id: string, over: Partial<CityPost> = {}) => uPost(id, { authorUid: 'dev', ...over });

test('pinnedSafety: the 3 newest live safety posts that are not blocked or closed, yours included', () => {
  const posts = [
    ...[1, 2, 3, 4].map((n) => live(`h${n}`, { template: n % 2 ? 'heads_up' : 'found_dog', createdAtMs: n })),
    live('mine', { template: 'heads_up', authorUid: 'me', createdAtMs: 9 }),
    live('bad', { template: 'heads_up', authorUid: 'x', createdAtMs: 9 }),
    live('shut', { template: 'heads_up', closedAtMs: 5, createdAtMs: 9 }),
    live('chat', { template: 'ask', createdAtMs: 9 }),
  ];
  assert.deepEqual(pinnedSafety(posts, new Set(['x']), U_NOW).map((p) => p.id), ['mine', 'h4', 'h3']);
});

test('orderOwnPosts: waiting for a pick, then unseen, then newest', () => {
  const posts = [uPost('plain', { createdAtMs: 9 }), uPost('unseen', { createdAtMs: 2 }),
    uPost('waiting', { template: 'free_lend', responseCounts: { want: 1 }, createdAtMs: 1 })];
  assert.deepEqual(orderOwnPosts(posts, new Set(['unseen']), U_NOW).map((p) => p.id), ['waiting', 'unseen', 'plain']);
});

test('cardActions: one next step, the rest behind the menu', () => {
  const own = { own: true, past: false, picked: false };
  assert.deepEqual(cardActions({ ...own, post: uPost('a') }), { next: 'answered', more: ['close', 'delete'] });
  assert.deepEqual(cardActions({ ...own, post: uPost('f', { template: 'free_lend' }) }), { next: 'pick', more: ['close', 'delete'] });
  assert.deepEqual(cardActions({ ...own, picked: true, post: uPost('f', { template: 'free_lend', chatId: 'c' }) }),
    { next: 'chat', more: ['gifted', 'repick', 'close', 'delete'] });
  assert.deepEqual(cardActions({ ...own, past: true, post: uPost('a') }), { next: null, more: ['delete'] });
  assert.deepEqual(cardActions({ ...own, post: uPost('a', { closedAtMs: 5 }) }), { next: null, more: ['delete'] });
  assert.deepEqual(cardActions({ ...own, own: false, post: uPost('a') }), { next: null, more: ['report'] });
});

test('the found-dog category reads Found a Dog', () => {
  assert.equal(POST_TEMPLATES.found_dog.label, 'Found a Dog');
});

test('a post is read up to when its replies loaded, so a later reply stays new', () => {
  const rows = uRows({ posts: [uPost('a', { lastReply: uSaid('maya', 'Maya', 150) })], seen: markSeen({}, 'a', readUpTo(100, [90])) });
  assert.equal(rows[0].unread, true);
});

test('a reply that was shown counts as read even if this clock runs behind', () => {
  assert.equal(readUpTo(100, [50, 130]), 130);
  assert.equal(readUpTo(100, []), 100);
});

test('markSeen never moves a read time back', () => {
  assert.deepEqual(markSeen({ a: 200 }, 'a', 100), { a: 200 });
});

test('briefLine keeps a walk’s time and place beside its note', () => {
  assert.equal(briefLine('Today 5:00 PM', 'Zilker Park', 'Bring water'), 'Today 5:00 PM · Zilker Park — Bring water');
  assert.equal(briefLine('Today 5:00 PM', 'Zilker Park', ''), 'Today 5:00 PM · Zilker Park');
  assert.equal(briefLine('Today 5:00 PM', '', ''), 'Today 5:00 PM');
  assert.equal(briefLine('', 'Zilker Park', 'Loose dog'), 'Loose dog');
});

test('grid order and its new total', () => {
  assert.deepEqual(GRID_ORDER, ['all', 'walk_buddy', 'free_lend', 'sitter_swap', 'mine', 'ask', 'heads_up', 'found_dog']);
  const tile = (newCount: number) => ({ count: newCount, newCount });
  const byTemplate = { walk_buddy: tile(1), free_lend: tile(0), sitter_swap: tile(2), ask: tile(0), heads_up: tile(0), found_dog: tile(0), recommend: tile(5) };
  assert.equal(gridNewTotal({ all: 8, byTemplate }), 3);
  assert.equal(gridNewTotal(null), 0);
});

test('All: three pins including own, none repeated, newest first, nothing closed', () => {
  const safety = [1, 2, 3, 4].map((n) => live(`s${n}`, { template: 'heads_up', authorUid: n === 4 ? 'me' : 'a', createdAtMs: n * 10 }));
  const rest = [live('old', { createdAtMs: 1 }), live('shut', { closedAtMs: 5, createdAtMs: 99 }), live('fresh', { createdAtMs: 35 })];
  const got = allFeed([...rest, ...safety], safety, new Set(), U_NOW);
  assert.deepEqual(got.pinned.map((p) => p.id), ['s4', 's3', 's2']);
  assert.deepEqual(got.rest.map((p) => p.id), ['fresh', 's1', 'old']);
});

test('walk tabs sort soonest first and open on the first non-empty', () => {
  const tomorrow = U_NOW + DAY;
  const walk = (id: string, startsAtMs: number) => live(id, { template: 'walk_buddy', startsAtMs, expiresAtMs: startsAtMs + DAY });
  const tabs = feedTabs('walk_buddy', [walk('late', tomorrow + 1000), walk('early', tomorrow)], U_NOW);
  assert.deepEqual(tabs.map((t) => t.label), ['Today', 'Tomorrow', 'This week']);
  assert.deepEqual(tabs[1].posts.map((p) => p.id), ['early', 'late']);
  assert.equal(openingTab(tabs), 'Tomorrow');
  assert.equal(openingTab(feedTabs('walk_buddy', [], U_NOW)), 'Today');
});

test('sitter tabs: no choice counts as in need', () => {
  const tabs = feedTabs('sitter_swap', [live('x', { template: 'sitter_swap' }), live('y', { template: 'sitter_swap', swap: 'offer' })], U_NOW);
  assert.deepEqual(tabs.map((t) => [t.label, t.posts.map((p) => p.id)]), [['In need', ['x']], ['Can help', ['y']]]);
});

test('new lines are counted per My Barks tab', () => {
  const kinds = ['reply_yours', 'answers', 'reply_joined', 'message', 'picked'] as const;
  assert.deepEqual(newByTab(kinds.map((kind) => ({ kind }) as UpdateRow)), { mine: 2, rebarks: 1, private: 2 });
  assert.equal(filterTitle('all'), 'All barks');
  assert.equal(filterTitle('free_lend'), 'Up for Grabs');
});

test('recommendation posts are not Neighbarkhood posts', () => {
  assert.equal(isNeighbarkhoodPost({ template: 'recommend' }), false);
  assert.equal(POST_TEMPLATE_KEYS.filter((template) => isNeighbarkhoodPost({ template })).length, POST_TEMPLATE_KEYS.length - 1);
  assert.deepEqual(visiblePosts([live('r', { template: 'recommend' }), live('a', { template: 'ask' })], new Set(), U_NOW).map((p) => p.id), ['a']);
});

test('Past Barks shows a just-closed walk without its time or meeting place', () => {
  const walk = live('w', { template: 'walk_buddy', place: 'Zilker Park', startsAtMs: U_NOW, localDate: '2026-01-02', localTime: '19:00', text: 'Slow pace', closedAtMs: U_NOW });
  const view = asPastView(walk);
  assert.deepEqual([view.place, view.startsAtMs, view.localDate, view.localTime, view.text, view.past], ['', undefined, undefined, undefined, 'Slow pace', undefined]);
});
