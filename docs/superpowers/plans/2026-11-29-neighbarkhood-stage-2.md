# Neighbarkhood Stage 2: the dog card and Woof

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tapping a dog anywhere in Neighbarkhood (author, replier, "who's in", pick list) opens a card for that dog with photos, facts, personality, report or block, and a Woof button that records the same like a right swipe in Discover does.

**Architecture:** No server or rules change. A Woof is `recordSwipe({ action: 'like' })` from each app's `lib/matching.ts`, so a mutual Woof creates the match exactly as Discover does and the existing `swipes`/`matches` rules apply. Which button the card shows comes from one pure function, `woofState`, in a new `shared/woof.ts`, fed by a per-app `lib/dogCard.ts` loader that reads the dog, blocks, the member's own decision and the match. The card reuses Discover's compat pieces (fit sticker, owner limits, vaccination line) so it warns the same way, and the Discover match pop-up (`MatchModal`, with the Dogtype reveal moved into a shared lib function).

**Tech Stack:** Firestore client SDK, Expo Router (React Native), Next.js App Router, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-29-neighbarkhood-conversations-design.md` (section 4, "The dog card"). Earlier plans: stage 1, stage 3, stage 4 in `docs/superpowers/plans/`.

## Scope

In: the dog card screen in both apps; Woof, Woofed, matched ("Open chat"), own dog (no button); report or block from the card; tappable dogs on `PostCard` (author and "Who's in"), `Replies`, and the stage 4 pick screen; the match pop-up after a mutual Woof.

Not in stage 2: any change to Discover's deck, the Matches tab, chat unlock, or how a match is made once a Woof is recorded (spec non-goal).

Order of build is 3, 4, 2, 5 on this branch, released together. Stage 4 is being built now: Task 2 Step 4 and Task 3 touch its pick screens (`mobile/app/pack/pick/[id].tsx`, `web/app/app/pack/pick/[id]/page.tsx`); if they are not merged yet, do that step after they are.

## What Discover applies to a like (studied, reused here)

- **Who is never offered** (`mobile/lib/discover.ts` `fetchDiscoverFeed`, `web/lib/discover.ts` `loadDiscoverDeck`): yourself, seed accounts (`user_seed_` prefix), a dog with `memorialSince`, anyone blocked either way (`getBlockedUserIds` reads `blocked` and `blockedBy`), an incomplete profile, and nothing at all when the viewer's own profile is incomplete. Already-swiped dogs are hidden from the deck but can be liked after "See passed dogs again".
- **Unsafe pairings and owner limits are warnings, not walls** ("D3: warn first, rank lower, never hide"): `calculateCompatibility` returns `quality: 'blocked'` for a score under 45 or `vaccinated === false`, and `limits.cautionCount` for tripped owner limits. Discover still allows the like; it shows `FitSticker`, `LimitsBlock` and `vaccinationLine`, and on a match the sober `MatchModal` variant that must be acknowledged before "Say hi".
- **Before the pop-up** both apps re-read the other dog (`refreshDiscoverDog` / `refreshCompat`) so a changed vaccination answer is not shown stale, then build the Dogtype reveal (`discoverFromMatch`, `loadDiscoveries`, `loadRevealed`), track `match_created` (web also `trackFirstTime('first_match')`).
- **Daily like limits:** none exist in either app. Nothing to reuse.
- **Decision doc id** is the other member's uid in both apps (`dogs/{uid}`), so either app's Woof reads back in the other.

## Rulings on gaps in the spec

1. **No Woof button** when: own dog (card shows, no button); blocked either way, seed account, missing or incomplete profile (card shows only "This profile isn’t available.", so a block is never revealed); `memorialSince` (card shows, no button); viewer's own profile incomplete (card shows, button replaced by "Finish your dog’s profile to Woof." linking to the profile).
2. **A dog the member passed in Discover gets Woof.** Discover lets them like it after "See passed dogs again"; the Woof overwrites the pass (the rules allow `update` to `like`).
3. **Unsafe pairings and limits warn, as in Discover:** the card shows the fit sticker, `LimitsBlock` and the vaccination line above the button, and keeps the button. A mutual Woof with `quality === 'blocked'` gets the sober `MatchModal`.
4. **The pop-up is Discover's `MatchModal` with the Dogtype reveal.** The reveal code moves out of the Discover screens into `buildMatchReveal` (both apps) so the dog card records Dogtype discoveries the same way. After the pop-up closes, the card shows "Open chat".
5. **A loaded Discover deck must not offer a dog just Woofed** (a later pass would overwrite the like): web calls `rememberSwipe`; mobile `recordSwipe` emits to a new `onLiked` listener that `discover.tsx` uses to `dropDog`.
6. **Routes:** iPhone `/pack/dog/[uid]`, web `/app/pack/dog/[uid]`. Neighbarkhood only; the match-keyed `dog/[matchId]` screens stay as they are.
7. **Report or block** uses source `'profile'`; blocking closes the card (back).

## Global Constraints

- Both apps: `mobile/` and `web/` ship the same behavior.
- A Woof is exactly `recordSwipe({ currentUserId: uid, currentDogId: uid, targetUserId: dogUid, targetDogId: dogUid, action: 'like' })`. No new write paths, no rules or functions change.
- One pink action per screen: on the card it is "Woof". Glyphs, not emoji. Touch targets at least 44px, labels on every control, `accessibilityState.selected` / `aria-pressed` on the Woofed state.
- Copy (exact): button "Woof"; after a one-sided Woof "Woofed" (disabled) and the line `If ${name} woofs back, you’ll match.`; matched "Open chat" (label `Open your chat with ${name}`); unavailable "This profile isn’t available."; viewer incomplete "Finish your dog’s profile to Woof."; Woof failure title "Didn’t go through", body "Check your connection and try again."
- No deploy of either app without the owner's go-ahead.

## Review Focus

1. A double tap on Woof: one decision write and one pop-up (Task 2 and 3 `woofingRef` guard; manual check in each).
2. The member Woofs a dog still sitting in their loaded Discover deck, then swipes it left there: the dog is gone from the deck, the like stands (ruling 5; Task 1 `onLiked`, manual check in Task 2).
3. Blocked either way, or the other member deleted their account between the tap and the load: "This profile isn’t available.", never a hint of who blocked (Task 1 test `unavailable hides why`).
4. A mutual Woof where the other dog is marked not vaccinated: the sober pop-up, acknowledged before "Say hi" (Task 2 and 3 manual check).
5. A member whose own profile is incomplete taps a dog: card shows, no Woof (Task 1 test `viewer must be complete`).

---

### Task 1: Woof rules and the dog-card loaders

**Files:**
- Create: `shared/woof.ts`, `shared/woof.test.ts`, `mobile/lib/dogCard.ts`, `web/lib/dogCard.ts`, `mobile/lib/matchReveal.ts`, `web/lib/matchReveal.ts`
- Modify: `mobile/lib/discover.ts` (export `loadDiscoverDog`), `web/lib/discover.ts` (export `loadFeedDog`), `mobile/lib/matching.ts` (`onLiked`), `mobile/app/(tabs)/discover.tsx:400-433` and `web/app/app/page.tsx:447-475` (call `buildMatchReveal`), `mobile/app/(tabs)/discover.tsx` (subscribe `onLiked` → `dropDog`), `ANALYTICS-EVENTS.md` (one row)

**Interfaces — Produces:**

```ts
// shared/woof.ts (no imports)
export type WoofState = 'own' | 'unavailable' | 'memorial' | 'finish_profile' | 'woof' | 'woofed' | 'matched';
export function woofState(input: {
  viewerUid: string; dogUid: string; dogExists: boolean; dogComplete: boolean; memorial: boolean;
  viewerComplete: boolean; blocked: boolean; liked: boolean; matched: boolean;
}): WoofState;
// Order: own → unavailable (missing, incomplete, blocked, uid starts 'user_seed_') → memorial
// → finish_profile → matched → woofed → woof.

// mobile/lib/discover.ts
export async function loadDiscoverDog(viewerId: string, viewer: SavedDogProfile, dogId: string):
  Promise<{ dog: DiscoverDog; complete: boolean; memorial: boolean } | null>; // toDiscoverDog on a fresh read; null when missing
// web/lib/discover.ts
export async function loadFeedDog(baseDog: DogProfile, dogId: string):
  Promise<{ dog: DiscoverFeedDog; complete: boolean; memorial: boolean } | null>; // toFeedDog(..., false, 'city')

// mobile/lib/dogCard.ts and web/lib/dogCard.ts (same names; Dog = DiscoverDog on mobile, DiscoverFeedDog on web)
export interface DogCard { state: WoofState; dog: Dog | null; matchId: string; saved: SavedDogProfile | null }
export async function loadDogCard(viewerUid: string, viewer: SavedDogProfile | null, dogUid: string): Promise<DogCard>;
export async function woof(viewerUid: string, dogUid: string): Promise<{ isMatch: boolean; matchId?: string }>;

// mobile/lib/matching.ts
export function onLiked(listener: (targetDogId: string) => void): () => void; // recordSwipe emits after a saved like

// mobile/lib/matchReveal.ts and web/lib/matchReveal.ts
export async function buildMatchReveal(uid: string, own: SavedDogProfile | null, otherDogId: string, otherName: string):
  Promise<MatchReveal | null>; // the code now inline in the Discover screens; null on any failure
```

`loadDogCard` reads, in parallel: `dogs/{dogUid}` (through `loadDiscoverDog` / `loadFeedDog`), `getBlockedUserIds(viewerUid)`, `swipes/{viewerUid}/decisions/{dogUid}` (`liked` when `action === 'like'`; a failed read is not liked), and `matches/{makeMatchId(viewerUid, dogUid)}` (a failed read is not matched, as `matchExists` treats it). `viewerComplete` is `isProfileComplete(viewer)`. `dog` is null when the state is `unavailable`. `woof` calls `recordSwipe` as in Global Constraints, then on web `rememberSwipe(viewerUid, dogUid)`, then `trackEvent('dog_card_woof', { dog_id: dogUid, matched })`.

- [ ] **Step 1: Write the failing tests** in `shared/woof.test.ts`:

```ts
const base = { viewerUid: 'a', dogUid: 'b', dogExists: true, dogComplete: true, memorial: false,
  viewerComplete: true, blocked: false, liked: false, matched: false };

test('woof state', () => {
  assert.equal(woofState(base), 'woof');
  assert.equal(woofState({ ...base, liked: true }), 'woofed');
  assert.equal(woofState({ ...base, liked: true, matched: true }), 'matched');
  assert.equal(woofState({ ...base, dogUid: 'a' }), 'own');
  assert.equal(woofState({ ...base, memorial: true }), 'memorial');
});

test('unavailable hides why', () => {
  for (const bad of [{ blocked: true }, { dogExists: false }, { dogComplete: false }, { dogUid: 'user_seed_3' }]) {
    assert.equal(woofState({ ...base, ...bad }), 'unavailable', JSON.stringify(bad));
  }
  assert.equal(woofState({ ...base, blocked: true, matched: true }), 'unavailable');
});

test('viewer must be complete', () => {
  assert.equal(woofState({ ...base, viewerComplete: false }), 'finish_profile');
  assert.equal(woofState({ ...base, viewerComplete: false, dogUid: 'a' }), 'own');
});
```

- [ ] **Step 2: Run, expect failure** — `node --experimental-strip-types --no-warnings --test shared/woof.test.ts` fails on the missing module.
- [ ] **Step 3: Implement** `shared/woof.ts`, the two `discover.ts` exports (reusing `toDiscoverDog`/`normalizeSavedProfile` on mobile, `toFullProfile` + `toFeedDog` on web), both `dogCard.ts`, `onLiked` (a module `Set` like `passResetListeners`), and both `buildMatchReveal` by moving the existing blocks unchanged. Discover screens call `buildMatchReveal` where the inline code was; mobile Discover subscribes `onLiked` in an effect and calls `dropDog(id)`.
- [ ] **Step 4: Run, expect pass**; `cd mobile && npx tsc --noEmit` and `cd web && npx tsc --noEmit` exit 0. Add `dog_card_woof` (`dog_id`, `matched`) to `ANALYTICS-EVENTS.md`.
- [ ] **Step 5: Commit** — `git commit -m "feat: woof rules and dog-card loaders"`

### Task 2: iPhone dog card and tappable dogs

**Files:**
- Create: `mobile/app/pack/dog/[uid].tsx`
- Modify: `mobile/components/neighbarkhood/PostCard.tsx` (author row and "Who's in" rows), `mobile/components/neighbarkhood/Replies.tsx`, `mobile/app/pack/pick/[id].tsx` (stage 4)

**Interfaces:**
- Consumes: Task 1.
- Produces: route `/pack/dog/[uid]`; `openDogCard(uid: string)` exported from `PostCard.tsx` (`router.push({ pathname: '/pack/dog/[uid]', params: { uid } })`).

- [ ] **Step 1: Card screen.** `BackHeader` with the dog's name (while loading, "Dog"). `loadDogCard(user.uid, profile, uid)` on focus. Body for every state but `unavailable`: a horizontal photo pager (`getRenderablePhotos`, opening on `resolveHeroIndex`, each `accessibilityLabel` `Photo ${i + 1} of ${n} of ${name}`), name, `factsLine(dog)`, `playsLine(dog)` and the bio or tagline, then for others' dogs `FitSticker` with `fitShortLabel(dog.compat)`, `LimitsBlock compat={dog.compat} ownerName={name}` and `vaccinationLine(dog)` (all from `components/discover/DiscoverBits`). Header action "Report or block" (icon `flag`, hidden on own dog): `openReportSheet({ reporterId: uid, targetUserId: dogUid, source: 'profile' }, { name: \`${name}’s human\`, onBlocked: back })`. Footer by state: `woof` → `PinkButton` "Woof" (icon `paw`); `woofed` → `PaperButton` "Woofed" selected and disabled, plus the line from Global Constraints; `matched` → `PaperButton` "Open chat" to `/chat/[matchId]`; `finish_profile` → the line and a `PaperButton` "Set up my dog" to `/(tabs)/profile`; `own` and `memorial` → nothing. `unavailable` → centered "This profile isn’t available." with Back. Load error → "We couldn’t load this dog." and "Try again".
- [ ] **Step 2: Woof.** A `woofingRef` blocks a second tap; the button shows busy. On `isMatch`: `refreshDiscoverDog`, `buildMatchReveal`, then `MatchModal` with `dog`, `matchId`, `viewer={profile}`, `reveal`; `onSayHi` → `/chat/[matchId]`; `onKeepSwiping` closes it; haptics as Discover (`Warning` when `quality === 'blocked'`, else `Success`); `trackEvent('match_created', { match_id, dog_id, compatibility_score })`. State becomes `matched`, else `woofed`. Failure: `Alert.alert('Didn’t go through', 'Check your connection and try again.')`, state unchanged.
- [ ] **Step 3: Tappable dogs.** In `PostCard` the author photo and name become one `Pressable` (`accessibilityRole="button"`, label `${name}’s dog card`) calling `openDogCard(post.authorUid)`; each "Who's in" row likewise. In `Replies`, each replier's photo and name. Blocked members are already filtered out of all three.
- [ ] **Step 4: Pick screen** (stage 4): each candidate's photo and name open `openDogCard(candidate.uid)`; the "Pick" button stays separate.
- [ ] **Step 5: Verify** — `cd mobile && npx tsc --noEmit && npx eslint app/pack/dog components/neighbarkhood app/pack/pick lib/dogCard.ts lib/matchReveal.ts "app/(tabs)/discover.tsx"` exit 0. Simulator, two emulator accounts with complete profiles: A opens B's card from a post and Woofs (shows "Woofed"); B opens A's card from a reply and Woofs → the match pop-up, then "Open chat" opens the match chat; A's own card has no button; with B marked not vaccinated the pop-up is the sober variant; A blocks B from the card, then B's posts are gone and opening A's card from an old link shows "This profile isn’t available."; a quick double tap on Woof gives one pop-up; with B still in A's loaded Discover deck, Woof B from the card, go to Discover: B is gone.
- [ ] **Step 6: Commit** — `git commit -m "feat: iPhone dog card with Woof"`

### Task 3: Web dog card and tappable dogs

**Files:**
- Create: `web/app/app/pack/dog/[uid]/page.tsx`
- Modify: `web/components/neighbarkhood/PostCard.tsx`, `web/components/neighbarkhood/Replies.tsx`, `web/app/app/pack/pick/[id]/page.tsx` (stage 4)

Same states, copy and order as Task 2, using `FitSticker`, `vaccinationLine` (`web/components/DiscoverBits.tsx`), `LimitsBlock` (`web/components/OwnerLimits.tsx`), `ReportProfileMenu` (`targetUserId`, `targetName`, `onBlocked` → `router.back()`), `btn-primary` for Woof and `btn-secondary` for the rest. Photos are a scroll-snap row of `<img>` with `alt` as in Task 2. Dogs in cards and lists become `<Link href={\`/app/pack/dog/${uid}\`}>` with the same accessible name. The match pop-up is `MatchModal` (`dog`, `matchId`, `reveal`, `onKeepSwiping`) after `buildMatchReveal`, plus `trackEvent('match_created', …)` and `trackFirstTime(uid, 'first_match', 'first_match', …)` as `page.tsx` does. "Open chat" links to `/app/messages/${matchId}`. Signed out: `SignInGate`.

- [ ] **Step 1: Build** to the Task 2 list.
- [ ] **Step 2: Verify** — `node --experimental-strip-types --no-warnings --test shared/*.test.ts`, `cd mobile && npx tsc --noEmit`, `cd web && npm run lint && npx tsc --noEmit && npm run build`: all exit 0. Restart the web dev server after the build. At 375px and 1280px with two accounts in two windows: the Task 2 checks, plus keyboard only (Tab to the author link, Enter opens the card, Tab to Woof, Enter Woofs, focus lands in the pop-up); after a Woof on the card, Discover in the same tab does not show that dog.
- [ ] **Step 3: Commit** — `git commit -m "feat: web dog card with Woof"`

---

## Release notes (owner's go-ahead only)

Client-only: no rules, indexes or functions change. Web, then the iPhone build, together with stages 3, 4 and 5.
