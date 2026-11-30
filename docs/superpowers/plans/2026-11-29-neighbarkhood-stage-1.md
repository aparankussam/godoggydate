# Neighbarkhood Stage 1: who posted, one-tap answers, category front screen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **HOLD: the owner approved the design but said not to build any code until they say so.** Do not start Task 1 without that go-ahead.

**Goal:** Every Neighbarkhood post shows the dog who wrote it and takes a one-tap answer, and the tab opens on a front screen of categories.

**Architecture:** Answers live at `cityPosts/{postId}/cityResponses/{uid}`, written only by a new `respondCityPost` callable that keeps per-kind counts on the post. Rules decide who can read each answer. Author details are read from `dogs/{uid}` on the client, so existing posts need no migration. Both apps get a front screen, a category list and a post screen.

**Tech Stack:** Firestore, Cloud Functions (TypeScript), Expo Router (React Native), Next.js App Router, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-29-neighbarkhood-conversations-design.md`

## Stages

This plan is stage 1 of 5. Each later stage gets its own plan after the one before it lands.

| Stage | Adds | Spec sections |
|---|---|---|
| **1 (this plan)** | Author on posts, one-tap answers, front screen, category lists, All with paging, post screen | 2, 3 (partly), 4 (partly), 5 (one-taps) |
| 2 | Dog card with Woof | 4 |
| 3 | Text replies, quick replies, closing and Cheer, Mine, notifications, moderation | 5, 6 (closing), 7, 10, 11 |
| 4 | Picking and private chat | 6 |
| 5 | Two views, "Pack" tab name, Sniff Spots category, new forms (walk day and time, photos), walk ordering | 1, 8, 9 |

Until stage 5, stage 1 keeps: three views in the tab, the "Recommend" label with no one-tap answer, walks ordered newest first, and today's forms and expiry times.

## Global Constraints

- Both apps: `mobile/` and `web/` ship the same behavior.
- `shared/cityFeed.ts` and `firebase/functions/src/cityFeedRules.ts` stay byte-identical from `export type PostTemplate` down, and `shared/cityFeed.ts` has no imports.
- Clients never write `cityPosts` or anything under it.
- One answer per member per post. Tapping the same answer again removes it; tapping another replaces it.
- Responding needs a complete dog profile. Posting keeps its current eligibility rule.
- Blocking in either direction: no seeing the other's posts or names, no responding.
- Existing posts display and expire as today. No data migration. Older app builds keep working.
- One pink action per screen; on the front screen it is "Bark to your neighbors". Glyphs, not emoji, in new UI (`mobile/components/pack/kit.tsx`, `web/components/icons.tsx`).
- Touch targets at least 44px, with accessibility labels and selected state on toggles.
- No deploy of rules, indexes, functions or either app without the owner's go-ahead.

## Review Focus

1. A double tap or two devices answering at once: one answer, counts never doubled or negative (Task 1, Task 2).
2. Answering a post that expired, was claimed or was deleted while on screen: a clear message, no orphan answer (Task 1).
3. A post from before this ships (no `responseCounts`) or whose author's dog profile is gone: card shows with zero counts and the stored `authorDogName` (Task 4).
4. A blocked member in a "who's in" list: their name is hidden (Task 4).
5. A city whose only recent posts have expired but are not yet cleaned up: the list keeps paging instead of showing empty (Task 4).

---

### Task 1: Answer rules (shared and server mirror)

**Files:**
- Modify: `shared/cityFeed.ts` (append below existing exports)
- Modify: `firebase/functions/src/cityFeedRules.ts` (copy of the same body)
- Test: `shared/cityFeed.test.ts`

**Interfaces — Produces:**

```ts
export type ResponseKind = 'in' | 'want' | 'help' | 'same' | 'seen' | 'all_clear' | 'mine';
export type ResponseVisibility = 'everyone' | 'author' | 'none';
export type ResponseCounts = Partial<Record<ResponseKind, number>>;
export const POST_RESPONSES: Record<PostTemplate, ReadonlyArray<{ kind: ResponseKind; label: string; visibility: ResponseVisibility }>>;
export function responseGate(input: {
  template: PostTemplate; kind: ResponseKind; authorUid: string; uid: string;
  expiresAtMs: number; claimed: boolean; nowMs: number; profileComplete: boolean; blocked: boolean;
}): { ok: true; visibility: ResponseVisibility } | { ok: false; message: string };
export function applyResponse(counts: ResponseCounts, previous: ResponseKind | null, next: ResponseKind | null): ResponseCounts;
export function responseLine(kind: ResponseKind, count: number, names: string[]): string | null;
```

`POST_RESPONSES`, exact values:

| Template | kind, label, visibility |
|---|---|
| `walk_buddy` | `in` "I'm in" everyone |
| `free_lend` | `want` "I'd like it" author |
| `sitter_swap` | `help` "I can help" author |
| `ask` | `same` "Same question" none |
| `heads_up` | `seen` "Seen it too" none; `all_clear` "All clear now" none |
| `found_dog` | `mine` "Might be mine" author; `seen` "Saw them too" author |
| `recommend` | none |

- [ ] **Step 1: Write the failing tests**

```ts
const base = { template: 'walk_buddy' as const, kind: 'in' as const, authorUid: 'a', uid: 'b',
  expiresAtMs: 10, claimed: false, nowMs: 5, profileComplete: true, blocked: false };

test('answer gate', () => {
  assert.deepEqual(responseGate(base), { ok: true, visibility: 'everyone' });
  for (const bad of [{ uid: 'a' }, { expiresAtMs: 5 }, { claimed: true }, { profileComplete: false },
    { blocked: true }, { kind: 'want' as const }, { template: 'recommend' as const }]) {
    assert.equal(responseGate({ ...base, ...bad }).ok, false, JSON.stringify(bad));
  }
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
});
```

- [ ] **Step 2: Run, expect failure** — `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts` fails on the missing exports.
- [ ] **Step 3: Implement** the interfaces in `shared/cityFeed.ts`. Singular forms follow the plural examples ("1 neighbor can help", "Seen by 1 neighbor", "1 has the same question", "1 says all clear", "2 say it might be theirs"). Copy the body to `cityFeedRules.ts`.
- [ ] **Step 4: Run, expect pass**, including the mirror test.
- [ ] **Step 5: Commit** — `git commit -m "feat: one-tap answer rules for city posts"`

### Task 2: `respondCityPost` and cleanup

**Files:**
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/index.ts:2416`, `firebase/functions/src/accountCleanup.ts:165`

**Interfaces:**
- Consumes: Task 1.
- Produces: callable `respondCityPost({ postId: string, kind: ResponseKind | null }) => { counts: ResponseCounts }`; doc `cityPosts/{postId}/cityResponses/{uid}` = `{ uid, kind, visibility, postId, postAuthorUid, createdAtMs }`; field `cityPosts/{postId}.responseCounts`.

- [ ] **Step 1: Implement the callable** in `makeCityFeedFunctions`. Reuse `isCompleteDog` and `blockedSet`. Read post and previous answer, run `responseGate`, then write the answer (or delete it) and `responseCounts` in one transaction. `kind: null` removes and skips the gate. Missing post: `not-found`, "That post is gone." Gate failure: `failed-precondition` with the gate message. Export it in `index.ts`.
- [ ] **Step 2: Delete answers with posts.** In `updateCityPost` (`delete`) and `cleanupCityFeed`, replace the plain delete with `db.recursiveDelete(ref)`. Keep the push-counter batch as it is.
- [ ] **Step 3: Account deletion.** In `accountCleanup.ts`, delete the member's posts with `db.recursiveDelete`, and delete their answers elsewhere (`collectionGroup('cityResponses').where('uid','==',uid)`), applying `applyResponse(counts, kind, null)` to each post in a transaction. `dryRun` writes nothing.
- [ ] **Step 4: Point the found-dog push at the post.** Its `link` becomes `https://godoggydate.com/app/pack/post/${ref.id}`; `data.postId` is already sent.
- [ ] **Step 5: Verify** — `cd firebase/functions && npm run build` exits 0. Against the emulator (`firebase emulators:start --only auth,firestore,functions --project demo-godoggydate`), call the function twice in parallel with the same kind: `responseCounts` shows 1. Delete the post: no `cityResponses` remain.
- [ ] **Step 6: Commit** — `git commit -m "feat: respondCityPost callable and answer cleanup"`

### Task 3: Rules and indexes

**Files:**
- Modify: `firestore.rules:708`, `firestore.indexes.json`
- Test: `firebase/tests/firestore.rules.test.mjs` (`describe('cityPosts')`)

**Interfaces — Produces:** a signed-in member can read an answer if it is theirs, or `visibility == 'everyone'`, or `visibility == 'author'` and `postAuthorUid` is them. No client writes.

- [ ] **Step 1: Write failing tests.** Seed three answers under `cityPosts/p1` (post author `a`): by `c` (everyone), `d` (author), `e` (none). Assert: `b` can `getDocs` filtered `where('visibility','==','everyone')`; `b` cannot get `d`'s or `e`'s; `d` and `e` can get their own; `a` can list `where('postAuthorUid','==','a'), where('visibility','==','author')`; `a` cannot get `e`'s; an unfiltered list by `b` fails; signed-out fails; any client set, update or delete fails.
- [ ] **Step 2: Run** with an emulator up: `cd firebase/tests && npm test`. Expect the new allow cases to fail.
- [ ] **Step 3: Implement** the nested `match /cityResponses/{uid}` block. Add composite indexes on `cityPosts`: (`city` asc, `createdAtMs` desc), (`city`, `template`, `createdAtMs` desc), (`city`, `template`, `expiresAtMs`). Add a `fieldOverrides` collection-group index for `cityResponses.uid`.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit** — `git commit -m "feat: rules and indexes for city post answers"`

### Task 4: Client data layer

**Files:**
- Modify: `shared/cityFeed.ts` + server mirror; `mobile/lib/cityFeed.ts`; `web/lib/cityFeed.ts`
- Test: `shared/cityFeed.test.ts`

**Interfaces — Produces (identical names in both libs):**

```ts
// shared
export interface CityPost { id: string; authorUid: string; authorDogName: string; template: PostTemplate;
  text: string; place: string; claimed: boolean; category?: RecommendCategory;
  createdAtMs: number; expiresAtMs: number; responseCounts: ResponseCounts; }
export function toCityPost(id: string, data: Record<string, unknown>): CityPost;
export function visiblePosts(posts: CityPost[], blocked: ReadonlySet<string>, nowMs: number): CityPost[];
export function visibleAnswers<T extends { uid: string }>(answers: T[], blocked: ReadonlySet<string>): T[];
export function tileDetail(template: PostTemplate, count: number, newCount: number, newest?: CityPost): string;
export function timeLeft(expiresAtMs: number, nowMs: number): string; // "6 days left", "5h left", "ends soon" under 1h

// each lib
loadCategoryCounts(city: string, seen: Partial<Record<PostTemplate, number>>, blocked: ReadonlySet<string>): Promise<{ all: number; byTemplate: Record<PostTemplate, { count: number; newCount: number; newest?: CityPost }> }>
loadPostsPage(input: { city: string; template?: PostTemplate; blocked: ReadonlySet<string>; cursor?: unknown }): Promise<{ posts: CityPost[]; cursor: unknown | null }>
loadPost(postId: string): Promise<CityPost | null>
loadResponses(post: CityPost, uid: string, blocked: ReadonlySet<string>): Promise<{ mine: ResponseKind | null; names: Array<{ uid: string; kind: ResponseKind }> }>
respondCityPost(postId: string, kind: ResponseKind | null): Promise<string | null> // error message or null
markCategorySeen(template: PostTemplate): void; readSeen(): Promise<Partial<Record<PostTemplate, number>>>
```

- [ ] **Step 1: Write failing tests**

```ts
test('old posts and missing fields still read', () => {
  const p = toCityPost('p', { authorUid: 'a', template: 'ask', text: 'Vet?', expiresAtMs: 9 });
  assert.deepEqual(p.responseCounts, {});
  assert.equal(p.authorDogName, 'A dog');
});
test('expired and blocked posts are hidden', () => {
  const mk = (id: string, authorUid: string, expiresAtMs: number) => toCityPost(id, { authorUid, template: 'ask', text: id, expiresAtMs });
  assert.deepEqual(visiblePosts([mk('ok', 'a', 10), mk('old', 'a', 1), mk('bad', 'x', 10)], new Set(['x']), 5).map((p) => p.id), ['ok']);
});
test('blocked members are left out of who is in', () => {
  assert.deepEqual(visibleAnswers([{ uid: 'a' }, { uid: 'x' }], new Set(['x'])), [{ uid: 'a' }]);
});
test('tile detail', () => {
  assert.equal(tileDetail('ask', 0, 0), 'Ask the first one');
  assert.equal(tileDetail('free_lend', 42, 5), '5 new');
  assert.equal(tileDetail('free_lend', 42, 0), 'Nothing new');
});
```

Plus: `heads_up` returns the newest text cut to 28 characters with "…"; `found_dog` returns "Near {place}". Empty invitations: walk "Plan the first walk", free_lend "Give the first thing", recommend "Ask the first one", sitter_swap "Start a swap", ask "Ask the first one", heads_up "All quiet", found_dog "None right now".

- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Implement.** Counts use `getCountFromServer`: live = `city`, `template`, `expiresAtMs > now`; new = `city`, `template`, `createdAtMs > seen` (0 when never opened counts all as new). Fetch `newest` only for `heads_up` and `found_dog`. `loadPostsPage` orders by `createdAtMs` desc, 30 a page with `startAfter`, and keeps fetching while a page filters to nothing and more remain. `loadResponses` always reads the member's own doc, plus the `everyone` query, plus the `author` query when they wrote the post; it drops blocked uids. Seen times: AsyncStorage on mobile, `localStorage` on web, key `neighbarkhood.seen`, every access in try/catch. Author names and photos come from `loadDogCards` (`mobile/lib/packDay.ts`, `web/lib/packDayAttendees.ts`); fall back to `authorDogName`.
- [ ] **Step 4: Run tests, expect pass; typecheck** `cd mobile && npx tsc --noEmit`. In the emulator, seed 35 expired posts newer than 1 live one: the first `loadPostsPage` returns the live post.
- [ ] **Step 5: Commit** — `git commit -m "feat: city post paging, counts and answers on the client"`

### Task 5: iPhone post card and post screen

**Files:**
- Create: `mobile/components/neighbarkhood/PostCard.tsx`, `mobile/app/pack/post/[id].tsx`

**Interfaces:**
- Consumes: Task 4.
- Produces: `<PostCard post uid dog? blocked onChanged />`; route `/pack/post/[id]`.

- [ ] **Step 1: Build `PostCard`.** Dog photo, name, breed and age (not tappable until stage 2); type tag, age, time left; text and place; answer line(s) from `responseLine` (names only for `everyone`, or `author` on your own post); one `PaperButton` per `POST_RESPONSES` entry with selected state; "Report or block" via `openReportSheet` on others' posts; "Mark claimed" and "Delete" on your own, as today. A tap updates at once and rolls back with an alert if `respondCityPost` returns a message. Buttons are disabled while saving.
- [ ] **Step 2: Build the post screen.** `BackHeader` with the type label, the card, and for visible answers a "Who's in" list. Missing or expired post: "That post is gone."
- [ ] **Step 3: Verify** — `cd mobile && npx tsc --noEmit && npx eslint app/pack/post components/neighbarkhood` exit 0. In the simulator with two accounts: answer, see the name and count, tap again to remove.
- [ ] **Step 4: Commit** — `git commit -m "feat: iPhone post card and post screen"`

### Task 6: iPhone front screen and category lists

**Files:**
- Create: `mobile/components/neighbarkhood/FrontScreen.tsx`, `mobile/components/neighbarkhood/Composer.tsx`, `mobile/app/pack/city/[type].tsx`
- Modify: `mobile/app/(tabs)/pack.tsx`, `mobile/components/LostAlertCard.tsx`, `mobile/lib/push.ts:275`
- Delete: `mobile/components/CityFeed.tsx`

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces: route `/pack/city/[type]` where `type` is a `PostTemplate` or `all`; `<Composer template? onPosted onCancel />`.

- [ ] **Step 1: Move the composer** out of `CityFeed.tsx` into `Composer.tsx`, unchanged in fields and checks; with no `template` it shows the seven-type chooser plus "My dog is lost" (the existing lost-dog flow).
- [ ] **Step 2: Front screen**, in order: lost alerts through `LostAlertCard compact` (one row, name, last seen, helper count, "I'm helping"; tap opens the alert); tiles two across, "All" then the seven, with count and `tileDetail`, dashed border when zero; "Latest from neighbors", the two newest posts by others; "Bark to your neighbors" pinned above the tab bar while this view is selected. Members who cannot post see today's finish-your-profile line in its place. No city: today's message. Remove the feed's `LostDogButton`.
- [ ] **Step 3: Category screen.** Back to the front screen, paged `PostCard` list that loads more at the end, a post button opening that type's composer (none on `all`). Calls `markCategorySeen` on open (every template for `all`). `found_dog` shows active lost alerts on top. Empty and error states have a retry.
- [ ] **Step 4: Push taps.** `cityPost` with a `postId` routes to `/pack/post/{postId}`; without one, today's route.
- [ ] **Step 5: Verify** — typecheck and eslint as in Task 5. Simulator: front screen fits an iPhone 15 without scrolling when there is no lost alert; each tile opens its list; a new post raises its count; VoiceOver reads each tile as one button.
- [ ] **Step 6: Commit** — `git commit -m "feat: iPhone Neighbarkhood front screen and category lists"`

### Task 7: Web post card and post page

**Files:**
- Create: `web/components/neighbarkhood/PostCard.tsx`, `web/app/app/pack/post/[id]/page.tsx`

Same interfaces, behavior and states as Task 5, using `ReportProfileMenu`, `loadDogCards` from `web/lib/packDayAttendees.ts`, and the `card` / `chip` / `btn-secondary` classes. Signed out: `SignInGate`.

- [ ] **Step 1: Build both** to the Task 5 list.
- [ ] **Step 2: Verify** — `cd web && npm run lint && npm run build && npx tsc --noEmit` exit 0. In the browser at 375px wide: answer and remove.
- [ ] **Step 3: Commit** — `git commit -m "feat: web post card and post page"`

### Task 8: Web front screen, category pages, and removing the old feed

**Files:**
- Create: `web/components/neighbarkhood/FrontScreen.tsx`, `web/components/neighbarkhood/Composer.tsx`, `web/app/app/pack/city/[type]/page.tsx`
- Modify: `web/app/app/pack/page.tsx`, `web/components/LostAlertCard.tsx`, `shared/cityFeed.ts` + mirror, `shared/cityFeed.test.ts`, both `lib/cityFeed.ts`
- Delete: `web/components/CityFeed.tsx`

- [ ] **Step 1: Build** to the Task 6 list. An unknown `type` in the URL redirects to `/app/pack?view=feed`.
- [ ] **Step 2: Remove dead code:** `mergeFeed`, `FeedItem`, `loadCityFeed` and their two tests, once `grep -rn "mergeFeed\|loadCityFeed\|FeedItem" shared mobile web` shows no other use. Pack Days stay in their own view only.
- [ ] **Step 3: Verify** — shared tests (`node --experimental-strip-types --no-warnings --test shared/*.test.ts`), mobile typecheck, web lint, build and typecheck, functions build: all exit 0. Restart the web dev server after the build, then check the front screen at 375px and 1280px.
- [ ] **Step 4: Commit** — `git commit -m "feat: web Neighbarkhood front screen and category pages"`

---

## Release order (only on the owner's go-ahead)

1. Firestore indexes, and wait until they finish building.
2. Rules.
3. Web.
4. Functions.
5. iPhone build.

Web answer taps show an error until functions are deployed; shipping functions before web would send the found-dog push to a page that doesn't exist yet.

Older iPhone builds keep the old feed and keep working.
