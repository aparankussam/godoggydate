# First-run Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A one-time guided walk of the five tabs, shown after the first profile save, on iPhone and web.

**Architecture:** The wording and step order live in `shared/tour.ts`. Each platform has a small storage helper (seen flag per account, replay signal) and one `AppTour` card component mounted where the tab bar lives: `AppLayoutShell` on web and `(tabs)/_layout.tsx` on iPhone. The card drives navigation itself and reads the dog doc live for the founding number.

**Tech Stack:** Next.js + Tailwind (web), Expo Router + React Native (iPhone), Firestore `onSnapshot`, localStorage / AsyncStorage, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-06-first-run-tour-design.md`

## Global Constraints

- Shown once per account per device; Skip, Done or tapping any tab marks it seen.
- Not shown to household-only members.
- Welcome reads `dogs/{uid}.foundingPackNumber` live; without one it says "Welcome to the pack, {dog}!".
- No $39 offer anywhere in the tour.
- Step counter reads "n of 5" on the five tab steps; the welcome has no counter.
- Card copy is ink on paper in the existing sticker style; buttons are real buttons with labels, min 44pt targets; no animation.
- Keep the brand words as they are (Pupfile, Playroom, Pack).

## Review Focus

1. **Founding number arrives after the card is up** (the Cloud Function lags the save): the welcome must update in place from "Welcome to the pack" to "#n". Test: `tourWelcome` both ways (Task 1); manual check in Task 2/3 against emulators.
2. **Tab tapped mid-tour**: the tour ends and is marked seen; it never comes back on next open. Manual check in Tasks 2 and 3.
3. **Web first save with a pending Pack Day invite** lands on `/app/pack/<id>`: the tour must not hijack it; it starts the next time they're on `/app`. Covered by the web start condition `pathname === '/app'` (Task 2).
4. **Two accounts on one device**: the second account still gets its own tour. Test: `tourSeenKey` differs per uid (Task 1).
5. **Storage blocked** (private Safari, AsyncStorage error): never crash; treat as not seen for that page/app session only, and marking seen keeps it hidden for the rest of the session (in-memory flag). Handled in both storage helpers (Tasks 2, 3).

---

### Task 1: Shared tour wording

**Files:**
- Create: `shared/tour.ts`
- Test: `shared/tour.test.ts`

**Interfaces:**
- Produces:
  - `type TourTab = 'discover' | 'pack' | 'matches' | 'playroom' | 'profile'`
  - `interface TourStep { tab: TourTab; title: string; body: string }`
  - `const TOUR_STEPS: readonly TourStep[]` (the five tab steps, in order)
  - `function tourWelcome(dogName: string | undefined, foundingNumber: number | null | undefined): { title: string; body: string }`
  - `function tourSeenKey(uid: string): string` → `` `gdd.tourSeen.${uid}` ``

- [ ] **Step 1: Write the failing test** `shared/tour.test.ts`

```ts
test('walks the five tabs in tab-bar order', () => {
  assert.deepEqual(TOUR_STEPS.map((s) => s.tab), ['discover', 'pack', 'matches', 'playroom', 'profile']);
  for (const s of TOUR_STEPS) { assert.ok(s.title.length > 0); assert.ok(s.body.length > 0); }
});
test('welcome names the founding number when there is one', () => {
  assert.equal(tourWelcome('Biscuit', 23).title, 'Welcome, Biscuit!');
  assert.match(tourWelcome('Biscuit', 23).body, /Founding Member #23/);
});
test('welcome without a number, or before it arrives', () => {
  assert.equal(tourWelcome('Biscuit', null).title, 'Welcome to the pack, Biscuit!');
  assert.doesNotMatch(tourWelcome('Biscuit', undefined).body, /#/);
});
test('blank dog name falls back', () => {
  assert.equal(tourWelcome('  ', null).title, 'Welcome to the pack, your pup!');
});
test('seen key is per account', () => {
  assert.notEqual(tourSeenKey('a'), tourSeenKey('b'));
});
test('never mentions the paid offer', () => {
  const all = JSON.stringify([TOUR_STEPS, tourWelcome('x', 1), tourWelcome('x', null)]);
  assert.doesNotMatch(all, /\$39|price|buy/i);
});
```

- [ ] **Step 2: Run** `node --experimental-strip-types --no-warnings --test shared/tour.test.ts` — expect FAIL (module missing).

- [ ] **Step 3: Implement `shared/tour.ts`.** Copy from the spec's step table. Welcome body: with a number, `You're Founding Member #${n}. Want a 30-second look around?`; without, `Want a 30-second look around?`. Before finalising each body, open the matching screen (`mobile/app/(tabs)/*.tsx`, `web/app/app/**/page.tsx`) and make sure the line describes what it really does (e.g. Discover opens on Today's drop; Pack has Pack Days and sniff spots).

- [ ] **Step 4: Run** the same command plus the whole shared suite `node --experimental-strip-types --no-warnings --test shared/*.test.ts` — expect PASS.

- [ ] **Step 5: Commit** `feat(shared): first-run tour wording`.

### Task 2: Web tour

**Files:**
- Create: `web/lib/tour.ts`
- Create: `web/components/AppTour.tsx`
- Modify: `web/components/AppLayoutShell.tsx` (render `<AppTour>` beside `<AppNav>`)
- Modify: `web/app/app/profile/page.tsx` (~line 610, the account card: add "Take the tour again" row above Sign out)

**Interfaces:**
- Consumes: `TOUR_STEPS`, `tourWelcome`, `tourSeenKey`, `TourTab` from Task 1.
- Produces:
  - `web/lib/tour.ts`: `hasSeenTour(uid: string): boolean`, `markTourSeen(uid: string): void`, `replayTour(uid: string): void` (clears the flag and dispatches `TOUR_REPLAY_EVENT`), `const TOUR_REPLAY_EVENT = 'gdd:tour-replay'`, `const TOUR_HREF: Record<TourTab, string>` (`discover → /app`, `pack → /app/pack`, `matches → /app/matches`, `playroom → /app/fun`, `profile → /app/profile`).
  - `AppTour({ uid, dogName, onDone }: { uid: string; dogName: string | undefined; onDone: () => void })`.

- [ ] **Step 1: `web/lib/tour.ts`.** localStorage wrapped in try/catch; a module-level `Set<string>` of uids marked seen this session so a blocked store still hides it after Skip.

- [ ] **Step 2: `AppTour.tsx`.** State `index` (0 = welcome, 1–5 = `TOUR_STEPS[index-1]`). On index change `router.push(TOUR_HREF[tab])` (welcome uses `/app`) and remember that path in a ref. A `usePathname` effect: if the path differs from the remembered one, the user tapped elsewhere → `finish()`. `finish()` = `markTourSeen(uid)`, `router.push('/app')` unless they tapped away, `onDone()`. Live `onSnapshot(doc(db, 'dogs', uid))` for `foundingPackNumber` while mounted. Card: `role="dialog"` `aria-modal="false"` `aria-labelledby` the title, focus moves to the title on each step, Escape = Skip. Position: fixed, `bottom-24` above the mobile tab bar, `lg:bottom-6 lg:left-[17rem]` beside the rail, `max-w-md`, `card` style. Buttons: welcome → Skip / Show me; steps → "n of 5", Back, Skip, Next; step 5 → Done.

- [ ] **Step 3: Mount in `AppLayoutShell`.** `tourOpen` state; open when `showNav && hasOwnDog && pathname === '/app' && !hasSeenTour(uid)`; listen for `TOUR_REPLAY_EVENT` to re-check. Render `<AppTour>` only while open.

- [ ] **Step 4: Pupfile row** "Take the tour again" → `replayTour(uid)` then `router.push('/app')`.

- [ ] **Step 5: Checks** in `web/`: `npm run lint`, `npx tsc --noEmit`, `npm run build` — all pass. Restart `next dev` afterwards.

- [ ] **Step 6: Verify in the browser** (preview `web-emulators`, emulators per `TESTING-LOCAL.md` §7): new account → save profile → welcome shows and fills in the founding number → Next walks all five tabs → Done lands on Discover; reload → no tour. Replay from Pupfile works. Tapping a tab mid-tour ends it for good. Phone width and desktop width (small screenshots). Pending Pack Day invite path does not show the tour on the Pack Day page.

- [ ] **Step 7: Commit** `feat(web): first-run tour`.

### Task 3: iPhone tour

**Files:**
- Create: `mobile/lib/tour.ts`
- Create: `mobile/components/AppTour.tsx`
- Modify: `mobile/app/(tabs)/_layout.tsx` (render `<AppTour>` over the `<Tabs>`; add `screenListeners={{ tabPress: … }}` to end the tour)
- Modify: `mobile/app/(tabs)/profile.tsx` (~line 814: a `PaperButton` "Take the tour again" above Sign out)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `mobile/lib/tour.ts`: `hasSeenTour(uid: string): Promise<boolean>`, `markTourSeen(uid: string): Promise<void>`, `replayTour(uid: string): Promise<void>`, `onTourReplay(cb: () => void): () => void`.
  - `AppTour({ uid, dogName, onDone }: { uid: string; dogName: string | undefined; onDone: () => void })` with a `finish()` the layout can call on `tabPress`.

- [ ] **Step 1: `mobile/lib/tour.ts`.** AsyncStorage with try/catch, same in-memory session set as web, a plain listener `Set` for replay.

- [ ] **Step 2: `AppTour.tsx`.** Same states and buttons as web. Navigate with `router.navigate(`/(tabs)/${tab}`)`. Live `foundingPackNumber` from the dog doc. Card is a `PaperCard`-style view absolutely positioned above the 74pt tab bar plus the bottom safe-area inset; `PrimaryButton` / `SecondaryButton` from `components/sticker`. `AccessibilityInfo.announceForAccessibility(title)` on each step; text scales with Dynamic Type (cap with `maxFontSizeMultiplier` only if the card overflows).

- [ ] **Step 3: Mount in `(tabs)/_layout.tsx`.** Open when `profileComplete && !householdOnly && !(await hasSeenTour(uid))`; re-check on `onTourReplay`. A `tabPress` listener that fires while open (and wasn't triggered by the tour's own navigate) ends it and marks it seen.

- [ ] **Step 4: Pupfile button** → `replayTour(uid)` then `router.navigate('/(tabs)/discover')`.

- [ ] **Step 5: Checks** in `mobile/`: `npm run lint`, `npm run typecheck` — pass.

- [ ] **Step 6: Verify in the simulator** against emulators: same flow as web Step 6, plus VoiceOver announcement on step change and the card at the largest Dynamic Type size.

- [ ] **Step 7: Commit** `feat(mobile): first-run tour`.

### Task 4: Wrap-up

- [ ] Shared suite, web lint/tsc/build and mobile lint/typecheck all green.
- [ ] Stop emulators and dev servers.
- [ ] Commit the spec and plan with the feature.
