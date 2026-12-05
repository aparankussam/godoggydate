# Pack Tab Layout Implementation Plan (stage 1 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Pack tab three views and put My Barks in the tile grid.

**Architecture:** One shared constant fixes the grid order for web and iPhone. The Sniff Spots view reuses today's Sniff Spots screen body, moved into a component.

**Tech Stack:** Expo 54 / expo-router, Next.js, `shared/` TypeScript tested with `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-pack-tab-sniff-spots-design.md` section 1.

## Global Constraints

- Switch labels: "Pack Days", "Neighbarkhood", "Sniff Spots".
- Grid, 4 columns: All, Walkies, Up for Grabs, Sitter Swap / My Barks, Ask the Pack, Heads Up, Found a Dog.
- Web and iPhone match.
- `TEMPLATE_ORDER` still drives the post chooser in this stage; don't remove `recommend` from it.
- Checks: `CLAUDE.md` "Checks" section for shared, mobile and web.

## Review Focus

- Old link `?view=spots`, `/pack/city/recommend`, `/places` or an old `place_ask` push: lands on the Sniff Spots view.
- Narrow phone (320pt) or large text: all three switch labels stay readable and tappable (44pt).
- My Barks tile with 0 new: no badge; with 10+: badge doesn't clip.
- "All" badge: counts only post types still in the grid, so hidden Sniff Spots activity can't leave a number nobody can clear.
- Signed out on the Sniff Spots view: a sign-in gate, not a spinner.

---

### Task 1: Shared grid order

**Files:** Modify `shared/cityFeed.ts`; Test `shared/cityFeed.test.ts`

**Interfaces:**
- Produces: `type FeedFilter = 'all' | 'mine' | Exclude<PostTemplate, 'recommend'>`; `const GRID_ORDER: readonly FeedFilter[]`; `gridNewTotal(counts: CategoryCounts | null): number`

- [ ] **Step 1: Failing test**

```ts
test('grid order and its new total', () => {
  assert.deepEqual(GRID_ORDER, ['all', 'walk_buddy', 'free_lend', 'sitter_swap', 'mine', 'ask', 'heads_up', 'found_dog']);
  const tile = (newCount: number) => ({ count: newCount, newCount });
  const byTemplate = { walk_buddy: tile(1), free_lend: tile(0), sitter_swap: tile(2), ask: tile(0), heads_up: tile(0), found_dog: tile(0), recommend: tile(5) };
  assert.equal(gridNewTotal({ all: 8, byTemplate }), 3);
  assert.equal(gridNewTotal(null), 0);
});
```

- [ ] **Step 2:** Run `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts`; expect FAIL (not exported).
- [ ] **Step 3:** Implement. `gridNewTotal` sums `newCount` over `GRID_ORDER` minus `all` and `mine`.
- [ ] **Step 4:** Run all shared tests; expect PASS. Update a Functions mirror if `serverMirrors.test.ts` asks.
- [ ] **Step 5:** Commit `feat(shared): neighbarkhood grid order`.

### Task 2: iPhone

**Files:**
- Create: `mobile/components/neighbarkhood/SpotsView.tsx`
- Modify: `mobile/app/(tabs)/pack.tsx`, `mobile/app/pack/city/[type].tsx`, `mobile/components/neighbarkhood/{CategoryGrid,FrontScreen,TileArt}.tsx`

**Interfaces:**
- Consumes: `GRID_ORDER`, `gridNewTotal`, `FeedFilter`
- Produces: `CategoryGrid({ counts, barksNew: number, onPress: (type: FeedFilter) => void })`; `SpotsView()` (the signed-in Sniff Spots body: asks list, "Ask neighbors", `SniffSpots`)

- [ ] Move the `spots` branch of `[type].tsx` into `SpotsView` unchanged in behavior; `/pack/city/recommend` redirects to `/(tabs)/pack?view=spots`.
- [ ] `pack.tsx`: add view `spots` ("Sniff Spots") to `VIEWS`; `?view=spots` selects it; signed-out heading "Sign in to see Sniff Spots"; chips shrink to fit (`adjustsFontSizeToFit`). No bark bar or collapsed bar in this view.
- [ ] `CategoryGrid`: map over `GRID_ORDER`; the `mine` tile is labelled "My Barks", cream, paw art, badge `barksNew`, empty never; `FrontScreen` pushes `/pack/mine` for it. Remove the header `MyBarksButton`; keep the collapsed bar's.
- [ ] `FrontScreen` takes `barksNew` from the tab; its sheet uses the same grid.
- [ ] Run `npm run lint && npm run typecheck` in `mobile/`; expect clean.
- [ ] Check in the simulator: three views, eight tiles in order, old link `godoggydate://pack?view=spots`, each Review Focus line.
- [ ] Commit `feat(mobile): sniff spots view and my barks tile`.

### Task 3: Web

**Files:**
- Create: `web/components/neighbarkhood/SpotsView.tsx`
- Modify: `web/app/app/pack/page.tsx`, `web/app/app/pack/city/[type]/page.tsx`, `web/components/neighbarkhood/{CategoryGrid,FrontScreen,TileArt}.tsx`

**Interfaces:** Same names and meanings as Task 2.

- [ ] Same moves as Task 2. `?view=spots` and `/app/pack/city/recommend` open `/app/pack?view=spots`; the `mine` tile links to `/app/pack/mine`; `useNewCount` feeds both the tile and the collapsed bar.
- [ ] Run `npm run lint && npx tsc --noEmit && npm run build` in `web/`; expect clean. Restart any running dev server.
- [ ] Check in the browser preview (`web-emulators`) at 320px and desktop.
- [ ] Commit `feat(web): sniff spots view and my barks tile`.
