# Moving app tour: design

Date: 2026-12-07. Platforms: web (`web/components/AppTour.tsx`) and iPhone (`mobile/components/AppTour.tsx`). Builds on the spotlight + story bar tour already in this branch.

## Why

The current tour works, but the bubble always points at the bottom tab bar and looks the same at every step. The owner wants it to feel like a guide walking you round the app: up to the Pack view tabs, down the Playroom to Zoomies and Treat Lab, onto the Pupfile's siren and Care. It should be more fun. Keep the navy and cream colors, which the owner likes.

## Goals

- The highlight and bubble land on the real thing being explained, inside the page, not only on the tab bar.
- The bubble glides between stops, and the highlight reshapes as it goes.
- The tour scrolls the page so each stop is on screen.
- The bubble size fits the stop: small and short for a tab, larger for a whole box.
- The story bar shows pages, and each page's segment fills in parts as its stops go by.
- The tour ends on the first real action: tapping WOOF on Discover.
- Both platforms behave the same.

## Non-goals

- A mascot that walks around. There is no standalone dog art, only the full logo. It can come later if art is made.
- Tour stops for About, Dates and Dogtype on the Pupfile.
- Stops that play by themselves on a timer. The owner chose a tap at each stop.
- Server or Firestore changes. The seen flag stays where it is today.

## Anti-goals (a failure even if it works)

- A tour so long people Skip it. Keep it to about 10 stops in 5 pages.
- The bubble covering the thing it describes, or Skip covering page buttons (the bug this branch already fixed).
- Motion for people who turned on Reduce Motion: they get instant moves, with no glide or bones.
- A stop that hangs when its element is missing. Missing means skip that stop.

## The route

Five pages. Each page is one story-bar segment, split into one part per stop.

| Page | Stops (in order) | Target |
|---|---|---|
| 1 Discover | Today's drop | the drop card (web `DropStack`, iPhone deck) |
| 2 Pack | Pack Days, Neighbarkhood, Sniff Spots | the view tab for each, switching view as now |
| 3 Matches | Matches | the Matches tab in the tab bar (the page is often empty) |
| 4 Playroom | Barkle, Zoomies, Treat Lab | the Barkle card, then each ToyBox, scrolling down |
| 5 Pupfile | Lost-dog siren, Care | the siren button in the header, then the Care section tab with Care shown |
| Finish | WOOF | the WOOF button on Discover, ending the tour when tapped |

The welcome card before page 1 stays as it is.

Copy is shortened to one line for small targets (tabs, siren) and at most two lines for boxes. The existing step text in `shared/tour.ts` is the starting point. The siren stop's text points at the siren itself.

**Edge cases:**
- **No siren:** a dog with `memorialSince` has no siren, so that stop is skipped.
- **No dog on top (my call):** the finale falls back to today's "You're all set" card if the drop is empty or the top card is a Pack Day. A Pack Day's button reads "I'm in" and sends a real RSVP, which the tour shouldn't steer anyone into. A shared helper decides whether the finale can run, and its tests cover dog, Pack Day and empty.
- **Replay (my call):** a tour replayed from Pupfile settings ends on the "You're all set" card, not WOOF, so a returning member isn't asked to like a dog just to finish. Both `AppTour` components take a `replay` flag from whatever mounts them.
- **Missing target:** if any target can't be found within about 1.5 seconds of reaching its page, that stop is skipped without fuss.

## Approaches considered

1. **Hops inside a page, one story segment per page (chosen).** The bubble moves between parts of a page. The bar fills page by page, in parts. It moves a lot but feels short.
2. **Every stop its own full step.** Simple to count, but about 12 Nexts. Too long. Rejected.
3. **Stops play by themselves on a timer, like stories.** More fun to watch, but it rushes readers. It needs hold-to-pause plus a screen-reader fallback. The owner chose taps. Rejected.

Pacing (owner's choice): **tap at each stop**. Next, tapping the dimmed screen (right two-thirds) and the arrow keys all move one stop. Back moves one stop back, across pages when needed.

## How it works

**Data (`shared/tour.ts`).**
- `TOUR_STEPS` becomes a list of pages.
- Each page has its `tab`, an optional `view`, and its `stops`.
- Each stop has a `target` id (like `pack-days`, `play-zoomies`, `pupfile-siren`), a `title`, a `body`, an optional query to set (`view=feed`, `tab=care`), and a `size` (`small` or `large`).
- The `WOOF` finale is a special last stop.
- Helpers to step forward and back over (page, stop) and to work out story-bar fill are pure functions with tests beside them.
- `shared/tour.test.ts` is updated.

**Targets on web.** Elements get `data-tour-target="<id>"`. This already exists for the Pack view tabs; add it to:
- the drop card and WOOF button
- the Barkle card and the two ToyBoxes
- the siren (`LostDogButton` in the Pupfile header)
- the Care section tab

`AppTour` finds the target, calls `scrollIntoView({ block: 'center', behavior })` and measures after the scroll settles. It keeps the current 250ms re-measure while open.

**Targets on iPhone.** A small registry, `mobile/lib/tourTargets.ts`, holds a map from target id to a ref, and a hook `useTourTarget(id)` returns the ref for a screen to attach. The overlay asks the registry for the active id, then:
1. Scrolls it into view. Screens with a `ScrollView` register their scroll ref too, and the overlay uses `measureLayout` against it to `scrollTo` the target, centred.
2. Measures it with `measureInWindow` after the scroll.

The tab-bar measuring in `_layout.tsx` folds into this same registry, so there is one path.

**Motion.**
- Web: CSS transitions on the cutout and bubble position and size, about 350ms with ease-out. Reduced motion turns them off. This partly exists already in `globals.css`.
- iPhone: Reanimated shared values for hole x, y, width and height and bubble position, with `withTiming` of about 350ms. Reduced motion (`AccessibilityInfo.isReduceMotionEnabled`) means instant moves.
- Paw prints: three small paw icons fade along the line from the old spot to the new one during a move. Reduced motion means none.
- Finale: a short fall of bone icons over the WOOF step. Reduced motion means none.
- iPhone keeps the haptic tick on every stop.

**Bubble size.** `small` bubbles are about 240px wide with a single line of body. `large` bubbles keep today's width of about 340px. Placement keeps today's rule: above the target in the lower half, below it in the upper half, and to the right of the desktop rail. It is clamped to the screen.

**Tall targets (my call).** A box that can fill a phone screen is spotlit by its header, not the whole box. That covers the Barkle card and both ToyBoxes: the target id goes on the title row, so the bubble fits below it. The Discover drop card is the exception: its stop spotlights the whole card, and when there's no room above or below, a third placement puts the bubble over the card's bottom edge, leaving the photo clear. That third case applies only when the first two don't fit.

**Story bar.** There are 5 segments. The current page's segment fills to `stopIndex / stopCount`. Earlier pages are full.

**WOOF finale.** The bubble reads like "Say WOOF to your first dog". The tour tracks no taps on the page except this one: the highlight's hole lets that one tap through. When the WOOF happens, the tour marks itself seen and closes, and the normal WOOF runs. Skip still works. On web the cutout already sits above a click-catching layer. For the finale only, the click layer leaves the hole uncovered by being drawn as four panes around it, the way the iPhone scrim is built.

**Accessibility.**
- Each stop announces "Page X of 5, stop Y of Z. Title. Body." (iPhone uses `AccessibilityInfo`; web uses the existing live region and sr-only text).
- Focus moves to the bubble title on each stop.
- The finale says "Tap WOOF, or press Skip."

## Constraints

- The functions code can't import `shared/`. The tour doesn't touch functions.
- Run these checks: shared tests; web `lint`, `tsc` and `build` (the change touches shared code); mobile `lint` and `typecheck`.
- Verify in the running app on both platforms with the emulators, and stop them after.
- Several screens are 700–1,400 lines (the profile and Discover screens): edit narrowly.

## Calls left to the builder

- Exact copy for each stop, within the one-line and two-line limits.
- Exact paw-print and bone animation details, within about 400ms and the reduced-motion rule.
- How long to wait for a scroll to settle before measuring.
