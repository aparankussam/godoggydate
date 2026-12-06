# First-run Tour, Round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the five-stop tour show the signature features (Neighbarkhood, Sniff Spots, Lost dog, Barkle) and feel polished, without making it longer.

**Architecture:** Wording and the step model stay in `shared/tour.ts`. Each platform's `AppTour` renders a founding tag, paw dots, Pack chips that flip the real Pack view through its existing `view` param, a finishing card, and tells its nav which tab to pulse.

**Tech Stack:** Next.js + Tailwind (web), Expo Router + Reanimated 4 + expo-haptics (iPhone), `node:test` (shared).

**Spec:** `docs/superpowers/specs/2026-12-06-first-run-tour-design.md` (section "Round 2")

## Global Constraints

- Still welcome + five tab stops + one finishing card; no extra stops.
- Nothing dims or blocks the app; tapping a tab still ends the tour.
- Reduce Motion: no pulse, no easing; a steady ring on the tab instead.
- No price or paid-offer wording (existing test stays).
- Pack chips use the Pack screens' existing `view` values: `days`, `feed`, `spots`. No change to the Pack screens.
- iPhone card text keeps `TEXT_SCALE = 1.4`.

## Review Focus

1. Web: a chip tap changes only the query string; the tour's "path changed → end" check must not fire.
2. iPhone: Pack clears its `view` param after reading it; tapping the same chip twice, or Back into Pack, must still show the right view (the tour navigates with an explicit `view` each time).
3. Finishing card: reached after Pupfile, it navigates to Discover; that navigation must not end the tour (web `expectedPath`).
4. The tab pulse must clear when the tour ends by any route (Skip, Done, tab tap, sign-out).
5. Largest Dynamic Type on iPhone: the Pack card with chips must keep its buttons on screen.

---

### Task 1: Shared wording

**Files:** Modify `shared/tour.ts`, `shared/tour.test.ts`

**Interfaces — Produces:**
- `type PackView = 'days' | 'feed' | 'spots'`
- `interface TourChip { view: PackView; label: string; body: string }`
- `TourStep` gains `chips?: readonly TourChip[]`; for the Pack step `body` equals `chips[0].body`.
- `tourWelcome(name, n): { tag: string | null; title: string; body: string }` — `tag` is `Founding Member #${n}` or `null`; title `Welcome, ${name}!` with a number, `Welcome to the pack, ${name}!` without; body `Want a 30-second look around?`.
- `tourFinish(name): { title: string; body: string }` — title `You’re all set, ${name}!`.

Copy (checked against the screens):
- Pack chips: Pack Days — `Open group playdates at a public place. Show up, meet the neighbors, and see which dogs yours clicks with.`; Neighbarkhood — `Your local dog noticeboard: heads-ups, walk buddies, sitter swaps and found dogs, posted by neighbors.`; Sniff Spots — `Dog-friendly places near you, ranked by neighbors’ Wags and Growls.`
- Playroom: `Barkle is a new breed puzzle every day: six guesses. Then Zoomies to play, Treat Lab for keepsakes, and Adventures to do together outside.`
- Pupfile: `Your dog’s profile and badge. If your dog ever goes missing, the red Lost dog button up top alerts dog owners nearby.`
- Finish body: `Start with today’s drop: say WOOF to a dog you’d like to meet. You can take this tour again from Pupfile settings.`

- [ ] **Step 1: Tests first** — update/add in `shared/tour.test.ts`:
  - `welcome with number`: `tag === 'Founding Member #12'`, title `Welcome, Kaju!`, body has no `#`.
  - `welcome without number`: `tag === null`.
  - `pack step has the three chips in order`: views `['days','feed','spots']`, labels `Pack Days`, `Neighbarkhood`, `Sniff Spots`, and `body === chips[0].body`.
  - `pupfile step mentions the Lost dog button`; `playroom step mentions Barkle`.
  - `finish card uses the dog name and falls back`: `tourFinish(' ')` title contains `your pup`.
  - `never mentions the paid offer` also scans chip bodies and the finish card.
- [ ] **Step 2:** Run `node --experimental-strip-types --no-warnings --test shared/tour.test.ts` — Expected: FAIL (no `tag`, no `chips`, no `tourFinish`).
- [ ] **Step 3:** Implement in `shared/tour.ts`.
- [ ] **Step 4:** Same command — Expected: all pass. Fix any caller type errors in `web/` and `mobile/` that read `tourWelcome` (`npx tsc --noEmit` in `web/`, `npm run typecheck` in `mobile/`).
- [ ] **Step 5:** Commit `feat(shared): richer tour wording`.

### Task 2: Web

**Files:** Modify `web/lib/tour.ts` (re-export `tourFinish`, `TourChip`), `web/components/AppTour.tsx`, `web/app/globals.css`

**Interfaces — Consumes:** Task 1.

Behaviour:
- Index: 0 welcome, 1–5 steps, 6 finish (`/app`). `hrefFor(6) = '/app'`.
- Welcome shows `tag` as a small sticker pill above the title when not null.
- Paw dots on steps 1–5 only: five 🐾-style dots (filled up to the current step), `aria-label="Step n of 5"` (`role="img"`).
- Pack step: three chip buttons (`aria-pressed`). Tap → `setChip(view)`; `router.replace(view === 'days' ? '/app/pack' : `/app/pack?view=${view}`)`. Card body shows the chosen chip's body. Entering the Pack step resets the chip to `days`.
- Card text block keyed by `index` + chip with class `animate-tour-in` (opacity 0→1, translateY 4px→0, 200 ms ease-out), only under `prefers-reduced-motion: no-preference`.
- Tab pulse: effect on `[index]` sets `data-tour-pulse` on every `nav a[href="<step href>"]` (steps 1–5 only) and removes it from all on change and on unmount. CSS: `[data-tour-pulse]` gets a 2px pink ring; under no-preference it also runs a 1.6s ease-in-out infinite `tourPulse` (ring opacity/scale).
- Finish card: title/body from `tourFinish`, one primary button `Let’s go` → `finish(true)`; no Back/Skip.

- [ ] **Step 1:** Implement. Run `npx tsc --noEmit` and `npm run lint` in `web/` — Expected: clean (the one existing warning in `dog/[matchId]` stays).
- [ ] **Step 2:** Browser check on emulators (`web-emulators`): welcome tag appears with a number; dots; each chip flips the Pack view and the tour stays open; Back into Pack shows Pack Days; Pupfile → Next lands on Discover with the finish card; `Let’s go` closes and marks seen; the pulse moves with the steps and is gone after Skip, Done and a tab tap. Run the same with `prefers-reduced-motion: reduce` emulated (steady ring, no animation).
- [ ] **Step 3:** Commit `feat(web): richer first-run tour`.

### Task 3: iPhone

**Files:** Modify `mobile/lib/tour.ts` (re-exports), `mobile/components/AppTour.tsx`, `mobile/app/(tabs)/_layout.tsx`

**Interfaces — Consumes:** Task 1. **Produces:** `AppTour` prop `onStep: (tab: TourTab | null) => void`; `TabIcon` prop `highlight?: boolean`.

Behaviour:
- Same index model; `goTo` for Pack navigates to `/(tabs)/pack?view=<chip>` every time (Pack clears the param after reading it). Finish navigates to Discover.
- Founding tag above the welcome title (paper pill), paw dots with `accessibilityLabel="Step n of 5"`, chips as small pressables with `accessibilityState={{ selected }}`, all texts capped at `TEXT_SCALE`; chip row wraps.
- `Haptics.selectionAsync()` on each step change and chip tap (ignore errors).
- Card text in an `Animated.View` keyed by index + chip with `entering={FadeIn.duration(200)}` unless `useReducedMotion()`.
- `onStep(tab)` on each step (null on welcome, finish and unmount); the layout keeps `tourTab` state and passes `highlight={tourTab === '<tab>'}` to each `TabIcon`. Highlight: pink 2px ring around the pill; when not reduced motion, a Reanimated `withRepeat` opacity pulse (1.6 s) on the ring.

- [ ] **Step 1:** Implement. Run `npm run typecheck` and `npm run lint` in `mobile/` — Expected: clean.
- [ ] **Step 2:** Simulator on emulators: same checks as web Step 2, plus the largest text size on the Pack step (buttons visible) and Reduce Motion on (steady ring).
- [ ] **Step 3:** Commit `feat(mobile): richer first-run tour`.

### Task 4: Wrap up

- [ ] Run the shared tests, web lint/tsc/`npm run build`, mobile lint/typecheck.
- [ ] One fresh Sonnet review of the round-2 diff against this plan's Review Focus; one fix pass.
- [ ] Stop emulators, Metro and the preview.
