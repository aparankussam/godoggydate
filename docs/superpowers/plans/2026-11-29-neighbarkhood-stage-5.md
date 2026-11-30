# Neighbarkhood Stage 5: two views, Sniff Spots, and the new post forms

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The tab (now "Pack") holds two views, Pack Days then Neighbarkhood; Sniff Spots becomes the Neighbarkhood category that replaces Recommend, with places (including "New spot") and neighbors asking; every type gets its own form (walk day and time, Sitter Swap need or offer, photos on Up for Grabs and Found a Pup); walks are ordered and expire by their start time with an hour-ahead reminder; tiles get their detail lines.

**Architecture:** Shared rules in `shared/cityFeed.ts` (mirrored) learn walk start fields, Sitter Swap `swap`, photo templates, the new labels and expiries, walk order and tile lines. `createCityPost` takes the new optional fields and keeps accepting today's shape. `askPlaceRec` stays the gate for Sniff Spots requests and gains an optional detail; `replyCityPost` gains a `placeId` for the one-tap "We go to [place]". Places with 1 or 2 owners get a count-free doc in a new `newSpots` collection, so `places` keeps its 3-owner meaning for older builds. A new 10-minute job sends walk reminders. Post photos live at `cityPosts/{uid}/` in Storage.

**Tech Stack:** Firestore, Cloud Storage, Cloud Functions v1 (TypeScript), Expo Router (React Native), Next.js App Router, `node --test`, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-29-neighbarkhood-conversations-design.md` (sections 1, 2 tile lines, 3 ordering, 8, 9, the walk reminder row of 10, the photo line of 11). Earlier plans: stage 1, 3, 4, 2 in `docs/superpowers/plans/`.

## Scope

In: two views and the "Pack" tab name; `?view=spots` routing; the Pack Days link to new Neighbarkhood activity (replacing the two nudge rows); Sniff Spots category (Where the Pack goes with "New spot", "You go here", "We go here", "Add a spot"; Neighbors asking with "Ask neighbors for a spot" and the one-tap "We go to [place]"); `askPlaceRec` gate with optional detail; 7-day Sniff Spots expiry; walk form with day and time, walk order by day, walk expiry 2 hours after start, the walk reminder push, older builds' walks; Sitter Swap need or offer and "Yes please"; photos on Up for Grabs and Found a Pup with storage rules; the type chooser with "My dog is lost"; tile detail lines for Walkies and Sniff Spots; Up for Grabs "available first".

Order of build is 3, 4, 2, 5 on this branch, released together. Stage 4 is being built now; this plan relies on its `PICK_KINDS` and pick screen as its plan names them.

## Places data and the privacy promise (flag for the owner)

Today a member's place tags are private and a place appears only once 3 owners use it (`onPlaceTagWritten` deletes `places/{id}` below 3). This stage changes what neighbors can see:

1. **"New spot" publishes places with 1 or 2 owners** (name, category, city, no count) to every signed-in member. That is the spec's own call 2, but it is a real change: in a small city, a spot appearing right after a neighbor mentions their groomer tells you who added it. Mitigations kept: no count, no owner, no map link on new spots, and they live in a separate `newSpots` collection so older builds never show them.
2. **"We go to [place]" makes one member's place public**, one reply at a time, with "Neighbors will see that you go here." before it posts (spec section 8).
3. **The Where we go copy must change**, because it promises otherwise. Old: "Once 3 or more owners in {city} use a place, others see how many. Your tags stay private." New (both `WhereWeGoSection.tsx`): `Places you add show to neighbors${city ? \` in ${city}\` : ''} as a New spot. Once 3 or more owners use one, others see how many. Who goes where stays private.`
4. **Walk posts** carry a public place, day and time, as walk posts do today in free text.
5. **Photo metadata:** web uploads go through `toMetadataFreeJpeg` (strips location); iPhone uploads go through `expo-image-picker` like Pack Day chat photos, with `exif: false`. Neither is screened beyond report and block (spec call 7).

Nothing else about places changes: tags stay owner-only, the count still needs 3, and the asker of a Sniff Spots request never learns who was pushed.

## Rulings on gaps in the spec

1. **Walk start** is sent as `startsAtMs` plus the poster's wall-clock `localDate` ('YYYY-MM-DD') and `localTime` ('HH:MM'), as Pack Days are, so the server can word the reminder without a time zone. Server bounds: after now, at most 8 days ahead (any time on the 7th day). Day chips: Today, Tomorrow, then the next 5 days; time chips reuse `packDayStartTimes()` (6:00 AM to 9:45 PM, 15 minutes).
2. **Walk note is optional** when a start time is set (text may be empty). Without a start time (older builds), text stays required, expiry stays 24 hours, and the walk sorts and groups by `createdAtMs`.
3. **Walk groups:** a walk whose day is today or earlier (in progress) is "Today"; tomorrow "Tomorrow"; later "This week".
4. **Walk reminder:** a job every 10 minutes finds open walks starting within the hour, not yet reminded, posted more than an hour before the start; claims `walkRemindedAtMs`, then pushes the poster and everyone "in" (minus anyone blocked either way with the poster) kind `reminder`. Each recipient's line leaves out their own dog and dogs they have blocked.
5. **Sniff Spots request posts** are made only by `askPlaceRec`, stamped `fromAsk: true`, and do not count toward the 3 live posts (server count and Mine's `${n} of 3`). Older builds' "Recommend" posts through `createCityPost` still post and still count.
6. **Detail on a request:** up to 200 characters, posted as the canned line then a space then the detail; filtered like a post (contact check plus content filter); needs posting eligibility, refused with the gate message, and the member can send without it.
7. **"We go to [place]" is a reply, not a toggle:** `replyCityPost({ postId, placeId })` on a `recommend` post; the server reads the member's own `placeTags/{uid}__{placeId}`, requires its category to match the post's (any category when the post has none), and writes `We go to ${name}` with `placeId` on the reply. Same gate, quota and pushes as any reply. `POST_RESPONSES.recommend` stays empty.
8. **`askPlaceRec` push opens the request:** the post is written first, and the push carries `{ type: 'cityPost', postId, link }`, body `Someone in ${city} is looking for a ${noun}. Tap to tell them where you go.`
9. **Sitter Swap** stores `swap: 'need' | 'offer'`. Posts without it (older builds, live posts at release) list under "Need a sitter". On an offer the one-tap kind stays `help` (so stage 4 picks work) with the label "Yes please".
10. **"My dog is lost"** stays in the chooser (stage 1 put it there). The feed-level lost-dog button remains only for members who cannot open the chooser (no city or not eligible), so every member keeps a way into the lost-dog flow.
11. **Photos:** one per post, `free_lend` and `found_dog` only; the client uploads to `cityPosts/{uid}/{ms}.jpg` and sends the download URL; the server accepts only a URL for this project's bucket under the caller's folder (`storagePhotoObjectPath`), stores `photoUrl` and `photoPath`, and deletes the object when the post is deleted or cleaned up, and the folder on account deletion.
12. **Tile for Sniff Spots:** the big number stays the live requests; the detail is `${places} places · ${asking} asking` (singular "1 place"); the tile is empty (dashed, "Ask the first one") only when both are 0. Places = `places` plus `newSpots` docs in the city.
13. **Pack Days link:** shown when the sum of new posts across categories (`loadCategoryCounts` with the stored seen times) is above 0: `${n} new in the Neighbarkhood`, opening the Neighbarkhood view. Hidden at 0. The two nudge rows go.
14. **Labels:** `recommend` becomes "Sniff Spots" (prompt "Which kind of place are you looking for?"), `walk_buddy` becomes "Walkies".
15. **Indexes:** one new composite, `cityPosts` (`city`, `template`, `startsAtMs` asc), for the Walkies tile. The reminder's `startsAtMs` range and both `newSpots` queries use single-field indexes.

## Global Constraints

- Both apps: `mobile/` and `web/` ship the same behavior.
- `shared/cityFeed.ts` ↔ `firebase/functions/src/cityFeedRules.ts` and `shared/places.ts` ↔ `firebase/functions/src/placeKeys.ts` stay byte-identical below their headers; shared files have no imports.
- Clients never write `cityPosts`, `places` or `newSpots`.
- Older builds keep working: `createCityPost` accepts today's payloads; walks without a start time expire 24 hours after posting and list under the day posted; older builds never read `newSpots`; their "Where we go" pushes still arrive.
- Limits unchanged: 280 characters, 3 live posts (Sniff Spots requests excluded), the same posting eligibility.
- Expiry: Walkies 2 hours after the start (24 hours after posting without one); Sniff Spots 7 days; Ask 3, Up for Grabs 7, Found a Pup 3, Heads Up 2, Sitter Swap 7 days.
- Storage: `cityPosts/{userId}/{filename}`, a real Google or Apple account, own folder, `isPhoto()`, under 10 MB, signed-in read, owner delete.
- One pink action per screen. Glyphs, not emoji. Touch targets at least 44px, labels on every control, selected state on chips and toggles.
- No deploy of rules, indexes, storage rules, functions or either app without the owner's go-ahead.

## Review Focus

1. An older build posts a walk with no start time, and a live walk from before release: both show under the day they were posted and expire 24 hours after posting (Task 1 test `walks without a start time`, Task 2 test `older builds' walks`).
2. A member picks "Today" and a time that passes while the form is open: refused with "Pick a time that hasn’t passed.", not posted for tomorrow (Task 1 test `walk start problems and expiry`, client check in Tasks 5 and 7).
3. A member with 3 live posts asks for a Sniff Spot: it goes through; Mine still says "3 of 3" (Task 2 test `asks don’t count toward three live posts`).
4. A place drops from 3 owners to 2, then to 0: it moves from `places` to `newSpots`, then disappears; never in both (Task 3 test `a place moves between places and newSpots`).
5. A crafted `photoUrl` pointing at another member's folder or another bucket: refused, nothing stored (Task 2 test `photos: own folder only`).

---

### Task 1: Shared rules (labels, expiry, walks, swaps, photos, tiles)

**Files:**
- Modify: `shared/cityFeed.ts` (copy to `firebase/functions/src/cityFeedRules.ts`), `shared/places.ts` (copy to `firebase/functions/src/placeKeys.ts`)
- Test: `shared/cityFeed.test.ts`, `shared/places.test.ts`

**Interfaces — Produces:**

```ts
// POST_TEMPLATES: recommend { label: 'Sniff Spots', prompt: 'Which kind of place are you looking for?', expiryHours: 7 * 24 };
// walk_buddy { label: 'Walkies' }.
export const WALK_SHOWN_AFTER_START_MS = 2 * 60 * 60 * 1000;
export const PHOTO_TEMPLATES: readonly PostTemplate[] = ['free_lend', 'found_dog'];
export type SitterSwap = 'need' | 'offer';
export const SITTER_SWAP_LABELS: Record<SitterSwap, string> = { need: 'Need a sitter', offer: 'Can help' };
export function postExpiresAtMs(template: PostTemplate, createdAtMs: number, startsAtMs?: number): number;
// PostInput gains startsAtMs?, localDate?, localTime?, swap?; validatePostFields reads them:
//   walk start fields only on walk_buddy, all three or none, else 'Pick a day and a time.';
//   text may be empty only on a walk with a start; swap kept only on sitter_swap with a valid value.
export function walkStartProblem(startsAtMs: number, nowMs: number): string | null;
// CityPost gains startsAtMs (0), localDate?, localTime?, swap?, photoUrl?, fromAsk (false).
export function walkStartMs(post: CityPost): number;          // startsAtMs || createdAtMs
export function localDateOf(ms: number): string;              // device-zone 'YYYY-MM-DD'
export function clockLabel(localTime: string): string;        // '17:30' -> '5:30 PM', '' when malformed
export function walkWhen(post: CityPost, nowMs: number): string; // '' without a start
export function walkGroup(post: CityPost, nowMs: number): 'Today' | 'Tomorrow' | 'This week';
export function responseLabel(post: Pick<CityPost, 'template' | 'swap'>, kind: ResponseKind): string;
// responseLine gains a 4th param swap?: SitterSwap ('help' on an offer).
export function countsTowardLimit(post: { fromAsk?: boolean }): boolean;
// sortForList: walk_buddy by walkStartMs ascending; free_lend puts claimed or picked (pickedAtMs > 0) after available;
// closed last as before.
// CategoryCounts byTemplate entries gain places?: number (recommend only).
export function tileDetail(template: PostTemplate, count: number, newCount: number, newest?: CityPost, nowMs?: number, places?: number): string;
export function isTileEmpty(template: PostTemplate, count: number, places?: number): boolean;

// shared/places.ts
export const NEW_SPOT_LABEL = 'New spot';
export function spotLine(ownerCount: number | null | undefined, name: string): string; // nearbyLine(...) ?? NEW_SPOT_LABEL
```

Copy the tests pin: `walkStartProblem` → "Pick a time that hasn’t passed." when `startsAtMs <= nowMs`, "Walks can be planned up to 7 days ahead." when more than 8 days ahead. `walkWhen`: "Today 5:30 PM", "Tomorrow 8:00 AM", else `${weekday} ${clockLabel}` ("Sat 9:00 AM"), weekday from `localDate`. `tileDetail('walk_buddy', …, newest)` with a start → `Next: ${walkWhen(newest, nowMs)}`, else the stage 1 line. `responseLine('help', n, [], 'offer')` → "1 neighbor says yes please" / "2 neighbors say yes please".

- [ ] **Step 1: Write the failing tests.** Dates are built with the local `Date` constructor, so the tests pass in any zone:

```ts
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime(); // December 2026
const walk = (over: Record<string, unknown> = {}, id = 'p') => post({ template: 'walk_buddy', ...over }, id);

test('walk start problems and expiry', () => {
  const now = at(1, 9);
  assert.equal(walkStartProblem(now, now), 'Pick a time that hasn’t passed.');
  assert.equal(walkStartProblem(at(9, 8), now), null);
  assert.equal(walkStartProblem(at(9, 10), now), 'Walks can be planned up to 7 days ahead.');
  assert.equal(postExpiresAtMs('walk_buddy', now, at(1, 17)), at(1, 19));
  assert.equal(postExpiresAtMs('walk_buddy', now), now + 24 * HOUR);
  assert.equal(postExpiresAtMs('recommend', now), now + 7 * DAY);
});

test('walk fields', () => {
  const start = { template: 'walk_buddy', text: '', place: 'Zilker', startsAtMs: 5, localDate: '2026-12-01', localTime: '17:30' };
  assert.equal(validatePostFields(start).ok, true);
  assert.deepEqual(validatePostFields({ ...start, localTime: '5pm' }), { ok: false, message: 'Pick a day and a time.' });
  assert.deepEqual(validatePostFields({ ...start, startsAtMs: undefined, localDate: undefined, localTime: undefined }),
    { ok: false, message: 'Write a few words first.' });
  const onAsk = validatePostFields({ ...start, template: 'ask', text: 'Vet?' });
  assert.equal(onAsk.ok && onAsk.value.startsAtMs, undefined);
  const swap = validatePostFields({ template: 'sitter_swap', text: 'Fri night', place: '', swap: 'offer' });
  assert.equal(swap.ok && swap.value.swap, 'offer');
  const badSwap = validatePostFields({ template: 'sitter_swap', text: 'Fri night', place: '', swap: 'maybe' });
  assert.equal(badSwap.ok && badSwap.value.swap, undefined);
});

test('walk time words, groups and order', () => {
  const now = at(1, 9);
  const today = walk({ startsAtMs: at(1, 17, 30), localDate: '2026-12-01', localTime: '17:30' }, 't');
  const tomorrow = walk({ startsAtMs: at(2, 8), localDate: '2026-12-02', localTime: '08:00' }, 'm');
  const sat = walk({ startsAtMs: at(5, 9), localDate: '2026-12-05', localTime: '09:00' }, 's');
  assert.equal(walkWhen(today, now), 'Today 5:30 PM');
  assert.equal(walkWhen(tomorrow, now), 'Tomorrow 8:00 AM');
  assert.equal(walkWhen(sat, now), 'Sat 9:00 AM');
  assert.deepEqual([today, tomorrow, sat].map((p) => walkGroup(p, now)), ['Today', 'Tomorrow', 'This week']);
  assert.equal(clockLabel('00:15'), '12:15 AM'); assert.equal(clockLabel('x'), '');
  assert.equal(tileDetail('walk_buddy', 3, 0, today, now), 'Next: Today 5:30 PM');
  assert.deepEqual(sortForList('walk_buddy', [sat, today, tomorrow], now).map((p) => p.id), ['t', 'm', 's']);
});

test('walks without a start time', () => {
  const now = at(1, 9);
  const old = walk({ createdAtMs: at(1, 7), expiresAtMs: at(2, 7) });
  assert.equal(walkStartMs(old), at(1, 7));
  assert.equal(walkGroup(old, now), 'Today');
  assert.equal(walkWhen(old, now), '');
  assert.equal(tileDetail('walk_buddy', 1, 1, old, now), '1 new');
});

test('sitter swap labels, asks, photos and tiles', () => {
  assert.equal(POST_TEMPLATES.recommend.label, 'Sniff Spots'); assert.equal(POST_TEMPLATES.walk_buddy.label, 'Walkies');
  assert.equal(responseLabel({ template: 'sitter_swap', swap: 'offer' }, 'help'), 'Yes please');
  assert.equal(responseLabel({ template: 'sitter_swap' }, 'help'), 'I can help');
  assert.equal(responseLine('help', 2, [], 'offer'), '2 neighbors say yes please');
  assert.equal(countsTowardLimit(post({ fromAsk: true })), false); assert.equal(countsTowardLimit(post()), true);
  assert.deepEqual(PHOTO_TEMPLATES, ['free_lend', 'found_dog']);
  assert.equal(tileDetail('recommend', 2, 0, undefined, 0, 12), '12 places · 2 asking');
  assert.equal(tileDetail('recommend', 0, 0, undefined, 0, 1), '1 place · 0 asking');
  assert.equal(tileDetail('recommend', 0, 0, undefined, 0, 0), 'Ask the first one');
  assert.equal(isTileEmpty('recommend', 0, 1), false); assert.equal(isTileEmpty('ask', 0), true);
  const picked = post({ template: 'free_lend', createdAtMs: 300, pickedAtMs: 310, chatId: 'c' }, 'picked');
  const free = post({ template: 'free_lend', createdAtMs: 200 }, 'free');
  assert.deepEqual(sortForList('free_lend', [picked, free], 1000).map((p) => p.id), ['free', 'picked']);
});
```

In `shared/places.test.ts`: `spotLine(3, 'Dr. Patel')` is "3 dogs nearby use Dr. Patel"; `spotLine(2, 'x')`, `spotLine(null, 'x')` are "New spot".

- [ ] **Step 2: Run, expect failure** — `node --experimental-strip-types --no-warnings --test shared/cityFeed.test.ts shared/places.test.ts`.
- [ ] **Step 3: Implement**; copy both bodies to their mirrors. `toCityPost` reads `startsAtMs` as a number (0 default), `localDate`/`localTime`/`photoUrl` only as strings, `swap` only as a valid value, `fromAsk === true`.
- [ ] **Step 4: Run, expect pass** (including both mirror tests); `cd firebase/functions && npm run build`, `cd mobile && npx tsc --noEmit`, `cd web && npx tsc --noEmit` exit 0.
- [ ] **Step 5: Commit** — `git commit -m "feat: shared rules for walks, swaps, photos and Sniff Spots"`

### Task 2: Server: posting fields, photos and the walk reminder

**Files:**
- Modify: `firebase/functions/src/cityFeed.ts`, `firebase/functions/src/index.ts` (deps at ~2436, export `remindCityWalks`), `firebase/functions/src/accountCleanup.ts` (prefix `cityPosts/${uid}/` beside the other `deletePrefix` calls)
- Test: `firebase/tests/functions/cityFeed.test.mjs` (new `describe('stage 5 posting')`; the harness passes the new deps)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `CityFeedDeps` gains `photoUrlPolicy: () => PhotoUrlPolicy` and `bucket: { file(path: string): { delete(opts?: { ignoreNotFound?: boolean }): Promise<unknown> } }` (index.ts passes `photoUrlPolicy` and `admin.storage().bucket()`; the test harness passes `{ buckets: ['demo-godoggydate.appspot.com'], allowEmulator: true }` and a recording fake bucket)
  - `export async function checkPostingGate(db: Firestore, uid: string): Promise<{ dog: DocumentData; city: string }>` — the profile, account-age and check-in rule moved out of `createCityPost`, throwing `failed-precondition` with the `postEligibility` message
  - `createCityPost` accepts `startsAtMs`, `localDate`, `localTime`, `swap`, `photoUrl`; post fields `startsAtMs`, `localDate`, `localTime`, `swap`, `photoUrl`, `photoPath`
  - scheduled `remindCityWalks` (`every 10 minutes`); post field `walkRemindedAtMs`

- [ ] **Step 1: Write failing tests** (in-process `server.createCityPost.run(data, as(uid))` as the file does):
  - `walk with a start time expires two hours after it starts`: start in 3 hours, empty text → post `startsAtMs`, `localTime`, `expiresAtMs === startsAtMs + 2 * HOUR`, `text === ''`.
  - `walk refusals`: start 1 minute ago → `invalid-argument` "Pick a time that hasn’t passed."; 9 days ahead → "Walks can be planned up to 7 days ahead."; `localTime: '5pm'` → "Pick a day and a time."
  - `older builds' walks`: today's payload (text, place, no start) → `expiresAtMs` 24 hours after `createdAtMs`, no `startsAtMs` field.
  - `sitter swap keeps need or offer`: `swap: 'offer'` saved; no `swap` still posts.
  - `photos: own folder only`: `free_lend` with `http://127.0.0.1:9199/v0/b/demo-godoggydate.appspot.com/o/cityPosts%2F${uid}%2F1.jpg?alt=media` → `photoUrl` and `photoPath === \`cityPosts/${uid}/1.jpg\``; the same URL on `ask` → "Photos go on Up for Grabs and Found a Pup only."; another uid's folder, or bucket `other.appspot.com` → "That photo didn’t upload properly. Try adding it again."; deleting the post calls the fake bucket's `file(photoPath).delete`.
  - `walk reminder: once, to the poster and everyone in`: walk seeded with `place: 'Zilker'`, `localTime: '17:30'`, `createdAtMs` 3 hours before a start 40 minutes away, two members "in" (dogs named Mochi and Rex), one of them blocked by the poster → `remindCityWalks.run({}, {})` twice → pushes exactly to the poster and the unblocked member, kind `reminder`, title "Walk in an hour", the poster's body `Zilker at 5:30 PM. Mochi is in` (names from `dogs/{uid}.name`); a walk posted 20 minutes before its start gets none; a closed walk gets none.
- [ ] **Step 2: Run, expect failure** (emulators as in the stage 3 plan, Task 2 Step 2).
- [ ] **Step 3: Implement `createCityPost`.** `validatePostFields`, then `walkStartProblem` when there is a start, `assertCleanText` on text (when not empty) and place, then `checkPostingGate`. Photo: when `photoUrl` is given, refuse templates outside `PHOTO_TEMPLATES`, then `storagePhotoObjectPath(photoUrl, photoUrlPolicy())` must start with `cityPosts/${uid}/`. Live count: `d.data().expiresAtMs > now && d.data().fromAsk !== true`. Write the new fields only when present; `expiresAtMs: postExpiresAtMs(template, now, startsAtMs)`.
- [ ] **Step 4: Photo cleanup.** `deletePostPhoto(post)` → `bucket.file(post.photoPath).delete({ ignoreNotFound: true })` when `photoPath` starts with `cityPosts/`, failures warned. Called before `recursiveDelete` in `updateCityPost` `delete` and in `cleanupCityFeed`.
- [ ] **Step 5: `remindCityWalks`.** `cityPosts.where('startsAtMs','>',now).where('startsAtMs','<=',now + HOUR_MS)`; skip closed, reminded, or `startsAtMs - createdAtMs <= HOUR_MS`; set `walkRemindedAtMs: now` (in a transaction that re-checks it), then recipients = poster + `cityResponses` with `kind == 'in'` (minus the poster's `blockedSet`), up to 20; dog names from `dogs/{uid}`; per recipient drop their own dog and their `blockedSet`; body `${place} at ${clockLabel(localTime)}. ${responseLine('in', names.length, names) ?? 'Nobody’s in yet.'}` via `pushPost(uid, postId, 'Walk in an hour', body, 'reminder')`, failures warned.
- [ ] **Step 6: Run, expect pass;** `npm run build` exits 0.
- [ ] **Step 7: Commit** — `git commit -m "feat: walk start times, swaps, post photos and walk reminders on the server"`

### Task 3: Server: Sniff Spots (new spots, asks, "We go to")

**Files:**
- Modify: `firebase/functions/src/places.ts`, `firebase/functions/src/cityFeed.ts` (`replyCityPost`). Account deletion needs nothing new: it deletes `placeTags`, which re-runs the count.
- Test: `firebase/tests/functions/cityFeed.test.mjs` (new `describe('sniff spots')`; loads `./lib/places.js` `makePlaceFunctions` in-process like `cityFeed.js`)

**Interfaces:**
- Consumes: Tasks 1 and 2 (`checkPostingGate`).
- Produces:
  - doc `newSpots/{placeId}` = `{ category, name, city, state, cityKey, updatedAtMs }` (no count, no map link), present exactly while 1 or 2 owners tag the place; `places/{placeId}` unchanged (3 or more)
  - `askPlaceRec({ category, detail?: string }) => { asked: true, postId: string }`; its post gains `fromAsk: true`, `activityAtMs`
  - `replyCityPost({ postId, placeId })` (text ignored when `placeId` is set); reply doc gains `placeId`

- [ ] **Step 1: Write failing tests:**
  - `a place moves between places and newSpots`: tag one place from 1, then 3 accounts (in-process `tagPlace.run`), then delete tags back to 2 and 0, waiting for the emulator's `onPlaceTagWritten` after each (poll up to 5 s): 1 → only `newSpots`; 3 → only `places` with `ownerCount: 3`; 2 → only `newSpots`; 0 → neither.
  - `asks don’t count toward three live posts`: member with 3 live posts → `askPlaceRec.run({ category: 'vet' })` succeeds; the post has `fromAsk: true`, `expiresAtMs` 7 days on, the canned text; `createCityPost` for a 4th still refused.
  - `ask detail is filtered and needs posting eligibility`: detail "near downtown please" → text `Looking for a good vet in Testville — anyone have a rec? near downtown please`; detail with `555 123 4567` → the places contact message; an account younger than 3 days with detail → the eligibility message, and without detail → succeeds; 201 characters → "Keep the detail to 200 characters."
  - `the ask push opens the request`: a tagger in the city gets `data.type === 'cityPost'`, `data.postId` the new post, body `Someone in Testville is looking for a vet. Tap to tell them where you go.`
  - `We go to [place]`: a vet tagger replies with `placeId` → reply text "We go to Dr. Patel", `placeId` saved, post `replyCount === 1`; a `placeId` the member never tagged → `failed-precondition` "Add that spot first, then answer."; a groomer tag on a vet request → `invalid-argument` "That spot isn’t the kind they asked for."; `placeId` on a non-`recommend` post → "That answer doesn’t fit this post."
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: `onPlaceTagWritten`.** After the recount: 0 → delete both docs; 1–2 → set `newSpots/{placeId}` from the sample, delete `places/{placeId}`; 3+ → set `places/{placeId}` as today, delete `newSpots/{placeId}`.
- [ ] **Step 4: `askPlaceRec`.** Read `detail` (string, whitespace collapsed, up to 200: else `invalid-argument` "Keep the detail to 200 characters."); when not empty run the `CONTACT_PATTERN` and `checkContent` checks used for names, then `checkPostingGate`. After the cooldown claim, write the post first (`fromAsk: true`, `activityAtMs: now`, text per ruling 6), then push each recipient with the ruling 8 copy and data. Return `postId`.
- [ ] **Step 5: `replyCityPost` with `placeId`.** Validate it as a doc id; read `placeTags/${uid}__${placeId}` before the transaction; apply the three refusals above; then the existing flow with `text = \`We go to ${tag.name}\`` and `placeId` on the reply.
- [ ] **Step 6: Run, expect pass;** build exits 0.
- [ ] **Step 7: Commit** — `git commit -m "feat: new spots, Sniff Spots asks and We go to answers on the server"`

### Task 4: Rules, indexes, storage rules and the client data layer

**Files:**
- Modify: `firestore.rules` (after `match /places/{placeId}`, ~line 748), `firestore.indexes.json`, `storage.rules` (after the Pack Day album), `mobile/lib/cityFeed.ts`, `web/lib/cityFeed.ts`, `mobile/lib/places.ts`, `web/lib/places.ts`, `mobile/lib/push.ts` (`place_ask` route), `web/lib/storage.ts`
- Test: `firebase/tests/firestore.rules.test.mjs` (`describe('where we go …')`), `firebase/tests/storage.rules.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces (identical names in both libs):

```ts
// cityFeed libs
createCityPost(input: { template: PostTemplate; text: string; place: string; category?: RecommendCategory;
  startsAtMs?: number; localDate?: string; localTime?: string; swap?: SitterSwap; photoUrl?: string }): Promise<string | null>;
replyWithSpot(postId: string, placeId: string): Promise<string | null>;  // replyCityPost with placeId
loadNewActivityCount(city: string, blocked: ReadonlySet<string>): Promise<number>; // sum of newCount, 0 on failure
// loadCategoryCounts: walk_buddy newest = soonest open walk with startsAtMs >= now
//   (city, template, startsAtMs asc, limit 1); recommend gains places (needs cityKey: new 4th param cityKey?: string).
uploadPostPhoto(uid: string, file: LocalPhoto): Promise<string>; // mobile: (uid, uri, mimeType) via uploadPhotoAt; web: (uid, File) via toMetadataFreeJpeg
// places libs
askPlaceRec(category: PlaceCategory, detail?: string): Promise<string>;          // returns postId
listNewSpots(cityKey: string, category?: PlaceCategory): Promise<NewSpot[]>;   // NewSpot = { placeId, category, name, city }
listCityPlaces(cityKey: string, category?: PlaceCategory): Promise<PublicPlace[]>; // category omitted = all, limit 200
countCityPlaces(cityKey: string): Promise<number>;                             // places + newSpots, getCountFromServer
```

- [ ] **Step 1: Write failing rules tests:** signed-in `b` can `getDoc('newSpots/x')` and query `where('cityKey','==','austin-tx')`; signed-out cannot; any client write to `newSpots` fails. Storage: a Google account uploads `cityPosts/{own}/1.jpg` (image/jpeg, small) — allowed; another uid's folder, `image/svg+xml`, 11 MB, or an anonymous account — denied; signed-out read denied; owner delete allowed, other delete denied.
- [ ] **Step 2: Run** with the emulators up: `cd firebase/tests && npm test`. Expect the new allow cases to fail.
- [ ] **Step 3: Implement rules** — `match /newSpots/{placeId} { allow read: if isSignedIn(); allow write: if false; }` with a comment that `onPlaceTagWritten` writes it for places with 1 or 2 owners; the `storage.rules` block copied from the Pack Day album with the path `cityPosts/{userId}/{filename}`; the index from ruling 15.
- [ ] **Step 4: Implement the libs.** `listCityPlaces` reads `places` only; the Sniff Spots screen merges `places`, `newSpots` and, for parks, `packDayParks` as `/places` does. `mobile/lib/push.ts`: `case 'place_ask': return '/pack/city/recommend';` (older servers' pushes). `uploadPostPhoto` paths: `cityPosts/${uid}/${Date.now()}.jpg`.
- [ ] **Step 5: Run rules tests, expect pass;** both typechecks exit 0.
- [ ] **Step 6: Commit** — `git commit -m "feat: rules, indexes and client data for Sniff Spots, walks and photos"`

### Task 5: iPhone tab, chooser and post forms

**Files:**
- Modify: `mobile/app/(tabs)/pack.tsx`, `mobile/app/(tabs)/_layout.tsx:95-98`, `mobile/components/neighbarkhood/Composer.tsx`, `mobile/components/WhereWeGoSection.tsx:57`
- Create: `mobile/components/neighbarkhood/WalkForm.tsx`, `mobile/components/neighbarkhood/SpotAskForm.tsx`

**Interfaces:**
- Consumes: Task 4.
- Produces: `<WalkForm onPosted onCancel />`; `<SpotAskForm category? onAsked onCancel />` (also used by Task 6).

- [ ] **Step 1: Tab.** `VIEWS` is `days` then `feed`; the `spots` view and `WhereWeGoSection` import go. `?view=spots` → `setView('feed')` then `router.push('/pack/city/recommend')`. In the days view the two nudge rows go; above "Standing groups", when `loadNewActivityCount > 0`, one row (glyph `chat-outline`, chevron) `${n} new in the Neighbarkhood` that sets the feed view. The bottom tab title, accessibility label and `TabIcon` label become "Pack". The feed-level `LostDogButton` stays only per ruling 10.
- [ ] **Step 2: Chooser.** Rows in `TEMPLATE_ORDER` with the new labels, then a separated "My dog is lost" row (glyph `alarm-light`, the existing lost-dog flow), then "Cancel". `walk_buddy` opens `WalkForm`; `recommend` opens `SpotAskForm`.
- [ ] **Step 3: `WalkForm`.** Heading "Plan a walk". "Day" chips: "Today", "Tomorrow", then the next 5 days as `${weekday} ${m}/${d}`. "Time" chips from `packDayStartTimes()`. "Where" (required): chips for the member's park tags (`listMyPlaceTags` filtered to `park`) that fill the field, then a `TextInput` placeholder "Park or meeting spot", `maxLength` 80. "Note (optional)" `TextInput`, `maxLength` 280. A preview `Slip`: `${walkWhen(preview, Date.now())} · ${place}`, then the note. "Post walk" `PinkButton`: computes `packDayStartMs(date, time)`, shows `walkStartProblem` or "Pick a day and a time." or "Add where, so neighbors know if it’s near them." inline, else `createCityPost({ template: 'walk_buddy', text: note, place, startsAtMs, localDate, localTime })`.
- [ ] **Step 4: Other forms in `Composer`.** `sitter_swap`: two chips "Need a sitter" / "Can help" first (required; "Choose Need a sitter or Can help."). `free_lend` and `found_dog`: a `PaperButton` "Add a photo" (icon `camera-outline`) → `ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, exif: false })`, a thumbnail with "Remove photo"; on Post upload first (`uploadPostPhoto`), on failure "The photo didn’t upload. Try again or post without it." and nothing posted. `heads_up` and `found_dog` keep the required place.
- [ ] **Step 5: `SpotAskForm`.** Heading "Ask neighbors for a spot"; the five category chips (required; "Pick a category."); "Anything to add? (optional)" `TextInput`, `maxLength` 200; the line "Neighbors who use one get a nudge. You won’t see who."; "Ask" `PinkButton` → `askPlaceRec(category, detail)`; server messages shown inline.
- [ ] **Step 6: Where we go copy** per the privacy section, item 3.
- [ ] **Step 7: Verify** — `cd mobile && npx tsc --noEmit && npx eslint "app/(tabs)" components/neighbarkhood components/WhereWeGoSection.tsx` exit 0. Simulator: two views and the "Pack" tab; a `?view=spots` link (`npx uri-scheme open "godoggydate:///pack?view=spots" --ios`) opens Sniff Spots; plan a walk for tomorrow 8:00 AM at a tagged park; post Up for Grabs with a photo; ask for a vet with detail; the Pack Days row appears after another account posts and goes once the category is opened.
- [ ] **Step 8: Commit** — `git commit -m "feat: iPhone two views, type chooser and post forms"`

### Task 6: iPhone category screens, Sniff Spots, cards and tiles

**Files:**
- Create: `mobile/components/neighbarkhood/SniffSpots.tsx`
- Modify: `mobile/app/pack/city/[type].tsx`, `mobile/components/neighbarkhood/PostCard.tsx`, `mobile/components/neighbarkhood/FrontScreen.tsx`, `mobile/app/pack/pick/[id].tsx` (offer heading), `mobile/app/pack/mine.tsx` (`countsTowardLimit`)

**Interfaces:**
- Consumes: Tasks 4 and 5.

- [ ] **Step 1: Walkies list.** Under headings "Today", "Tomorrow", "This week" (`walkGroup`), in `sortForList` order; empty groups hidden.
- [ ] **Step 2: Sitter Swap list.** Two headings, "Need a sitter" (`swap !== 'offer'`) and "Can help". Pick screen heading on an offer: "Neighbors who said yes please".
- [ ] **Step 3: `SniffSpots`** (rendered by `[type].tsx` for `recommend`). Section "Where the Pack goes": chips "All" plus the five categories; rows from `listCityPlaces` + `listNewSpots` (+ Pack Day parks for park or All), counted places by count then new spots by name; each row: name, `spotLine(ownerCount, 'this place')`, category label, and a toggle `PaperButton` — own (`listMyPlaceTags`) "You go here" selected (label `You go here, ${name}. Tap to remove.`) → `removePlaceTag`; else "We go here" → `tagPlace({ category, name })`; reload after either. Empty: "No spots yet. Add the first one." "Add a spot" `PaperButton` shows `WhereWeGoSection` inline. Section "Neighbors asking": the paged `recommend` posts as `PostCard`s; empty "Nobody’s asking right now." The screen's pink action: "Ask neighbors for a spot" → `SpotAskForm`.
- [ ] **Step 4: `PostCard`.** Walk with a start: a strong line `${walkWhen(post, now)} · ${place}` above the note. Photo: full-width 4:3 `Image`, `accessibilityLabel` `Photo: ${shorten(post.text, 40)}`. Answer labels from `responseLabel`, lines from `responseLine(…, post.swap)`. On others' open `recommend` posts: a `PaperButton` "We go to…" (icon `map-marker-outline`) opening a sheet of the member's tags in `post.category` (all when none); choosing one asks `Alert.alert(\`Reply “We go to ${name}”?\`, 'Neighbors will see that you go here.', [Not now, Post reply])` then `replyWithSpot`; with no tags: "You haven’t added a {noun} yet." and "Add a spot" to `/pack/city/recommend`.
- [ ] **Step 5: Front screen.** `loadCategoryCounts(city, seen, blocked, cityKey)`; tiles use `tileDetail(t, count, newCount, newest, Date.now(), places)` and `isTileEmpty` for the dashed style. Mine's `${n} of 3 live posts` counts only `countsTowardLimit` posts.
- [ ] **Step 6: Verify** — typecheck and eslint as Task 5 plus `app/pack`. Simulator with two accounts: walks group under Today/Tomorrow; the Walkies tile reads "Next: Tomorrow 8:00 AM"; an offer shows "Yes please"; a place tagged by one account shows "New spot" to the other, who taps "We go here" (now "You go here"); "We go to…" on a vet request posts "We go to Dr. Patel" after the confirm; the Sniff Spots tile reads "N places · M asking".
- [ ] **Step 7: Commit** — `git commit -m "feat: iPhone Sniff Spots, walk and swap lists, tile details"`

### Task 7: Web tab, chooser and post forms

**Files:**
- Modify: `web/app/app/pack/page.tsx`, `web/components/AppNav.tsx:44`, `web/components/neighbarkhood/Composer.tsx`, `web/components/WhereWeGoSection.tsx:56`, `web/app/app/places/page.tsx:85` (back link to `/app/pack/city/recommend`)
- Create: `web/components/neighbarkhood/WalkForm.tsx`, `web/components/neighbarkhood/SpotAskForm.tsx`

Same behavior and copy as Task 5. `?view=spots` → `router.replace('/app/pack/city/recommend')`. Day and time are chip groups (`role="radiogroup"`, chips `role="radio"` with `aria-checked`), not native pickers, so both apps offer the same choices. The photo is an `<input type="file" accept="image/jpeg,image/png,image/webp,image/heic">` behind a "Add a photo" button, uploaded with `uploadPostPhoto` (metadata stripped). Signed out: `SignInGate`.

- [ ] **Step 1: Build** to the Task 5 list.
- [ ] **Step 2: Verify** — `cd web && npm run lint && npx tsc --noEmit` exit 0; at 375px: two views, nav label "Pack", `/app/pack?view=spots` lands on Sniff Spots, a walk, a photo post and an ask each post.
- [ ] **Step 3: Commit** — `git commit -m "feat: web two views, type chooser and post forms"`

### Task 8: Web category pages, Sniff Spots, cards and tiles

**Files:**
- Create: `web/components/neighbarkhood/SniffSpots.tsx`
- Modify: `web/app/app/pack/city/[type]/page.tsx`, `web/components/neighbarkhood/PostCard.tsx`, `web/components/neighbarkhood/FrontScreen.tsx`, `web/app/app/pack/pick/[id]/page.tsx`, `web/app/app/pack/mine/page.tsx`

Same behavior and copy as Task 6. The "We go to…" chooser and its confirm use the in-page `ConfirmDialog` (focus in and back); toggles use `aria-pressed`; photos are `<img loading="lazy">` with the Task 6 alt text.

- [ ] **Step 1: Build** to the Task 6 list.
- [ ] **Step 2: Verify** — shared tests (`node --experimental-strip-types --no-warnings --test shared/*.test.ts`), functions build, `cd firebase/tests && npm test && npm run test:functions`, mobile typecheck, `cd web && npm run lint && npx tsc --noEmit && npm run build`: all exit 0. Restart the web dev server after the build. At 375px and 1280px with two accounts: the Task 6 checks, plus keyboard only through the Sniff Spots chips, "We go here" and the "We go to…" dialog.
- [ ] **Step 3: Commit** — `git commit -m "feat: web Sniff Spots, walk and swap lists, tile details"`

---

## Release notes for the combined release (owner's go-ahead only)

1. Indexes (`cityPosts` `city` + `template` + `startsAtMs`); wait until built.
2. Firestore rules (`newSpots`) and Storage rules (`cityPosts/{uid}`).
3. Functions. `onPlaceTagWritten` only runs when a tag changes, so places that already have 1 or 2 owners appear as new spots the next time one of their tags changes. Showing them all at release needs a one-off recount of `placeTags`, which this plan does not include: ask the owner whether launch needs it.
4. Web, then the iPhone build. Older builds keep working: their payloads are unchanged, they never read `newSpots`, and their Sniff Spots view keeps showing only places with 3 or more owners.
5. Owner sign-off needed before release on the privacy section above (new spots and the changed Where we go copy).
