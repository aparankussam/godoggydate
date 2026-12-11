# Pack Day Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the long "Host a Pack Day" form on web and iPhone with plans first, a flyer preview before posting, invites to matches after posting, and a host view of the Pack Day.

**Architecture:** All date, title, plan, spot and invite-text logic lives in one pure module, `shared/packDayPlans.ts`, tested with `node --test`. Each platform gets thin data helpers (past spots, invitable matches, sending an invite into the match chat) and UI that calls them. `createPackDay` and every server check stay unchanged.

**Tech Stack:** Next.js (web), Expo Router + React Native (iPhone), Firestore, `node --experimental-strip-types --test` for shared tests.

**Spec:** `docs/superpowers/specs/2026-12-11-pack-day-hosting-design.md` (mockups linked at its top). Executors read both.

## Global Constraints

- `createPackDay` input stays exactly `CreatePackDayInput` (`web/lib/packDay.ts:13`, `mobile/lib/packDay.ts:21`); no server or rules change except one Firestore index.
- Schedule rules, enforced client-side before preview: start at least `PACK_DAY_LIMITS.minLeadMinutes` (60) minutes ahead; at most `PACK_DAY_LIMITS.maxLeadDays` (30) days ahead; start time 6:00 AM to 9:45 PM (`packDayStartTimeProblem`); the wall-clock time must exist on that date (daylight saving).
- Never pre-fill the date in "Make my own"; never pre-tick the rules box; plans propose a date the host sees before preview.
- Plan defaults: 60 minutes, 8 dogs (`PACK_DAY_LIMITS.defaultDurationMinutes`, `defaultCapacity`).
- Quick start times: 8 AM, 9 AM, 10 AM, 5 PM, 6 PM, plus "Other" (full list from `packDayStartTimes()`).
- "Other day" is a hand-built month grid limited to the next 30 days, on both platforms. No new npm or native package (iPhone has no date picker and no `react-native-svg`).
- No distances anywhere; places are free text.
- Same steps and words on web and iPhone. Keep "Pack Day" and the app's playful voice.
- Touch targets at least 44 px; real buttons and labels.
- Dropped by the owner: "Edit details", the "First Pack Day" tag, the "neighbors get a heads-up" line.
- Invites post into the match's existing chat; only matches whose chat is unlocked for the host are listed; blocked users never appear.

## Review Focus

1. **Plans near the edge of the schedule window.** On Saturday at 8:30 AM the 9 AM Saturday plan is under 60 minutes away and must roll to next Saturday; a plan never lands past 30 days. Tested in Task 1.
2. **Daylight-saving dates.** A plan or quick pick on the night the clocks change must not offer a time that doesn't exist. Tested in Task 1 via `packDayScheduleProblem`.
3. **First-time host with no past Pack Days and no matches.** Spot suggestions and the invite list are empty: the field alone shows, and the invite card is replaced by Share only, with no blank box. Tested in Task 1 (`suggestedSpots([])`) and checked in the UI tasks.
4. **A big dog's host.** "Little legs club" must not appear for sizes M, L, XL. Tested in Task 1.
5. **Posting fails** (offline, server rejects). The flyer screen keeps everything and shows the error in the bottom bar; the rules tick stays. Checked in Tasks 3 and 6.

---

### Task 1: Shared plan logic

**Files:**
- Create: `shared/packDayPlans.ts`
- Test: `shared/packDayPlans.test.ts`

**Interfaces:**
- Consumes: `PACK_DAY_LIMITS`, `packDayStartTimeProblem`, `PackDayFormat` from `shared/packDay.ts`; `DogSize` from `shared/types/breeds.ts`.
- Produces:
  - `type PlanId = 'saturday-stroll' | 'little-legs' | 'calm-after-work'`
  - `interface PackDayPlan { id: PlanId; name: string; format: PackDayFormat; localDate: string; localTime: string; durationMinutes: number; capacity: number }`
  - `buildPackDayPlans(input: { dogName: string; dogSize: DogSize | undefined; now: Date }): PackDayPlan[]`
  - `packDayScheduleProblem(localDate: string, localTime: string, nowMs: number): string | null` (uses the device's local time zone, like today's forms)
  - `packDayTitle(input: { dogName: string; format: PackDayFormat; localDate: string; localTime: string }): string`
  - `relativeWhenLabel(localDate: string, localTime: string, now: Date): string`
  - `quickDays(now: Date): Array<{ localDate: string; top: string; num: string; sub: string }>` (3 days)
  - `QUICK_START_TIMES: readonly string[]` = `['08:00', '09:00', '10:00', '17:00', '18:00']`
  - `suggestedSpots(pastPlaceNames: readonly string[], max?: number): string[]` (default max 2)
  - `packDayInviteText(input: { dogName: string; title: string; whenLabel: string; url: string }): string`
  - `monthGridDays(now: Date): Array<{ localDate: string; day: number; inRange: boolean }>` (weeks starting Sunday, covering today through today + 30)

- [ ] **Step 1: Write the failing tests** in `shared/packDayPlans.test.ts` (use `node:test` and `node:assert/strict` like the other shared tests; build dates with `new Date(2026, 11, 11, 10, 0)` style local constructors):

```ts
test('plans on a Friday morning', () => {
  const plans = buildPackDayPlans({ dogName: 'Kaju', dogSize: 'S', now: new Date(2026, 11, 11, 10, 0) });
  assert.deepEqual(plans.map((p) => [p.id, p.name, p.format, p.localDate, p.localTime]), [
    ['saturday-stroll', "Kaju's Saturday stroll", 'pack-walk', '2026-12-12', '09:00'],
    ['little-legs', 'Little legs club', 'small-dog', '2026-12-13', '10:00'],
    ['calm-after-work', 'Calm walk after work', 'slow-walk', '2026-12-14', '17:30'],
  ]);
  assert.ok(plans.every((p) => p.durationMinutes === 60 && p.capacity === 8));
});
test('saturday plan rolls a week when 9 AM is under an hour away', () => {
  const [stroll] = buildPackDayPlans({ dogName: 'Kaju', dogSize: 'S', now: new Date(2026, 11, 12, 8, 30) });
  assert.equal(stroll.localDate, '2026-12-19');
});
test('no small-dog plan for medium and bigger dogs', () => {
  for (const size of ['M', 'L', 'XL'] as const) {
    const ids = buildPackDayPlans({ dogName: 'Bo', dogSize: size, now: new Date(2026, 11, 11, 10) }).map((p) => p.id);
    assert.deepEqual(ids, ['saturday-stroll', 'calm-after-work']);
  }
});
test('every plan passes the schedule check', () => { /* for 14 consecutive days at 07:00 and 21:00, each plan's packDayScheduleProblem(...) === null */ });
test('schedule problems', () => {
  const now = new Date(2026, 11, 11, 10, 0).getTime();
  assert.match(packDayScheduleProblem('2026-12-11', '10:30', now)!, /an hour/);
  assert.match(packDayScheduleProblem('2027-01-20', '09:00', now)!, /30 days/);
  assert.ok(packDayScheduleProblem('2026-12-12', '05:00', now));
  assert.equal(packDayScheduleProblem('2026-12-12', '09:00', now), null);
});
test('titles', () => {
  assert.equal(packDayTitle({ dogName: 'Kaju', format: 'pack-walk', localDate: '2026-12-12', localTime: '09:00' }), "Kaju's Saturday morning pack walk");
  assert.equal(packDayTitle({ dogName: 'Kaju', format: 'slow-walk', localDate: '2026-12-14', localTime: '17:30' }), "Kaju's Monday evening calm walk");
  assert.ok(packDayTitle({ dogName: 'A'.repeat(80), format: 'small-dog', localDate: '2026-12-13', localTime: '10:00' }).length <= PACK_DAY_LIMITS.maxTitleLength);
});
test('relative labels', () => {
  const now = new Date(2026, 11, 11, 10);
  assert.equal(relativeWhenLabel('2026-12-11', '18:00', now), 'Today · 6 PM');
  assert.equal(relativeWhenLabel('2026-12-12', '09:00', now), 'Tomorrow · Sat Dec 12 · 9 AM');
  assert.equal(relativeWhenLabel('2026-12-17', '17:30', now), 'Thu Dec 17 · 5:30 PM');
});
test('quick days start tomorrow', () => {
  assert.deepEqual(quickDays(new Date(2026, 11, 11, 10)).map((d) => [d.localDate, d.sub]), [
    ['2026-12-12', 'Tomorrow'], ['2026-12-13', 'Sunday'], ['2026-12-19', 'Next Sat'],
  ]);
});
test('suggested spots', () => {
  assert.deepEqual(suggestedSpots([]), []);
  assert.deepEqual(suggestedSpots(['Cedar Park, main gate', ' cedar park, main gate ', 'Riverside trailhead', 'Oak Field']), ['Cedar Park, main gate', 'Riverside trailhead']);
});
test('invite text', () => {
  assert.equal(
    packDayInviteText({ dogName: 'Kaju', title: "Kaju's Saturday stroll", whenLabel: 'Tomorrow · Sat Dec 12 · 9 AM', url: 'https://godoggydate.com/pack/abc' }),
    "Kaju is hosting a Pack Day: Kaju's Saturday stroll, Tomorrow · Sat Dec 12 · 9 AM. Come along! https://godoggydate.com/pack/abc",
  );
});
test('month grid covers 30 days', () => { /* first inRange is today, last inRange is today+30, length % 7 === 0 */ });
```

- [ ] **Step 2: Run and see them fail**
Run: `node --experimental-strip-types --no-warnings --test shared/packDayPlans.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `shared/packDayPlans.ts`.**
Plan dates: Saturday stroll = first Saturday whose 09:00 passes `packDayScheduleProblem`; Little legs = first Sunday at 10:00 likewise, only when `dogSize` is `'XS'` or `'S'`; Calm = first Monday to Friday at least two calendar days after `now` at 17:30. `packDayScheduleProblem` merges the two forms' inline checks (`web/app/app/pack/new/page.tsx:89-113`, `mobile/app/pack/new.tsx:120-131`) and reuses their message strings. Titles: `"{dog}'s {Weekday} {morning|afternoon|evening} {pack walk|small-dog social|calm walk}"` (morning before 12:00, afternoon before 17:00, evening after), cut to `maxTitleLength`. Quick days: tomorrow, then the next two Saturdays or Sundays after tomorrow; `sub` is "Tomorrow", the weekday name within 7 days of today, else "Next Sat"/"Next Sun". Spots: trim, drop empties, dedupe case-insensitively keeping first spelling and order.

- [ ] **Step 4: Run the tests and see them pass**
Run: `node --experimental-strip-types --no-warnings --test shared/*.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**
```bash
git add shared/packDayPlans.ts shared/packDayPlans.test.ts
git commit -m "feat(pack): shared plan, title and schedule logic for hosting"
```

---

### Task 2: Data helpers on both platforms

**Files:**
- Modify: `web/lib/packDay.ts`, `mobile/lib/packDay.ts` (add `listHostPlaceNames`)
- Create: `web/lib/packDayInvite.ts`, `mobile/lib/packDayInvite.ts`
- Modify: `firestore.indexes.json` (composite index `packDays`: `hostUid` ASC, `startsAtMs` DESC)
- Test: `firebase/tests/` rules test only if the new query needs a rule change (it should not: `packDays` read is `isSignedIn()`).

**Interfaces:**
- Consumes: Task 1's `suggestedSpots`, `packDayInviteText`; `fetchMatchedDogs` (`web/lib/matchedDogs.ts`); `fetchMatches` and `sendMessage` (`mobile/lib/matches.ts:316,611`); `isUserChatUnlocked` (`shared/matchAccess.ts:61`).
- Produces:
  - `listHostPlaceNames(uid: string): Promise<string[]>` on both platforms: up to 10 newest `placeName`s of Pack Days the user hosted, any status; `[]` on error.
  - `interface InvitableMatch { matchId: string; dogName: string; photo: string | null; activityAtMs: number }`
  - `fetchInvitableMatches(uid: string, max?: number): Promise<InvitableMatch[]>` (default 3): matches with chat unlocked for `uid`, blocked users left out, newest activity first; `[]` on error.
  - `sendPackDayInvite(input: { matchId: string; uid: string; text: string }): Promise<void>`: writes one chat message with the exact shape each platform already writes (web: `web/app/app/messages/[matchId]/page.tsx` around line 752; iPhone: `sendMessage`).

- [ ] **Step 1:** Add the index to `firestore.indexes.json`; run `npx --yes firebase-tools@13 emulators:exec --only firestore,storage --project demo-rules-test "npm --prefix firebase/tests test"` and expect PASS (no rule change).
- [ ] **Step 2:** Implement the helpers. Web `fetchInvitableMatches` extends the `matchedDogs.ts` query to read each match's `isUserChatUnlocked(data, uid)` and `lastMessageAt`/`createdAt`. shortcut: lifetime chat-unlock entitlements are not checked here, so such a match may be left out; upgrade if paid chat goes live.
- [ ] **Step 3:** Run `npm run lint` and `npx tsc --noEmit` in `web/`; `npm run lint` and `npm run typecheck` in `mobile/`. Expected: clean.
- [ ] **Step 4: Commit** `feat(pack): past spots, invitable matches and chat invites`.

---

### Task 3: Web host flow (plans, make my own, flyer)

**Files:**
- Rewrite: `web/app/app/pack/new/page.tsx` (keeps the auth and profile gates at lines 141-165; holds `step: 'plans' | 'custom' | 'flyer'` and the draft)
- Create: `web/components/packHost/PlanPicker.tsx`, `HostTicket.tsx`, `FlyerPreview.tsx`, `HostBottomBar.tsx`, `MonthGrid.tsx`, `PackDayScene.tsx` (drawn SVG per format)

**Interfaces:**
- Consumes: Task 1 (all), Task 2 `listHostPlaceNames`; `createPackDay`, `packDayErrorMessage`; `PACK_DAY_RULES`, `PACK_DAY_FORMATS`, `PACK_DAY_LIMITS`, `packDayStartTimes`.
- Produces: `interface HostDraft { format: PackDayFormat; localDate: string | null; localTime: string; durationMinutes: number; capacity: number; placeName: string; title: string; titleEdited: boolean }`; `<PackDayScene format={PackDayFormat} className? />` reused by Task 5.

Behaviour, screen by screen, is the spec's sections 2, 2b and 3. Specifics the spec leaves open:
- `?mode=custom` opens "Make my own" directly; "Change" links from a plan open custom with the plan's values.
- The title follows `packDayTitle` until the host edits it (`titleEdited`).
- Pictures: the host's hero photo for pack-walk and small-dog, `PackDayScene` for slow-walk.
- On post: `createPackDay({...draft, note: '', acceptedRules: true, startsAtMs })`, then `router.push('/app/pack/{id}?new=1')` as today. On error, stay on the flyer, show `packDayErrorMessage(...)` in the bottom bar, keep the tick.
- Re-run `checkContentFields([title, placeName])` before preview, as today.

- [ ] **Step 1:** Build the components and page.
- [ ] **Step 2:** `npm run lint`, `npx tsc --noEmit` in `web/`. Expected: clean.
- [ ] **Step 3:** With emulators (`TESTING-LOCAL.md` section 7, preview config `web-emulators`), click through: plan → spot → flyer → missing tick shows the message → tick → post lands on the Pack Day page. Also: first-time host (no suggestions), a medium dog (two plans), "Other day" grid, "Other" time list, an offline post (error shown, nothing lost). Screenshot at 390 px wide.
- [ ] **Step 4: Commit** `feat(web): plans-first Pack Day hosting with flyer preview`.

---

### Task 4: Web posted state and host view

**Files:**
- Modify: `web/components/PackDayDetail.tsx` (the `justCreated && isHost` block at line 330 and the host layout)
- Create: `web/components/packHost/InviteMatches.tsx`, `web/components/packHost/HostSummary.tsx`

**Interfaces:**
- Consumes: Task 2 `fetchInvitableMatches`, `sendPackDayInvite`; Task 1 `packDayInviteText`, `relativeWhenLabel`; `packDayUrl` (`web/lib/packDay.ts:124`); `dogMixLine`, `dogsWithCautions` (`shared/packGroup.ts`); `CHECKIN_OPENS_BEFORE_MS`.
- Produces: `<InviteMatches eventId uid dogName title whenLabel />` with per-row state `idle | sending | sent | failed`.

- Posted state (`?new=1`): spec section 4. With zero invitable matches, hide the invite card and keep Share, Add to calendar, See my Pack Day.
- Host view: spec section 5. "Starts in" uses hours under 48 hours, otherwise days. Notes per attendee come from their profile's stated temperament and limits; show at most one short tag per dog. No "Edit details".

- [ ] **Step 1:** Build it. **Step 2:** lint and tsc. **Step 3:** In the emulator, post, invite a seeded match, open that match's chat and see the message with the link; host view shows tiles, who's coming with a tag, chat, Cancel. **Step 4: Commit** `feat(web): invite matches after posting and a host view`.

---

### Task 5: Web Pack tab

**Files:**
- Modify: `web/app/app/pack/page.tsx` (`PackTab`, from line 61), `web/components/PackDayCard.tsx`

**Interfaces:**
- Consumes: Task 3 `PackDayScene`; `listUpcomingPackDays`, `spotsLeft`, `goingSummary`, `sameCity`.

- Large "Host a Pack Day" card at the top linking to `/app/pack/new`; keep the gates. Pinned row for the member's next hosted Pack Day. Filter chips: This weekend, Next week, Shy-dog friendly (`format === 'slow-walk'`), client-side over the loaded list; a filter with no results shows one line and a "Host one" link. Cards get the scene, date badge and format tag; "Save a spot" uses the existing join.

- [ ] Build, lint, tsc, click through in the emulator, then run `npm run build` in `web/` and restart `next dev` afterwards. Commit `feat(web): Pack tab leads with hosting`.

---

### Task 6: iPhone host flow

**Files:**
- Rewrite: `mobile/app/pack/new.tsx` (keep gates at line 179)
- Create: `mobile/components/packHost/PlanPicker.tsx`, `HostTicket.tsx`, `FlyerPreview.tsx`, `HostBottomBar.tsx`, `MonthGrid.tsx`, `PackDayScene.tsx` (no SVG: layered `View`s, e.g. dusk background, moon circle, hill shapes)

**Interfaces:** same `HostDraft` and behaviour as Task 3; uses `Paper`, `PinkButton`, `PaperButton`, `Heading`, `BackHeader` from `mobile/components/pack/kit.tsx` and `Chip` from `mobile/components/sticker`. Post with `createPackDay` then `router.replace('/pack/{id}?new=1')`.

- [ ] Build; `npm run lint` and `npm run typecheck` in `mobile/`; run `node --experimental-strip-types --no-warnings --test lib/*.test.ts` from `mobile/`; check in the iOS Simulator against the emulators with the same click-through as Task 3 (pinned bar stays above the home indicator and keyboard). Commit `feat(mobile): plans-first Pack Day hosting with flyer preview`.

---

### Task 7: iPhone posted state, host view and Pack tab

**Files:**
- Modify: `mobile/app/pack/[id].tsx` (the `justCreated` block at line 346 and host layout), `mobile/app/(tabs)/pack.tsx` (host card, pinned row, filter chips), `mobile/components/PackDayCard.tsx`
- Create: `mobile/components/packHost/InviteMatches.tsx`, `mobile/components/packHost/HostSummary.tsx`

**Interfaces:** same as Tasks 4 and 5, with Task 2's mobile helpers.

- [ ] Build; lint, typecheck; simulator check of post → invite → match chat shows the message, host view, Pack tab filters. Commit `feat(mobile): invites, host view and hosting-first Pack tab`.

---

### Task 8: Whole-branch verification

- [ ] Shared: `node --experimental-strip-types --no-warnings --test shared/*.test.ts`. Expected: pass (including `serverMirrors` and `contentFilterMirror`).
- [ ] Web: `npm run lint`, `npx tsc --noEmit`, `npm run build` in `web/`.
- [ ] Mobile: `npm run lint`, `npm run typecheck`, helper tests.
- [ ] Rules: the emulator rules command from Task 2.
- [ ] Stop the emulators.
- [ ] Independent review of the whole branch (Opus, since it writes chat messages on the host's behalf).
