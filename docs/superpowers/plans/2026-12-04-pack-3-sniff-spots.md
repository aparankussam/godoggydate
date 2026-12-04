# Sniff Spots Wags and Growls Implementation Plan (stage 3 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Neighbors suggest verified businesses, wag or growl at them, and discuss them in howls.

**Architecture:** New server-written collections with totals updated in the same transaction as each vote. The server confirms every business with Apple; apps only send what the member picked. The Neighbarkhood loses all recommendation features.

**Tech Stack:** Cloud Functions, Firestore, Apple Maps Server API, a local Expo module around MapKit search, MapKit JS on web.

**Spec:** `docs/superpowers/specs/2026-12-04-pack-tab-sniff-spots-design.md` section 4. Requires stage 2.

## Amendment: Place IDs only (spec 4a). Overrides the tasks below where they conflict.

- `Spot` is `{ id; category; placeIds: string[]; cityKeys: string[]; wags; growls; score; createdAtMs }`. No name, address or coordinates anywhere in Firestore, logs or alerts.
- `rankSpots`: score, then wags, then `createdAtMs` ascending. Remove `samePark`, `pinName`, `reverseGeocode` and map pins.
- `suggestSpot({ category, placeId? , query? }) → { spotId, exists }`: `query = { name, address, lat, lng }` is only for devices without a Place ID; it is used for the lookup and discarded.
- New callable `spotDetails({ spotIds }) → { id; name; address; lat; lng }[]` for iPhones below iOS 18, with an in-memory cache of at most 10 minutes. Newer iPhones and web look up by Place ID with MapKit.
- `cityKeys` come only from the suggester's and voters' profiles.
- Module (iPhone) adds `lookup(placeId): Promise<{ name; address; lat; lng } | null>` (iOS 18+, `MKMapItemRequest`).
- Every screen showing a business name or address shows an Apple map.
- Task 1's storage question is answered; its live-response check still needs the owner's key.

## Before starting (owner)

- Create a Maps ID and key in the Apple Developer account. The owner stores the private key as a Functions secret; never in the repo or chat.
- Approve updated terms and privacy policy wording for public reviews.

## Global Constraints

- Categories: vet, groomer, daycare, trainer, park, petstore, sitter, other (`PlaceCategory`).
- Prompt, exact: "Leave a comment, tell the neighbarkhood your opinion:". Edits are shown starting "Edit:". Duplicate pop-up: "That vet has already been suggested. Cast your vote instead." (noun from `PLACE_CATEGORIES`).
- One vote per member per business. Votes public with dog name and photo; told before the first vote; finished dog profile required to suggest, vote, reply or upvote.
- Business listing required; bare addresses refused; map pins for parks only (100 m, name equal or containing). Home-based listings show full address.
- Ranking: wags − growls, then wags, then name. Top 5, then "See all". Howls most upvoted first. One reply level.
- A business shows in its address city, and in a voter's city once someone there votes.
- Disputes: howl stays visible; owner removes `text` or `all`.
- **(plan's call)** Howl and edit ≤ 500 chars, reply ≤ 300. Daily per member: 5 suggestions, 30 votes or edits, 20 replies, 100 upvotes, 3 disputes.
- Old `placeTags`, `places`, `newSpots` and old callables stay for old builds. Nothing is deleted.

## Review Focus

- Two members suggest the same listing at once: one business, the second gets "already suggested".
- Apple returns a different (alternate) ID for a known business: still a duplicate.
- Switching wag to growl, deleting a vote, deleting an account: totals stay exact and never negative.
- Apple unreachable or over quota: the suggestion fails with a retry message; nothing unverified is saved; polls still load.
- A member with no city or state: told to add it, no empty poll.
- Offensive text or a phone number in a howl, edit or reply: refused with the existing filter messages.

---

### Task 1: Apple spike (throwaway)

**Files:** scratchpad only; record findings in this plan.

- [ ] Read current Apple docs (Context7) and the terms on storing name, address and coordinates. **Stop and ask the owner if storage isn't allowed.**
- [ ] With the owner's key, record real responses of `/v1/place/{id}`, `/v1/search`, `/v1/reverseGeocode` for: a vet, a park without a street number, a home-based trainer, a bare house address. Write down which field tells a business from a bare address, and the alternate-ID field.
- [ ] Check the iPhone deployment target and quota limits.

### Task 2: Shared rules

**Files:** Create `shared/spots.ts`, `shared/spots.test.ts`, mirror `firebase/functions/src/spotRules.ts`; Modify `shared/serverMirrors.test.ts`

**Interfaces:**
- `type Vote = 'wag' | 'growl'`
- `interface Spot { id; category: PlaceCategory; name; address; lat; lng; cityKeys: string[]; wags; growls; score; createdAtMs }`
- `interface SpotEdit { text: string; vote: Vote; atMs: number }`
- `interface SpotVote { uid; spotId; vote: Vote; howl: string; edits: SpotEdit[]; upvotes: number; replyCount: number; dogName; photoUrl; createdAtMs }`
- `rankSpots(spots: Spot[]): Spot[]`; `tally(t: {wags; growls}, from: Vote | null, to: Vote | null): {wags; growls; score}`; `sortHowls(v: SpotVote[]): SpotVote[]` (drops entries with no howl and no edit); `samePark(a: {name; lat; lng}, b): boolean`; `duplicateLine(c: PlaceCategory): string`; `validateHowl(text, max)`

- [ ] **Step 1: Failing tests**

```ts
test('tally moves a vote without drifting', () => {
  assert.deepEqual(tally({ wags: 1, growls: 0 }, 'wag', 'growl'), { wags: 0, growls: 1, score: -1 });
  assert.deepEqual(tally({ wags: 0, growls: 0 }, 'wag', null), { wags: 0, growls: 0, score: 0 });
  assert.deepEqual(tally({ wags: 2, growls: 1 }, 'wag', 'wag'), { wags: 2, growls: 1, score: 1 });
});
test('ranking: score, then wags, then name', () => {
  const s = (name: string, wags: number, growls: number) => ({ name, wags, growls, score: wags - growls }) as Spot;
  assert.deepEqual(rankSpots([s('B', 3, 1), s('A', 2, 0), s('C', 3, 1)]).map((x) => x.name), ['B', 'C', 'A']);
});
test('same park within 100 m with a contained name', () => {
  const a = { name: 'Riverside Park', lat: 30, lng: -97 };
  assert.equal(samePark(a, { name: 'riverside', lat: 30.0005, lng: -97 }), true);
  assert.equal(samePark(a, { name: 'riverside', lat: 30.002, lng: -97 }), false);
  assert.equal(samePark(a, { name: 'Oak Park', lat: 30, lng: -97 }), false);
});
test('duplicate copy', () => assert.equal(duplicateLine('vet'), 'That vet has already been suggested. Cast your vote instead.'));
```

- [ ] **Steps 2–5:** fail, implement, pass, add the mirror check, commit.

### Task 3: Server

**Files:** Create `firebase/functions/src/{appleMaps,spots}.ts`, `scripts/spot-dispute.cjs`; Modify `index.ts`, `accountCleanup.ts`, `firestore.rules`, `firestore.indexes.json`, `firebase/tests/`

**Interfaces:**
- Data: `spots/{spotId}`, `spotAliases/{applePlaceId}` → `{spotId}` (every known ID, per category), `spotVotes/{uid}__{spotId}` with `replies/{id}` and `upvotes/{uid}`, `spotDisputes/{id}`. Signed-in read for the first three; disputes unreadable; all writes server only.
- `appleMaps.ts`: `lookupBusiness(pick: { placeId?: string; name: string; address: string; lat: number; lng: number }): Promise<VerifiedPlace | null>`; `reverseGeocode(lat, lng)`; `VerifiedPlace = { ids: string[]; name; address; city; state; lat; lng }`. Apple access is injected so tests fake it.
- Callables: `suggestSpot({category, pick, pinName?}) → {spotId, exists: boolean}`; `voteSpot({spotId, vote, howl?})`; `editSpotVote({spotId, vote, text})`; `deleteSpotVote({spotId})`; `replyToHowl({voteId, text})`; `deleteHowlReply({voteId, replyId})`; `upvoteHowl({voteId, on})`; `disputeHowl({voteId, name, role, email, reason})`
- Index: `spots`: `category` asc, `cityKeys` array-contains, `score` desc.

- [ ] Write callable tests first (see `firebase/tests/README.md`), one per Review Focus line plus: second `voteSpot` is refused in favor of `editSpotVote`; edit keeps the original `howl`; a first comment added to a wordless vote becomes the `howl`, not an edit; blocked authors' howls and replies are hidden client-side while totals stay; delete removes replies and upvotes; a voter from another city adds their `cityKey`; daily limits; unfinished profile refused.
- [ ] Rules tests first: no client write to any new collection; disputes unreadable.
- [ ] Implement. Create alias and spot in one transaction; totals via `tally` in the vote transaction. Disputes alert the owner through the existing ops alert path.
- [ ] `spot-dispute.cjs <disputeId> --remove text|all|none`: `text` clears howl, edits, replies and keeps the vote; `all` deletes the entry and corrects totals. Dry run unless `--apply`.
- [ ] Reports: howls and replies go through the existing report flow with new target types.
- [ ] `accountCleanup`: remove the member's votes (totals corrected), replies, upvotes, disputes.
- [ ] Functions build, rules and callable tests; commit.

### Task 4: iPhone search module

**Files:** Create `mobile/modules/apple-place-search/` (local Expo module, Swift)

**Interfaces:** `suggest(query: string, near: string): Promise<{ title; subtitle; token }[]>`; `resolve(token): Promise<{ placeId?: string; name; address; lat; lng; isBusiness: boolean }>`. `placeId` only on iOS 18+.

- [ ] Wrap `MKLocalSearchCompleter` and `MKLocalSearch`; check APIs with Context7 first. Needs a new native build: confirm in the simulator on iOS 18+ and the lowest supported version. Commit.

### Task 5: iPhone Sniff Spots

**Files:** Rewrite `mobile/components/neighbarkhood/SpotsView.tsx`; Create `components/spots/{SpotPoll,SuggestSpot,VoteSheet,HowlList}.tsx`, `lib/spots.ts`; Modify `app/places/[id].tsx`

**Interfaces:** Consumes Tasks 2–4. `lib/spots.ts`: `listSpots(category, cityKey)`, `listHowls(spotId, blocked)` and one wrapper per callable.

- [ ] Poll with two bars per business, scaled to the poll's largest count, each with a text count for screen readers; All shows each type's top business.
- [ ] Suggest flow with the duplicate pop-up carrying vote and comment box; park pin drop; public-vote notice before the first vote.
- [ ] Howls grouped per business, filter All / Wags / Growls; upvote, one-level reply, report, delete own, edit own, Dispute form.
- [ ] Place page works for new spot ids (map link, Pack Days, report).
- [ ] Lint, typecheck, simulator on emulators; commit.

### Task 6: Web Sniff Spots

**Files:** Same set under `web/components/spots/`, `web/lib/spots.ts`, `web/app/app/places/[id]/page.tsx`

- [ ] Same behavior with MapKit JS autocomplete. The MapKit JS token is domain-restricted and set by the owner as an environment variable. Lint, tsc, build, browser check; commit.

### Task 7: Separate the Neighbarkhood

**Files:** both apps: `Composer`, `PostCard`, `WalkForm`, delete `SpotAskForm`, `SniffSpots`, `WhereWeGoSection`; `FrontScreen`, `lib/cityFeed.ts`, `lib/push.ts`, `shared/cityFeed.ts`

- [ ] Failing shared test: `isNeighbarkhoodPost({template: 'recommend'}) === false`, and every other template `true`. Apply it in `fillPage`, counts, tiles and `loadMine`.
- [ ] Remove the chooser option, "We go to…", walk park shortcuts and the places count. Old `place_ask` and recommend-post links open Sniff Spots. Keep `askPlaceRec` deployed.
- [ ] All checks; commit.

### Task 8: Release checks

- [ ] Independent Opus review (data, privacy, security).
- [ ] Ask the owner before any deploy. Order: indexes, rules and functions; then web; then the iPhone build.
