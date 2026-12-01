# Neighbarkhood Home, Mine Fix and Updates Bell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home C front screen, replied-to posts in Mine, and an updates bell with its screen, on web and iPhone.

**Architecture:** Updates are worked out on each app from existing posts, answers, replies and private chats; no new server data. Which rows exist, their wording and order live in one pure function in `shared/cityFeed.ts`; each app's `lib/cityFeed.ts` loads the inputs. The home post list reuses the category screen's paging.

**Tech Stack:** Next.js (`web/`), Expo React Native (`mobile/`), Firestore, `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-30-neighbarkhood-home-updates-design.md` (read it too). Mockups: https://claude.ai/artifact/LhzuX6HKymQHphvmH36vCH, boards `HomeOpen`, `HomeScrolled`, `Updates`; `HomeDOpen` for the alert only. Read only.

## Global Constraints

- Never: unsolicited DMs from strangers, post types nobody can answer, likes/karma/leaderboards, untyped posts, exposing a member's place use without consent, more than a handful of pushes a day, a wall of zeros.
- Paper cards, ink outline, one pink action per screen, filled glyphs rather than emoji.
- Blocked members stay hidden everywhere, including Updates.
- Old posts and old app builds keep working.
- 44pt targets and labels kept. The Mine pill's spoken label is "Mine".
- Grid order: All, Walkies, Up for Grabs, Sniff Spots, Sitter Swap, Ask the Pack, Heads Up, Found a Pup (today's labels and glyphs; long labels may shorten visually, full name read aloud).
- Open lost alert text: "Lost dog nearby · Pinned". Found alerts keep today's look and 24-hour window.
- Collapsed bar button: "Categories · N new", just "Categories" at 0.
- Updates empty text: "Nothing new yet. Replies and picks show up here."
- Routes: web `/app/pack/updates`, iPhone `/pack/updates`.
- `shared/cityFeed.ts` imports nothing; `firebase/functions/src/cityFeedRules.ts` stays byte-identical to it.
- Not in scope: tagging, playdate/match updates, push changes, a server-saved updates list, search, redesign of category/post/chat/Mine/composer screens.
- Rules and index are deployed before either app ships (owner's step).

## Review Focus

1. Latest reply or message is from a blocked member: no row, no fallback to an earlier one.
2. Only anonymous or blocked people answered: no answers row, never "0 neighbors".
3. You replied or answered after the last reply: no "you're in" row.
4. Closed or expired post with leftover replies, answers or a pick: no row; an expired chat gives none.
5. A post you both answered and replied to appears once; your own post never appears under "You're in".

All five are pinned in Task 1's tests.

## Order and who runs what

Task 1 → Task 2 → (Task 3 → 4) and (Task 5 → 6) in two parallel Sonnet sessions with separate worktrees → merge → Task 7. Web tasks touch only `web/`, iPhone tasks only `mobile/`.

Commands: shared `node --experimental-strip-types --no-warnings --test shared/*.test.ts` (root); web, in `web/`: `npx tsc --noEmit`, `npm run lint`, `npm run build`; mobile, in `mobile/`: `npm run typecheck`, `npm run lint`, `node --experimental-strip-types --no-warnings --test lib/*.test.ts`; rules, root: `firebase emulators:exec --only firestore,storage "npm --prefix firebase/tests test" --project demo-godoggydate`. Run `npm ci` first where `node_modules` is missing. Every commit ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Do not push.

---

### Task 1: Shared update rules

**Files:** Modify `shared/cityFeed.ts`, `firebase/functions/src/cityFeedRules.ts` (byte copy). Test `shared/cityFeed.test.ts`.

**Interfaces (produces):**
```ts
export interface CityAnswer { uid: string; kind: ResponseKind; createdAtMs: number }
export interface JoinedActivity { kind: ResponseKind | null; answeredAtMs: number; repliedAtMs: number } // 0 = never
export interface JoinedPost extends JoinedActivity { post: CityPost }
export type UpdateKind = 'reply_yours' | 'answers' | 'picked' | 'message' | 'reply_joined';
export interface UpdateRow { key: string; kind: UpdateKind; template: PostTemplate; text: string; atMs: number; unread: boolean; postId?: string; chatId?: string }
export function joinedActivity(
  answers: Array<{ postId: string; kind: ResponseKind; createdAtMs: number }>,
  replies: Array<{ postId: string; createdAtMs: number }>,
): Map<string, JoinedActivity>;
export function updateRows(input: {
  uid: string; posts: CityPost[]; answers: ReadonlyMap<string, CityAnswer[]>; joined: JoinedPost[];
  chats: CityChat[]; blocked: ReadonlySet<string>; seenAtMs: number; nowMs: number;
}): UpdateRow[];
```

**Rules:**
- `joinedActivity`: one entry per post, `cheer` answers ignored, latest reply time kept.
- `posts` are the member's own. Every post row, joined ones included, needs an open, live post by an unblocked author. `key` = `${kind}:${postId or chatId}`.
- `reply_yours`: `lastReply` by someone else, unblocked → "{dog} replied to your post".
- `answers`: distinct answerers excluding self, blocked and kinds whose visibility is `none`; zero → no row. `atMs` = latest of their `createdAtMs`. When `pickWaiting`, append " · Pick waiting" and `unread` is true regardless of `seenAtMs`.
- Wording, singular/plural: sitter_swap `need` "N neighbor(s) offered to sit {authorDogName}"; sitter_swap `offer` "N neighbor(s) say yes please"; free_lend "N dog(s) would like it"; walk_buddy "N neighbor(s) in for your walk"; found_dog "N neighbor(s) answered about the dog you found". "1 neighbor", "2 neighbors"; "1 dog", "2 dogs"; "1 neighbor says yes please".
- `picked`: `pickedUid === uid`, `isChatOpen`, no `lastMessage` → "You were picked by {other dog}".
- `message`: `lastMessage` by the other, unblocked, `chat.expiresAtMs > nowMs` → "New message from {other dog}". Chat rows follow chat expiry, not post close.
- `reply_joined`: `lastReply` by someone else, unblocked, newer than `max(answeredAtMs, repliedAtMs)` → "{dog} replied after you" if `repliedAtMs > 0`, else "{dog} replied on a post you answered".
- Otherwise `unread = atMs > seenAtMs`. Sort by `atMs` descending.

- [ ] **Step 1: Write failing tests** (build posts/chats with local helpers; `now = 1_000_000_000`):
  - `'joinedActivity merges answers and replies per post'`: answer on p1, two replies on p1, cheer on p2 → size 1; p1 has the later reply time and the answer kind.
  - `'updateRows: one row per type, newest first'`: deep-equal the ordered `text` list for the spec's five examples: "Maya replied to your post", "2 neighbors offered to sit Rosie", "You were picked by Sam", "Dev replied after you", "New message from Sam"; assert `postId`/`chatId` targets.
  - `'updateRows: answer wording per category'`: each string above at counts 1 and 2.
  - `'updateRows: blocked latest reply or message gives no row'` → `[]`.
  - `'updateRows: anonymous and blocked answerers make no row'`: `same`/`seen` answers plus a blocked `help` → `[]`.
  - `'updateRows: nothing after your own reply or answer'`: `repliedAtMs` or `answeredAtMs` > `lastReply.createdAtMs` → `[]`.
  - `'updateRows: closed, expired and ended items give no row'`: closed post, expired post, expired chat → `[]`.
  - `'updateRows: pick waiting stays unread'`: `seenAtMs = now` → `unread === true`, text ends "· Pick waiting"; with `pickedAtMs > 0` → `unread === false`.
  - `'updateRows: chat with messages shows only New message'`: one row, kind `message`; own last message → none.
- [ ] **Step 2:** Run the shared tests; expect FAIL (not exported).
- [ ] **Step 3:** Implement both functions; copy the file over the functions copy.
- [ ] **Step 4:** Run shared tests (all pass, including the mirror test) and `npm --prefix firebase/functions run build`.
- [ ] **Step 5:** Commit `feat(shared): work out neighbarkhood update rows`.

### Task 2: Collection-group rule and indexes

**Files:** Modify `firestore.rules` (beside the `cityResponses` collection-group block, ~L732), `firestore.indexes.json`. Test `firebase/tests/firestore.rules.test.mjs` (~L1061).

**Interfaces (produces):** a member may run `collectionGroup('cityReplies') where uid == me orderBy createdAtMs desc limit 100`.

- [ ] **Step 1:** Replace `'replies: no collection-group read, even of your own'` with:
  - `across = (db, uid) => getDocs(query(collectionGroup(db, 'cityReplies'), where('uid', '==', uid), orderBy('createdAtMs', 'desc'), limit(100)))`
  - `'Mine: a member lists their own replies across posts'`: `assertSucceeds(across(google('c'), 'c'))`, size 1.
  - `'Mine: nobody lists another member’s replies or the whole group'`: `assertFails` for `across(google('b'), 'c')`, the unfiltered group query, and `across(signedOut(), 'c')`.
- [ ] **Step 2:** Run rules tests; expect the "own replies" test to FAIL with permission denied.
- [ ] **Step 3:** Add `match /{path=**}/cityReplies/{replyId}` allowing read only if signed in and `resource.data.uid == request.auth.uid`; no write. Add two `COLLECTION_GROUP` indexes (`uid` ASCENDING, `createdAtMs` DESCENDING) for `cityReplies` and `cityResponses`; keep the existing `fieldOverrides`.
- [ ] **Step 4:** Run rules tests; all pass.
- [ ] **Step 5:** Commit `feat(rules): let members list their own replies`.

The emulator does not enforce indexes, so the index file is checked only by review.

### Task 3: Web loaders, Mine and Updates screen

**Files:** Modify `web/lib/cityFeed.ts`, `web/app/app/pack/mine/page.tsx`. Create `web/app/app/pack/updates/page.tsx`.

**Interfaces (consumes Task 1, 2; produces for Task 4):**
```ts
loadMine(uid: string, blocked: ReadonlySet<string>): Promise<{ posts: CityPost[]; joined: JoinedPost[]; chats: CityChat[] }>
loadUpdates(uid: string, blocked: ReadonlySet<string>, seenAtMs: number): Promise<UpdateRow[]>
readUpdatesSeen(): Promise<number>   // key 'neighbarkhood.updatesSeen', 0 on failure
markUpdatesSeen(): void
```

- [ ] **Step 1:** `loadMine`: answers query gains `orderBy('createdAtMs','desc')` (limit 50); add the replies query (limit 100) that resolves to empty on error; combine with `joinedActivity`; drop own post ids; fetch each post once; keep today's filter.
- [ ] **Step 2:** `loadUpdates`: call `loadMine`; for own posts whose `responseCounts` has a non-anonymous kind above 0, read answers with `createdAtMs` using the same two queries as `loadResponses`; return `updateRows(...)`. Add the two storage helpers beside `readMineSeen`.
- [ ] **Step 3:** Mine page: adapt to the new `joined` shape (render `j.post`); no copy or layout change.
- [ ] **Step 4:** Updates page: back link as on Mine, title "Updates", `SignInGate`. Row: category icon, text, `timeAgo`; unread has a dot, read rows dimmed; whole row (≥44px) links to `/app/pack/post/[id]` or `/app/pack/chats/[id]` (`chats`, not the event `chat` route); unread state is spoken. Read `seenAt`, load, render, then `markUpdatesSeen()`. Empty and error ("Try again") states; reload on tab visible and on blocks changed.
- [ ] **Step 5:** `npx tsc --noEmit && npm run lint` pass; commit `feat(web): updates screen and replied posts in Mine`.

### Task 4: Web home screen

**Files:** Modify `web/app/app/pack/page.tsx`, `web/components/neighbarkhood/FrontScreen.tsx`, `web/components/LostAlertCard.tsx`, `web/app/app/pack/city/[type]/page.tsx`. Create `web/components/neighbarkhood/usePostPages.ts`; split grid/bar/sheet into files in that folder if FrontScreen grows unwieldy.

**Interfaces (consumes):** `loadUpdates`, `readUpdatesSeen` (Task 3).

- [ ] **Step 1:** Move the category screen's paging (latest-run guard, load, `loadMore`, 200px observer, dogs, `trackPostChanges`) into `usePostPages(template | 'all')`; the category screen uses it with no behaviour change. Remove its mark-all-categories-seen on the All screen; a single category still marks itself.
- [ ] **Step 2:** Header on the Neighbarkhood tab: title, Mine pill, bell (dot when any row is unread; label says so); drop this tab's blurb. No city → no Mine or bell. Pack Days unchanged.
- [ ] **Step 3:** FrontScreen order: lost alerts, 4×2 grid, post list (same cards, groups and order as the All screen; empty "Nothing here right now."), failure message with Try again that never hides a lost alert. Badge = new count, none at 0, All = sum; empty tiles dashed; All drawn selected, scrolls to the list; labels keep count and detail. Remove Mine row and "Latest from neighbors". Load updates separately; failure → no dot.
- [ ] **Step 4:** When the grid scrolls out of view, show the cream top bar (Categories button, Mine, bell); the button opens the same eight tiles in a modal sheet (focus trapped, Escape closes, focus returns). Scrolling up hides the bar.
- [ ] **Step 5:** Restyle only the compact open `LostAlertCard` to `HomeDOpen`; found and full variants unchanged.
- [ ] **Step 6:** `npx tsc --noEmit && npm run lint && npm run build` pass.
- [ ] **Step 7:** With `dev:emulators` and two test members, check: grid badges clear per category only; paging; collapsed bar and sheet; lost alert above grid; reply-only post in Mine; each Updates row type and dot clearing; blocked member absent. Restart the dev server after any build. Commit `feat(web): Home C front screen`.

### Task 5: iPhone loaders, Mine and Updates screen

**Files:** Modify `mobile/lib/cityFeed.ts`, `mobile/app/pack/mine.tsx`. Create `mobile/app/pack/updates.tsx` (register it wherever `pack/mine` is registered).

**Interfaces:** consumes Tasks 1, 2; produces the same four signatures as Task 3 (`readUpdatesSeen` over AsyncStorage, as `readMineSeen`).

- [ ] **Step 1:** Same loader changes as Task 3 steps 1–2.
- [ ] **Step 2:** Mine screen: same changes as Task 3 step 3.
- [ ] **Step 3:** Updates screen: `BackHeader` + Mine's `goBack`; same rows, states and mark-seen order; targets `/pack/post/[id]` and `/pack/chats/[id]` (not the event `chat` route); pull-to-refresh and reload on focus.
- [ ] **Step 4:** `npm run typecheck`, `npm run lint`, lib tests pass; commit `feat(mobile): updates screen and replied posts in Mine`.

### Task 6: iPhone home screen

**Files:** Modify `mobile/app/(tabs)/pack.tsx`, `mobile/components/neighbarkhood/FrontScreen.tsx`, `mobile/components/LostAlertCard.tsx`, `mobile/app/pack/city/[type].tsx`. Create `mobile/components/neighbarkhood/usePostPages.ts` (and grid/bar/sheet files if needed).

**Interfaces (consumes):** `loadUpdates`, `readUpdatesSeen` (Task 5).

- [ ] **Step 1:** Extract `usePostPages` from the category screen as in Task 4 step 1, and remove the All screen's mark-all-seen.
- [ ] **Step 2:** Header, FrontScreen order and states as in Task 4 steps 2–3. Load-more must work inside `pack.tsx`'s scroll (use its scroll events or make the home list the single scroller; no nested vertical lists). Pull-to-refresh reloads alerts, counts, posts and the dot.
- [ ] **Step 3:** Collapsed bar once the grid scrolls past, sheet via React Native `Modal` (close button, VoiceOver modal); alert restyle as in Task 4 step 5.
- [ ] **Step 4:** `npm run typecheck`, `npm run lint`, lib tests pass.
- [ ] **Step 5:** In the iOS Simulator with `start:emulators`/`ios:emulators` and two test members, run the Task 4 step 7 checks, plus a small-screen pass and pull-to-refresh. Commit `feat(mobile): Home C front screen`.

### Task 7: Merge, clean up, verify

**Files:** Modify `shared/cityFeed.ts`, its functions copy, `shared/cityFeed.test.ts`, both `lib/cityFeed.ts`.

- [ ] **Step 1:** Merge the web and iPhone branches (owner's say-so).
- [ ] **Step 2:** Delete `mineDetail` (with its tests) and `loadLatestActivity`; grep proves no caller remains. Keep `loadNewActivityCount`.
- [ ] **Step 3:** Run every command in "Order and who runs what"; all pass, web build included.
- [ ] **Step 4:** Independent Opus review of the `firestore.rules` and index diff; fix findings.
- [ ] **Step 5:** Commit. Report what was not checked and remind the owner: deploy rules and indexes, wait for the indexes to finish building, then release the apps.
