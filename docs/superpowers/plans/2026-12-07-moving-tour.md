# Moving App Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the first-run tour travel to the real thing on each page: it glides, scrolls the page, sizes itself to the stop, and ends on WOOF. Do this on web and iPhone.

**Architecture:**
- `shared/tour.ts` becomes the route as data: pages of stops, plus pure helpers for moving, story-bar fill and the finale.
- Each platform marks its targets with an id. Web uses a `data-tour-target` attribute. The iPhone uses a ref registry.
- Each `AppTour` finds the active target, scrolls it to the middle, measures it, and animates the hole and bubble there.

**Tech Stack:**
- Next.js + Tailwind (web)
- Expo / React Native + Reanimated (iPhone)
- `node --test` for the shared logic

**Spec:** `docs/superpowers/specs/2026-12-07-moving-tour-design.md`

## Global Constraints

- Keep the navy and cream look of the current tour:
  - bubble `bg-brown` / `colors.ink` with a cream 2px border
  - pink ring
  - scrim `rgba(20,14,40,0.7)`
- Pacing: one tap per stop. Next, a tap on the right two-thirds of the dimmed screen, or ArrowRight moves forward. Back, a tap on the left third, or ArrowLeft moves back. Escape skips. Back crosses pages.
- Story bar: 5 segments, one per page. Earlier pages are full. The current page fills to `(stop + 1) / stops.length`. This is my call: the current part shows as reached, as today's bar does.
- Motion: about 350ms ease-out for hole and bubble moves. Paw prints and bones stay under about 400ms. With Reduce Motion on, moves are instant and there are no paws or bones.
- Bubble sizes: `small` is about 240px wide with one line of body. `large` is about 340px (today's width) with at most two lines. Clamp to the screen with a 12px edge.
- A target not found within about 1.5s of reaching its page skips that stop, in the direction of travel.
- No server or Firestore changes. The seen flag stays where it is.
- Edit the 700–1,400-line screens narrowly (Discover, profile).
- Commit only when the user asks. Commit steps below are where a commit would go; skip them unless told to.

## Review Focus

1. **A stop's target is missing:** a memorial dog has no siren, or a page is slow or empty. The tour moves on in the direction of travel and never hangs on a blank hole. Tested in Task 1 (`stepPast`).
2. **Replay from Pupfile settings** ends on the "You're all set" card, never WOOF. Tested in Task 1 (`finale`); wired in Tasks 2 and 5.
3. **Top card is a Pack Day, or the drop is empty:** the finale falls back to the finish card and never spotlights "I'm in". Tested in Task 1 (`finale`).
4. **Leaving the tour some other way** (browser Back, a tab press on iPhone) still ends the tour now that query strings change between stops. Checked in Tasks 3 and 6.
5. **Rotating or resizing, and large text sizes:** the hole follows the target, and a tall bubble stays on screen. Checked in Tasks 3 and 6.

---

### Task 1: The route as data (shared)

**Files:**
- Modify: `shared/tour.ts`
- Test: `shared/tour.test.ts`
- Modify: `web/lib/tour.ts`, `mobile/lib/tour.ts` (re-exports)

**Interfaces:**
- Produces:
  - `type TourTargetId = 'drop-card' | 'pack-days' | 'pack-feed' | 'pack-spots' | 'tab-matches' | 'play-barkle' | 'play-zoomies' | 'play-treats' | 'pupfile-siren' | 'pupfile-care' | 'drop-woof'`
  - `interface TourStop { target: TourTargetId; title: string; body: string; size: 'small' | 'large'; query?: string }`
  - `interface TourPage { tab: TourTab; stops: readonly TourStop[] }`
  - `const TOUR_PAGES: readonly TourPage[]`
  - `const TOUR_STOPS: readonly (TourStop & { tab: TourTab; page: number; part: number })[]`: the flat list. Cursor `index` keeps today's meaning: 0 is the welcome, 1..N are stops, N+1 is the finale.
  - `function storyFill(index: number): number[]`: 5 numbers from 0 to 1.
  - `function stepPast(index: number, dir: 1 | -1, isMissing: (i: number) => boolean): number`: the next index in `dir` whose stop isn't missing. Index 0 and N+1 are never missing.
  - `function finale(replay: boolean, topKind: 'dog' | 'day' | null): 'woof' | 'card'`
  - `const WOOF_STOP: TourStop`: the finale stop, target `'drop-woof'`.
  - Keep `tourWelcome`, `tourFinish`, `tourSeenKey`, `TourTab`, `PackView`.
  - Remove `TOUR_STEPS` and `TourStep` in Task 6, once both `AppTour`s have moved off them. Until then leave them in place so each task compiles.

- [ ] **Step 1: Write the failing tests** in `shared/tour.test.ts`, beside the existing welcome, finish and key tests:
  - `TOUR_PAGES` tabs in order are `['discover','pack','matches','playroom','profile']`. Stop targets in order are `drop-card, pack-days, pack-feed, pack-spots, tab-matches, play-barkle, play-zoomies, play-treats, pupfile-siren, pupfile-care`.
  - `TOUR_STOPS.length === 10`. `TOUR_STOPS[2]` has `{ tab: 'pack', page: 1, part: 1, query: 'view=feed' }`. The care stop has `query: 'tab=care'`.
  - Every stop with `size: 'small'` has a body of at most 90 characters. Every `large` body is at most 160.
  - `storyFill(0)` is `[0,0,0,0,0]`. `storyFill(1)` is `[1,0,0,0,0]`. `storyFill(2)` is `[1,1/3,0,0,0]`. `storyFill(10)` is `[1,1,1,1,1]`.
  - `stepPast(8, 1, i => i === 9)` is `10`, skipping the siren. `stepPast(10, -1, i => i === 9)` is `8`. `stepPast(10, 1, () => true)` is `11`, the finale.
  - `finale(false,'dog')` is `'woof'`. `finale(false,'day')` is `'card'`. `finale(false,null)` is `'card'`. `finale(true,'dog')` is `'card'`.
  - The neighbarkhood test now reads the `pack-feed` stop's body.

- [ ] **Step 2: Run** `node --experimental-strip-types --no-warnings --test shared/tour.test.ts`. Expected: FAIL, the new exports are missing.

- [ ] **Step 3: Implement** the exports in `shared/tour.ts`, with this copy (exact):

| target | size | title | body |
|---|---|---|---|
| drop-card | large | Today’s drop | A fresh handful of dogs near you, every day. Say WOOF to one you’d like to meet. WOOF back and it’s a match. |
| pack-days | small | Pack Days | Open group playdates at a public place. Just show up. |
| pack-feed | small | Neighbarkhood | Your local dog noticeboard: lost dogs, heads-ups, sitter swaps. |
| pack-spots | small | Sniff Spots | Vets, groomers and parks, ranked by neighbors’ Wags. |
| tab-matches | small | Matches | Everyone you matched with. Chat and plan the playdate here. |
| play-barkle | large | Barkle | A new breed puzzle every day. Six guesses. |
| play-zoomies | small | Zoomies | Games to play: Snoot Boop and friends that talk back. |
| play-treats | small | Treat Lab | Keepsakes you make about your dog. |
| pupfile-siren | small | Lost dog siren | If your dog ever goes missing, tap this to alert owners nearby. |
| pupfile-care | small | Care | Vet visits, meds and reminders, all in one place. |
| drop-woof (`WOOF_STOP`) | small | Say WOOF | Tap WOOF on your first dog. That’s it, you’re in. |

`query`: `pack-days` gets `view=days`, `pack-feed` gets `view=feed`, `pack-spots` gets `view=spots`, `pupfile-care` gets `tab=care`.

- [ ] **Step 4: Run** the Step 2 command, then the full shared suite: `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. Expected: PASS, including the other shared tests.

- [ ] **Step 5: Re-export** `TOUR_PAGES, TOUR_STOPS, WOOF_STOP, storyFill, stepPast, finale` and the types from `web/lib/tour.ts` and `mobile/lib/tour.ts`, next to the existing re-exports.

- [ ] **Step 6: Commit** (only if asked): `feat(tour): route the tour as pages of stops`

### Task 2: Web targets and replay flag

**Files:**
- Modify:
  - `web/components/discover/DropStack.tsx` (card wrapper and WOOF button)
  - `web/components/playroom/TodayCard.tsx`
  - `web/components/playroom/ToyBox.tsx`
  - `web/app/app/fun/page.tsx`
  - `web/components/LostDogButton.tsx`
  - `web/app/app/profile/page.tsx` (Care section tab and `?tab` handling)
  - `web/app/app/pack/page.tsx` (rename the existing ids)
  - `web/lib/tour.ts`

**Interfaces:**
- Consumes: `TourTargetId`, `finale` (Task 1).
- Produces:
  - DOM `data-tour-target` attributes for every id except `tab-matches`, which stays the nav link found by `href`.
  - `ToyBox` prop `tourTarget?: TourTargetId`, placed on its title row.
  - `TodayCard` puts `play-barkle` on its Barkle header row.
  - `LostDogButton` with `compact` and `where === 'pupfile'` carries `pupfile-siren`.
  - DropStack: `drop-card` on the top card's wrapper. `drop-woof` on the main button only when `top.kind === 'dog'`. Also `data-tour-top={top.kind}` on the stack, so the tour can call `finale(...)`. An empty drop has no stack, which reads as `null`.
  - Pack view tabs: change the existing `data-tour-target` from `` `pack-${v.id}` `` to the ids above. They already match: `pack-days`, `pack-feed`, `pack-spots`.
  - `web/lib/tour.ts`: `replayTour(uid)` also adds `uid` to an in-memory `replaying` set. New `export function isReplay(uid: string): boolean` reads that set. `markTourSeen` deletes from it.
  - Profile page: the `?tab=` effect follows the search params (use `useSearchParams` from `next/navigation`), so a `router.replace('/app/profile?tab=care')` switches the section without a remount.

- [ ] **Step 1:** Add the attributes and props above. Pass `tourTarget="play-zoomies"` and `tourTarget="play-treats"` from `fun/page.tsx`.
- [ ] **Step 2:** In the profile page, make the section follow `useSearchParams().get('tab')`. Keep the `share=1` behaviour once on mount.
- [ ] **Step 3: Verify:** `cd web && npm run lint && npx tsc --noEmit`. Expected: no errors. Then in the browser (preview `web-emulators`, signed in as the seeded biscuit test member):
  - `document.querySelectorAll('[data-tour-target]')` lists the ids on each page.
  - `/app/profile?tab=care` reached by `router.replace` from `/app/profile` shows Care.
- [ ] **Step 4: Commit** (only if asked): `feat(tour): mark web tour targets`

### Task 3: Web AppTour moves between stops

**Files:**
- Modify: `web/components/AppTour.tsx`, `web/app/globals.css`, `web/components/AppLayoutShell.tsx`

**Interfaces:**
- Consumes: Task 1 helpers; Task 2 attributes and `isReplay`.
- Produces: `AppTour` props `{ uid, dogName, replay: boolean, onDone }`. `AppLayoutShell` passes `replay={isReplay(authUser.uid)}`.

- [ ] **Step 1: Cursor.** `index` runs over `0..TOUR_STOPS.length + 1`. `pathFor` and `hrefFor` come from the stop's `tab` and `query`. Moving uses the existing `go(dir)` guards, but the next index comes from `stepPast(index, dir, isMissing)`. `isMissing(i)` is true when stop `i`'s target was not found within 1.5s of its page being shown. Remember misses in a `Set<number>` for this run.

- [ ] **Step 2: Scroll and measure.** On each stop:
  1. Find `[data-tour-target="<id>"]`. `tab-matches` uses the visible nav link, as `findTarget` does now.
  2. Call `el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })`.
  3. Keep the 250ms re-measure loop. It catches the scroll settling.
  4. `reduced` comes from `window.matchMedia('(prefers-reduced-motion: reduce)').matches`.

- [ ] **Step 3: Size and placement.** Width is 240 for `small` and 340 for `large`, clamped as today. Add the third placement case, `'over'`, for the `drop-card` stop only: when neither above nor below fits the bubble's measured height, put it inside the hole at the bottom, `bottom = vh - (hole.top + hole.height) + 12`, with no arrow. Measure the bubble's height with a ref so "fits" is real.

- [ ] **Step 4: Glide.** The existing `.tour-spot` and `.tour-tip` transitions in `globals.css` cover `top`, `left`, `width` and `height`. Extend `.tour-tip` to `top`, `bottom` and `width`, at 350ms ease-out, still inside the reduced-motion guard.

- [ ] **Step 5: Story bar.** Render 5 segments. Each inner bar's width is `storyFill(index)[i] * 100%`.

- [ ] **Step 6: Paw prints.** When the hole moves, render 3 `Icon name="paw"` at 25%, 50% and 75% along the line from the old hole's centre to the new one. Fade them in and out over about 400ms with a `.tour-paw` keyframe, and remove them after. Skip them when `reduced`.

- [ ] **Step 7: Finale.** After the last stop:
  - Read `document.querySelector('[data-tour-top]')?.getAttribute('data-tour-top')`, which gives `'dog'`, `'day'` or null, then call `finale(replay, top)`.
  - `'card'`: show today's finish card, which is unchanged.
  - `'woof'`:
    - Navigate to `/app` and spotlight `drop-woof` with `WOOF_STOP`'s copy.
    - Replace the full-screen click layer with four panes around the hole, so the WOOF button itself receives the click.
    - Add a click listener on the target element that calls `finish(false)` after the click has run. Use `setTimeout(0)` so the page's own WOOF handler fires first.
    - Show 8 `Icon name="bone"` falling about 120px over 400ms around the bubble (`.tour-bone` keyframe). Skip them when `reduced`.
    - The sr-only text reads "Tap WOOF, or press Skip."

- [ ] **Step 8: Accessibility.** The sr-only line reads `Page {page+1} of 5, stop {part+1} of {stops.length}.` Title focus on each stop stays.

- [ ] **Step 9: Verify:**
  1. Run `cd web && npm run lint && npx tsc --noEmit`. Expected: no errors.
  2. In the browser, clear `gdd.tourSeen.*` and walk the whole tour at 390×844 and at 1280×800. Check that:
     - each stop lands on its element and the page scrolls to Zoomies and Treat Lab
     - the siren and Care are spotlit
     - the bar fills in parts
     - Back across Pack → Discover works
     - tapping WOOF likes the dog and closes the tour
  3. Repeat with DevTools set to reduced motion: no glide, no paws, no bones.
  4. Replay from Pupfile settings: the tour ends on the card.
  5. Press browser Back mid-tour: the tour ends.
  6. Take one screenshot per platform size at scale 0.5.
- [ ] **Step 10: Commit** (only if asked): `feat(tour): web tour travels to each stop`

### Task 4: iPhone target registry

**Files:**
- Create: `mobile/lib/tourTargets.ts`
- Test: `mobile/lib/tourTargets.test.ts`

**Interfaces:**
- Produces:
  - `function useTourTarget(id: TourTargetId): { ref: RefObject<View>; onLayout: () => void }`. It registers the ref while mounted and unregisters on unmount.
  - `function useTourScroll(tab: TourTab): { ref: RefObject<ScrollView>; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; scrollEventThrottle: 16 }`. Spread it on the tab's `ScrollView`. It records the y offset.
  - `function getTourTarget(id: TourTargetId): View | null`
  - `function scrollTourTargetIntoView(tab: TourTab, id: TourTargetId, screenHeight: number, animated: boolean): Promise<void>`. It uses `measureInWindow`, then `scrollTo({ y: offset + centreDelta(...) })`, and resolves when there is no scroll view for the tab.
  - `function centreDelta(targetY: number, targetH: number, screenH: number): number`: pure; `targetY + targetH / 2 - screenH / 2`.
  - `function notifyTourPress(id: TourTargetId): void` and `function onTourPress(cb: (id: TourTargetId) => void): () => void`, for the WOOF finale.
  - `function useTourLayoutTick(): number`: a counter bumped on any registered target's `onLayout`, so the overlay re-measures.

- [ ] **Step 1: Write the failing test** in `mobile/lib/tourTargets.test.ts`:
  - `centreDelta(700, 100, 800)` is `350`.
  - `centreDelta(100, 50, 800)` is `-275`.
  - `onTourPress` gets the id from `notifyTourPress('drop-woof')`, and not after its unsubscribe is called.

  Keep the pure parts in a file that the test can import without React Native. If needed, split them into `mobile/lib/tourTargetsCore.ts` and re-export.
- [ ] **Step 2: Run** `cd mobile && node --experimental-strip-types --no-warnings --test lib/tourTargets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with module-level maps, as `mobile/lib/tour.ts` does with its listener set.
- [ ] **Step 4: Run** the Step 2 command. Expected: PASS. Then run `npm run typecheck`: clean.
- [ ] **Step 5: Commit** (only if asked): `feat(tour): iPhone tour target registry`

### Task 5: iPhone targets attached

**Files:**
- Modify:
  - `mobile/app/(tabs)/_layout.tsx`: `TabIcon` registers `tab-<tab>` through `useTourTarget`. Remove `onTourSpot`, the `spotters` memo and the `tourSpot` state.
  - `mobile/components/discover/DropStack.tsx`:
    - `drop-card` on the top card.
    - `drop-woof` on the main button when `top.kind === 'dog'`.
    - Its `onPress` also calls `notifyTourPress('drop-woof')`.
    - Expose the top kind via `setTourTopKind(kind | null)`. Add that small setter and getter to `tourTargets.ts`. An empty drop sets `null`.
  - `mobile/components/playroom/TodayCard.tsx`: `play-barkle` on the header row.
  - `mobile/components/playroom/ToyBox.tsx`: `tourTarget?` prop on the title row.
  - `mobile/app/(tabs)/playroom.tsx`: pass `play-zoomies` and `play-treats`, and add `useTourScroll('playroom')`.
  - `mobile/components/LostDogButton.tsx`: `pupfile-siren` when `compact` and `where === 'pupfile'`.
  - `mobile/app/(tabs)/profile.tsx`: `pupfile-care` on the Care section tab, and `useTourScroll('profile')`.
  - `mobile/app/(tabs)/pack.tsx`:
    - `pack-days`, `pack-feed` and `pack-spots` on the view tabs.
    - `useTourScroll('pack')`. It already has `onScroll={handleScroll}`: call both.
  - `mobile/lib/tour.ts`: `replayTour` also adds the uid to a `replaying` set. Add `isReplay(uid)`. `markTourSeen` clears it.

**Interfaces:**
- Consumes: Task 4 hooks; Task 1 types.
- Produces: every `TourTargetId` registered on the iPhone, plus `getTourTopKind(): 'dog' | 'day' | null` and `isReplay(uid)`.

- [ ] **Step 1:** Make the edits above. On a `View` wrapper that only exists to hold a ref, add `collapsable={false}` so `measureInWindow` works.
- [ ] **Step 2: Verify:** `cd mobile && npm run lint && npm run typecheck`. Expected: clean. The tour still opens (it is wired in Task 6).
- [ ] **Step 3: Commit** (only if asked): `feat(tour): mark iPhone tour targets`

### Task 6: iPhone AppTour moves between stops

**Files:**
- Modify: `mobile/components/AppTour.tsx`, `mobile/app/(tabs)/_layout.tsx`, `shared/tour.ts` (remove `TOUR_STEPS` and `TourStep`), `shared/tour.test.ts`, `web/lib/tour.ts`, `mobile/lib/tour.ts`

**Interfaces:**
- Consumes: Tasks 1, 4 and 5.
- Produces: `AppTour` props `{ uid, dogName, replay: boolean, onStep, onDone }` (the `target` prop goes away). The layout passes `replay={isReplay(uid)}`.

- [ ] **Step 1: Cursor and route.** Same as web Task 3, Step 1. `goTo(tab, query)` navigates with `router.navigate('/(tabs)/<tab>?<query>')`.
- [ ] **Step 2: Scroll and measure.** On each stop:
  1. `await scrollTourTargetIntoView(tab, id, windowHeight, !reduced)`.
  2. `measureInWindow` on `getTourTarget(id)`.
  3. Re-measure on `useTourLayoutTick()` changes.
  4. Not found within 1.5s means missing, then `stepPast`.
  5. `reduced` comes from `AccessibilityInfo.isReduceMotionEnabled()` and its change listener.
- [ ] **Step 3: Glide.**
  - Reanimated shared values for the hole (x, y, w, h) and the bubble (top or bottom anchor, and width) take `withTiming(…, { duration: 350, easing: Easing.out(Easing.cubic) })`. With `reduced` they're set directly.
  - The four scrim panes and the ring read the hole values through `useAnimatedStyle`.
- [ ] **Step 4: Size, placement and finale.** Mirror web Task 3, Steps 3, 5, 6 and 7:
  - Paws: `MaterialCommunityIcons name="paw"`, with Reanimated opacity.
  - Bones: `name="bone"`.
  - Finale passthrough: no full-screen tap `Pressable` in the finale. The four scrim panes take taps and do nothing, and the hole is open.
  - Finish on `onTourPress('drop-woof')`.
  - The top kind comes from `getTourTopKind()`.
- [ ] **Step 5: Announcements.** `Page X of 5, stop Y of Z. Title. Body.` Finale: `Say WOOF. Tap WOOF, or press Skip.` Keep the haptic tick on each stop.
- [ ] **Step 6: Remove `TOUR_STEPS` and `TourStep`** from `shared/tour.ts`, their re-exports and their tests. Run `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. Expected: PASS.
- [ ] **Step 7: Verify in the simulator** (dev client, Metro, emulators; seeded biscuit). Replay the tour from Pupfile settings, then sign in as a fresh member for the first-run path. Check that:
  - each stop lands on its element
  - Playroom scrolls to Zoomies and Treat Lab
  - the siren and Care are spotlit
  - the bar fills in parts
  - Back crosses pages
  - the first-run path ends on WOOF, and tapping it likes the dog and closes the tour
  - the replay path ends on the card
  - a tab press mid-tour ends the tour
  - Reduce Motion (Settings → Accessibility) gives instant moves with no paws or bones
  - the largest text size keeps the bubble on screen

  Take screenshots at scale 0.3.
- [ ] **Step 8: Commit** (only if asked): `feat(tour): iPhone tour travels to each stop`

### Task 7: Full checks and cleanup

- [ ] **Step 1:** Run `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. Expected: all pass.
- [ ] **Step 2:** In `mobile/`, run the `lib/*.test.ts` suite, `npm run lint` and `npm run typecheck`. Expected: clean.
- [ ] **Step 3:** In `web/`, run `npm run lint`, `npx tsc --noEmit` and `npm run build`. A build is required because shared code changed. Expected: build succeeds. Restart any running `next dev` afterwards.
- [ ] **Step 4:** Stop Metro, the emulators and the preview servers. Check that `git status` shows no stray `mobile/ios` changes.
