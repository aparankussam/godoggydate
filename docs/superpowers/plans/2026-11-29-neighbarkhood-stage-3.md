# Neighbarkhood Stage 3: replies, endings, Mine and notifications

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every post takes public text replies, every post has a one-tap ending its poster controls, closed posts show for a day with an outcome line and Cheer, Mine collects the member's own things, and the poster and followers are told when someone answers.

**Architecture:** Replies live at `cityPosts/{postId}/cityReplies/{replyId}`, written only by a new `replyCityPost` callable that runs the filter, contact check, gate and daily quota in one transaction and keeps `replyCount`, `lastReply` and `activityAtMs` on the post. Endings extend `updateCityPost`: a close sets `closedAtMs` and `outcome` and also sets `expiresAtMs = now`, so older builds hide it and the existing 24-hour cleanup grace is the 24-hour closed card. Cheer is one more one-tap kind, allowed only on closed posts. Pure rules stay in `shared/cityFeed.ts` (mirrored); both apps get a reply list, ending controls, a closed card and a Mine screen built from `PostCard`.

**Tech Stack:** Firestore, Cloud Functions v1 (TypeScript), Expo Router (React Native), Next.js App Router, `node --test`, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-29-neighbarkhood-conversations-design.md` (sections 5, 6 closing parts, 7, 10, 11). Stage 1 plan: `docs/superpowers/plans/2026-11-29-neighbarkhood-stage-1.md`.

## Scope

In: text replies on all types, walk quick replies, "Same question" follow, poster removes a reply, endings (Close, Delete, Got my answer, All clear, Cancel walk), the closed card with outcome line and Cheer, Mine (Your posts, You're in) and its front-screen row, notifications below, report and block on replies, reply limits, Latest showing replies and closes, All ordered by newest activity, and four stage-1 fixes.

Not in stage 3: picking, private chat, "Gifted to …", "Sorted", "Reunited", "Pick who gets it", the Private chats section of Mine, the "pick waiting" mark on the Mine row (stage 4); dog card (stage 2); two views, Sniff Spots category and "We go to [place]", walk day/time form and walk ordering (stage 5). **The "walk starts in an hour" reminder moves to stage 5**: walks have no start time until the stage 5 form.

Order of build is 3, 4, 2, 5 on this branch, released together. Stage-1 iPhone builds and older builds must keep working against the stage 3 server.

## Rulings on gaps in the spec

1. **After-write moderation.** Replies are written only by `replyCityPost`, which runs `checkContent` and the contact check before the write, so an `onCreate` trigger like `onPackDayMessageCreated` would re-run the same filter on text it already passed. No trigger; instead reports on a post or reply snapshot it into `safetyEvidence` (Task 3).
2. **Activity.** `activityAtMs` moves on post, reply and close only (the three things Latest names). One-taps do not reorder All; they set `answeredAtMs`, which Mine uses for "new".
3. **Cheer** is response kind `cheer` on a closed post. It replaces the member's earlier one-tap, which no longer matters once the post is closed.
4. **Older builds' "Mark claimed"** (`action: 'claim'`) closes with outcome `closed` ("Closed"); "Gifted to …" needs a pick (stage 4).
5. **Followers** are members with any one-tap on the post plus earlier repliers. They get a `social` push at most once an hour per post, on top of the 2-a-day cap.
6. **"Might be mine"** pushes skip the hourly per-post gate but are limited to 2 a day per member per post.
7. **Posts live at release have no `activityAtMs`** and would drop out of the All query. The hourly cleanup fills it from `createdAtMs` on live posts (a derived field, not a data move). Remove after 14 days.
8. **"Got my answer"** also applies to `recommend` (a Sniff Spots request), ahead of the stage 5 relabel.
9. **Mine "new"** uses one seen time per device, set when Mine opens.
10. **Answer rate limit:** 60 one-tap changes a day per member (cheers included). Removing an answer is never limited, so a member can always withdraw.

## Global Constraints

- Both apps: `mobile/` and `web/` ship the same behavior.
- `shared/cityFeed.ts` and `firebase/functions/src/cityFeedRules.ts` stay byte-identical from `export type PostTemplate` down; `shared/cityFeed.ts` has no imports.
- Clients never write `cityPosts` or anything under it.
- Text replies: public to the city, up to 280 characters, content filter plus the links-and-contact check posts use, 20 a day per member.
- Who can reply or one-tap: any member with a complete dog profile. Posting keeps its stricter rule.
- Blocking either way: neither sees the other's posts, replies or names; neither can reply to or answer the other's post.
- A closed post shows for 24 hours as a small card with an outcome line and the Cheer count above the post's text, then is removed. Outcome lines: "Answered", "All clear", "Closed", "Cancelled".
- Pushes: replies and one-taps on your post are `direct`, first one then at most one an hour per post; "Might be mine" `direct`; walk cancelled `reminder`; follower replies and "ends tomorrow" `social` (capped). Every post push carries `{ type: 'cityPost', postId, link: 'https://godoggydate.com/app/pack/post/{postId}' }`.
- Stage-1 and older builds keep working: `createCityPost`, `updateCityPost` (`claim`, `delete`) and `respondCityPost` accept today's payloads; a closed post has `expiresAtMs <= now`.
- One pink action per screen. Glyphs, not emoji, in new UI. Touch targets at least 44px, labels on every control, selected state on toggles.
- No deploy of rules, indexes, functions or either app without the owner's go-ahead.

## Review Focus

1. A reply or one-tap sent while the post is being closed, deleted or expiring: refused with a clear message, no orphan reply, counts never negative (Task 2 test `refuses closed posts`, Task 3 `delete removes replies`).
2. A double tap on Send: one reply. The client guards with a ref, as `PostCard.answer` does (Tasks 6 and 8, manual check listed in each).
3. The newest reply is by a blocked member: no preview line and no Latest row for it, and their reply is not listed (Task 1 test `latest activity`, Tasks 6 and 8).
4. The poster removes the newest or only reply: `replyCount` and `lastReply` fall back to the one before, or none (Task 2 test `removeCityReply`).
5. An older build looking at a closed post: it is hidden, not shown as live and answerable; its "Mark claimed" still works (Task 3 test `claim from older builds`).

---

### Task 1: Shared rules for replies, endings, cheer, activity and Mine

**Files:**
- Modify: `shared/cityFeed.ts` (extend; body copied to `firebase/functions/src/cityFeedRules.ts`)
- Test: `shared/cityFeed.test.ts`

**Interfaces — Produces:**

```ts
// CITY_FEED_LIMITS gains:
maxRepliesPerDay: 20, maxAnswersPerDay: 60, postPushGapMs: 60 * 60 * 1000,

export type ResponseKind = 'in' | 'want' | 'help' | 'same' | 'seen' | 'all_clear' | 'mine' | 'cheer';
// responseGate input gains `closedAtMs: number` (0 when open). Order: own post, blocked,
// then kind 'cheer' -> ok/visibility 'none' only if closed under 24h ago,
// else "You can cheer once a post has ended."; then closedAtMs > 0 -> "This post has ended.";
// then the stage-1 checks unchanged.
// responseLine('cheer', n): "1 cheer" / "3 cheers".

export type PostOutcome = 'answered' | 'all_clear' | 'closed' | 'cancelled'; // stage 4 adds gifted, sorted, reunited
export type CloseAction = 'close' | 'answered' | 'all_clear' | 'cancel' | 'claim'; // 'claim' = older builds
export type EndingAction = Exclude<CloseAction, 'claim'> | 'delete';
export const CLOSED_SHOWN_MS = 24 * 60 * 60 * 1000;
export function closeOutcome(template: PostTemplate, action: CloseAction): PostOutcome | null;
export function outcomeLine(outcome: PostOutcome): string;
export function mainEnding(template: PostTemplate): 'answered' | 'all_clear' | null;
export function moreEndings(template: PostTemplate): EndingAction[];
export const ENDINGS: Record<EndingAction, { label: string; title: string; body: string; confirm: string }>;
export function isPostShown(post: { expiresAtMs: number; closedAtMs?: number }, nowMs: number): boolean;
// visiblePosts now filters with isPostShown instead of isPostLive.

export const QUICK_REPLIES = ['On my way', 'Running late', 'Next time!'] as const;
export function validateReply(text: unknown): { ok: true; value: string } | { ok: false; message: string };
export function replyGate(input: { expiresAtMs: number; closedAtMs: number; claimed: boolean; nowMs: number;
  profileComplete: boolean; blocked: boolean }): { ok: true } | { ok: false; message: string };

export interface LastReply { id: string; uid: string; dogName: string; text: string; createdAtMs: number }
export type CityReply = LastReply;
export function toCityReply(id: string, data: Record<string, unknown>): CityReply;
// CityPost gains: activityAtMs (default createdAtMs), answeredAtMs (0), closedAtMs (0),
// outcome?: PostOutcome, replyCount (0), lastReply?: LastReply. toCityPost reads them.

export function latestActivity(post: CityPost, blocked: ReadonlySet<string>):
  { kind: 'posted' | 'replied' | 'closed'; actorUid: string; actorName: string; text: string } | null;
export function activityLine(kind: 'posted' | 'replied' | 'closed', name: string): string;
export function isMineNew(post: CityPost, uid: string, seenAtMs: number): boolean;
export function sortForList(template: PostTemplate | 'all', posts: CityPost[], nowMs: number): CityPost[];
export function subtractBlocked(counts: CategoryCounts, blockedPosts: CityPost[],
  seen: Partial<Record<PostTemplate, number>>, nowMs: number): CategoryCounts;
export function shorten(text: string, max: number): string; // by code point, adds "…"; tileDetail uses it
```

Exact copy for `ENDINGS` (`confirm` is the confirm button; every dialog's other button is "Not now"):

| Action | label | title | body | confirm |
|---|---|---|---|---|
| `answered` | Got my answer | Got your answer? | The post closes and shows as Answered for a day. | Close it |
| `all_clear` | All clear | All clear? | The post closes and shows as All clear for a day. | Close it |
| `close` | Close | Close this post? | It shows as Closed for a day, then it’s gone. | Close it |
| `cancel` | Cancel walk | Cancel this walk? | Everyone who’s in will be told. | Cancel walk |
| `delete` | Delete | Delete this post? | Its replies go with it. This can’t be undone. | Delete |

Rules the tests pin: `latestActivity` is `closed` when `closedAtMs >= activityAtMs` (text = outcome line), else `replied` when `lastReply.createdAtMs >= activityAtMs`, else `posted`; null when the actor is blocked. `isMineNew` is true when `activityAtMs > seen` and the actor is not `uid`, or when `uid` wrote the post and `answeredAtMs > seen`. `sortForList`: `all` by `activityAtMs` desc; `ask` puts live posts with `replyCount === 0` first, then the rest by `activityAtMs` desc; every other template by `createdAtMs` desc; closed posts last in every list except `all`.

- [ ] **Step 1: Write the failing tests.** Add `closedAtMs: 0` to the existing `base` object. Then:

```ts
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
  assert.equal(responseGate({ ...c, closedAtMs: 4, uid: 'a' }).ok, false);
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
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: reply }), 'a', 200), true);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: reply }), 'a', 300), false);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: { ...reply, uid: 'a' } }), 'a', 200), false);
  assert.equal(isMineNew(post({ answeredAtMs: 250 }), 'a', 200), true);
  assert.equal(isMineNew(post({ answeredAtMs: 250 }), 'm', 200), false);
  assert.equal(isMineNew(post({ activityAtMs: 300, lastReply: { ...reply, uid: 'z' } }), 'm', 200), true);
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
```

- [ ] **Step 2: Run, expect failure** — `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts` fails on the missing exports.
- [ ] **Step 3: Implement** the interfaces in `shared/cityFeed.ts`; copy the body to `cityFeedRules.ts`.
- [ ] **Step 4: Run, expect pass** (including `functions mirror matches shared/cityFeed.ts`). `cd firebase/functions && npm run build` exits 0 (the gate's new field breaks `respondCityPost` until Task 2: pass `closedAtMs: Number(post.closedAtMs ?? 0)` there now).
- [ ] **Step 5: Commit** — `git commit -m "feat: shared rules for replies, endings and cheer"`

### Task 2: Server: replies, cheer, quotas and response pushes

**Files:**
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/index.ts:2416`
- Create: `firebase/tests/functions/cityFeed.test.mjs`
- Modify: `firebase/tests/package.json` (script `"test:functions": "node --test --test-concurrency=1 ./functions/*.test.mjs"`), `firebase/tests/README.md` (one line on running it)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - callable `replyCityPost({ postId: string, text: string }) => { replyId: string }`
  - callable `removeCityReply({ postId: string, replyId: string }) => { ok: true }` (post author only)
  - `respondCityPost` accepts `kind: 'cheer'`
  - `export async function deleteCityReply(db: Firestore, postId: string, replyId: string): Promise<boolean>` (used by Task 3)
  - doc `cityPosts/{postId}/cityReplies/{replyId}` = `{ uid, dogName, text, postId, createdAtMs }`
  - post fields: `replyCount`, `lastReply` (`LastReply`), `activityAtMs`, `answeredAtMs`, `pushedAtMs`, `followersPushedAtMs`; `createCityPost` writes `activityAtMs: now`
  - doc `cityQuotas/{uid}_{pushDayKey(now)}` = `{ uid, day, replies, answers }` (no client rule)

- [ ] **Step 1: Write the emulator harness and failing tests** in `firebase/tests/functions/cityFeed.test.mjs`. Project `demo-godoggydate`; client SDK with `connectAuthEmulator(auth, 'http://127.0.0.1:9099')` and `connectFunctionsEmulator(fns, '127.0.0.1', 5001)`; members made with `createUserWithEmailAndPassword` on random emails; seed with `initializeTestEnvironment({ projectId: 'demo-godoggydate', firestore: { host, port } })` + `withSecurityRulesDisabled`, using fresh random ids per test (never `clearFirestore`, the app may share this emulator). Helper `completeDog(city)` returns a dog doc that passes `isCompleteDog` (3 photos, name, breed, age, sex, size, energyLevel, one temperament, city and state). Helper `livePost(authorUid, over)` writes a `cityPosts` doc. Tests:
  - `replyCityPost saves a reply, counts it and moves the post up`: reply "See you there" → reply doc exists with `dogName`; post `replyCount === 1`, `lastReply.text === 'See you there'`, `activityAtMs >= before`.
  - `replyCityPost refuses closed posts, links, blocked members and the 21st reply`: post with `closedAtMs` → "This post has ended."; text `call me 555 123 4567` → the contact message; `blocks/{author}/blocked/{replier}` seeded → "You can’t reply to this post."; `cityQuotas/{uid}_{day}` seeded `replies: 20` → "You’ve sent 20 replies today. Try again tomorrow."; no reply docs written in any case.
  - `poster is pushed on the first reply, then not again within the hour`: after reply 1 `pushedAtMs` set; after reply 2 it is unchanged.
  - `removeCityReply: only the poster, and the preview falls back`: two replies; replier calling it → `permission-denied`; poster removes the newer → `replyCount === 1`, `lastReply.id` is the older; removes the last → `replyCount === 0`, no `lastReply`.
  - `answers: 61st change of the day refused, removing always allowed`: quota seeded `answers: 60` → `respondCityPost('in')` fails "You’ve answered a lot today. Try again tomorrow."; with an answer already saved, `respondCityPost(null)` succeeds.
- [ ] **Step 2: Run, expect failure.** `export PATH=/opt/homebrew/opt/openjdk/bin:$PATH; (cd firebase/functions && npm run build) && firebase emulators:start --only auth,firestore,functions --project demo-godoggydate` in the background, then `cd firebase/tests && npm run test:functions`: fails (`replyCityPost` not found).
- [ ] **Step 3: Implement `replyCityPost`.** `validateReply`, then `CONTACT_PATTERN` (same message as posts) and `checkContent` (`CONTENT_FILTER_MESSAGE`). Read `dogs/{uid}` and `blockedSet(uid)` first. One transaction: `tx.getAll(postRef, quotaRef)`; missing post `not-found` "That post is gone."; `replyGate` failure `failed-precondition`; `replies >= maxRepliesPerDay` → `resource-exhausted` with the message above; write the reply, `quota.replies + 1` (merge), and on the post `replyCount: increment(1)`, `lastReply`, `activityAtMs: now`, plus `pushedAtMs: now` when the replier is not the author and `now - (pushedAtMs ?? 0) >= postPushGapMs`, plus `followersPushedAtMs: now` by the same rule. After commit, send what the transaction claimed:
  - poster, `direct`: title "New reply on your post", body `${dogName}: ${shorten(text, 100)}`
  - followers, `social`: distinct uids from `cityResponses` and `cityReplies` (up to 50), minus the replier, the author and anyone in the replier's `blockedSet`: title "New reply on a post you follow", same body.
  All with the Global Constraints `data`; failures logged, never thrown.
- [ ] **Step 4: Implement `deleteCityReply` and `removeCityReply`.** `deleteCityReply`: one transaction reading the post, the reply and the two newest replies (`orderBy('createdAtMs','desc').limit(2)`); deletes the reply, `replyCount: max(0, n - 1)`, `lastReply` = newest remaining or `FieldValue.delete()`; false if the reply was gone. `removeCityReply` checks `post.authorUid === uid` (`permission-denied`, "Only the poster can remove replies.").
- [ ] **Step 5: Extend `respondCityPost`.** Add `'cheer'` to `RESPONSE_KINDS`; pass `closedAtMs`; read the quota doc in the transaction and, for a non-null kind that changes the answer, refuse at `maxAnswersPerDay` or add 1. On a non-null kind set `answeredAtMs: now`. For a non-null kind other than `cheer`, claim `pushedAtMs` as in Step 3 and push the poster `direct`: title "New answer on your post", body `${dogName}: ${label}`. For `mine`, instead push whenever `claimPushSlot(db, \`mine_${postId}_${uid}\`, 'social', now)` allows: title "Someone may know this dog", body `${dogName} says the dog you found might be theirs.` Export `replyCityPost`, `removeCityReply` in `index.ts`.
- [ ] **Step 6: Run, expect pass**; `npm run build` exits 0.
- [ ] **Step 7: Commit** — `git commit -m "feat: replies, cheer and answer limits on the server"`

### Task 3: Server: endings, scheduled pushes, cleanup and report evidence

**Files:**
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/accountCleanup.ts:171-199`, `firebase/functions/src/index.ts` (`onReportCreated`, ~1585-1700)
- Test: `firebase/tests/functions/cityFeed.test.mjs`

**Interfaces:**
- Consumes: Tasks 1 and 2 (`closeOutcome`, `deleteCityReply`).
- Produces: `updateCityPost({ postId, action: CloseAction | 'delete' }) => { ok: true }`; post fields `closedAtMs`, `outcome`, `endingPushedAtMs`; `safetyEvidence/{reportId}.cityPost` and `.cityReply`.

- [ ] **Step 1: Write failing tests:**
  - `endings set the outcome and hide the post from older builds`: `answered` on ask → `outcome === 'answered'`, `closedAtMs` set, `claimed === true`, `expiresAtMs <= Date.now()`, `activityAtMs === closedAtMs`; `all_clear` on heads_up; `cancel` on walk_buddy → `cancelled`; `answered` on walk_buddy → `invalid-argument` "That doesn’t fit this post."; a second close leaves the first outcome; a non-author → `permission-denied`.
  - `claim from older builds closes the post`: `action: 'claim'` on free_lend → `outcome === 'closed'`.
  - `a closed post takes a cheer and no new answers`: after close, `respondCityPost('cheer')` → `responseCounts.cheer === 1`; `respondCityPost('same')` → "This post has ended."; `replyCityPost` → "This post has ended."
  - `delete removes replies too`: post with a reply and an answer, `delete` → no doc under `cityPosts/{id}`.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Implement endings** in `updateCityPost`. `delete` unchanged. Otherwise `closeOutcome(post.template, action)`; in a transaction: already closed → return ok; expired and not closed → `failed-precondition` "This post has already ended."; else update `{ claimed: true, closedAtMs: now, outcome, expiresAtMs: now, activityAtMs: now }`. For `cancel`, after commit push every `cityResponses` doc with `kind == 'in'` whose uid is not in the poster's `blockedSet`, kind `reminder`: title "Walk cancelled", body `${authorDogName}’s walk${place ? ` at ${place}` : ''} is off.`
- [ ] **Step 4: Hourly additions to `cleanupCityFeed`:**
  - delete `cityQuotas` with `day < pushDayKey(now - 2 * DAY_MS)`, as for `pushCounters`;
  - "ends tomorrow": posts with `expiresAtMs` in `(now + 22h, now + 24h]`, template `free_lend` or `sitter_swap`, no `closedAtMs`, no `endingPushedAtMs`: set `endingPushedAtMs`, then push the author `social`: title "Your post ends tomorrow", body `Is your ${label} post sorted? Close it, or let it run.`;
  - backfill: live posts (`expiresAtMs > now`) without `activityAtMs` get `activityAtMs = createdAtMs`. Mark it `// shortcut: fills posts made before stage 3; delete 14 days after release.`
- [ ] **Step 5: Account deletion.** After the answers block, delete the member's replies on others' posts: `collectionGroup('cityReplies').where('uid','==',uid)`, `deleteCityReply` for each, `dryRun` writes nothing, errors warned like the answers block.
- [ ] **Step 6: Report evidence.** In `onReportCreated`, when `report.postId` passes `isSafeDocId`, save `evidence.cityPost` (the post doc or null), and with a safe `messageId` also `evidence.cityReply` from `cityPosts/{postId}/cityReplies/{messageId}`. The alert's `where` reads `city post ${postId}` for these.
- [ ] **Step 7: Run tests, expect pass;** build exits 0.
- [ ] **Step 8: Commit** — `git commit -m "feat: post endings, ending pushes and reply cleanup"`

### Task 4: Rules and indexes

**Files:**
- Modify: `firestore.rules:708-724`, `firestore.indexes.json`
- Test: `firebase/tests/firestore.rules.test.mjs` (`describe('cityPosts')`)

**Interfaces — Produces:** signed-in members read `cityReplies`; a member lists their own answers across posts with `collectionGroup('cityResponses')` filtered `where('uid','==', me)`; no client writes to either; `cityQuotas` closed.

- [ ] **Step 1: Write failing tests:** `b` can `getDocs(collection(db, 'cityPosts/p1/cityReplies'))`; signed-out cannot; any client create, update or delete of a reply fails; `d` can `getDocs(query(collectionGroup(db, 'cityResponses'), where('uid','==','d')))`; the same query with `'c'` by `d` fails; an unfiltered collection-group list fails; `getDoc('cityQuotas/b_2026-11-29')` by `b` fails.
- [ ] **Step 2: Run** with the emulator up: `cd firebase/tests && npm test`. Expect the new allow cases to fail.
- [ ] **Step 3: Implement:** nested `match /cityReplies/{replyId} { allow read: if isSignedIn(); allow write: if false; }`; top-level `match /{path=**}/cityResponses/{uid} { allow read: if isSignedIn() && resource.data.uid == request.auth.uid; }` with a comment that it serves Mine. Index (`city` asc, `activityAtMs` desc) on `cityPosts`; `fieldOverrides` for `cityReplies.uid` like the `cityResponses` one.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat: rules and indexes for replies and Mine"`

### Task 5: Client data layer (both libs)

**Files:**
- Modify: `mobile/lib/cityFeed.ts`, `web/lib/cityFeed.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces (identical names in both libs):

```ts
updateCityPost(postId: string, action: EndingAction): Promise<void>        // widened; throws as today
replyCityPost(postId: string, text: string): Promise<string | null>          // error message or null
removeCityReply(postId: string, replyId: string): Promise<string | null>
loadReplies(postId: string, blocked: ReadonlySet<string>): Promise<CityReply[]> // oldest first, up to 100, blocked dropped
loadMine(uid: string, blocked: ReadonlySet<string>): Promise<{ posts: CityPost[]; joined: Array<{ post: CityPost; kind: ResponseKind }> }>
readMineSeen(): Promise<number>; markMineSeen(): void                         // key 'neighbarkhood.mineSeen'
loadLatestActivity(city: string, uid: string, blocked: ReadonlySet<string>): Promise<CityPost[]> // two posts
emitPostChanged(id: string, post: CityPost | null): void                      // null = gone
onPostChanged(fn: (id: string, post: CityPost | null) => void): () => void
```

- [ ] **Step 1: Implement.**
  - `loadPostsPage` with no `template` orders by `activityAtMs` desc (category pages keep `createdAtMs`).
  - `loadCategoryCounts`: after the counts, when `blocked` is not empty, query `where('city','==',city), where('authorUid','in', chunk)` in chunks of 30 and return `subtractBlocked(...)`. This fixes stage-1 tile counts that included blocked members.
  - `loadMine`: own posts `where('authorUid','==',uid)` filtered `isPostLive`; joined from `collectionGroup('cityResponses').where('uid','==',uid).limit(50)`, kind not `cheer`, each post read with `loadPost`, kept if live, not closed, and its author is not blocked.
  - `loadLatestActivity`: moves `loadLatest` out of both `FrontScreen`s; pages `loadPostsPage({ city, blocked })` until two posts have a non-null `latestActivity(post, blocked)` whose `actorUid !== uid`.
  - `emitPostChanged`/`onPostChanged`: a module-level `Set` of listeners.
  - Seen storage as `readSeen` does (AsyncStorage / `localStorage`, every access in try/catch).
- [ ] **Step 2: Verify** — `cd mobile && npx tsc --noEmit`; `cd web && npx tsc --noEmit`. Against the emulator, with a block seeded, the tile count drops by that member's live posts; `loadMine` returns a walk the member said "I'm in" to.
- [ ] **Step 3: Commit** — `git commit -m "feat: replies, Mine and activity order on the client"`

### Task 6: iPhone post card, replies and post screen

**Files:**
- Create: `mobile/components/neighbarkhood/Replies.tsx`
- Modify: `mobile/components/neighbarkhood/PostCard.tsx`, `mobile/app/pack/post/[id].tsx`

**Interfaces:**
- Consumes: Task 5.
- Produces: `<Replies post uid blocked canReply onChanged />` (`onChanged(post: CityPost)` gets the post with new `replyCount`/`lastReply`); `PostCard` calls `emitPostChanged` after every change it makes.

- [ ] **Step 1: `PostCard` changes.**
  - Under the answers: `"1 reply"` / `"3 replies"`, then `${lastReply.dogName}: ${shorten(lastReply.text, 80)}`, both hidden when the replier is blocked. A "Reply" `PaperButton` (icon `comment-outline`) opens `/pack/post/[id]`, not shown when `showWho` (the post screen).
  - Closed (`closedAtMs > 0`): a top strip with `outcomeLine(outcome)` in `type.strong`, then `responseLine('cheer', …)`, then the post text; the time line reads `Closed ${ago(closedAtMs)}`; the only one-tap is "Cheer" (toggle, `respondCityPost(id, 'cheer' | null)`, others only); no other answer buttons; own posts show only "Delete".
  - Own live post: the `mainEnding` button when there is one, and a "More" toggle (icon `dots-horizontal`, `accessibilityState.expanded`) that shows `moreEndings` buttons inline. Every ending opens `Alert.alert(ENDINGS[a].title, ENDINGS[a].body, [{ text: 'Not now', style: 'cancel' }, { text: ENDINGS[a].confirm, style: a === 'delete' ? 'destructive' : 'default', onPress }])`. "Mark claimed" goes away.
  - Use `isPostShown` where the screen used `isPostLive`.
- [ ] **Step 2: `Replies`.** Heading "Replies"; empty: "No replies yet. Say something nice."; each reply shows dog photo and name (`loadDogCards`, falling back to `dogName`), text and age; on others' replies "Report or block" (`openReportSheet({ reporterId: uid, targetUserId: r.uid, source: 'cityfeed', postId, messageId: r.id }, { name, onBlocked })`); on the poster's own post a "Remove" button on others' replies with `Alert.alert('Remove this reply?', undefined, [Not now, Remove (destructive)])`. Composer when `canReply` and the post is open: on walks, the `QUICK_REPLIES` as small `PaperButton`s that send at once; a `TextInput` (placeholder "Write a reply", `maxLength` 280, counter `${n}/280`) and a "Send" `PaperButton`. A `sendingRef` blocks a second send until the first returns; errors show in an `Alert`. Closed or expired: "Replies are closed." Profile incomplete: "Finish your dog’s profile to reply."
- [ ] **Step 3: Post screen.** Show closed posts (`isPostShown`); render `<Replies>` under the card with `canReply={profileComplete}`.
- [ ] **Step 4: Verify** — `cd mobile && npx tsc --noEmit && npx eslint components/neighbarkhood app/pack/post` exit 0. Simulator with two emulator accounts: reply, see count and preview on the list after Back; a quick double tap on Send makes one reply; the poster removes it; "Got my answer" turns the card into "Answered" with Cheer; VoiceOver reads "More" as expanded or collapsed.
- [ ] **Step 5: Commit** — `git commit -m "feat: iPhone replies, endings and closed card"`

### Task 7: iPhone Mine, front-screen row, Latest and list order

**Files:**
- Create: `mobile/app/pack/mine.tsx`
- Modify: `mobile/components/neighbarkhood/FrontScreen.tsx`, `mobile/app/pack/city/[type].tsx`

**Interfaces:**
- Consumes: Tasks 5 and 6.
- Produces: route `/pack/mine`.

- [ ] **Step 1: Mine screen.** `BackHeader` "Mine". `markMineSeen()` on focus, and reload on focus. Section "Your posts" with the line `${n} of 3 live posts` and a `PostCard` per own post (its ending controls are the actions); empty: "Nothing posted yet." Section "You’re in" with a `PostCard` per joined post (tapping the selected answer withdraws); empty: "Answer a post and it shows up here." Error with "Try again".
- [ ] **Step 2: Front screen.** Between the lost-dog banner and the tiles, a full-width "Mine" row (glyph `account-circle`, chevron) opening `/pack/mine`; detail `${n} new` when `n > 0`, else "Nothing new" when Mine has items, else "Your posts and walks"; `accessibilityLabel` `Mine, ${detail}`. `n` = own posts plus joined posts with `isMineNew(post, uid, await readMineSeen())`. "Latest from neighbors" uses `loadLatestActivity`; each row's first line is `${activityLine(kind, name)} · ${label}` (author names from `loadDogCards`, repliers from `actorName`), second line `text`.
- [ ] **Step 3: Category list.** Show the loaded posts through `sortForList(template ?? 'all', posts, Date.now())`, with `// shortcut: sorted across loaded pages only; fine while a category holds a few dozen live posts`. Subscribe to `onPostChanged` to replace or drop a post, so counts are not stale after visiting a post.
- [ ] **Step 4: Verify** — typecheck and eslint as in Task 6, plus `app/pack/mine.tsx`. Simulator: a reply from the second account raises "1 new" on the Mine row; opening Mine clears it; Latest shows "Mochi replied"; the front screen still fits an iPhone 15 with no lost alert.
- [ ] **Step 5: Commit** — `git commit -m "feat: iPhone Mine screen and activity order"`

### Task 8: Web post card, replies and post page

**Files:**
- Create: `web/components/neighbarkhood/Replies.tsx`
- Modify: `web/components/neighbarkhood/PostCard.tsx`, `web/app/app/pack/post/[id]/page.tsx`, `web/components/ReportProfileMenu.tsx` (add `messageId?: string` to `SafetySheetProps` and `Props`, written into the report like `postId`)

Same interfaces, copy and states as Task 6. Confirms use an in-page dialog with the `ENDINGS` copy (not `window.confirm`), focus moved into it and back on close; "More" is a button with `aria-expanded`. Quick replies and Send are `btn-secondary`; the counter uses `aria-live="polite"`.

- [ ] **Step 1: Build** to the Task 6 list.
- [ ] **Step 2: Verify** — `cd web && npm run lint && npx tsc --noEmit && npm run build` exit 0; restart the web dev server after the build. In the browser at 375px: reply, remove, close, cheer; report a reply and see `messageId` on the report doc in the emulator.
- [ ] **Step 3: Commit** — `git commit -m "feat: web replies, endings and closed card"`

### Task 9: Web Mine, front-screen row, Latest, list order and focus reload

**Files:**
- Create: `web/app/app/pack/mine/page.tsx`
- Modify: `web/components/neighbarkhood/FrontScreen.tsx`, `web/app/app/pack/city/[type]/page.tsx`

Same as Task 7, plus: the front screen and Mine reload when the tab becomes visible again (`visibilitychange` with `document.visibilityState === 'visible'`, bumping the existing `version`). This fixes the stage-1 web front screen that never reloaded on focus. Signed out: `SignInGate`.

- [ ] **Step 1: Build** to the Task 7 list and the focus reload.
- [ ] **Step 2: Verify** — shared tests (`node --experimental-strip-types --no-warnings --test shared/*.test.ts`), functions build, `cd firebase/tests && npm test && npm run test:functions`, mobile typecheck, web lint, typecheck and build: all exit 0. Restart the dev server, then at 375px and 1280px: answer in another tab, come back, and the Mine row and tile counts update.
- [ ] **Step 3: Commit** — `git commit -m "feat: web Mine page, activity order and focus reload"`

---

## Release notes for the combined release (owner's go-ahead only)

1. Indexes (`cityPosts` city + `activityAtMs`, `cityReplies.uid` collection group); wait until built.
2. Rules.
3. Functions. Older builds keep working: their payloads are unchanged, and closed posts are already expired for them.
4. After deploying functions, run the cleanupCityFeed job once (Cloud Scheduler → Run now), or wait an hour, before releasing web; until then All and Latest omit posts made before this release.
5. Web, then the iPhone build.
