# Neighbarkhood Filters and My Barks Implementation Plan (stage 2 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiles filter one feed in place, and My Barks becomes four tabs inside it.

**Architecture:** Pure list rules live in `shared/` and drive both apps. The home screen keeps the paged query per type, now including own posts, and replaces the category and My Barks screens.

**Tech Stack:** As stage 1; Firestore client queries.

**Spec:** `docs/superpowers/specs/2026-12-04-pack-tab-sniff-spots-design.md` sections 2 and 3. Requires stage 1.

## Global Constraints

- Headings: "All barks" for All; otherwise the tile's name. My Barks shows tabs "My Barks", "Re-barks", "Private Barks", "Past Barks".
- Walkies tabs "Today", "Tomorrow", "This week"; Sitter Swap tabs "In need", "Can help". Open on the first non-empty tab; all empty: first tab.
- Pins: All only, newest 3 live Heads Up / Found a Dog, own included, pin icon, label "Pinned" and a distinct border, not repeated below.
- Order: newest posted first; Walkies soonest walk first.
- No closed or expired post in any filter, My Barks or Re-barks tab. Past Barks: own only, 30 days.
- A notification or direct link still opens a post closed less than a day ago (`CLOSED_SHOWN_MS` unchanged).
- Web and iPhone match.

## Review Focus

- A member with more than one page of walks: tab counts are complete, not "first 30".
- A post closed or deleted while on screen: leaves the list at once; the owner finds it in Past Barks.
- Switching filters quickly on a slow network: an older filter's result never appears under a newer heading.
- Blocked member: gone from every tab, including pins, Re-barks and Private Barks.
- A walk already started earlier today, and one crossing midnight: listed under Today.
- Every Re-barks item was closed: the tab shows its empty state, not a spinner.

---

### Task 1: Shared list rules

**Files:** Modify `shared/cityFeed.ts`, `firebase/functions/src/` mirrors that `shared/serverMirrors.test.ts` names; Test `shared/cityFeed.test.ts`

**Interfaces:**
- Produces:
  - `isOpenPost(p: CityPost, nowMs: number): boolean` (live and `closedAtMs === 0`)
  - `allFeed(posts: CityPost[], safety: CityPost[], blocked: ReadonlySet<string>, nowMs: number): { pinned: CityPost[]; rest: CityPost[] }`
  - `interface FeedTab { id: string; label: string; posts: CityPost[] }`
  - `feedTabs(template: 'walk_buddy' | 'sitter_swap', posts: CityPost[], nowMs: number): FeedTab[]`
  - `openingTab(tabs: ReadonlyArray<{ id: string; posts: unknown[] }>): string`
  - `newByTab(lines: UpdateRow[]): { mine: number; rebarks: number; private: number }`
  - `filterTitle(f: FeedFilter): string`
- Changes: `pinnedSafety(posts, blocked, nowMs)` loses `uid`; `SITTER_SWAP_LABELS.need` becomes `'In need'`.

- [ ] **Step 1: Failing tests** (build posts with the file's existing post helper, here `post(over)`; `now` is noon local)

```ts
test('All: three pins including own, none repeated, newest first, nothing closed', () => {
  const safety = [1, 2, 3, 4].map((n) => post({ id: `s${n}`, template: 'heads_up', authorUid: n === 4 ? 'me' : 'a', createdAtMs: now - (5 - n) * 1000 }));
  const closed = post({ id: 'c', closedAtMs: now - 1, createdAtMs: now });
  const old = post({ id: 'o', createdAtMs: now - 9000 });
  const fresh = post({ id: 'f', createdAtMs: now - 500 });
  const got = allFeed([old, closed, fresh, ...safety], safety, new Set(), now);
  assert.deepEqual(got.pinned.map((p) => p.id), ['s4', 's3', 's2']);
  assert.deepEqual(got.rest.map((p) => p.id), ['f', 's1', 'o']);
});

test('walk tabs sort soonest first and open on the first non-empty', () => {
  const tabs = feedTabs('walk_buddy', [walkTomorrowLate, walkTomorrowEarly], now);
  assert.deepEqual(tabs.map((t) => t.label), ['Today', 'Tomorrow', 'This week']);
  assert.deepEqual(tabs[1].posts.map((p) => p.id), ['early', 'late']);
  assert.equal(openingTab(tabs), tabs[1].id);
  assert.equal(openingTab(feedTabs('walk_buddy', [], now)), tabs[0].id);
});

test('sitter tabs: no choice counts as in need', () => {
  const tabs = feedTabs('sitter_swap', [post({ id: 'x', template: 'sitter_swap' }), post({ id: 'y', template: 'sitter_swap', swap: 'offer' })], now);
  assert.deepEqual(tabs.map((t) => [t.label, t.posts.map((p) => p.id)]), [['In need', ['x']], ['Can help', ['y']]]);
});

test('new lines are counted per My Barks tab', () => {
  const line = (kind: UpdateKind) => ({ kind }) as UpdateRow;
  assert.deepEqual(newByTab(['reply_yours', 'answers', 'reply_joined', 'message', 'picked'].map((k) => line(k as UpdateKind))), { mine: 2, rebarks: 1, private: 2 });
  assert.equal(filterTitle('all'), 'All barks');
  assert.equal(filterTitle('free_lend'), 'Up for Grabs');
});
```

- [ ] **Step 2:** Run the shared tests; expect FAIL.
- [ ] **Step 3:** Implement. `feedTabs` reuses `walkGroup` and `walkStartMs`; sitter order is `createdAtMs` descending. Update old `pinnedSafety` tests and the sitter label wherever tests or copy quote "Need a sitter" (grep both apps and Functions).
- [ ] **Step 4:** Shared tests and `npm run build` in `firebase/functions/`; expect PASS.
- [ ] **Step 5:** Commit.

### Task 2: Queries and counts (both apps)

**Files:** Modify `mobile/lib/cityFeed.ts`, `web/lib/cityFeed.ts`

**Interfaces:**
- Changes: `loadPostsPage` orders by `createdAtMs` desc also without a template (index `city + createdAtMs desc` exists); `loadNeighborCount` is removed.
- Produces: `loadAllOfType(city: string, template: PostTemplate, blocked: ReadonlySet<string>): Promise<CityPost[]>` (follows cursors to the end).

- [ ] Add `loadAllOfType`; `// shortcut:` comment: reads every page, fine while walks expire daily and swaps weekly.
- [ ] Emulator check: seed 35 walks (extend `scripts/seed-emulator.cjs`), assert tab counts total 35.
- [ ] Typecheck both apps; commit.

### Task 3: iPhone filtered feed

**Files:**
- Create: `mobile/components/neighbarkhood/{FilterFeed,FeedTabs}.tsx`
- Modify: `FrontScreen.tsx`, `CategoryGrid.tsx`, `PostGroups.tsx`, `usePostPages.tsx`, `Composer.tsx`, `mobile/app/(tabs)/pack.tsx`, `mobile/app/pack/city/[type].tsx`

**Interfaces:**
- Consumes: Task 1 and 2.
- Produces: `FeedTabs({ tabs: { id: string; label: string; count?: number }[], selected: string, onSelect(id) })`; `FilterFeed({ filter: Exclude<FeedFilter, 'mine'>, uid, city, reloadToken, loadMoreRef, onPost? })`; route param `?view=feed&filter=<FeedFilter>`.

- [ ] `pack.tsx` owns `filter` (default `all`, read from the param); `CategoryGrid` takes `selected` and highlights it; tapping calls `markCategorySeen` for post types.
- [ ] `FilterFeed` keys its state by filter (`key={filter}`), uses `usePostPages(filter, false)` or `loadAllOfType` for tabbed types, loads more on scroll, keeps lost-dog alerts above, and shows the empty invitation.
- [ ] Remove "See all", `OwnPostsRow` and `neighborRows` use. Delete `shared/cityFeedGroups.ts` and its test once web (Task 5) no longer imports it.
- [ ] "Bark to your neighbors" passes the filter as the Composer template (none for `all`, `mine`).
- [ ] `/pack/city/[type]` becomes a redirect to `/(tabs)/pack?view=feed&filter=<type>`; `found_dog`'s found-dog alerts move into `FilterFeed`.
- [ ] Update `ENDINGS` copy in `shared/cityFeed.ts` so no dialog promises a one-day display: "It leaves the Neighbarkhood. You’ll find it in Past Barks for 30 days." (keep each action's extra sentence about chats or notices).
- [ ] Lint, typecheck, simulator pass over every filter; commit.

### Task 4: iPhone My Barks tabs

**Files:** Create `mobile/components/neighbarkhood/MyBarks.tsx`; Modify `mobile/app/pack/mine.tsx` (becomes a redirect to `filter=mine`), `pack.tsx`, `Composer.tsx`, `MyBarksButton.tsx`, `mobile/lib/push.ts`, `mobile/app/pack/chats/[id].tsx`

**Interfaces:** Consumes `loadMine`, `loadOwnPosts`, `splitOwnPosts`, `orderOwnPosts`, `newLines`, `newByTab`. Produces `MyBarks({ uid, reloadToken })`; param `tab=mine|rebarks|private|past`.

- [ ] Move `mine.tsx`'s load, `card` and `chatRow` into `MyBarks`, keeping its stale-read guard and its mark-as-seen behavior.
- [ ] Tabs: live own posts with the live-limit line; joined posts; chats (with Open / Closed); past own posts, each followed by its chat if one still exists. Badge "New" on rows with a line; tab counts from `newByTab`; the "New" list is gone.
- [ ] Posting lands on `filter=mine`; every former `/pack/mine` push points there, chat links with `tab=private`.
- [ ] Lint, typecheck, simulator: post, reply from a second seeded member, pick, close; check each tab. Commit.

### Task 5: Web filtered feed

**Files:** Create `web/components/neighbarkhood/{FilterFeed,FeedTabs}.tsx`; Modify `FrontScreen.tsx`, `CategoryGrid.tsx`, `PostGroups.tsx`, `usePostPages.ts*`, `Composer.tsx`, `app/app/pack/page.tsx`, `app/app/pack/city/[type]/page.tsx`

**Interfaces:** Same as Task 3; URL `/app/pack?view=feed&filter=<FeedFilter>`.

- [ ] Repeat Task 3. Tiles become buttons with `aria-pressed`; `FeedTabs` uses `role="tablist"`; filter changes use `history.replaceState`.
- [ ] Lint, tsc, build; browser check; commit.

### Task 6: Web My Barks tabs

**Files:** Create `web/components/neighbarkhood/MyBarks.tsx`; Modify `app/app/pack/mine/page.tsx` (redirect), `chats/[id]/page.tsx`, `pick/[id]/page.tsx`, `MyBarksButton.tsx`

**Interfaces:** Same as Task 4.

- [ ] Repeat Task 4. Run the full shared, web and mobile checks and the rules tests; commit.
- [ ] Independent review of stages 1 and 2 together before merge.
