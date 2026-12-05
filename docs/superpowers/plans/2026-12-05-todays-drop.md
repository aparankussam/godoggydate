# Today's Drop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Discover radar with one daily card stack (dogs, then Pack Days), one fresh bark and one toy, on web and iPhone.

**Architecture:** Rules live in a new pure module `shared/todaysDrop.ts` and in `shared/discoverLanding.ts`. Each app gets a `DropStack` component beside its `Landing`, and reuses the deck's own swipe path for WOOF and skip. No Firestore rules, index or Cloud Functions change.

**Tech Stack:** Next.js + Tailwind (`web/`), Expo + React Native, reanimated, gesture-handler (`mobile/`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, section 8. This plan replaces stages 4 and 5.

## Global Constraints

- Mirrors: every web component has an iPhone twin named in its header comment; change both.
- 44px touch targets; every icon button has an accessible name; WCAG AA contrast on stickers.
- Reduce motion: no tilt, no spring, no stamp animation; cards cross-fade.
- Never show an invented dog, photo or count. Counts exact up to 20, then `countLabel`.
- Kilometres outside the US (`usesKm`); stored values stay miles.
- Never store or log map names, addresses or coordinates.
- No new dependencies. Icons: MaterialCommunityIcons; new web names go in `web/scripts/make-icons.cjs`.
- Pack Day joining keeps the rules agreement (`acceptedRules`); nothing joins without it.
- Commits end with the session's attribution line. Nothing is pushed.

## Decisions the spec leaves open

- **The drop is fixed for the day.** Its ids are kept on the device per member, so the bars don't shrink as cards are used, and a finished drop doesn't refill. Dogs or Pack Days that arrive later fill free places only.
- **"I'm in"** opens a bottom sheet with the Pack Day rules, the agree box and a Join button, so nothing joins without agreement.
- **Details on a dog card** opens the deck with that dog on top (today's `onSniff(dog)`), where Details, Report and Block already are.
- **"See all · N"** counts the open barks among the newest 12 read; when all 12 were returned it reads "N+".

## Review Focus

1. A dog is swiped, then undone (iPhone undo bar, web toast): it returns to the drop in its old place and the bars step back. Test: Task 1.
2. The app stays open past midnight: the next focus builds a new drop. Test: Task 1.
3. The member blocks a dog or host from a card: it leaves the drop at once and is not replaced by an error. Tests: Task 1 (hosts), Task 4 manual (dogs).
4. A WOOF write fails: the member sees the existing "didn't save" message and the dog comes back. Task 4 and Task 6 manual.
5. A Pack Day fills or is cancelled between load and "I'm in": the sheet shows `packDayErrorMessage` and the card stays skippable. Task 4 and Task 6 manual.

---

### Task 1: Drop rules

**Files:** Create `shared/todaysDrop.ts`, `shared/todaysDrop.test.ts`.

**Interfaces — Produces:**

```ts
export const DROP_MAX_DOGS = 5;
export const DROP_MAX_PACK_DAYS = 2;
export interface DropDogLike { id: string; compat: { score: number; warnings: string[]; limits?: { cautionCount: number } } }
export function rankDropDogs<T extends DropDogLike>(dogs: readonly T[]): T[];      // sortFeed's order: tripped limits last, then score
export function dropReason(reasons: readonly string[], breed: string): string;
export function dropSticker(age: string | undefined, miles: number | undefined, km: boolean): string;
export function dropPackDays(events: readonly PackDay[], viewer: { uid: string; city: string; state: string; smallDog: boolean; blocked: ReadonlySet<string> }, nowMs: number): PackDay[]; // all that qualify, soonest first
export function packDayWhenWord(localDate: string, now: Date): string;             // 'today' | 'tomorrow' | 'Sat'
export interface DropRecord { day: string; ids: string[]; hidden: string[] }        // ids are 'dog:<id>' or 'day:<id>'
export function nextDrop(stored: DropRecord | null, today: string, dogIds: readonly string[], dayIds: readonly string[]): DropRecord;
export function dropLeft(record: DropRecord, dogIds: readonly string[], dayIds: readonly string[]): string[]; // ids still to act on, in record order, dogs first
export type DropState = 'card' | 'finished' | 'sniffed' | 'first';
export function dropState(input: { total: number; left: number; moreDogs: number; seen: number }): DropState;
```

`dogIds` and `dayIds` are bare ids of what is still available, already ranked.

- [ ] **Step 1: Write the failing tests**

```ts
const dog = (id: string, score: number, cautions = 0) => ({ id, compat: { score, warnings: [], limits: { cautionCount: cautions } } });

test('tripped limits sink, then best fit', () => {
  assert.deepEqual(rankDropDogs([dog('a', 90, 1), dog('b', 60), dog('c', 80)]).map((d) => d.id), ['c', 'b', 'a']);
});

test('the reason is about the dogs, else the breed', () => {
  assert.equal(dropReason(['Both marked vaccinated', 'Same energy level'], 'Corgi'), 'Same energy level');
  assert.equal(dropReason(['Biscuit is marked vaccinated', 'Vet check on file', 'Very close by'], 'Corgi'), 'Corgi');
});

test('sticker', () => {
  assert.equal(dropSticker('puppy', 0.4, false), 'Pup · Under 1 mi');
  assert.equal(dropSticker('adult', 10, true), 'Adult · 16 km');
  assert.equal(dropSticker('senior', undefined, false), 'Senior');
  assert.equal(dropSticker(undefined, -1, false), '');
});

// dropPackDays: from one qualifying event, each of these changes removes it:
// status 'cancelled', already over, other city, other state, hostUid = viewer,
// viewer in attendeeUids, attendeeUids.length = capacity, host blocked,
// smallDogsOnly with smallDog false. Two qualifying events come back soonest first.

test('when word', () => {
  const now = new Date(2026, 11, 5, 23, 0);
  assert.equal(packDayWhenWord('2026-12-05', now), 'today');
  assert.equal(packDayWhenWord('2026-12-06', now), 'tomorrow');
  assert.equal(packDayWhenWord('2026-12-12', now), 'Sat');
});

test('the drop holds five dogs and two Pack Days, and stays that way all day', () => {
  const first = nextDrop(null, 'd1', ['a','b','c','d','e','f'], ['x','y','z']);
  assert.deepEqual(first.ids, ['dog:a','dog:b','dog:c','dog:d','dog:e','day:x','day:y']);
  const later = nextDrop(first, 'd1', ['f'], []);            // five used up
  assert.deepEqual(later.ids, first.ids);
  assert.deepEqual(dropLeft(later, ['f'], []), []);
});

test('free places fill later; an undone dog returns to its place', () => {
  const first = nextDrop(null, 'd1', ['a','b'], []);
  const grown = nextDrop(first, 'd1', ['b','n'], []);
  assert.deepEqual(grown.ids, ['dog:a','dog:b','dog:n']);
  assert.deepEqual(dropLeft(grown, ['n','a','b'], []), ['dog:a','dog:b','dog:n']);
});

test('a new day starts over; a hidden Pack Day stays out of today only', () => {
  const old = { day: 'd1', ids: ['dog:a','day:x'], hidden: ['x'] };
  assert.deepEqual(dropLeft(old, ['a'], ['x']), ['dog:a']);
  assert.deepEqual(nextDrop(old, 'd2', ['a'], ['x']), { day: 'd2', ids: ['dog:a','day:x'], hidden: [] });
});

test('end states', () => {
  assert.equal(dropState({ total: 3, left: 1, moreDogs: 0, seen: 0 }), 'card');
  assert.equal(dropState({ total: 3, left: 0, moreDogs: 4, seen: 3 }), 'finished');
  assert.equal(dropState({ total: 3, left: 0, moreDogs: 0, seen: 3 }), 'sniffed');
  assert.equal(dropState({ total: 0, left: 0, moreDogs: 0, seen: 7 }), 'sniffed');
  assert.equal(dropState({ total: 0, left: 0, moreDogs: 0, seen: 0 }), 'first');
});
```

- [ ] **Step 2:** `node --experimental-strip-types --no-warnings --test shared/todaysDrop.test.ts` fails (module missing).
- [ ] **Step 3:** Implement. Reasons skipped: any containing "vaccinated", "Vet check on file", "Very close by". Age words: puppy "Pup", adult "Adult", senior "Senior". Distance text matches `formatDistanceMiles` ("Under 1 mi"), converted for km. Use `sameCity`, `isPast`, `spotsLeft` from `shared/packDay.ts`. `nextDrop` never re-adds a hidden id.
- [ ] **Step 4:** Same command passes.
- [ ] **Step 5:** Commit `feat(shared): rules for Today's drop`.

### Task 2: One bark, one toy

**Files:** Modify `shared/discoverLanding.ts`, `shared/discoverLanding.test.ts`.

**Interfaces — Produces:**

```ts
export function pickBark<T extends { template: PostTemplate }>(open: readonly T[]): T | null; // newest-first input
export function seeAllBarks(count: number, capped: boolean): string;                          // 'See all · 4', 'See all · 12+'
export function oneToy<T extends CharmInfo>(toys: readonly T[], earned: readonly string[], barkleDone: boolean): { kind: 'barkle' | 'toy'; toy: T } | null;
```

- [ ] **Step 1: Failing tests**

```ts
const p = (id: string, template: PostTemplate) => ({ id, template });
test('the bark shown asks for an answer, else the newest', () => {
  assert.equal(pickBark([p('1','free_lend'), p('2','sitter_swap'), p('3','ask')])?.id, '2');
  assert.equal(pickBark([p('1','free_lend'), p('2','heads_up')])?.id, '1');
  assert.equal(pickBark([]), null);
});
test('see all', () => {
  assert.equal(seeAllBarks(4, false), 'See all · 4');
  assert.equal(seeAllBarks(12, true), 'See all · 12+');
});
test('one toy', () => {
  const toys = [{ id: 'barkle' }, { id: 'a' }, { id: 'b' }];
  assert.equal(oneToy(toys, [], false)?.kind, 'barkle');
  assert.equal(oneToy(toys, ['a'], true)?.toy.id, 'b');
  assert.equal(oneToy(toys, ['a','b'], true), null);
});
```

Asking templates: `ask`, `walk_buddy`, `sitter_swap`.

- [ ] **Step 2–4:** Fail, implement, pass: `node --experimental-strip-types --no-warnings --test shared/discoverLanding.test.ts`.
- [ ] **Step 5:** Commit `feat(shared): one bark and one toy on the landing`.

### Task 3: Data both screens need

**Files:** Modify `web/lib/discover.ts`, `mobile/lib/discover.ts`, `web/lib/discoverLanding.ts`, `mobile/lib/discoverLanding.ts`.

**Interfaces — Produces:**
- Both feed results gain `fartherDogs`: unswiped, unblocked, living dogs with a measured distance beyond the radius, nearest first, at most 5, as the same feed-dog type as `dogs` (`locality: 'near'`). Web: `DiscoverDeck.fartherDogs`; iPhone: `DiscoverFeedResult.fartherDogs`.
- `loadFreshBarks(city, blocked): Promise<{ open: CityPost[]; capped: boolean }>` (all open of the newest 12; `capped` when 12 documents came back).
- `loadDropRecord(uid): DropRecord | null` and `saveDropRecord(uid, record)` (web, localStorage `gdd.drop.<uid>`); iPhone the same as Promises over AsyncStorage. Unreadable or malformed values give null.

- [ ] **Step 1:** Implement. `beyondRadiusMiles` stays until Task 8.
- [ ] **Step 2:** `npx tsc --noEmit` in `web/`, `npm run typecheck` in `mobile/`. The only errors are the `loadFreshBarks` callers; adjust them to `.open.slice(0, 4)` so both pass.
- [ ] **Step 3:** Commit `feat: farther dogs, bark counts and the stored drop`.

### Task 4: iPhone stack

**Files:** Create `mobile/components/discover/DropStack.tsx`, `mobile/components/discover/JoinSheet.tsx`.

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
export type DropItem = { kind: 'dog'; dog: DiscoverDog; outside: string | null } | { kind: 'day'; event: PackDay };
// DropStack props
{ items: DropItem[];            // still to act on; items[0] is on top, items[1] peeks
  total: number;                // bars; filled = total - items.length + 1
  km: boolean;
  onSwipe: (dog: DiscoverDog, action: 'like' | 'pass') => void;
  onJoin: (event: PackDay) => void;
  onHideDay: (event: PackDay) => void;
  onDetails: (item: DropItem) => void }
// JoinSheet props: { event: PackDay | null; onClose: () => void; onJoined: (event: PackDay) => void }
```

- [ ] **Step 1:** `DropStack`: card per spec (photo through `CoverImage` with the hero focus; one sticker; name; `dropReason`; `outside` replaces the sticker with "Outside your 50 mi"). Pack Day card: green, sticker "Pack Day · tomorrow", title, place, `goingSummary`. Buttons: skip, pink "WOOF" or "I'm in", details. Drag past a third of the width acts like the button, using `Gesture.Pan` as in `SwipeCard.tsx`; light haptic for skip and "I'm in", medium for WOOF. A "WOOF!" stamp lands on the photo and the next card slides up.
- [ ] **Step 2:** `JoinSheet`: `PackDayRules` + Join; calls `joinPackDay`, tracks `packday_rsvp` with `via: 'drop'`, shows `packDayErrorMessage` on failure and stays open.
- [ ] **Step 3:** `npm run lint && npm run typecheck` in `mobile/` pass.
- [ ] **Step 4:** Commit `feat(mobile): Today's drop card stack`.

### Task 5: iPhone landing

**Files:** Modify `mobile/components/discover/Landing.tsx`, `mobile/components/discover/Strips.tsx`, `mobile/app/(tabs)/discover.tsx`.

**Interfaces — Consumes:** Tasks 1–4. New `Landing` props: `onSwipe` (the screen's `handleSwipe`), `fartherDogs: DiscoverDog[]`. Dropped: `beyondRadiusMiles`, `loadedRadius` if then unused.

- [ ] **Step 1:** Build the items: ranked deck dogs, or `fartherDogs` with `outside` set when none are in range; Pack Days from `listUpcomingPackDays` through `dropPackDays` (blocked ids included). `nextDrop` on every focus and data change, saved when it differs. Day key: `new Date().toDateString()`.
- [ ] **Step 2:** Replace radar, count line and button with the stack. End states by `dropState`, copy from the spec's table: `finished` ("Keep sniffing" → `onSniff()`), `sniffed` ("Look farther" opens `RadiusChips`), both with "Second chance · N skipped" only when N > 0; `first` shows the member's own card (tap → Pupfile), "Ping me when a pup lands" or the "Neighbor alerts on" badge (existing waitlist handlers), "Invite a dog friend" (`onInvite`), "Host a Pack Day" (`/pack/new`).
- [ ] **Step 3:** Radius link under the stack. Keep the logo, reminder line, greeting, location prompts and failure message.
- [ ] **Step 4:** `Strips.tsx`: `FreshBarks` is one full-width card with "See all · N"; `NewToys` is one card with "See all" → `/(tabs)/playroom`, hidden when `oneToy` is null.
- [ ] **Step 5:** `npm run lint && npm run typecheck`; mobile helper tests pass.
- [ ] **Step 6:** Commit `feat(mobile): Discover opens on Today's drop`.

### Task 6: Web stack

**Files:** Create `web/lib/swipeActions.ts`, `web/components/discover/DropStack.tsx`, `web/components/discover/JoinSheet.tsx`; modify `web/components/SwipeStack.tsx`.

**Interfaces — Produces:**

```ts
export async function likeDog(dog: FeedDog, ctx: { currentUserId: string; currentDogId: string; via?: 'drop' }): Promise<{ matchId: string | null }>; // throws when the write fails
export function passDog(dog: FeedDog, ctx: same, opts: { blocked?: boolean; onRestore?: (dog: FeedDog) => void }): Promise<boolean>;
```

Moved from `handleLike` and `handlePass`: analytics, first-swipe, `rememberSwipe`, demo handling, the write and the undo toast. A failed like calls `forgetPass(currentUserId, target)` so the dog can return. `DropStack` and `JoinSheet` take the same props as their iPhone twins with `FeedDog`.

- [ ] **Step 1:** Extract; `SwipeStack` calls the new functions with unchanged behavior.
- [ ] **Step 2:** `DropStack` (pointer drag, `prefers-reduced-motion`) and `JoinSheet` (the rules slip and checkbox from `PackDayDetail.tsx`, moved to one shared component used by both).
- [ ] **Step 3:** `npm run lint && npx tsc --noEmit` in `web/`.
- [ ] **Step 4:** Commit `feat(web): Today's drop card stack`.

### Task 7: Web landing

**Files:** Modify `web/components/discover/Landing.tsx`, `web/components/discover/Strips.tsx`, `web/app/app/page.tsx`.

**Interfaces — Consumes:** Tasks 1–3, 6. New `Landing` props: `fartherDogs`, `onSwiped(dog)` (page removes it from `activeFeed`), `onMatch` (page `handleMatch`), `onRestore` (page `restoreSkippedDog`), `onInvite` (the share text from `GrowPackCard.tsx`).

- [ ] **Step 1:** Same assembly and end states as Task 5; "Host a Pack Day" → `/app/pack/new`.
- [ ] **Step 2:** Check that `MatchModal` shows while the landing is up, and that a drop swipe doesn't switch to the deck or reset it.
- [ ] **Step 3:** Strips as in Task 5.
- [ ] **Step 4:** `npm run lint && npx tsc --noEmit` pass.
- [ ] **Step 5:** Commit `feat(web): Discover opens on Today's drop`.

### Task 8: Remove the radar

**Files:** Delete `Radar.tsx` and `CartoonDog.tsx` (both apps); strip their rules from `web/components/discover/discover.css` (keep the polaroid sway). Remove from `shared/discoverLanding.ts` and its tests: `radarRings`, `radarDogs`, `radarPoint`, `radarAngles`, `countLine`, `landingButton`, `toyStrip`, and anything only they used; remove `beyondRadiusMiles` if unused. Add a line at the top of the stage 4 and 5 plans: "Replaced by 2026-12-05-todays-drop.md".

- [ ] **Step 1:** Delete; `/usr/bin/grep -rn "radar\|CartoonDog\|toyStrip\|landingButton\|countLine" shared web/components web/app web/lib mobile/app mobile/components mobile/lib` finds nothing.
- [ ] **Step 2:** All checks: shared tests, mobile helper tests, `npm run lint`, `npx tsc --noEmit`, `npm run build` in `web/`; `npm run lint`, `npm run typecheck` in `mobile/`.
- [ ] **Step 3:** Commit `chore: remove the Discover radar`.

### Task 9: See it running

Emulators per `TESTING-LOCAL.md` section 7. Web at `http://127.0.0.1:3002`, iPhone 17 Pro simulator.

- [ ] Drop with dogs: WOOF, skip, undo, drag, details; bars advance.
- [ ] A match from the drop shows the match screen.
- [ ] Pack Day card: sheet, join without the box ticked is impossible, join, card leaves.
- [ ] Drop finished: "Keep sniffing" / "sniffed" states, second chance.
- [ ] Radius 10 mi with only farther dogs (edit one seeded dog's coordinates): sticker shows, saved radius unchanged.
- [ ] Newbie member in an empty city: own card, ping, badge, invite, host.
- [ ] One bark and one toy with their "See all" links.
- [ ] iPhone: greeting, card and buttons fit on first view without scrolling.
- [ ] Stop emulators and Metro.
