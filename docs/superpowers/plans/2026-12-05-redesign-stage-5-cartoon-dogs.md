Replaced by 2026-12-05-todays-drop.md

# Redesign Stage 5: Cartoon Dogs on the Radar

**Goal:** The radar's round photo tokens become small animated cartoon dogs, each with a photo-and-name badge.

**Spec:** `docs/superpowers/specs/2026-12-05-social-cards-redesign-design.md`, section 8 phase 2. Builds on stage 4.

**Architecture:** One description of the drawing and its moves in new `shared/cartoonDog.ts` (parts as rounded rectangles in a 48×36 box, moves as per-part swings), drawn as SVG + CSS on web (`web/components/discover/CartoonDog.tsx`) and as Views + Reanimated on iPhone (`mobile/components/discover/CartoonDog.tsx`). No new dependency and no native module.

## Decisions (builder calls)

- Size from the profile (S, M, L, XL); coat from a fixed palette picked by dog id, never from photos.
- Idle: a pause, then sniffing (with puffs), play bow with a wag, or zoomies, at random.
- Meaning beats idle: matched (wags toward the viewer, with a heart) over walking (trots on a leash) over idle. A dog that joined in the last 7 days also sparkles, from the stored `createdAt` only (a missing date is not "new").
- Walking = the dog's owner has a live Walkies bark among the Fresh barks already loaded. No extra read.
- Matched dogs are not in the deck, so the radar reads the member's matches to show the ones within the radius (an extra read the spec's list doesn't name). They are never counted as "dogs to meet"; tapping one opens its dog page.
- Motion runs only while the radar is on screen, and not at all with reduce motion.

## Tasks

- [ ] 1. `shared/cartoonDog.ts` + test.
- [ ] 2. Web drawing, radar tokens with badges, matched dogs, off-screen pause.
- [ ] 3. iPhone twin.
- [ ] 4. Checks, then both apps on the emulators.
