Replaced by 2026-12-05-todays-drop.md

# Redesign Stage 4: Discover Landing

**Goal:** Discover opens on a calm landing screen with a radar of nearby dogs, on web and iPhone.

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, section 8 phase 1 and Constraints.

**Architecture:** Pure rules in new `shared/discoverLanding.ts` (tests beside it). One landing component per app (`web/components/discover/Landing.tsx`, `mobile/components/discover/Landing.tsx`) with `Radar` and `Strips` beside it. The Discover screens keep the deck and decide which of the two shows. No Firestore rules or Cloud Functions change.

## Decisions (builder calls)

- **When the landing shows:** until "Start sniffing" in this app session (web: `sessionStorage`, per tab; iPhone: a module variable), and again once the last card is swiped. Undo and tapping a radar dog go back to the cards.
- **Tapping a radar dog:** opens the cards with that dog on top (its profile card, with Details, Skip and WOOF). Ranking is unchanged.
- **Account radius:** `users/{uid}/private/discover` `{ radiusMiles }`. The existing `users/{uid}/private/{docId}` rule already limits it to the owner, and `deleteAccount` removes `users/{uid}` recursively. Reads accept only 10/25/50/100. The device value is the fallback.
- **Honest distances:** the radar places only dogs with a measured distance within the radius. Dogs matched by city or state are in the count line ("2 more in Troy") and the "+N" token, never "within X mi".
- **Kilometres:** from the device locale's region (no country is stored). No region or `US`: miles. Stored values and the swipe cards stay in miles.
- **Fresh barks:** newest 12 of the city's posts, first 4 open and unblocked.
- **Not named by the spec, so kept** (only when there is nobody to sniff, below New toys): share the dog's card, invite, "Check again", demo and sign out (web). The location prompts and the "other dogs can't see you" notice stay.
- **Moved to Pupfile:** founding line and "All reminders" are already there; the first-meeting safety reference is already on the web Pupfile and is added to the iPhone one; the Today box's "add safety notes" prompt moves to the iPhone and web Pupfile.

## Tasks

- [ ] 1. `shared/discoverLanding.ts` + test: count label (exact to 20, then 20+/50+/100+), miles/km, rings (1/2/5, 2/5/10, 10/25/50, 25/50/100, 50/100/200), six closest (newer on ties), random angle slots kept per dog, radar point, greeting, waiting line, count line, button state, valid radius, new-toys list, barkle played.
- [ ] 2. Data: `beyondRadiusMiles` from both deck loaders; account radius load/save; `loadFreshBarks`; waitlist and charm helpers reused.
- [ ] 3. `AnimatedLogo` gets `autoPlay` and `loop` (defaults keep welcome and sign-in as today); once-a-day memory on the device.
- [ ] 4. Reminder line: `TodayPanel` keeps only its strip; the full panel is deleted.
- [ ] 5. Web landing (greeting polaroid, radar, button states, skipped chip, Fresh barks, New toys) wired into `web/app/app/page.tsx`.
- [ ] 6. iPhone twin wired into `mobile/app/(tabs)/discover.tsx`; `DiscoverEmpty` replaced.
- [ ] 7. Pupfile moves.
- [ ] 8. Checks, then both apps on the emulators.

## Review focus

- No dogs at all, no coordinates, offline first load: nothing claims "within X mi" that wasn't measured, and no blank screen.
- More than 20 dogs: count and greeting never exceed what was loaded.
- The radar angle comes from a random draw only, never from coordinates.
- A stored radius that isn't one of the four options is ignored.
- Reduce motion: still logo, still polaroid, still radar pulse.
- 320px width: tokens stay inside the radar; 44px touch targets.
