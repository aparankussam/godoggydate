# Redesign Stage 3: Sniff Spots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sniff Spots reads as a score at a glance: ranked list cards, locked maps with numbered pins, a score-first place page with a movable map and Directions, and a two-button vote sheet.

**Architecture:** New pure rules go in `shared/spotCards.ts` (no Cloud Functions mirror). Existing web and iPhone components are restyled in place. One new Firestore read per place shown (its top howl) with one new composite index. No rules or callable changes.

**Tech Stack:** Next.js + Tailwind + MapKit JS (`web/`), Expo/React Native + react-native-maps (`mobile/`), `node --test` for `shared/`.

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, section 5 and Constraints.

## Global Constraints

- Order stays `rankSpots`. The percent is shown, never sorted on. Rank numbers and pins follow that order.
- Percent = wags ÷ (wags + growls), rounded; under 3 votes it reads "New".
- All: no map. A type: locked map (no drag, zoom or rotate), numbered pins; tapping the map or a pin opens a place. Place page: movable map plus Directions. Suggest and vote sheets: locked map.
- Never store or log Apple map names, addresses or coordinates; none in web URLs (web Directions carries the Place ID and a placeholder; Maps ignores the ID without a `destination`; the app hands Maps the coordinates).
- With any block, no howl count is named, and a blocked member's howl is never quoted.
- 44px touch targets; accessible names; `aria-pressed` / `accessibilityState.selected` on toggles.
- Web icons only through `web/scripts/make-icons.cjs`.
- Do not edit `HowlList.tsx`, bark or reply cards (session A), Discover files (session C) or `shared/postCards.ts`. Keep `VoteSheet`'s exports that `HowlList` imports (web `Sheet` and default; mobile `confirmDeleteVote`).

## Builder calls

- The list card keeps one labeled vote button ("Wag or Growl", or "You wagged · Edit") that opens the two-button sheet, so voting from the list is not lost.
- All keeps today's content (each type's top place) with the type named and no rank number: a rank across types would mean nothing.
- Tapping bare map on a type opens the place with the nearest pin.
- The bone count beside a quoted howl is left out at 0.

## Review Focus

- 0, 1 and 2 votes: "New", never "NaN%" or "0% wag" (Task 1 test).
- A spot saved before howls were counted: no howl number (Task 1 test).
- A place Apple has no details for: it keeps its rank, gets no pin, and later pins keep their numbers (Tasks 3, 4).
- The top-howl read failing (index not yet deployed): the card shows without a quote (Tasks 2, 4).
- Swiping on a locked map on a phone scrolls the page (Tasks 3, 4, 5).

---

### Task 1: Shared score rules

**Files:** Create `shared/spotCards.ts`, `shared/spotCards.test.ts`. Modify `shared/spots.ts`, `firebase/functions/src/spotRules.ts`, `shared/spots.test.ts` (remove `howlLine`, now unused).

**Produces:**
- `wagPercent(s: { wags: number; growls: number }): number | null`
- `scoreLabel(s): string` — `'86% wag'` or `'New'`
- `scoreFrom(s): string` — `'from 28 dogs'`, `'No votes yet'`, `'1 dog so far'`, `'2 dogs so far'`
- `countsLine(s: { wags; growls; howls?: number }, hasBlocks?: boolean): string` — `'24 wags · 4 growls · 12 howls'`
- `nearestIndex(points: { x: number; y: number }[], at: { x: number; y: number }): number`  (-1 when empty)
- `directionsUrl(placeId: string): string`
- `sendVoteLabel(vote: Vote | null): string` — `'Send wag'`, `'Send growl'`, `'Send vote'`

- [ ] Write tests for each, including 0/1/2 votes, 24+4 → 86, missing `howls`, `hasBlocks`, singulars, empty points.
- [ ] Implement; run `node --experimental-strip-types --no-warnings --test shared/*.test.ts`; commit.

### Task 2: Reads and index

**Files:** Modify `web/lib/spots.ts`, `mobile/lib/spots.ts`, `firestore.indexes.json`.

**Produces:**
- web and mobile: `topHowl(spotId: string, blocked: ReadonlySet<string>): Promise<SpotVote | null>` — query `spotId ==`, `howl > ''`, order `upvotes desc, createdAtMs desc, howl desc`, limit 1 (10 with blocks), first unblocked.
- mobile: `getMyVote(uid: string, spotId: string): Promise<Howl | null>` (web already has `watchVote`).
- Index on `spotVotes`: `spotId ASC, upvotes DESC, createdAtMs DESC, howl DESC`. Must be deployed before release.

- [ ] Implement; commit with Task 4/5 callers.

### Task 3: Web maps and vote sheet

**Files:** Modify `web/components/spots/SpotMap.tsx`, `web/lib/mapkit.ts` (types), `web/components/spots/VoteSheet.tsx`, `web/scripts/make-icons.cjs` (+ `emoticon-angry-outline directions`), regenerate `mdi-paths.ts`.

**Produces:** `SpotMap({ points: MapPoint[], movable?: boolean, onOpen?: (index: number) => void })`, `MapPoint { lat; lng; title; rank? }`. Locked by default: MapKit gestures off plus a transparent cover (stopping above Apple's legal link) so the page scrolls; a click on the cover opens `nearestIndex` of the pins.

- [ ] Vote sheet: two large buttons Wag (paw, green) and Growl (red), `aria-pressed`; howl box; send button `sendVoteLabel`, disabled until one is picked.
- [ ] Lint, `tsc`, commit.

### Task 4: Web list and place page

**Files:** Modify `web/components/spots/SpotPoll.tsx` (list card), `hooks.ts` (`useTopHowl`), `web/components/neighbarkhood/SpotsView.tsx`, `web/components/spots/SpotPlace.tsx`.

- [ ] List card: rank, name, address, score label, thin green-over-red bar, `countsLine`, top howl quoted with author and bone count, vote button. Card body links to the place.
- [ ] SpotsView: no map on All; on a type, `SpotMap` with ranked pins, `onOpen` → `/app/places/{id}`.
- [ ] Place page: score first (`scoreLabel` + `scoreFrom`, bar, counts, vote button), `SpotMap movable`, Directions link (`directionsUrl`), then `HowlList`.
- [ ] Lint, `tsc`, `npm run build`, commit.

### Task 5: iPhone twins

**Files:** Modify `mobile/components/spots/SpotMap.tsx`, `SpotPoll.tsx`, `VoteSheet.tsx`, `mobile/components/neighbarkhood/SpotsView.tsx`, `mobile/app/places/[id].tsx`.

**Produces:** `SpotMap({ places, ranks?: number[], movable?: boolean, onOpen?: (index: number) => void })`.

- [ ] Same four changes as web. Place page gains the vote button (it had none) for members with a finished profile.
- [ ] `npm run lint`, `npm run typecheck` in `mobile/`; commit.

### Task 6: Verify

- [ ] Shared and mobile helper tests, web build/lint/tsc, mobile lint/typecheck, functions build.
- [ ] Emulators (check ports free first; stop only ours): web flows and simulator flows — All, a type, tap pin and card, place page, Directions, vote sheet send wag/growl, edit.
- [ ] One fresh reviewer (Sonnet) on the diff; fix findings.
