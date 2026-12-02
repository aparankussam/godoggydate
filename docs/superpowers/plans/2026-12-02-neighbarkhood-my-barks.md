# Neighbarkhood home and My Barks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A calmer Neighbarkhood on iPhone and web: lost-dog bar, color-tile grids, 4 Neigh-barks, one personal screen called My Barks, and one main action per card.

**Architecture:** Ordering, pinning, card actions and unread rules are pure functions in `shared/` with node tests; the iPhone and web screens only draw them. Read state is a per-device map of post or chat id to last-opened time. No new collections, callables or dependencies.

**Tech Stack:** Expo / React Native, Next.js, Firestore client SDK, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-02-neighbarkhood-my-barks-design.md`

## Global Constraints

- `shared/cityFeed.ts` is import-free and `firebase/functions/src/cityFeedRules.ts` is a byte-identical copy: edit both.
- `shared/cityFeedGroups.ts` has type-only imports.
- Web (`web/`) and iPhone (`mobile/`) mirror each other.
- 4 Neigh-barks; at most 3 pinned (live Heads Up and Found a Dog), not counted in the 4; My Barks shows 2 of "Your posts".
- Sniff Spots screen: 2 "Neighbors asking", 2 "Your sniffs", 3 "Neigh-sniffs", each with "See all N" in place.
- Exact copy: "My Barks", "Neigh-barks", "Report my dog lost", "{dog} is missing", "Be the first to bark", "Found a Dog", "I found a dog", "You have 1 post here" / "You have N posts here".
- Lost dog, safety, report and block never depend on Pro or a finished profile. The lost bar is hidden only for a memorial profile.
- 44pt targets and spoken labels. Blocked members hidden everywhere. Pro limits stay off.
- Tile colors, main grid: Walkies `#CDEFD9`, Up for Grabs `#FFE2AE`, Sniff Spots `#DCEEFB`, Sitter Swap `#F3E3F7`, Ask the Pack `#F3ECDC`, Heads Up `#FFD5C2`, Found a Dog `#FFD9E4`, All = ink fill.
- Tile colors, Sniff Spots: vet `#FFD5C2`, groomer `#DCEEFB`, daycare `#FFE2AE`, trainer `#F3E3F7`, park `#CDEFD9`, petstore `#FFD9E4`, sitter `#E4E0F5`, other `#F3ECDC`.

## Review Focus

1. A city whose first page is mostly your own, closed or safety posts: home still fills to 4 by loading further pages, and never says "Be the first to bark" while more pages exist. (Task 2)
2. Upgrading a device that used the bell: old activity does not come back as new. (Task 1)
3. A reply arriving while you are reading that post: it does not light the number after you leave. (Task 6, 9)
4. A blocked member's safety post or reply: never pinned, counted or listed. (Tasks 1, 2)
5. Large text on a small phone: tile labels, the red bar and card buttons wrap or shrink without clipping. (Task 10)

## Files

| File | Change |
|---|---|
| `shared/cityFeed.ts` (+ server copy) | unread rows, card actions, pinning, own-post order, rename |
| `shared/cityFeedGroups.ts` | neighbor-only rows |
| `shared/placeIcons.ts` | new place icons |
| `mobile/assets/icons/make-icons.cjs`, `walk.png`, `pawshop.png` | two drawings |
| `{mobile,web}/components/neighbarkhood/TileArt.tsx` | new: one tile drawing per type and place |
| `mobile/components/neighbarkhood/ActionSheet.tsx`, `web/components/neighbarkhood/ActionMenu.tsx` | new: the ⋯ menu |
| `{mobile,web}/components/neighbarkhood/MyBarksButton.tsx` | new: replaces `HomeButtons` / `HeaderLinks` |
| `mobile/app/pack/mine.tsx`, `web/app/app/pack/mine/page.tsx` | becomes My Barks (same address) |
| `mobile/app/pack/updates.tsx`, `web/app/app/pack/updates/page.tsx` | redirect to My Barks |

---

### Task 1: Unread rules (shared)

**Files:** Modify `shared/cityFeed.ts`, `firebase/functions/src/cityFeedRules.ts`, `{mobile,web}/lib/cityFeed.ts` (the `updateRows` call only); test `shared/cityFeed.test.ts`.

**Interfaces — produces:**
- `type SeenMap = Record<string, number>` (post or chat id → ms last opened)
- `updateRows(input)` gains `seen: SeenMap`; `seenAtMs` stays as the baseline. A row is `unread` when `waiting || atMs > Math.max(seenAtMs, seen[id] ?? 0)`.
- `UpdateRow` gains `waiting: boolean`
- `newLines(rows: UpdateRow[]): UpdateRow[]` — unread rows, one per post or chat (the waiting one, else the newest), waiting lines first, then newest
- `markSeen(seen: SeenMap, id: string, nowMs: number): SeenMap` — returns a new map with `id` set, entries older than 60 days dropped

- [ ] **Step 1: Write failing tests** (build posts and chats with the helpers already in the test file):
  - `a row clears once its own post is opened, others stay`: two posts with replies at 100; `seen: { a: 150 }` → `a` read, `b` unread.
  - `activity before the old Updates visit stays read`: reply at 100, `seenAtMs: 200`, `seen: {}` → not unread.
  - `pick waiting stays new after opening`: waiting `free_lend`, `seen: { p: nowMs }` → `unread` and `waiting` true.
  - `new lines are one per post, waiting first`: a post with a reply and a waiting answer plus a newer chat message → 2 lines, the waiting post first.
  - `a blocked member makes no line`: reply by a blocked uid → `[]`.
  - `markSeen drops old entries`: `markSeen({ old: 0 }, 'p', 61 * 86400000)` equals `{ p: 61 * 86400000 }`.
- [ ] **Step 2:** `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Existing `updateRows` callers pass `seen: {}` for now.
- [ ] **Step 4:** Copy the file to `cityFeedRules.ts`; run `node --experimental-strip-types --no-warnings --test shared/*.test.ts` and `npm run build` in `firebase/functions/` → PASS.
- [ ] **Step 5:** Commit `feat(shared): per-post read state for neighborhood updates`.

### Task 2: Home rows, pinning, card actions (shared)

**Files:** Modify `shared/cityFeed.ts` (+ copy), `shared/cityFeedGroups.ts`; tests beside them.

**Interfaces — produces:**
- `cityFeed.ts`:
  - `PINNED_TEMPLATES: readonly PostTemplate[] = ['heads_up', 'found_dog']`, `PINNED_SHOWN = 3`
  - `pinnedSafety(posts: CityPost[], uid: string, blocked: ReadonlySet<string>, nowMs: number): CityPost[]` — live, unclosed, not yours, not blocked, newest `createdAtMs`, first 3
  - `orderOwnPosts(posts: CityPost[], newIds: ReadonlySet<string>, nowMs: number): CityPost[]` — `pickWaiting` first, then ids in `newIds`, then newest `createdAtMs`
  - `type MenuAction = EndingAction | 'repick' | 'report'`
  - `cardActions(input: { post: CityPost; own: boolean; past: boolean; picked: boolean }): { next: 'chat' | 'pick' | EndingAction | null; more: MenuAction[] }`
- `cityFeedGroups.ts`:
  - `NEIGHBORS_SHOWN = 4`
  - `type NeighborRow = { key: string; kind: 'sub'; title: string } | { key: string; kind: 'post'; post: CityPost; pinned: boolean } | { key: 'quiet'; kind: 'quiet' } | { key: 'seeAll'; kind: 'seeAll'; count: number | undefined }`
  - `neighborRows(input: { theirs: CityPost[] | null; pinned: CityPost[]; count: number | undefined; hasMore: boolean; all: boolean; hideClosed: boolean; skip: readonly PostTemplate[]; grouping?: FeedGrouping; nowMs: number }): { rows: NeighborRow[]; short: boolean }` — `short` is true when fewer than 4 unpinned posts are showable, `hasMore` is true and `all` is false

Card rules for `cardActions`: not own → `next: null, more: ['report']`. Own and past or closed → `more: ['delete']`. Own live: `next` is `'chat'` if `picked`; else `'pick'` if the type has a pick ending and no `chatId`; else `mainEnding`. `more`, without duplicates and without `next`: main ending, pick ending (only with a `chatId`), `'repick'` (only with a `chatId`), then `moreEndings`.

- [ ] **Step 1: Failing tests:**
  - pinned: 4 live safety posts plus yours, a blocked one and a closed one → the 3 newest of the 4.
  - own order: ids `[plain, unseen, waiting]` → `[waiting, unseen, plain]`.
  - actions: live `ask` → `next 'answered'`, `more ['close','delete']`; live `free_lend` without chat → `next 'pick'`, `more ['close','delete']`; with `chatId` and `picked` → `next 'chat'`, `more ['gifted','repick','close','delete']`; neighbor → `['report']`.
  - rows: 6 theirs, `all: false` → 4 posts then `seeAll`; pinned come first with `pinned: true` and do not reduce the 4; `skip: PINNED_TEMPLATES` leaves unpinned safety posts out; `hideClosed` drops closed ones.
  - `short`: 1 showable and `hasMore` → `short: true`, no `quiet` row; none and no more → one `quiet` row; only a pinned post and no more → no `quiet` row.
- [ ] **Step 2:** run the two test files → FAIL.
- [ ] **Step 3:** Implement. Keep `buildFeedRows` until Task 9 removes it.
- [ ] **Step 4:** copy `cityFeed.ts`; all shared tests and the Functions build → PASS.
- [ ] **Step 5:** Commit `feat(shared): neighbor rows, safety pinning and card actions`.

### Task 3: "Found a Dog", place icons and the two drawings

**Files:** Modify `shared/cityFeed.ts` (+ copy), `firebase/functions/src/cityFeed.ts`, `shared/placeIcons.ts`, `{mobile,web}/components/neighbarkhood/templates.ts`, `web/components/mdi-paths.ts`, `web/components/icons.tsx`, `mobile/assets/icons/make-icons.cjs`; create `mobile/assets/icons/walk{,@2x,@3x}.png`, `pawshop{,@2x,@3x}.png`.

**Interfaces — produces:**
- `POST_TEMPLATES.found_dog.label === 'Found a Dog'`; every user-visible "Found a Pup" string, including the photo error in `functions/src/cityFeed.ts`, reads "Found a Dog"
- `PLACE_ICONS`: vet `medical-bag`, groomer `content-cut`, daycare `bed`, trainer `whistle`, park `tree`, petstore `store` (drawn as the paw shop on tiles and rows), sitter `account-heart`, other `map-marker`
- `TEMPLATE_GLYPHS` / `TEMPLATE_ICONS`: walk_buddy `dog-side`, free_lend `gift`, recommend `fire-hydrant`, sitter_swap `home-heart`, ask `chat-question`, heads_up `bullhorn`, found_dog `dog`
- web `WalkIcon({ size })`, `PawShopIcon({ size })` in `icons.tsx`

The drawings (SVG, ink `#2A1F4A`):

```svg
<!-- walk: viewBox 0 0 52 38 -->
<g fill="none" stroke="#2A1F4A" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="4.2" d="M11 13 L12 22 L8 29 L6 35 M12 22 L17 28 L17 35"/><path stroke-width="3.2" d="M11 14 L19 20 M11 14 L6 20"/><path stroke-width="1.4" d="M19 20 Q28 30 40 22"/><path stroke-width="2.8" d="M32 28 L30 35 M35 28 L36 35 M41 28 L40 35 M43 28 L46 35"/><path stroke-width="2.6" d="M31 24 Q26 22 27 17"/></g><g fill="#2A1F4A"><circle cx="12" cy="6" r="4.6"/><rect x="29" y="22" width="16" height="8" rx="4"/><circle cx="44" cy="19" r="5"/><rect x="45" y="18" width="7" height="4.5" rx="2.2"/><path d="M41 15 L39 21 L43 20 Z"/></g>
<!-- paw shop: viewBox 0 0 64 64 -->
<g stroke="#2A1F4A" stroke-width="2.6" stroke-linejoin="round"><rect x="11" y="25" width="42" height="33" rx="2" fill="#FFF9EC"/><path d="M12 8 H52 L58 22 H6 Z" fill="#FF5C8D"/><path d="M6 22 Q10.3 31 14.7 22 Q19 31 23.3 22 Q27.7 31 32 22 Q36.3 31 40.7 22 Q45 31 49.3 22 Q53.7 31 58 22 Z" fill="#FF5C8D"/><path d="M22 8 L19 22 M32 8 V22 M42 8 L45 22" fill="none"/></g><g transform="translate(21 34) scale(1.1)" fill="#2A1F4A"><ellipse cx="10" cy="13.5" rx="5" ry="4.3"/><circle cx="3.6" cy="8.6" r="2.2"/><circle cx="7.4" cy="4.4" r="2.3"/><circle cx="12.6" cy="4.4" r="2.3"/><circle cx="16.4" cy="8.6" r="2.2"/></g>
```

- [ ] **Step 1:** In `shared/cityFeed.test.ts` assert the new label; add a case in `shared/places.test.ts` that `PLACE_ICONS.vet === 'medical-bag'`. Run → FAIL.
- [ ] **Step 2:** Rename and swap icons. Add each new web icon's path to `mdi-paths.ts` from `mobile/node_modules/@expo/vector-icons` or the MDI 7.4.47 source, matching the existing format.
- [ ] **Step 3:** Add both drawings to `make-icons.cjs` (30pt, 1x/2x/3x, PNG; walk keeps its ink color so the app can tint it) and run the command in its header.
- [ ] **Step 4:** Shared tests, Functions build, `npm run typecheck` (mobile), `npx tsc --noEmit` (web) → PASS. Look at the PNGs.
- [ ] **Step 5:** Commit `feat: Found a Dog name, new place icons and tile drawings`.

### Task 4: iPhone grids and lost-dog bar

**Files:** Create `mobile/components/neighbarkhood/TileArt.tsx`; modify `CategoryGrid.tsx`, `SniffSpots.tsx`, `Composer.tsx`, `mobile/components/LostDogButton.tsx`, `mobile/app/(tabs)/pack.tsx`.

**Interfaces — produces:**
- `TemplateArt({ type: PostTemplate | 'all', color })`, `PlaceArt({ category: PlaceCategory, color })`
- `LostDogButton` gains `bar?: boolean`: red, at least 44pt, "Report my dog lost" / "{dog} is missing"; the `row` variant is removed

- [ ] **Step 1:** `TileArt`: walker PNG; `home` with a `paw` laid over it; `dog` with a red (`colors.danger`) "?" badge at bottom right; paw shop PNG; every other type its glyph.
- [ ] **Step 2:** Both grids: square tiles, 2pt ink border, radius 12, colors from Global Constraints, no circles. All (or the selected Sniff Spots filter) is ink fill with cream drawing. Empty: drawing at 45% opacity, label full strength, spoken label unchanged. Number badge stays top right.
- [ ] **Step 3:** In `pack.tsx` show the bar above the grid for every feed state unless `profile.memorialSince`; remove the old large button there and the row in `Composer`. The collapsed bar gets the compact siren.
- [ ] **Step 4:** `SniffSpots.tsx` sections: "Neighbors asking" (the screen passes its asks; show 2), "Your sniffs" (2), "Neigh-sniffs" (`PLACE_TOP_NEIGHBORS`, 3), each with "See all N" in place when there are more. The limits hold under a tile filter, and changing the filter closes them again. After adding a spot, "Your sniffs" opens fully so the new one shows. Add `PLACE_TOP_YOURS = 2` and `ASKS_SHOWN = 2` in `SniffSpots.tsx` on each app.
- [ ] **Step 5:** `npm run lint`, `npm run typecheck` → PASS. Commit `feat(mobile): color-tile grids, Sniff Spots sections and lost-dog bar`.

### Task 5: iPhone cards and ⋯ menu

**Files:** Create `mobile/components/neighbarkhood/ActionSheet.tsx`; modify `PostCard.tsx`.

**Interfaces — consumes** `cardActions`. **Produces:** `PostCard` prop `compact?: boolean`; `ActionSheet({ visible, title, items: { key; label; icon; danger?; onPress }[], onClose })`.

- [ ] **Step 1:** `ActionSheet`: bottom `Modal` like the category sheet in `FrontScreen`, 44pt rows, "Cancel", `accessibilityViewIsModal`.
- [ ] **Step 2:** The card shows: answer buttons (neighbor, as today, including "We go to…" and Cheer), your `next` action, a reply button with the count, and "⋯" (`accessibilityLabel="More options"`). Everything in `more` goes in the sheet; endings keep `confirmEnding`; `report` calls today's `openReportSheet`. Remove the More/Less toggle.
- [ ] **Step 3:** `compact`: one header line (name or your text · type · time), text clamped to 2 lines, no post photo, whole header opens the post. "Who's in" rows are unchanged.
- [ ] **Step 4:** lint, typecheck → PASS. Commit `feat(mobile): one main action per card, the rest behind ⋯`.

### Task 6: iPhone home, category, My Barks

**Files:** Modify `FrontScreen.tsx`, `PostGroups.tsx`, `app/pack/city/[type].tsx`, `app/pack/mine.tsx`, `app/pack/updates.tsx`, `app/pack/post/[id].tsx`, `app/pack/chats/[id].tsx`, `app/(tabs)/pack.tsx`, `Composer.tsx`, `lib/cityFeed.ts`; create `MyBarksButton.tsx`; delete `HomeButtons.tsx`.

**Interfaces — consumes** Tasks 1, 2, 5. **Produces** in `lib/cityFeed.ts`: `readSeenMap(): Promise<SeenMap>`, `markTargetSeen(id: string): void` (AsyncStorage key `neighbarkhood.seen`); `loadUpdates(uid, blocked, seenAtMs, seen)`. `readUpdatesSeen` stays as the baseline; `markUpdatesSeen` is deleted.

- [ ] **Step 1:** Post and chat screens call `markTargetSeen(id)` on focus **and** on leaving.
- [ ] **Step 2:** `MyBarksButton({ count })`: "My Barks" pill with a number, none at 0, spoken "My Barks, N new". Count is `newLines(...).length`; a failed load shows none. Remove the bell.
- [ ] **Step 3:** Home: "Neigh-barks" from `neighborRows` with `hideClosed: true`, `skip: PINNED_TEMPLATES`; pinned from one `loadPostsPage` per pinned type. When `short`, load the next page. `quiet`: "Be the first to bark" with Walkies, Ask the Pack, Up for Grabs buttons opening `Composer` on that type; without a finished profile, today's note. "See all N" expands and pages. No own posts on home.
- [ ] **Step 4:** Category screens (not Sniff Spots, which keeps its list): `neighborRows` with `hideClosed: false`, `skip: []`, no pinned, grouping kept; with live posts of yours, a "You have N posts here" row to My Barks. Found a Dog's post button reads "I found a dog".
- [ ] **Step 5:** My Barks: title "My Barks"; "New" (`newLines`, hidden if empty, opening a line as `updates.tsx` does today); "Your posts" with the "N of 3 live posts" line, `orderOwnPosts`, 2 compact cards then "See all N" in place; collapsed rows "Posts you joined", "Private chats" (the "New" tag now from `newLines`), "Past posts" (from `splitOwnPosts(await loadOwnPosts(uid), now).past`).
- [ ] **Step 6:** After any successful post, go to `/pack/mine`. `updates.tsx` becomes `<Redirect href="/pack/mine" />`.
- [ ] **Step 7:** lint, typecheck, `node … --test lib/*.test.ts` in `mobile/` → PASS. Commit `feat(mobile): Neigh-barks home and My Barks`.

### Task 7: Web grids and lost-dog bar

**Files:** Create `web/components/neighbarkhood/TileArt.tsx`; modify `CategoryGrid.tsx`, `SniffSpots.tsx`, `Composer.tsx`, `web/components/LostDogButton.tsx`, `web/app/app/pack/page.tsx`.

Same interfaces and rules as Task 4, using `WalkIcon`, `PawShopIcon` and `Icon`.

- [ ] **Step 1:** Build as Task 4, including the Sniff Spots sections.
- [ ] **Step 2:** In `web/`: `npm run lint`, `npx tsc --noEmit` → PASS. Commit `feat(web): color-tile grids and lost-dog bar`.

### Task 8: Web cards and ⋯ menu

**Files:** Create `web/components/neighbarkhood/ActionMenu.tsx` (dialog following `ConfirmDialog.tsx`: focus trap, Escape closes, focus returns to ⋯); modify `PostCard.tsx`.

- [ ] **Step 1:** Build as Task 5. `ActionMenu` takes the same props with `open` for `visible`.
- [ ] **Step 2:** lint, `tsc` → PASS. Commit `feat(web): one main action per card, the rest behind ⋯`.

### Task 9: Web home, category, My Barks; remove the old rows

**Files:** Modify `FrontScreen.tsx`, `PostGroups.tsx`, `web/app/app/pack/{page.tsx,mine/page.tsx,updates/page.tsx,city/[type]/page.tsx,post/[id]/page.tsx,chats/[id]/page.tsx}`, `web/lib/cityFeed.ts`; create `MyBarksButton.tsx`; delete `HeaderLinks.tsx`; remove `buildFeedRows`, `FeedOpen`, `FeedRow` and their tests from `shared/`.

- [ ] **Step 1:** Build as Task 6, with `localStorage` for the seen map, "leaving" meaning unmount or tab hidden, `useUnreadUpdates` replaced by `useNewCount(uid): number`, and `/app/pack/updates` calling `redirect('/app/pack/mine')`.
- [ ] **Step 2:** Delete the old row builder; `grep -rn "buildFeedRows\|HomeButtons\|HeaderLinks\|pack/updates" mobile web shared` shows only the two redirect files.
- [ ] **Step 3:** All shared tests; mobile lint and typecheck; web lint, `tsc`, `npm run build` → PASS. Commit `feat(web): Neigh-barks home and My Barks`.

### Task 10: Check it running

- [ ] **Step 1:** Emulators (`TESTING-LOCAL.md` section 7), two members in one city. Check web (`web-emulators`) and the iPhone simulator: home busy, quiet and scrolled; one category; Sniff Spots with more than 2 of your spots and 3 of neighbors'; My Barks; ⋯ menu; a waiting pick stays counted; reading a post clears its line, including a reply that arrives while open.
- [ ] **Step 2:** Repeat home and a card at the largest text size on a small phone.
- [ ] **Step 3:** Rules tests and callable tests (commands in `CLAUDE.md`) → PASS. Stop the emulators.
- [ ] **Step 4:** Report with screenshots. Deploying Functions (for the "Found a Dog" wording) and releasing are the owner's steps.
