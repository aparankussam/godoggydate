# App Review sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a code-based App Review sign-in on the iPhone that opens a sealed demo world in production.

**Architecture:**
- A website route checks the code, builds any missing parts of the demo world with the Admin SDK, and returns a Firebase custom token.
- Demo accounts are recognised by the uid prefix `appreview_`. Only the server can mint those uids, via custom tokens.
- Sealing is enforced in three places: Discover filters by world, the Firestore rules refuse cross-world swipes, and a demo dog's location is locked.

**Tech Stack:** Next.js 14 route handlers, firebase-admin, Firestore and Storage rules, Expo and React Native, Firebase Functions v1.

**Spec:** `docs/superpowers/specs/2026-12-16-app-review-sign-in-design.md`

## Global Constraints

- Uid prefix `appreview_`. The reviewer is `appreview_reviewer`; the demo dogs are `appreview_dog1`, `appreview_dog2` and `appreview_dog3`.
- Demo town: Barkhaven, NV, lat 39.55, lng -116.75. No ZIP.
- `APP_REVIEW_CODE` (Vercel) is never committed. It counts only at 16 characters or more; otherwise the route answers 503.
- Rate limit: 5 tries per IP per minute.
- Photos are stored under `appReview/photos/<n>.jpg`, from `web/public/app-review/<n>.jpg`.
- `shared/appReview.ts` is copied byte-for-byte to `firebase/functions/src/appReview.ts` (mirror test).

## Review Focus

1. A Google or Apple uid that happens to start with `appreview_` must not count. The check needs provider `custom` **and** the prefix. (Rules test.)
2. The reviewer deletes the account, then signs in again: the world is rebuilt and the old match is not duplicated. (End-to-end.)
3. Posts or a Pack Day that expired since the last sign-in are replaced by live ones. (End-to-end, with `expiresAtMs` moved into the past.)
4. A profile save that changes only the bio still works for the demo account. A city change is kept out. (Rules test and Simulator.)
5. A real member's Discover never shows demo dogs, including the "Today's drop" fallback for farther dogs. (Shared test and browser.)

---

### Task 1: Shared demo-world helpers

**Files:** Create `shared/appReview.ts`, `shared/appReview.test.ts`, `firebase/functions/src/appReview.ts` (a copy). Modify `shared/serverMirrors.test.ts` (add `'appReview'`).

**Produces:**
- `APP_REVIEW_PREFIX = 'appreview_'`
- `APP_REVIEWER_UID = 'appreview_reviewer'`
- `APP_REVIEW_TOWN = { city: 'Barkhaven', state: 'NV', lat: 39.55, lng: -116.75 }`
- `isAppReviewId(id: string | null | undefined): boolean`
- `sameReviewWorld(a: string, b: string): boolean`
- `reviewCodeMatches(given: unknown, expected: string | undefined): boolean`: false when expected is shorter than 16 characters or given isn't a string. Constant time over the expected length, with no node crypto.

- [ ] Tests:
  - `isAppReviewId('appreview_dog1')` is true; `'user_x'`, `''` and `undefined` are false.
  - `sameReviewWorld('appreview_a','appreview_b')` and `sameReviewWorld('u1','u2')` are true; mixed is false.
  - `reviewCodeMatches(c, c)` is true for a 20-character code. It is false for a wrong code of equal length, a different length, a non-string, or an expected value under 16 characters or undefined.
- [ ] Implement it, copy it to functions, add it to the mirror list, and run `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. It should pass.

### Task 2: Rules

**Files:** Modify `firestore.rules`, `storage.rules` and `firebase/tests/firestore.rules.test.mjs`.

- [ ] Add these to both rule files:
  - `isAppReviewAccount()`: provider `'custom'` and `request.auth.uid.matches('appreview_.*')`.
  - `isRealAccount()`: also true for `isAppReviewAccount()`.
- [ ] Swipe create/update: add `&& (userId.matches('appreview_.*') == targetDogId.matches('appreview_.*'))`.
- [ ] Dog update: add `&& (!isAppReviewAccount() || keepsDogLocation())`. `keepsDogLocation()` compares `city`, `state`, `location`, `lat` and `lng` via `get(key, null)` against `resource.data`.
- [ ] Tests, using `testEnv.authenticatedContext(uid, { firebase: { sign_in_provider: 'custom' } })`:
  - A custom-token `appreview_reviewer` passes `isRealAccount` (it can create a dog doc). A Google uid `appreview_x` does not. A custom-token uid without the prefix does not.
  - A demo account can swipe on a demo dog, but not on `u2`. `u1` can't swipe on a demo dog.
  - A demo account can change its bio, but not its city or `lat`. A real member can change their city.
- [ ] Run the rules suite: all pass.

### Task 3: Server checks and Founding

**Files:**
- Modify `web/lib/requestGuards.ts`: `isRealSignInProvider(provider, uid?)` also accepts `provider === 'custom' && isAppReviewId(uid)`.
- Modify its callers, `web/lib/aiGuard.ts` and `web/app/api/lost/sighting/route.ts`, to pass the uid.
- Modify `firebase/functions/src/index.ts`: in the founding check, return early for `isAppReviewId(uid)`, after the orphan check.
- Modify `firebase/tests/functions/memberNumber.test.mjs`.

- [ ] Test: a finished `appreview_dog9` profile, with an Auth user and 3 photos in its own folder, gets no `foundingPackNumber`.
- [ ] Implement, then run the functions build and the callable tests.

### Task 4: Demo world and sign-in route

**Files:**
- Create `web/lib/appReview.ts` (server-only), `web/app/api/auth/app-review/route.ts` and `web/public/app-review/1.jpg`–`12.jpg` (Kaju photos, about 900 px, via `sips`).
- Modify `.env.example` (`APP_REVIEW_CODE`) and `PRODUCTION-LAUNCH-CHECKS.md` (how to set, read and switch off the code).

**Produces:**
- `ensureAppReviewWorld(origin: string): Promise<void>`
- `POST /api/auth/app-review` with body `{ code }`:
  - `{ token }` on success
  - `401 { error }` for a wrong code
  - `429` when rate-limited
  - `503` when the feature is off or the build fails

- [ ] `ensureAppReviewWorld` does each step only where something is missing:
  - Auth users for all 4 uids (`createUser({ uid, displayName })`, ignore `auth/uid-already-exists`).
  - Photos uploaded with a download token. Their URLs are kept in the admin-only `appReview/world` doc. The URL host is the Storage emulator when `FIREBASE_STORAGE_EMULATOR_HOST` is set.
  - Dog docs via `toPublicSavedDogProfile` and `users/{uid}/private/dogProfile` via `toPrivateSavedDogProfile`, created only if absent.
  - Likes from `appreview_dog1` and `appreview_dog2` to the reviewer.
  - Match `appreview_dog3_appreview_reviewer` with 3 messages and a "New message" preview, if absent. A brand-new world has no reviewer-side swipe, so a pre-made match is the only way to get one.
  - If the town has fewer than 2 live `cityPosts`, a `walk` post and a `question` post (fields as in `createCityPost`, expiring in 24 hours).
  - If no open future `packDays` exist in the town, one hosted by `appreview_dog2`, 3 days ahead at 10:00, with the reviewer not attending.
- [ ] Route: origin and body-size guards like the other routes. Call `reviewCodeMatches`, then the limiter, then `ensureAppReviewWorld(new URL(request.url).origin)`, then `getAdminAuth().createCustomToken(APP_REVIEWER_UID)`.
- [ ] Run web typecheck, lint and production build. Then check end to end against the emulators (Task 6).

### Task 5: Apps

**Files:**
- Create `mobile/lib/appReview.ts`, with `signInWithReviewCode(code: string): Promise<void>`. It fetches the route, then calls `signInWithCustomToken`, and throws an Error with the server's message.
- Modify `mobile/app/welcome.tsx`: a small "App Review sign-in" link under the buttons. It calls `requireAgreement()`, then `Alert.prompt` for the code, then `signInWithReviewCode`, then `finishSignIn()`.
- Modify `mobile/lib/session.tsx` `saveProfile`: for a demo account, keep `city`, `state`, `location`, `lat`, `lng` and `zip` from the loaded profile.
- Modify `mobile/lib/discover.ts` and `web/lib/discover.ts`: skip a dog when `!sameReviewWorld(viewerId, id)`, before the seed filter.

- [ ] Run mobile and web typecheck and lint.

### Task 6: End-to-end in the emulators

- [ ] Start the emulators, the web preview (`web-emulators`, with `APP_REVIEW_CODE` set) and Metro.
- [ ] On the Simulator:
  - Tick 18+, use App Review sign-in, and check Discover shows only demo dogs. A WOOF on Mochi gives a match.
  - Matches has the Juniper chat. Neighbarkhood has 2 posts; Pack Days has 1.
  - Changing the city in the profile keeps Barkhaven.
- [ ] Sign in as `test_maple`: no demo dogs appear.
- [ ] Delete the demo account, sign in again, and check the world is back with one match.
- [ ] Stop everything.
