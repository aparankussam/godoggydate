# Business Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pet businesses sign themselves up on the website, the founder approves them from a phone, and dog owners request appointments that the business confirms, with everyone told by the app's own notifications.

**Architecture:** Three collections (`businesses`, `bookings`, `admins`) that only callables write, following Sniff Spots. Pure booking rules live in `shared/business.ts` with a mirrored server copy. Bookings are read through callables, never by a client query; a live business is read under rules. The website gains a business corner (`/business`), a founder page (`/admin`), a public page (`/b/[id]`) and the owner's booking page. The iPhone app gains the owner's booking screen only.

**Tech Stack:** Next.js 14 and Tailwind (web), Expo 54 with expo-router (iPhone), Firebase Cloud Functions v1 callables, Firestore rules, the existing `sendPushToUser` (Expo push and FCM web push), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-19-business-booking-design.md`. Read it with this plan; the plan argues from it.

## Global Constraints

- No email and no text messages. Every notification goes through the raw `sendPushToUser` in `firebase/functions/src/index.ts`, not `sendLimitedPush`: booking, business and founder notifications must not count against the 2-a-day cap in `notifyLimit.ts`.
- No client ever writes `businesses`, `bookings` or `admins`, and no client reads `bookings`, `admins` or `businesses/*/private`. Server checks are authoritative.
- Store Apple Place IDs only. Name, phone, address, city and state are what the business typed, never copied from an Apple lookup.
- An unapproved business is never bookable and never sees a request. Owner details reach only the manager of the business the owner chose.
- A time shows as booked only when the booking is `confirmed`.
- Booking caps and lead times (`BUSINESS_LIMITS`) are read on the server only. `web/` and `mobile/` never import `BUSINESS_LIMITS`; they show what the server returns.
- The only new composite index is `bookings` (`businessId`, `startsAtMs`). A query filters on one field, or on `businessId` with a `startsAtMs` range; everything else (status, team member, dog) is filtered in code. The emulators do not enforce indexes, so a query that needs another one passes every test and then fails in production.
- Every time shown is the business's local time. Say so when the device's zone differs.
- `shared/business.ts` and `firebase/functions/src/businessRules.ts` are identical from the first `export` line down. Edit both.
- Notes, messages and listing text go through `checkContent`. Phone numbers and addresses are allowed in them.
- Owners need a finished dog profile to book (`isCompleteDog`). Managers need no dog profile.
- Keep the app's voice and brand words. Touch targets at least 44 px, real buttons with labels.
- Server messages use the typographic apostrophe (’), as the rest of `firebase/functions/src` does. The tests match on it.
- The repository is public: no keys, emails or real business details in code, docs or tests. Test businesses are named `Paws Test Grooming`.
- Commits are local on this branch. Nothing is pushed, merged or deployed without the founder's go-ahead.
- Helpers run on Sonnet. The two independent reviews (Tasks 5 and 15) run on Opus.
- Checks: the commands in `CLAUDE.md`. Java for the emulators: `export PATH=/opt/homebrew/opt/openjdk/bin:$PATH`. Stop emulators and dev servers you started when a task ends.

## Amendment after the Task 5 review (read this first)

The independent review of Tasks 1 to 4b found that a live listing's `managerUids` was readable by every signed-in member, and a manager's account id opens that member's `dogs/{uid}` and `spotVotes`. The fix wave (commits `7bf6a2e` to `ef57cdf`) removed the field, so wherever a task below says `managerUids` or the manager's id on the business, read it this way:

- Managers live in `businessManagers/{uid}` = `{ businessId, createdAtMs }`: server-written, an account may `get` only its own, nobody lists it. The business document holds no account id.
- Is this account the manager of business X: read `businessManagers/{uid}` and compare `businessId` (the `managed(tx, uid, businessId)` helper in `firebase/functions/src/business.ts`; `not-found` on any mismatch).
- Who manages business X, to notify them: `businessManagers` where `businessId == X`; the document ids are the account ids. `private/signup.uid` holds the same id for the founder page.
- The website finds its own business with `watchMyBusiness` (the pointer, then the business).
- The founder alert to the chat tool carries ids only (`businesses/{id}` and the category); what a stranger typed stays in Firestore.
- The terms page has a `Business listings:` paragraph (`id="business-listings"`) and the privacy page an `If you list a business:` paragraph, added by that wave. Task 13 extends them and adds no duplicate.

Tasks 1 to 4b below are history as built: where their text says `managerUids`, the code does not.

## Review Focus

Each line is pinned to a test in the task named.

1. **Clock changes.** On a spring-forward day the missing hour is never offered or accepted, and the repeated autumn hour is offered once. Task 1 (`slotTimes`), Task 8 (`requestBooking`).
2. **Two taps at once.** Two overlapping requests confirmed in the same moment for one team member: exactly one confirms. An owner's double tap makes one booking. Tasks 8 and 9.
3. **The listing changes under open bookings.** A service or team member is removed, or hours change, while bookings are open: existing bookings keep their names and times, and Confirm asks who will take it when the chosen person is gone. Task 9.
4. **The business stops being live mid-flow.** Suspended, or its manager deleted, while an owner is on the form: the request is refused with a line saying why, open requests are cancelled and their owners told. Tasks 6, 8 and 10.
5. **The household or account changes after booking.** A member removed from the household can no longer see or act on the dog's bookings, apart from ones they made. A deleted owner's bookings go and the business is told. Tasks 9 and 10.

## Files

| File | Responsibility |
|---|---|
| `shared/business.ts`, `firebase/functions/src/businessRules.ts` | Types, limits, time slots, status changes, input checks (mirrored) |
| `shared/pushDevice.ts` | What the notifications card should say on this device |
| `firebase/functions/src/business.ts` | Listing callables (sign-up, edit, test push) and founder callables |
| `firebase/functions/src/bookings.ts` | Booking callables and the 30-minute sweep |
| `firebase/functions/src/businessStore.ts` | Database-only steps shared with account deletion (no `firebase-admin`, no `firebase-functions`) |
| `firebase/functions/src/spots.ts` | Gains `verifyPlace` and `linkBusinessSpot` |
| `scripts/admin-grant.cjs` | Marks an account as a founder |
| `web/public/firebase-messaging-sw.js`, `shared/webPushWorker.test.ts` | Shows a business or founder notification while GoDoggyDate is open in front, and every notification on Apple browsers |
| `web/lib/business.ts`, `web/components/business/*`, `web/components/admin/*` | Website callers and screens |
| `web/app/business/**`, `web/app/admin/page.tsx`, `web/app/b/[id]/page.tsx`, `web/app/app/business/[id]/page.tsx` | Website routes |
| `mobile/lib/business.ts`, `mobile/app/business/[id].tsx`, `mobile/components/business/*`, `mobile/lib/pushRoutes.ts` | iPhone callers, screen and notification routes |

---

### Task 0: Founder phone check (no code)

The riskiest assumption is that a notification reaches an iPhone from a home-screen page. Today's site can prove it before anything is built: it is already installable and already sends browser notifications.

- [ ] **Step 1: The founder runs this on an iPhone (iOS 16.4 or later)**

1. In Safari open `godoggydate.com/app`, tap Share, then "Add to Home Screen".
2. Open GoDoggyDate from the new icon and sign in. Try the sign-in the pilot business will use (Google or Apple).
3. Open Matches, tap the "Never miss a match" banner and allow notifications.
4. Lock the phone. From a second account matched with this one, send a chat message.

Pass: sign-in worked inside the home-screen app, and the message arrived as a notification that opens the app when tapped.

- [ ] **Step 2: Decide**

Pass: carry on. Fail at sign-in or at the notification: stop and tell the founder. The design's fallback is email or texts, which changes Tasks 3, 4 and 10.

---

### Task 1: Booking rules

**Files:**
- Create: `shared/business.ts`, `shared/business.test.ts`, `firebase/functions/src/businessRules.ts`, `shared/pushDevice.ts`, `shared/pushDevice.test.ts`
- Modify: `shared/serverMirrors.test.ts` (add a block like the `spotRules.ts` one)

**Interfaces:**
- Consumes: `instantOf(wall, timeZone)`, `wallTimeIn(ms, timeZone)`, `WallTime` from `./reminderSchedule`; `PlaceCategory` from `./places` (the server copy imports it from `./placeKeys`).
- Produces (all exported from `shared/business.ts`):

```ts
export const BUSINESS_LIMITS = {
  services: 50, team: 50, openRequestsPerBusiness: 5, requestsPerDay: 20,
  signupsPerDay: 3, slotLookupsPerDay: 200, testPushesPerDay: 10,
  minLeadMinutes: 120, maxLeadDays: 90, slotStepMinutes: 30,
  expireAfterHours: 48, nudgeAfterHours: 24, maxServiceMinutes: 480,
} as const;
// addressLine is 120 because a reminder's location is capped there in firestore.rules.
export const BUSINESS_TEXT = { name: 80, about: 600, phone: 20, addressLine: 120, city: 60, state: 30, personName: 60, role: 40, serviceName: 60, teamName: 40, note: 500, message: 300 } as const;
export const BUSINESS_CATEGORIES: PlaceCategory[];   // every category except 'park'
export function isBusinessCategory(v: unknown): v is PlaceCategory;

export type BusinessStatus = 'pending' | 'live' | 'rejected' | 'suspended';
export interface BusinessTeamMember { id: string; name: string; active: boolean }
export interface BusinessService { id: string; name: string; minutes: number; priceFromCents: number | null; bookable: boolean; active: boolean }
export type DayHours = { open: string; close: string } | null;   // 'HH:MM'; null is closed
export type WeekHours = DayHours[];                              // 7 entries, index 0 is Sunday
export interface Business {
  id: string; name: string; category: PlaceCategory; placeId: string; placeIds: string[]; spotId: string | null;
  about: string; phone: string; addressLine: string; city: string; state: string; timeZone: string;
  managerUids: string[]; status: BusinessStatus; rejectReason: string | null;
  team: BusinessTeamMember[]; services: BusinessService[]; hours: WeekHours; createdAtMs: number; updatedAtMs: number;
}
export type BookingStatus = 'requested' | 'confirmed' | 'declined' | 'proposed' | 'cancelled' | 'expired';
export interface Booking {
  id: string; businessId: string; businessName: string; businessPhone: string;
  serviceId: string; serviceName: string; minutes: number; teamMemberId: string | null; teamMemberName: string | null;
  ownerUid: string; dogId: string; startsAtMs: number; localDate: string; localTime: string; timeZone: string;
  status: BookingStatus; ownerFirstName: string; ownerPhone: string; note: string; businessMessage: string;
  dog: { name: string; breed: string; size: string; age: string };
  consentAtMs: number; reminderId: string | null; cancelledBy: 'owner' | 'business' | 'founder' | null;
  expiresAtMs: number | null; nudgedAtMs: number | null; createdAtMs: number; updatedAtMs: number;
}
export interface BusySpan { startsAtMs: number; minutes: number; teamMemberId: string | null }
export type BookingAction = 'confirm' | 'decline' | 'propose' | 'accept' | 'cancel' | 'expire';
export type BookingActor = 'owner' | 'business' | 'system';
type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

export function isHHMM(v: unknown): v is string;
export function isLocalDate(v: unknown): v is string;                    // a real 'YYYY-MM-DD'
export function validateHours(v: unknown): Checked<WeekHours>;           // 7 entries, open < close
export function validateServices(v: unknown): Checked<BusinessService[]>; // at most 50; minutes 5..480 in fives; unique non-empty ids; '' means new
export function validateTeam(v: unknown): Checked<BusinessTeamMember[]>;  // at most 50
export function startMs(localDate: string, localTime: string, timeZone: string): number | null; // null when that wall time does not exist
export function bookingWindow(nowMs: number, timeZone: string): { firstDate: string; lastDate: string };
export function isFree(busy: BusySpan[], teamIds: string[], teamMemberId: string | null, startsAtMs: number, minutes: number): boolean;
export function slotTimes(o: { hours: WeekHours; timeZone: string; date: string; minutes: number; teamIds: string[]; teamMemberId: string | null; busy: BusySpan[]; nowMs: number }): string[];
export function nextBookingStatus(status: BookingStatus, action: BookingAction, actor: BookingActor): BookingStatus | null;
export function isOpenStatus(status: BookingStatus): boolean;             // requested or proposed
export function expiryMs(sinceMs: number, startsAtMs: number): number;    // the sooner of since + 48 h and the start
export function sweepAction(b: Pick<Booking, 'status' | 'createdAtMs' | 'expiresAtMs' | 'nudgedAtMs'>, nowMs: number): 'expire' | 'nudge' | null;
export function reminderTypeFor(category: PlaceCategory): 'grooming' | 'vet_visit' | 'custom';
export function formatFromPrice(cents: number | null): string;            // 'from $75', 'from $75.50', ''
export function formatBookingWhen(b: Pick<Booking, 'localDate' | 'localTime'>): string; // 'Tue, Mar 2 · 10:00 am'
```

- Produces from `shared/pushDevice.ts`:

```ts
export type PushDeviceState = 'on' | 'ask' | 'blocked' | 'add-to-home-screen' | 'unsupported';
export function pushDeviceState(d: { configured: boolean; ios: boolean; standalone: boolean; supported: boolean; permission: 'default' | 'granted' | 'denied' }): PushDeviceState;
```

Rules the signatures do not settle:
- `isFree`: with no `teamIds`, the business is one person and any overlapping span blocks. With a `teamMemberId`, only that member's spans block. With a team and `null` ("Anyone"), free while at least one id in `teamIds` has no overlapping span. Spans of members no longer in `teamIds` block nobody.
- `slotTimes`: starts from `open` in `slotStepMinutes` steps while `start + minutes <= close`; drops a start when `startMs` is null, when it is under `minLeadMinutes` from `nowMs`, over `maxLeadDays` from `nowMs`, or not `isFree`. No duplicates.
- `nextBookingStatus`: owner: `requested`+cancel, `proposed`+accept, `proposed`+cancel, `confirmed`+cancel. Business: `requested`+confirm/decline/propose, `proposed`+cancel, `confirmed`+propose/cancel. System: `requested` or `proposed` + cancel/expire. accept and confirm give `confirmed`, decline `declined`, propose `proposed`, cancel `cancelled`, expire `expired`. Everything else is `null`.
- `sweepAction`: `expire` when open and `expiresAtMs <= nowMs`; otherwise `nudge` when `requested`, older than `nudgeAfterHours` and `nudgedAtMs` is null. Expire wins.
- `pushDeviceState`, first match: not configured → `unsupported`; iOS and not standalone → `add-to-home-screen`; not supported → `unsupported`; `granted` → `on`; `denied` → `blocked`; else `ask`.

- [ ] **Step 1: Write the failing tests**

`shared/business.test.ts` starts with the `registerHooks` resolver from `shared/spots.test.ts` (the module imports its siblings without extensions).

```ts
const H = { open: '09:00', close: '17:00' };
const week = [null, null, H, H, H, H, H];                      // Tue to Sat
const NOW = Date.parse('2027-03-01T15:00:00Z');                // Monday 09:00 in Chicago
const base = { hours: week, timeZone: 'America/Chicago', date: '2027-03-02', minutes: 120, teamIds: [], teamMemberId: null, busy: [], nowMs: NOW };
const at = (t: string, tz = 'America/Chicago', d = '2027-03-02') => startMs(d, t, tz)!;

test('slots run from open to the last start that fits', () => { const t = slotTimes(base); assert.equal(t[0], '09:00'); assert.equal(t.at(-1), '15:00'); assert.equal(t.length, 13); });
test('a closed day has no slots', () => assert.deepEqual(slotTimes({ ...base, date: '2027-03-01' }), []));
test('nothing under two hours ahead', () => assert.equal(slotTimes({ ...base, nowMs: at('08:35') })[0], '11:00'));
test('nothing past 90 days', () => assert.deepEqual(slotTimes({ ...base, date: '2027-06-01' }), []));
test('one person: a confirmed booking blocks every overlapping start', () => {
  const t = slotTimes({ ...base, busy: [{ startsAtMs: at('10:00'), minutes: 120, teamMemberId: null }] });
  assert.ok(!t.includes('09:00') && !t.includes('11:30') && t.includes('12:00'));
});
test('a team: only the busy member is blocked, and Anyone stays open while one is free', () => {
  const dana = { startsAtMs: at('10:00'), minutes: 120, teamMemberId: 'dana' };
  const team = { ...base, teamIds: ['dana', 'luis'], busy: [dana] };
  assert.ok(!slotTimes({ ...team, teamMemberId: 'dana' }).includes('10:00'));
  assert.ok(slotTimes({ ...team, teamMemberId: 'luis' }).includes('10:00'));
  assert.ok(slotTimes(team).includes('10:00'));
  assert.ok(!slotTimes({ ...team, busy: [dana, { ...dana, teamMemberId: 'luis' }] }).includes('10:00'));
});
test('spring forward: the missing hour is never offered', () => {
  const sunday = [{ open: '01:00', close: '05:00' }, null, null, null, null, null, null];
  const t = slotTimes({ ...base, hours: sunday, timeZone: 'America/New_York', date: '2027-03-14', minutes: 30 });
  assert.ok(t.includes('01:30') && t.includes('03:00') && !t.includes('02:00') && !t.includes('02:30'));
  assert.equal(startMs('2027-03-14', '02:30', 'America/New_York'), null);
});
test('fall back: the repeated hour is offered once', () => {
  const sunday = [{ open: '00:00', close: '04:00' }, null, null, null, null, null, null];
  const t = slotTimes({ ...base, hours: sunday, timeZone: 'America/New_York', date: '2027-11-07', minutes: 30, nowMs: Date.parse('2027-11-01T15:00:00Z') });
  assert.equal(new Set(t).size, t.length); assert.ok(t.includes('01:00'));
});
test('booking window in the business zone', () =>
  assert.deepEqual(bookingWindow(Date.parse('2027-01-10T23:30:00Z'), 'America/Los_Angeles'), { firstDate: '2027-01-10', lastDate: '2027-04-10' }));
test('status changes', () => {
  assert.equal(nextBookingStatus('requested', 'confirm', 'business'), 'confirmed');
  assert.equal(nextBookingStatus('requested', 'accept', 'owner'), null);
  assert.equal(nextBookingStatus('proposed', 'accept', 'owner'), 'confirmed');
  assert.equal(nextBookingStatus('proposed', 'confirm', 'business'), null);
  assert.equal(nextBookingStatus('confirmed', 'propose', 'business'), 'proposed');
  assert.equal(nextBookingStatus('confirmed', 'cancel', 'owner'), 'cancelled');
  assert.equal(nextBookingStatus('confirmed', 'cancel', 'system'), null);
  assert.equal(nextBookingStatus('requested', 'cancel', 'system'), 'cancelled');
  for (const s of ['declined', 'cancelled', 'expired'] as const) for (const a of ['confirm', 'decline', 'propose', 'accept', 'cancel', 'expire'] as const)
    for (const who of ['owner', 'business', 'system'] as const) assert.equal(nextBookingStatus(s, a, who), null);
});
test('a request expires after 48 hours or at its start, whichever is sooner', () => {
  const h = 3_600_000; assert.equal(expiryMs(0, 60 * h), 48 * h); assert.equal(expiryMs(0, 10 * h), 10 * h);
});
test('the sweep nudges once at 24 hours and expires at the deadline', () => {
  const h = 3_600_000, b = { status: 'requested' as const, createdAtMs: 0, expiresAtMs: 48 * h, nudgedAtMs: null };
  assert.equal(sweepAction(b, 23 * h), null); assert.equal(sweepAction(b, 25 * h), 'nudge');
  assert.equal(sweepAction({ ...b, nudgedAtMs: 24 * h }, 25 * h), null); assert.equal(sweepAction(b, 48 * h), 'expire');
  assert.equal(sweepAction({ ...b, status: 'proposed' }, 25 * h), null); assert.equal(sweepAction({ ...b, status: 'confirmed' }, 99 * h), null);
});
test('hours, services and team are checked', () => {
  assert.equal(validateHours(week).ok, true); assert.equal(validateHours(week.slice(1)).ok, false);
  assert.equal(validateHours([{ open: '17:00', close: '09:00' }, ...week.slice(1)]).ok, false);
  const s = { id: 'a', name: 'Full groom', minutes: 120, priceFromCents: 7500, bookable: true, active: true };
  assert.equal(validateServices([s, { ...s, id: '' }]).ok, true); assert.equal(validateServices([s, s]).ok, false);
  assert.equal(validateServices([{ ...s, minutes: 0 }]).ok, false);
  assert.equal(validateServices(Array.from({ length: 51 }, (_, i) => ({ ...s, id: `s${i}` }))).ok, false);
  assert.equal(validateTeam(Array.from({ length: 51 }, (_, i) => ({ id: `t${i}`, name: 'Dana', active: true }))).ok, false);
});
test('small helpers', () => {
  assert.equal(reminderTypeFor('groomer'), 'grooming'); assert.equal(reminderTypeFor('vet'), 'vet_visit'); assert.equal(reminderTypeFor('trainer'), 'custom');
  assert.equal(formatFromPrice(7500), 'from $75'); assert.equal(formatFromPrice(7550), 'from $75.50'); assert.equal(formatFromPrice(null), '');
  assert.equal(formatBookingWhen({ localDate: '2027-03-02', localTime: '10:00' }), 'Tue, Mar 2 · 10:00 am');
  assert.ok(!isBusinessCategory('park') && isBusinessCategory('groomer'));
});
```

`shared/pushDevice.test.ts`:

```ts
const d = { configured: true, ios: false, standalone: false, supported: true, permission: 'default' as const };
test('an iPhone in a Safari tab is sent to the home screen', () => assert.equal(pushDeviceState({ ...d, ios: true, supported: false }), 'add-to-home-screen'));
test('an iPhone home-screen app is asked', () => assert.equal(pushDeviceState({ ...d, ios: true, standalone: true }), 'ask'));
test('granted, denied, unsupported', () => {
  assert.equal(pushDeviceState({ ...d, permission: 'granted' }), 'on'); assert.equal(pushDeviceState({ ...d, permission: 'denied' }), 'blocked');
  assert.equal(pushDeviceState({ ...d, supported: false }), 'unsupported'); assert.equal(pushDeviceState({ ...d, configured: false }), 'unsupported');
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --experimental-strip-types --no-warnings --test shared/business.test.ts shared/pushDevice.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Write `shared/business.ts` and `shared/pushDevice.ts`, then copy `business.ts` to `firebase/functions/src/businessRules.ts`** (imports from `./placeKeys` there) **and add the mirror test block.**

- [ ] **Step 4: Run and pass**

Run: `node --experimental-strip-types --no-warnings --test shared/*.test.ts && (cd firebase/functions && npm run build --silent)`
Expected: all pass, build clean.

- [ ] **Step 5: Commit**

```bash
git add shared/business.ts shared/business.test.ts shared/pushDevice.ts shared/pushDevice.test.ts shared/serverMirrors.test.ts firebase/functions/src/businessRules.ts
git commit -m "feat(booking): booking rules, time slots and status changes"
```

---

### Task 2: Database rules and index

**Files:**
- Modify: `firestore.rules` (after the Sniff Spots block, about line 846), `firestore.indexes.json`, `firebase/tests/firestore.rules.test.mjs`

**Interfaces:**
- Produces: a signed-in user may `get` a business that is `live` or one they manage, and may query `where('managerUids', 'array-contains', uid)`. Everything else below is closed to clients.

- [ ] **Step 1: Write the failing rules tests** (new `describe('business booking', ...)`, using the file's `google`, `signedOut` and `seed` helpers)

```js
const biz = (status, over = {}) => ({ name: 'Paws Test Grooming', status, managerUids: ['m'], ...over });
beforeEach(() => seed(async (db) => {
  await setDoc(doc(db, 'businesses/live1'), biz('live')); await setDoc(doc(db, 'businesses/pend1'), biz('pending'));
  await setDoc(doc(db, 'businesses/pend1/private/signup'), { name: 'Dana' });
  await setDoc(doc(db, 'bookings/b1'), { businessId: 'live1', ownerUid: 'o', dogId: 'o' }); await setDoc(doc(db, 'admins/f'), { grantedAtMs: 1 });
}));
it('a member reads a live business and not a pending one', async () => {
  await assertSucceeds(getDoc(doc(google('o'), 'businesses/live1'))); await assertFails(getDoc(doc(google('o'), 'businesses/pend1')));
  await assertFails(getDoc(doc(signedOut(), 'businesses/live1')));
});
it('a manager reads and finds their own pending business', async () => {
  await assertSucceeds(getDoc(doc(google('m'), 'businesses/pend1')));
  await assertSucceeds(getDocs(query(collection(google('m'), 'businesses'), where('managerUids', 'array-contains', 'm'))));
  await assertFails(getDocs(query(collection(google('o'), 'businesses'), where('managerUids', 'array-contains', 'm'))));
});
it('nobody reads bookings, admins or the sign-up record from a client', async () => {
  for (const who of ['o', 'm', 'f']) for (const path of ['bookings/b1', 'admins/f', 'businesses/pend1/private/signup'])
    await assertFails(getDoc(doc(google(who), path)));
  await assertFails(getDocs(query(collection(google('o'), 'bookings'), where('ownerUid', '==', 'o'))));
});
it('nobody writes any of them from a client', async () => {
  await assertFails(updateDoc(doc(google('m'), 'businesses/pend1'), { status: 'live' }));
  await assertFails(setDoc(doc(google('m'), 'businesses/new1'), biz('live')));
  await assertFails(setDoc(doc(google('o'), 'bookings/b2'), { ownerUid: 'o' })); await assertFails(updateDoc(doc(google('o'), 'bookings/b1'), { status: 'confirmed' }));
  await assertFails(setDoc(doc(google('o'), 'admins/o'), { grantedAtMs: 1 })); await assertFails(deleteDoc(doc(google('f'), 'admins/f')));
});
```

- [ ] **Step 2: Run and see them fail**

Run: `npx --yes firebase-tools@13 emulators:exec --only firestore,storage --project demo-rules-test "npm --prefix firebase/tests test"`
Expected: the new `business booking` tests fail on the two reads that should succeed.

- [ ] **Step 3: Add the rules and the index**

```
match /businesses/{businessId} {
  allow read: if isSignedIn()
    && (resource.data.status == 'live' || request.auth.uid in resource.data.managerUids);
  allow write: if false;
  match /private/{docId} { allow read, write: if false; }
}
match /bookings/{bookingId} { allow read, write: if false; }
match /admins/{uid} { allow read, write: if false; }
```

Index, in `firestore.indexes.json`: collection `bookings`, `businessId` ascending then `startsAtMs` ascending.

- [ ] **Step 4: Run and pass** (same command; every rules test passes)

- [ ] **Step 5: Commit**

```bash
git add firestore.rules firestore.indexes.json firebase/tests/firestore.rules.test.mjs
git commit -m "feat(booking): rules and index for businesses, bookings and admins"
```

---

### Task 3: Server: sign-up, set-up, test notification, founder grant

**Files:**
- Create: `firebase/functions/src/business.ts`, `firebase/tests/functions/business.test.mjs`, `scripts/admin-grant.cjs`
- Modify: `firebase/functions/src/spots.ts` (return two helpers), `firebase/functions/src/index.ts` (the Sniff Spots wiring at about line 2610), `firebase/tests/functions/spots.test.mjs`

**Interfaces:**
- Consumes: Task 1's module as `./businessRules`; `checkContent`, `CONTENT_FILTER_MESSAGE` from `./contentFilter`; `placeCityKey` from `./placeKeys`; `pushDayKey` from `./notifyLimit`.
- Produces from `spots.ts` (returned by `makeSpotFunctions`, not exported as triggers):

```ts
verifyPlace(data: unknown): Promise<VerifiedPlace>   // parsePick, then the Apple lookup counted with countAppleCall; failed-precondition when it is not a business
linkBusinessSpot(category: PlaceCategory, cityKey: string, placeIds: string[]): Promise<{ spotId: string } | { removed: true }>
```

`linkBusinessSpot` is `saveSpot` without a member: it spends no quota, returns `{ removed: true }` for a taken-down alias, and for an existing spot only adds a missing city and ids.

- Produces from `business.ts`:

```ts
export interface BusinessDeps {
  db: FirebaseFirestore.Firestore;
  verifyPlace: (data: unknown) => Promise<{ ids: string[] }>;
  linkSpot: (category: PlaceCategory, cityKey: string, placeIds: string[]) => Promise<{ spotId: string } | { removed: true }>;
  sendPushToUser: (uid: string, payload: { title: string; body: string; data: Record<string, string> }) => Promise<void>;
  sendOpsAlert: (text: string) => Promise<void>;
  managerEmail: (uid: string) => Promise<string | null>;
  now?: () => number;                       // tests set the clock; defaults to Date.now
  appleSecrets?: SpotDeps['appleSecrets']; opsSecrets?: SpotDeps['opsSecrets'];
}
export const SITE = 'https://godoggydate.com';
export type BusinessQuota = 'businessSignups' | 'slotLookups' | 'testPushes' | 'bookingRequests';
export function requireUid(context: functions.https.CallableContext): string;
export function cleanLine(value: unknown, label: string, max: number, required: boolean): string; // trims, strips control characters, caps, runs checkContent; contact details allowed
// Daily counters in cityQuotas/{uid}_{pushDayKey(nowMs)}, the document spots.ts counts in. Over the limit: resource-exhausted.
export function quotaRef(db: FirebaseFirestore.Firestore, uid: string, nowMs: number): FirebaseFirestore.DocumentReference;
export function spendDaily(tx: FirebaseFirestore.Transaction, quota: FirebaseFirestore.DocumentSnapshot, uid: string, field: BusinessQuota, limit: number, nowMs: number, message?: string): void; // inside a transaction that read `quota`
export function claimDaily(db: FirebaseFirestore.Firestore, uid: string, field: BusinessQuota, limit: number, nowMs: number, message?: string): Promise<void>; // a transaction of its own
export function adminUids(db: FirebaseFirestore.Firestore): Promise<string[]>;
export function makeBusinessFunctions(deps: BusinessDeps): {
  createBusiness; updateBusiness; resubmitBusiness; sendBusinessTestPush; adminBusinesses; adminBusinessAction; // the last two arrive in Task 6
};
```

Callables in this task (request → response):

| Callable | Request | Response |
|---|---|---|
| `createBusiness` | `{ category, placeId? , query?, name, city, state, phone, yourName, role, timeZone, agree: true }` | `{ businessId }` |
| `updateBusiness` | `{ businessId, name?, about?, phone?, addressLine?, city?, state?, timeZone?, hours?, services?, team? }` | `{ ok: true }` |
| `resubmitBusiness` | `{ businessId }` | `{ ok: true }` |
| `sendBusinessTestPush` | `{}` | `{ ok: true }` |

- `createBusiness`, in this order: a Google or Apple sign-in (`context.auth.token.firebase.sign_in_provider`), else `failed-precondition`; `agree === true`, else `failed-precondition`; the category passes `isBusinessCategory` and `timeZone` passes `isTimeZone`, else `invalid-argument`; the fields pass `cleanLine` (all required, capped by `BUSINESS_TEXT`); the account has no business yet, else `already-exists`; `claimDaily` for `businessSignups`, before Apple is asked, so one account cannot spend the team's Apple calls; `verifyPlace`; then one transaction that reads `where('managerUids', 'array-contains', uid)` again, reads and re-writes the caller's quota document (`quotaRef`), and creates the business.
- Re-writing the quota document is what makes two sign-ups from one account run one after the other, so the second finds the first. Do not rely on the query alone for that.
- It writes the business as `pending` with `placeId: ids[0]`, `placeIds: ids`, closed hours, no services or team, and `businesses/{id}/private/signup` `{ uid, name: yourName, role, createdAtMs }`. Then it tells each founder (`adminUids`): title "New business to review", `data: { type: 'admin', link: SITE + '/admin' }`, plus one `sendOpsAlert` naming the business.
- `updateBusiness`: manager only; a missing business and someone else's both give `not-found`. `name`, `city` and `state` are fixed once the business is `live` or `suspended` (`failed-precondition`). `services` and `team` replace the whole list; entries with `id: ''` get a new id. Every text goes through `cleanLine`. `hours`, `services` and `team` pass their `validate*` and `timeZone` passes `isTimeZone`, else `invalid-argument`.
- `resubmitBusiness`: `rejected` → `pending`, spends `businessSignups`, tells the founders as sign-up does.
- `sendBusinessTestPush`: the caller manages a business or is a founder, else `permission-denied`. Spends `testPushes`. Sends "Notifications work on this device." with the link to `/business/manage`, or `/admin` for a founder with no business.
- `scripts/admin-grant.cjs`: `node scripts/admin-grant.cjs --email=<email> [--revoke] [--confirm]`. Built on `scripts/admin-lib.cjs` (`parseArgs` with `extraFlags: ['--revoke']`, `initAdmin`, `resolveTarget`). Prints the project first. Dry run unless `--confirm`. Refuses a uid with no Auth user. Writes `admins/{uid}` `{ grantedAtMs }`, or deletes it with `--revoke`.

- [ ] **Step 1: Write the failing tests**

In `spots.test.mjs`, with that file's fake Apple (`server` is its `makeSpotFunctions` result; `business()` and `bareAddress()` are its helpers):

```js
test('verifyPlace returns the ids of a business and refuses anything else', async () => {
  const p = business(); assert.ok((await server.verifyPlace({ placeId: p.id })).ids.includes(p.id));
  await refuses(server.verifyPlace({ placeId: bareAddress().id }), 'failed-precondition');
});
test('linkBusinessSpot makes a spot once, spends no quota and respects a take-down', async () => {
  const a = await server.linkBusinessSpot('groomer', 'testville-tx', ['L1']), b = await server.linkBusinessSpot('groomer', 'testville-tx', ['L1']);
  assert.equal(a.spotId, b.spotId); assert.equal((await read(`spots/${a.spotId}`)).wags, 0);
  await seed('spotAliases/groomer__L2', { removed: true });
  assert.deepEqual(await server.linkBusinessSpot('groomer', 'testville-tx', ['L2']), { removed: true });
});
```

`business.test.mjs` copies from `spots.test.mjs` its imports, emulator set-up, `before` and `after` hooks, and the helpers `fromFunctions`, `admin`, `seed`, `read`, `list`, `dog` and `member`. Dog owners in these tests come from `member()`, which makes a real account: the `onDogProfileFounding` trigger deletes a dog whose uid has none. Then:

```js
const clock = { now: Date.parse('2027-03-01T15:00:00Z') };       // Monday 09:00 in Chicago
const pushes = [], alerts = [];
const { HttpsError } = fromFunctions('firebase-functions').https;
const { pushDayKey } = fromFunctions('./lib/notifyLimit.js');
/** Stands in for Apple: any id but 'nowhere' is a business with two ids. */
const verifyPlace = async (d) => {
  if (typeof d?.placeId !== 'string' || d.placeId === 'nowhere') throw new HttpsError('failed-precondition', 'Pick a business from the list.');
  return { ids: [d.placeId, `${d.placeId}-alt`], name: 'Apple Name Grooming', address: '1 Apple St' };
};
const spotFns = makeSpotFunctions({ db: serverDb, apple: { lookupBusiness: async () => null, placeDetails: async () => null },
  isBlockedEitherWay: async () => false, photoUrlPolicy: () => ({ buckets: ['demo-godoggydate.appspot.com'], allowEmulator: true }), sendOpsAlert: async () => {} });
const shared = { db: serverDb, now: () => clock.now, sendPushToUser: async (uid, p) => { pushes.push({ uid, ...p }); }, sendOpsAlert: async (t) => { alerts.push(t); } };
const server = { ...makeBusinessFunctions({ ...shared, verifyPlace, linkSpot: spotFns.linkBusinessSpot, managerEmail: async (uid) => `${uid}@example.com` }) };
const refuses = (promise, code, message) => assert.rejects(promise, (e) => {      // message: the exact text, or a pattern
  assert.equal(e.code, code, e.message);
  if (message instanceof RegExp) assert.match(e.message, message); else if (message) assert.equal(e.message, message);
  return true;
});
const as = (uid, provider = 'google.com') => ({ auth: { uid, token: { firebase: { sign_in_provider: provider } } } });
const run = (uid, name, data, provider) => server[name].run(data, as(uid, provider));
const signup = (over = {}) => ({ category: 'groomer', placeId: `P${randomUUID()}`, name: 'Paws Test Grooming', city: 'Testville', state: 'TX', phone: '555-0100', yourName: 'Dana', role: 'Owner', timeZone: 'America/Chicago', agree: true, ...over });
const H = { open: '09:00', close: '17:00' };
const SETUP = { hours: [null, null, H, H, H, H, H], team: [{ id: '', name: 'Dana', active: true }, { id: '', name: 'Luis', active: true }],
  services: [{ id: '', name: 'Full groom', minutes: 120, priceFromCents: 7500, bookable: true, active: true }, { id: '', name: 'Surgery consult', minutes: 30, priceFromCents: null, bookable: false, active: true }] };
async function founder() { const f = `f_${randomUUID()}`; await seed(`admins/${f}`, { grantedAtMs: 1 }); return f; }
/** A manager with a pending business that has services, a team and hours. */
async function newBusiness(over) { const m = `m_${randomUUID()}`; const { businessId: id } = await run(m, 'createBusiness', signup(over)); await run(m, 'updateBusiness', { businessId: id, ...SETUP }); return { m, id, b: await read(`businesses/${id}`) }; }

test('sign-up saves a pending listing with what the business typed and Apple ids only', async () => {
  const f = await founder(); pushes.length = alerts.length = 0;
  const { m, id } = await newBusiness({ placeId: 'G1' }); const b = await read(`businesses/${id}`);
  assert.equal(b.status, 'pending'); assert.deepEqual(b.placeIds, ['G1', 'G1-alt']); assert.equal(b.name, 'Paws Test Grooming');
  assert.equal(b.address, undefined); assert.deepEqual(b.managerUids, [m]); assert.equal((await read(`businesses/${id}/private/signup`)).name, 'Dana');
  assert.equal(pushes.filter((p) => p.uid === f && p.data.link === 'https://godoggydate.com/admin').length, 1); assert.equal(alerts.length, 1);
});
test('one business per account, real accounts only, no parks, a known place, the agreement tick', async () => {
  const { m } = await newBusiness(); await refuses(run(m, 'createBusiness', signup()), 'already-exists');
  await refuses(run('anon1', 'createBusiness', signup(), 'anonymous'), 'failed-precondition');
  await refuses(run('p1', 'createBusiness', signup({ category: 'park' })), 'invalid-argument');
  await refuses(run('p2', 'createBusiness', signup({ placeId: 'nowhere' })), 'failed-precondition');
  await refuses(run('p3', 'createBusiness', signup({ agree: false })), 'failed-precondition');
});
test('a double tap on sign-up makes one business', async () => {
  const m = `m_${randomUUID()}`; const got = await Promise.allSettled([run(m, 'createBusiness', signup()), run(m, 'createBusiness', signup())]);
  assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1);
});
test('three sign-ups a day', async () => {
  await seed(`cityQuotas/q1_${pushDayKey(clock.now)}`, { uid: 'q1', day: pushDayKey(clock.now), businessSignups: 3 });
  await refuses(run('q1', 'createBusiness', signup()), 'resource-exhausted');
});
test('set-up gives new services and team members ids and keeps the limits', async () => {
  const { m, id, b } = await newBusiness();
  assert.equal(b.services.length, 2); assert.ok(b.services.every((s) => s.id) && b.team.every((t) => t.id));
  await refuses(run('stranger', 'updateBusiness', { businessId: id, about: 'hi' }), 'not-found');
  await refuses(run(m, 'updateBusiness', { businessId: id, services: Array.from({ length: 51 }, () => SETUP.services[0]) }), 'invalid-argument');
});
test('listing text is filtered, and a live name is fixed', async () => {
  const { m, id } = await newBusiness();
  await refuses(run(m, 'updateBusiness', { businessId: id, about: BAD_WORD }), 'invalid-argument', CONTENT_FILTER_MESSAGE);
  await run(m, 'updateBusiness', { businessId: id, about: 'Call 555-0100 or find us at 1 Test St.' });
  await seed(`businesses/${id}`, { ...(await read(`businesses/${id}`)), status: 'live' });
  await refuses(run(m, 'updateBusiness', { businessId: id, name: 'Another Name' }), 'failed-precondition');
});
test('the test notification goes to the caller, managers and founders only', async () => {
  const { m } = await newBusiness(); pushes.length = 0; await run(m, 'sendBusinessTestPush', {});
  assert.deepEqual(pushes.map((p) => p.uid), [m]); await refuses(run('nobody', 'sendBusinessTestPush', {}), 'permission-denied');
});
```

`BAD_WORD` is the filtered phrase `spots.test.mjs` already uses in its "offensive text" test, and `CONTENT_FILTER_MESSAGE` comes from `./lib/contentFilter.js` as it does there.

- [ ] **Step 2: Run and see them fail**

Run: `(cd firebase/functions && npm run build --silent) ; npx --yes firebase-tools@13 emulators:exec --only auth,firestore,functions --project demo-godoggydate "node --test --test-concurrency=1 firebase/tests/functions/business.test.mjs firebase/tests/functions/spots.test.mjs"`
Expected: FAIL. `./lib/business.js` cannot be found, and `server.verifyPlace` is not a function.

- [ ] **Step 3: Write `business.ts`, the two helpers in `spots.ts` and `scripts/admin-grant.cjs`; wire `index.ts`**

In `index.ts`, keep the result of `makeSpotFunctions` in a constant, export the same triggers from it, then:

```ts
export const { createBusiness, updateBusiness, resubmitBusiness, sendBusinessTestPush } =
  (require('./business') as typeof import('./business')).makeBusinessFunctions({
    db, verifyPlace: spotFns.verifyPlace, linkSpot: spotFns.linkBusinessSpot, sendPushToUser, sendOpsAlert,
    managerEmail: (uid) => admin.auth().getUser(uid).then((u) => u.email ?? null, () => null),
    appleSecrets: [appleMapsPrivateKey, appleMapsKeyId, appleMapsTeamId], opsSecrets: [opsAlertWebhookUrl],
  });
```

`createBusiness` and `resubmitBusiness` declare the Apple and ops secrets in `runWith`, as `suggestSpot` and `disputeHowl` do.

- [ ] **Step 4: Run and pass** (Step 2's command). Then prove `admin-grant.cjs` on the emulators, because its first real run is against production at the Task 5 gate. With `GDD_PROJECT_ID=demo-godoggydate` and the Auth and Firestore emulators up (`emulators:exec` sets their hosts), seed the test accounts (`scripts/seed-emulator.cjs`), then run it for `maple@example.com` three ways: no flag (prints the project and what it would do, writes nothing), `--confirm` (`admins/{uid}` exists), `--revoke --confirm` (gone). Put the output in the report. Never run the script without `GDD_PROJECT_ID=demo-godoggydate`: on its own it targets the real project.

- [ ] **Step 5: Commit**

```bash
git add firebase/functions/src/business.ts firebase/functions/src/spots.ts firebase/functions/src/index.ts firebase/tests/functions/business.test.mjs firebase/tests/functions/spots.test.mjs scripts/admin-grant.cjs
git commit -m "feat(booking): businesses sign up and edit their own listing"
```

---

### Task 4: Web: business corner

**Files:**
- Create: `web/lib/business.ts`, `web/app/business/layout.tsx`, `web/app/business/page.tsx`, `web/app/business/manage/page.tsx`, `web/public/business.webmanifest`, `web/components/business/BusinessGate.tsx`, `BusinessSignup.tsx`, `BusinessSetup.tsx`, `NotificationsCard.tsx`, `PlaceSearch.tsx`
- Modify: `web/components/spots/SuggestSpot.tsx` (use `PlaceSearch`), `web/lib/push.ts`, `web/app/robots.ts`

**Interfaces:**
- Consumes: Task 3's callables; `searchBusinesses`, `pickSuggestion`, `SpotPick` from `web/lib/spots.ts`; `AuthModal`; `enablePushNotifications`, `ensurePushRegisteredIfGranted`, `isPushConfigured` from `web/lib/push.ts`; `pushDeviceState` from `shared/pushDevice.ts`; `validateHours`, `validateServices`, `validateTeam`, `BUSINESS_TEXT`, `BUSINESS_CATEGORIES` from `shared/business.ts`.
- Produces from `web/lib/business.ts` (callable wrappers follow `web/lib/spots.ts`):

```ts
export const createBusiness: (input: CreateBusinessInput) => Promise<{ businessId: string }>;
export const updateBusiness: (input: { businessId: string } & Partial<Pick<Business, 'name' | 'about' | 'phone' | 'addressLine' | 'city' | 'state' | 'timeZone' | 'hours' | 'services' | 'team'>>) => Promise<{ ok: true }>;
export const resubmitBusiness: (businessId: string) => Promise<{ ok: true }>;
export const sendBusinessTestPush: () => Promise<{ ok: true }>;
export function watchMyBusiness(uid: string, next: (b: Business | null) => void, fail: (e: unknown) => void): Unsubscribe; // managerUids array-contains uid, limit 1
export function watchBusiness(businessId: string, next: (b: Business | null) => void, fail: (e: unknown) => void): Unsubscribe; // null when missing or not readable
```

- Produces from `web/lib/push.ts`: `getPushDeviceState(): Promise<PushDeviceState>`, which reads this device (iOS by user agent, or a Mac with touch points; standalone by `display-mode: standalone` or `navigator.standalone`) and returns `pushDeviceState(...)`.
- Produces: `PlaceSearch({ near?, onPick }: { near?: { lat: number; lng: number }; onPick: (pick: SpotPick, title: string) => void })`, the search box and result list lifted out of `SuggestSpot.tsx`, by-name emulator mode included.

Screens:
- `BusinessGate`: waits for the session the way `AppLayoutShell` does, but never asks for a dog profile. It shows its signed-out content, or gives its children the signed-in user.
- `/business`: what the corner is for, in the app's voice, with no price and nothing that reads as a partnership. Signed out: "Sign in to add your business" opens `AuthModal`. Signed in with no business: the sign-up form. Signed in with one: go to `/business/manage`.
- Sign-up form: category (from `BUSINESS_CATEGORIES`), `PlaceSearch`, business name, city, state, phone, your name, your role, and a required tick: "I'm authorized to act for this business and agree to the listing terms" (links to `/terms`). The time zone is the browser's. The button is disabled while it sends. Errors from the callable show under the form.
- `/business/manage?tab=setup|bookings`: a status line (`pending`: "Waiting for GoDoggyDate to review"; `rejected`: the reason and "Send again"; `suspended`: "Not listed right now"; `live`: the public link `/b/{id}` with Copy). `NotificationsCard` sits above the tabs whenever its state is not `on`. The Bookings tab arrives in Task 12; until then it reads "No bookings yet."
- Set up: services (name, minutes from 15, 30, 45, 60, 90, 120, 180, 240, optional from-price in dollars, "Book" or "Call us", remove), team names, seven rows of hours (closed, or two time inputs in 30-minute steps), about, phone, address, city, state, and "Times are in {timeZone}" with Change. Each section saves on its own through `updateBusiness` after the matching `validate*` passes.
- `NotificationsCard({ userId })`: `ask` → "Turn on notifications"; `blocked` → how to allow them in the browser; `add-to-home-screen` → "On an iPhone, notifications only work from your home screen", then the steps (Share, "Add to Home Screen", open GoDoggyDate from the new icon, sign in, turn on notifications); `unsupported` → "This browser can't show notifications. Use Chrome or Safari."; `on` → "Send a test notification" and "If nothing arrives in a minute, notifications aren't reaching this device." It calls `ensurePushRegisteredIfGranted(userId)` on mount.
- `web/app/business/layout.tsx`: `metadata.manifest = '/business.webmanifest'`. The manifest copies `web/public/manifest.json` with `name` "GoDoggyDate for Business", `short_name` "GDD Business", `start_url` "/business/manage", `scope` "/".
- `robots.ts`: add `/admin` and `/business/manage` to `disallow`.

- [ ] **Step 1: Build the files above.** `SuggestSpot.tsx` must behave as before.

- [ ] **Step 2: Check types and lint**

Run: `cd web && npm run lint --silent && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Check it in the browser against the emulators** (`TESTING-LOCAL.md` section 7; preview config `web-emulators`)

1. Sign in at `/business` as `biscuit@example.com`. Sign up with category Groomer, place "FAKE Test Groomer", name "Paws Test Grooming". Expect `/business/manage` with "Waiting for GoDoggyDate to review".
2. Add two services, two team members and Tue to Sat 9 to 5. Reload: all still there.
3. Enter 51 characters of name in a team row, or a close time before the open time: the error shows and nothing saves.
4. The notifications card shows the state for this browser. At 375 px wide nothing overflows and every control is at least 44 px tall.
5. In `/app`, suggest a Sniff Spot: the search still works.

- [ ] **Step 4: Commit**

```bash
git add web/lib/business.ts web/lib/push.ts web/app/business web/public/business.webmanifest web/components/business web/components/spots/SuggestSpot.tsx web/app/robots.ts
git commit -m "feat(booking): business corner with sign-up, set-up and notifications"
```

---

### Task 4b: Notifications show while the site is open

Two facts, both checked, make this task necessary:

- Firebase's web messaging service worker shows nothing while any GoDoggyDate window is visible. It hands the message to the page instead (`@firebase/messaging` 0.12.12, `onPush`: `if (hasVisibleClients(clientList)) return sendMessagePayloadInternalToWindows(...)`), and no page of ours listens for it.
- Apple's documentation: "Safari doesn't support invisible push notifications. Present push notifications to the user immediately after your service worker receives them. If you don't, Safari revokes the push notification permission for your site."

So a business with its bookings page open would hear nothing about a new request, the "Send a test notification" button would show nothing, and on an iPhone each such push counts toward losing the permission.

**Files:**
- Modify: `web/public/firebase-messaging-sw.js`
- Create: `shared/webPushWorker.test.ts`

**Interfaces:**
- Consumes: the push JSON the worker receives, built by `sendPushToUser` in `firebase/functions/src/index.ts`: `{ notification: { title, body }, data: { type, link, ... }, fcmOptions: { link } }`.
- Produces: nothing another task imports. Behaviour later tasks rely on: a push whose `data.type` is `businessBooking` or `admin` shows in every browser even with the site in front; on Apple browsers every push shows.

- [ ] **Step 1: Write the failing test** `shared/webPushWorker.test.ts`

```ts
// shared/webPushWorker.test.ts
// The web push service worker is a plain file in web/public, so nothing imports
// it. This runs it in a sandbox with a fake browser around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../web/public/firebase-messaging-sw.js', import.meta.url), 'utf8');
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE_HOME_SCREEN = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const visible = { visibilityState: 'visible', url: 'https://godoggydate.com/business/manage' };
const hidden = { visibilityState: 'hidden', url: 'https://godoggydate.com/app' };
const extension = { visibilityState: 'visible', url: 'chrome-extension://abc/background.html' };
const push = (type: string) => ({
  notification: { title: 'New booking request', body: 'Bella · Full groom' },
  data: { type, link: 'https://godoggydate.com/business/manage' },
  fcmOptions: { link: 'https://godoggydate.com/business/manage' },
});
const json = (payload: unknown) => ({ json: () => payload });

/** Loads the worker in a fresh sandbox and returns what it shows for one push. */
async function shownFor(userAgent: string, windows: object[], data: { json(): unknown } | null) {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const shown: { title: string; options: any }[] = [];
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    clients: { matchAll: async () => windows },
    registration: { showNotification: async (title: string, options: unknown) => { shown.push({ title, options }); } },
    navigator: { userAgent },
  };
  vm.runInNewContext(source, { self, navigator: self.navigator, importScripts: () => {}, firebase: { initializeApp: () => {}, messaging: () => ({}) } });
  const waits: Promise<unknown>[] = [];
  for (const fn of listeners.push ?? []) fn({ data, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
  await Promise.all(waits);
  return shown;
}

test('a business or founder notification shows even with GoDoggyDate open in front', async () => {
  for (const ua of [CHROME, ANDROID, FIREFOX, SAFARI, IPHONE_HOME_SCREEN]) for (const type of ['businessBooking', 'admin']) {
    const payload = push(type);
    const shown = await shownFor(ua, [hidden, visible], json(payload));
    assert.equal(shown.length, 1, `${type} on ${ua}`);
    assert.equal(shown[0].title, 'New booking request');
    assert.equal(shown[0].options.body, 'Bella · Full groom');
    assert.equal(shown[0].options.data.FCM_MSG, payload);      // Firebase's own tap handler opens the link from this
  }
});

test('with no window in front the worker stays out of it, so nothing shows twice', async () => {
  for (const ua of [CHROME, IPHONE_HOME_SCREEN]) for (const windows of [[], [hidden], [extension]]) {
    assert.equal((await shownFor(ua, windows, json(push('businessBooking')))).length, 0, `${ua} ${JSON.stringify(windows)}`);
  }
});

test('other notifications stay quiet in front, except on Apple browsers', async () => {
  for (const ua of [CHROME, ANDROID, FIREFOX]) assert.equal((await shownFor(ua, [visible], json(push('packday')))).length, 0, ua);
  for (const ua of [SAFARI, IPHONE_HOME_SCREEN]) assert.equal((await shownFor(ua, [visible], json(push('packday')))).length, 1, ua);
});

test('a push the worker cannot read, or with nothing to show, is left alone', async () => {
  assert.equal((await shownFor(CHROME, [visible], null)).length, 0);
  assert.equal((await shownFor(CHROME, [visible], { json: () => { throw new Error('not json'); } })).length, 0);
  assert.equal((await shownFor(CHROME, [visible], json({ data: { type: 'businessBooking' } }))).length, 0);
  assert.equal((await shownFor(IPHONE_HOME_SCREEN, [visible], json({ data: {} }))).length, 0);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --experimental-strip-types --no-warnings --test shared/webPushWorker.test.ts`
Expected: the first and third tests fail (`0 !== 1`: nothing is shown yet). The second and fourth pass already.

- [ ] **Step 3: Add one `push` listener to `web/public/firebase-messaging-sw.js`**

Exact rules:

- Read `event.data.json()` inside a `try`. If that throws for any reason (no data, not JSON), or the payload has no `notification`, do nothing.
- `APPLE` is `/AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Android/.test(ua)` where `ua` is `navigator.userAgent`. (A home-screen web app on an iPhone has no `Safari` in its user agent, so test for WebKit that is not Chromium.)
- `IN_FRONT_TYPES` is `['businessBooking', 'admin']`.
- Carry on only when `APPLE || IN_FRONT_TYPES.includes(payload.data?.type)`.
- Then, inside `event.waitUntil(...)`: ask `self.clients.matchAll({ type: 'window', includeUncontrolled: true })`. A window is in front when some client has `visibilityState === 'visible'` and a `url` that does not start with `chrome-extension://`. This is the same test Firebase uses, and it must stay the same, or a notification shows twice or not at all.
- No window in front: do nothing. Firebase shows that one.
- A window in front: `self.registration.showNotification(payload.notification.title ?? '', { ...payload.notification, data: { FCM_MSG: payload } })`.
- Do not add a `notificationclick` listener. Firebase's own handler looks for `data.FCM_MSG` and opens `fcmOptions.link`; giving the notification that key is what makes a tap open the right page.
- The listener is added at the top level of the file, like the rest of it. Keep `importScripts`, `firebase.initializeApp(...)` and `firebase.messaging()` exactly as they are.
- Comments: update the file's header comment, which today says Firebase displays everything with no custom code here. Say in two or three lines why this listener exists (the two facts at the top of this task). Add this line above `IN_FRONT_TYPES`: `// shortcut: other types stay quiet in front on Chrome and Firefox, as before; add a type here when its page needs the notification shown while open`.

- [ ] **Step 4: Run the tests**

Run: `node --experimental-strip-types --no-warnings --test shared/webPushWorker.test.ts`
Expected: 4 pass.

Run: `node --experimental-strip-types --no-warnings --test shared/*.test.ts 2>&1 | grep -E "(tests|pass|fail) [0-9]+"`
Expected: every test passes (496 before this task, 500 after).

- [ ] **Step 5: Lint**

Run: `cd web && npm run lint --silent`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add web/public/firebase-messaging-sw.js shared/webPushWorker.test.ts
git commit -m "feat(booking): notifications show while GoDoggyDate is open in front"
```

What this cannot check: no emulator or test sends a real web push, so the worker is only proven against the fake browser in the test. The real proof is the pilot's phone (Task 5).

---

### Task 5: Gate: the pilot's own phone

The spec says to prove a notification reaches the pilot business's phone before building the rest. This needs Tasks 1 to 4 live on `godoggydate.com`, because sign-in and notifications are tied to that address.

- [ ] **Step 1: Independent review (Opus)** of the diff so far, aimed at `firestore.rules`, `business.ts` and `admin-grant.cjs`: who can read or write what, and whether any path lets a non-manager change a listing. It also reads `web/public/firebase-messaging-sw.js` (Task 4b): no notification shown twice, none dropped, a tap opens the right page. Fix what it finds.
- [ ] **Step 2: Run every check**: shared tests, rules tests, callable tests, `npm run lint`, `npx tsc --noEmit` and `npm run build` in `web/`, `npm run build` in `firebase/functions/`.
- [ ] **Step 3: Ask the founder for the go-ahead** to release this slice: push and merge it, deploy in the order in `PRODUCTION-LAUNCH-CHECKS.md` (indexes, then the four new functions, then rules), and run `admin-grant.cjs --email=<the founder's sign-in> --confirm`. Nothing owners can see changes: the corner is unlinked and a pending business is invisible.
- [ ] **Step 4: The pilot business** opens `godoggydate.com/business` on its own phone, signs up, follows the notifications card and taps "Send a test notification". The founder gets "New business to review" at the same moment, which proves the founder's notifications too; its link has no page until Task 7, and the listing waits as pending until then.
- [ ] **Step 5: Decide.** It arrives: carry on. It does not: stop and bring the founder the options (email or texts).

If the founder would rather not release a slice early, the alternative proof is Task 0 run on the pilot's phone; then this gate is skipped and the review moves to Task 15.

---

### Task 6: Server: founder actions

**Files:**
- Create: `firebase/functions/src/businessStore.ts`
- Modify: `firebase/functions/src/business.ts`, `firebase/functions/src/index.ts`, `shared/spots.ts` and `firebase/functions/src/spotRules.ts` (`Spot` gains `businessId?: string | null`), `firebase/tests/functions/business.test.mjs`

**Interfaces:**
- Produces from `businessStore.ts` (plain database steps: no `firebase-admin` or `firebase-functions` import, no `FieldValue`):

```ts
export async function cancelOpenRequests(db: FirebaseFirestore.Firestore, businessId: string, by: 'founder' | 'business', nowMs: number): Promise<Booking[]>; // requested and proposed become cancelled; returns them
export async function suspendBusiness(db: FirebaseFirestore.Firestore, businessId: string, nowMs: number): Promise<Booking[]>; // status suspended, spots/{spotId}.businessId null, then cancelOpenRequests
```

- Produces from `business.ts`:

| Callable | Request | Response |
|---|---|---|
| `adminBusinesses` | `{}` | `{ pending: AdminBusiness[]; live: AdminBusiness[]; suspended: AdminBusiness[]; waiting: WaitingRequest[] }` |
| `adminBusinessAction` | `{ businessId, action: 'approve' \| 'reject' \| 'suspend' \| 'restore', reason? }` | `{ status: BusinessStatus; spotId: string \| null; spotRemoved: boolean }` |

```ts
export interface AdminBusiness { business: Business; managerName: string; managerRole: string; managerEmail: string | null; notificationsOn: boolean }
export interface WaitingRequest { bookingId: string; businessId: string; businessName: string; businessPhone: string; dogName: string; serviceName: string; localDate: string; localTime: string; createdAtMs: number }
```

- Both check `admins/{uid}` first and answer `permission-denied` to anyone else.
- `notificationsOn`: `users/{managerUid}/private/push` holds at least one Expo or web token. `waiting`: `requested` bookings older than `nudgeAfterHours`, read with `where('status', '==', 'requested')` and filtered in code, so no new index is needed.
- `approve` (from `pending`) and `restore` (from `suspended`): call `linkSpot(category, placeCityKey(city, state), placeIds)`. Removed place: go live with `spotId: null` and `spotRemoved: true`. Otherwise, in one transaction, refuse with `failed-precondition` when the spot's `businessId` names another business that is `live`, then set `spots/{spotId}.businessId` and the business to `live` with `rejectReason: null`. The spot's votes, howls and cities are not touched.
- `reject` (from `pending`): `rejected` with `rejectReason` (`cleanLine`, `BUSINESS_TEXT.message`, optional).
- `suspend` (from `live`): `suspendBusiness`, then one notification to each owner whose request was cancelled.
- Any other starting status: `failed-precondition`. Each action tells the manager, with the link to `/business/manage`.

- [ ] **Step 1: Write the failing tests** (append to `business.test.mjs`)

```js
const booking = (id, businessId, over = {}) => seed(`bookings/${id}`, { id, businessId, businessName: 'Paws Test Grooming', businessPhone: '555-0100', ownerUid: `o_${id}`, dogId: `o_${id}`,
  status: 'requested', startsAtMs: clock.now + 3 * 86_400_000, localDate: '2027-03-04', localTime: '10:00', timeZone: 'America/Chicago', minutes: 120,
  serviceName: 'Full groom', teamMemberId: null, dog: { name: 'Mochi' }, createdAtMs: clock.now, expiresAtMs: clock.now + 2 * 86_400_000, nudgedAtMs: null, ...over });
/** A live business. */
async function live(over) { const f = await founder(); const x = await newBusiness(over); await run(f, 'adminBusinessAction', { businessId: x.id, action: 'approve' }); return { ...x, f, b: await read(`businesses/${x.id}`) }; }

test('only a founder lists or acts', async () => {
  const { m, id } = await newBusiness();
  await refuses(run(m, 'adminBusinesses', {}), 'permission-denied'); await refuses(run(m, 'adminBusinessAction', { businessId: id, action: 'approve' }), 'permission-denied');
});
test('approving makes the Sniff Spot and links it', async () => {
  const { id, m, b } = await live(); const spot = await read(`spots/${b.spotId}`);
  assert.equal(b.status, 'live'); assert.equal(spot.businessId, id); assert.equal(spot.category, 'groomer'); assert.ok(pushes.some((p) => p.uid === m));
});
test('approving keeps an existing spot and its votes', async () => {
  await seed('spots/s_g2', { id: 's_g2', category: 'groomer', placeIds: ['G2'], cityKeys: ['testville-tx'], wags: 3, growls: 1, score: 75, howls: 2, createdAtMs: 1 });
  await seed('spotAliases/groomer__G2', { spotId: 's_g2' }); const { b } = await live({ placeId: 'G2' });
  assert.equal(b.spotId, 's_g2'); const spot = await read('spots/s_g2'); assert.equal(spot.wags, 3); assert.equal(spot.howls, 2);
});
test('a taken-down place stays down, and the business still goes live', async () => {
  await seed('spotAliases/groomer__G3', { removed: true }); const f = await founder(); const { id } = await newBusiness({ placeId: 'G3' });
  assert.deepEqual(await run(f, 'adminBusinessAction', { businessId: id, action: 'approve' }), { status: 'live', spotId: null, spotRemoved: true });
});
test('one live business per spot', async () => {
  const { f } = await live({ placeId: 'G4' }); const second = await newBusiness({ placeId: 'G4' });
  await refuses(run(f, 'adminBusinessAction', { businessId: second.id, action: 'approve' }), 'failed-precondition');
});
test('reject shows the reason, and sending again returns it to review', async () => {
  const f = await founder(); const { m, id } = await newBusiness();
  await run(f, 'adminBusinessAction', { businessId: id, action: 'reject', reason: 'Add your opening hours.' });
  assert.equal((await read(`businesses/${id}`)).rejectReason, 'Add your opening hours.'); await run(m, 'resubmitBusiness', { businessId: id });
  assert.equal((await read(`businesses/${id}`)).status, 'pending'); await refuses(run(f, 'adminBusinessAction', { businessId: id, action: 'restore' }), 'failed-precondition');
});
test('suspending unlinks the spot, cancels open requests, tells those owners and keeps confirmed ones', async () => {
  const { f, id, b } = await live(); await booking('r1', id); await booking('p1', id, { status: 'proposed' }); await booking('c1', id, { status: 'confirmed' });
  pushes.length = 0; await run(f, 'adminBusinessAction', { businessId: id, action: 'suspend' });
  assert.equal((await read(`spots/${b.spotId}`)).businessId, null); assert.equal((await read('bookings/r1')).status, 'cancelled'); assert.equal((await read('bookings/p1')).cancelledBy, 'founder');
  assert.equal((await read('bookings/c1')).status, 'confirmed'); assert.deepEqual(pushes.filter((p) => p.uid.startsWith('o_')).map((p) => p.uid).sort(), ['o_p1', 'o_r1']);
  await run(f, 'adminBusinessAction', { businessId: id, action: 'restore' }); assert.equal((await read(`spots/${b.spotId}`)).businessId, id);
});
test('the founder list shows who signed up, whether they will hear, and what has waited a day', async () => {
  const f = await founder(); const { m, id } = await newBusiness(); await seed(`users/${m}/private/push`, { fcmWebTokens: ['t'] });
  await booking('old1', id, { createdAtMs: clock.now - 25 * 3_600_000 }); await booking('new1', id, { createdAtMs: clock.now - 3_600_000 });
  const got = await run(f, 'adminBusinesses', {}); const row = got.pending.find((p) => p.business.id === id);
  assert.equal(row.managerName, 'Dana'); assert.equal(row.managerEmail, `${m}@example.com`); assert.equal(row.notificationsOn, true);
  assert.ok(got.waiting.some((w) => w.bookingId === 'old1') && !got.waiting.some((w) => w.bookingId === 'new1'));
});
```

- [ ] **Step 2: Run and see them fail** (Task 3's command; the new callables do not exist)
- [ ] **Step 3: Write `businessStore.ts`, the two callables and the `Spot` field in both copies; export the two triggers in `index.ts`**
- [ ] **Step 4: Run and pass**, plus `node --experimental-strip-types --no-warnings --test shared/serverMirrors.test.ts shared/spots.test.ts`
- [ ] **Step 5: Commit**

```bash
git add firebase/functions/src/business.ts firebase/functions/src/businessStore.ts firebase/functions/src/index.ts firebase/functions/src/spotRules.ts shared/spots.ts firebase/tests/functions/business.test.mjs
git commit -m "feat(booking): founder approves, rejects, suspends and restores a business"
```

---

### Task 7: Web: founder page

**Files:**
- Create: `web/app/admin/page.tsx`, `web/components/admin/AdminBusinesses.tsx`
- Modify: `web/lib/business.ts`

**Interfaces:**
- Consumes: `adminBusinesses`, `adminBusinessAction` (Task 6); `SignInGate`; the default export of `web/app/not-found.tsx`.
- Produces: `adminBusinesses(): Promise<AdminList>` and `adminBusinessAction(businessId, action, reason?)` in `web/lib/business.ts`.

Screen:
- Signed out: `SignInGate`. Signed in and the callable answers `permission-denied`: the not-found page's content. (The spec says not-found for everyone else; a signed-out founder arriving from a notification needs a way in, and the repository is public, so the address is no secret.)
- Metadata: `robots: { index: false, follow: false }`. Not linked from anywhere.
- "Waiting for review": name, category, city and state, phone, services and hours in a line each, who signed up (name, role, sign-in email), "Notifications on" or "Notifications off on their devices". Approve. Reject opens a reason box.
- After Approve: "Live." or, when `spotRemoved`, "Live, but this place was taken down from Sniff Spots, so it has no Book button there."
- "Live": each with Suspend, which asks once: "Suspend {name}? Waiting requests are cancelled and those owners are told." "Suspended": each with Bring back.
- "Waiting more than 24 hours": business, dog, service, when, and the business's phone as a `tel:` link.

- [ ] **Step 1: Build it**
- [ ] **Step 2:** `cd web && npm run lint --silent && npx tsc --noEmit` → no errors
- [ ] **Step 3: Browser check on the emulators.** Grant the founder first:

```bash
GDD_PROJECT_ID=demo-godoggydate FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node scripts/admin-grant.cjs --email=maple@example.com --confirm
```

Expect "Firebase project: demo-godoggydate" first. As maple, `/admin` lists Paws Test Grooming from Task 4; Approve moves it to Live. As pepper, `/admin` shows the not-found page. Signed out, it shows the sign-in. Reject and Suspend each show their second step.

- [ ] **Step 4: Commit**

```bash
git add web/app/admin web/components/admin web/lib/business.ts
git commit -m "feat(booking): founder page to review businesses"
```

---

### Task 8: Server: owners request a booking

**Files:**
- Create: `firebase/functions/src/bookings.ts`
- Modify: `firebase/functions/src/index.ts`, `firebase/tests/functions/business.test.mjs`

**Interfaces:**
- Consumes: `requireUid`, `cleanLine`, `claimDaily`, `spendDaily`, `quotaRef`, `SITE` from `./business`; `slotTimes`, `bookingWindow`, `startMs`, `expiryMs`, `isOpenStatus`, `formatBookingWhen`, `BUSINESS_LIMITS`, `BUSINESS_TEXT` from `./businessRules`; `isCompleteDog` from where `spots.ts` imports it.
- Produces:

```ts
export interface BookingDeps { db: FirebaseFirestore.Firestore; sendPushToUser: BusinessDeps['sendPushToUser']; sendOpsAlert: (text: string) => Promise<void>; now?: () => number; opsSecrets?: SpotDeps['opsSecrets'] }
export function makeBookingFunctions(deps: BookingDeps): { bookingSlots; requestBooking; dogBookings; /* Task 9: */ businessBookings; businessBookingAction; ownerBookingAction; /* Task 10: */ sweepBookings; runSweep };
```

| Callable | Request | Response |
|---|---|---|
| `bookingSlots` | `{ businessId, serviceId, teamMemberId: string \| null, date? }` | `{ date, firstDate, lastDate, times: string[] }` |
| `requestBooking` | `{ businessId, serviceId, teamMemberId: string \| null, localDate, localTime, dogId, firstName, phone?, note?, consent: true }` | `{ bookingId }` |
| `dogBookings` | `{ dogId, businessId? }` | `{ bookings: Array<Booking & { businessListed: boolean }> }` |

- A business that is not `live`: `failed-precondition`, "This business isn’t taking bookings right now." It carries no name, so a pending listing gives nothing away. A missing one: `not-found`.
- `bookingSlots`: signed in; spends `slotLookups`. The service must be active and `bookable`, else `failed-precondition`. `teamMemberId` is an active member or `null`. `date` defaults to `firstDate`. Busy spans are the business's `confirmed` bookings read with `where('businessId', '==', id)` and `startsAtMs` from the day's start minus `maxServiceMinutes` to the day's end.
- `requestBooking`: the caller is `dogId` or in that dog's `householdMemberIds`, else `permission-denied` (a missing dog too); the dog passes `isCompleteDog`, else `failed-precondition`; `consent === true`, else `failed-precondition`; the text fields pass `cleanLine`; the time is in `slotTimes(...)` for that date, else `failed-precondition` "That time isn’t open any more. Pick another."
- Then one transaction: read the caller's quota document and the caller's bookings (`where('ownerUid', '==', uid)`); the same dog, business and start already open → `already-exists`; five open with this business → `resource-exhausted` "You already have 5 requests waiting with {name}. Call them on {phone}."; `spendDaily` for `bookingRequests` with the message "You’ve sent 20 booking requests today. Try again tomorrow, or call {name} on {phone}."; create the booking as `requested` with `expiresAtMs: expiryMs(now, startsAtMs)`, the dog snapshot from the dog document and `consentAtMs: now`. The numbers in both messages come from `BUSINESS_LIMITS`.
- Spending inside that transaction is what makes a double tap safe: both taps write the same quota document, so the second runs after the first and finds its booking.
- It then tells each manager (the ids of the `businessManagers` documents whose `businessId` is this business): title "New booking request", body "{dog} · {service} · {when}", `data: { type: 'businessBooking', businessId, bookingId, link: SITE + '/business/manage?tab=bookings' }`.
- `dogBookings`: the caller is the dog's owner or a household member and gets every booking for the dog; anyone else gets only bookings they made for it. Open ones, and others that start within the last day or later. `businessListed` is whether that business is `live`.

- [ ] **Step 1: Write the failing tests** (append; add `makeBookingFunctions(shared)` to `server`)

```js
const DAY = '2027-03-02';                                       // the Tuesday after the clock's Monday
/** The uid of a real account with a finished dog, or with the dog given. */
const owner = async (profile) => (await member('Testville', profile)).uid;
const ask = (uid, x, over = {}) => run(uid, 'requestBooking', { businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null, localDate: DAY, localTime: '10:00', dogId: uid, firstName: 'Sam', consent: true, ...over });

test('slots come back for an open day with the window the app may offer', async () => {
  const x = await live(); const o = await owner();
  const got = await run(o, 'bookingSlots', { businessId: x.id, serviceId: x.b.services[0].id, teamMemberId: null, date: DAY });
  assert.equal(got.times[0], '09:00'); assert.equal(got.times.at(-1), '15:00'); assert.equal(got.times.length, 13); assert.equal(got.firstDate, '2027-03-01'); assert.equal(got.lastDate, '2027-05-30');
});
test('a pending or suspended business gives no slots and takes no request', async () => {
  const p = await newBusiness(); const o = await owner();
  await refuses(run(o, 'bookingSlots', { businessId: p.id, serviceId: p.b.services[0].id, teamMemberId: null }), 'failed-precondition');
  await refuses(ask(o, p), 'failed-precondition', /isn’t taking bookings right now/);
  const x = await live(); await run(x.f, 'adminBusinessAction', { businessId: x.id, action: 'suspend' }); await refuses(ask(o, x), 'failed-precondition', /isn’t taking bookings right now/);
});
test('a request is saved as requested, with consent, and the manager is told', async () => {
  const x = await live(); const o = await owner(); pushes.length = 0; const { bookingId } = await ask(o, x, { phone: '555-0199', note: 'Nervous with clippers.' });
  const b = await read(`bookings/${bookingId}`);
  assert.equal(b.status, 'requested'); assert.equal(b.startsAtMs, Date.parse('2027-03-02T16:00:00Z')); assert.equal(b.consentAtMs, clock.now); assert.equal(b.reminderId, null);
  assert.equal(b.expiresAtMs, Date.parse('2027-03-02T16:00:00Z')); assert.equal(b.dog.name, 'Mochi'); assert.equal(b.ownerPhone, '555-0199');
  assert.deepEqual(pushes.map((p) => [p.uid, p.data.link]), [[x.m, 'https://godoggydate.com/business/manage?tab=bookings']]);
  assert.equal((await list(`dogs/${o}/reminders`)).length, 0);
});
test('what a request needs', async () => {
  const x = await live(); const o = await owner();
  await refuses(ask(o, x, { consent: false }), 'failed-precondition'); await refuses(ask(o, x, { localTime: '10:15' }), 'failed-precondition');
  await refuses(ask(o, x, { localDate: '2027-03-01' }), 'failed-precondition'); await refuses(ask(o, x, { serviceId: x.b.services[1].id }), 'failed-precondition');
  await refuses(ask(o, x, { dogId: 'someone-else' }), 'permission-denied'); await refuses(ask(o, x, { note: BAD_WORD }), 'invalid-argument');
  await refuses(ask(await owner({ name: 'Bo' }), x), 'failed-precondition');                    // an unfinished dog profile
});
test('the missing hour on a spring-forward day is refused', async () => {
  const x = await live({ timeZone: 'America/New_York' }); await run(x.m, 'updateBusiness', { businessId: x.id, hours: [{ open: '01:00', close: '05:00' }, null, null, null, null, null, null] });
  await refuses(ask(await owner(), x, { localDate: '2027-03-14', localTime: '02:30' }), 'failed-precondition');
});
test('a household member books for the dog; a stranger sees none of it', async () => {
  const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; await seed(`dogs/${o}`, { ...(await read(`dogs/${o}`)), householdMemberIds: [h] });
  const { bookingId } = await ask(h, x, { dogId: o }); assert.equal((await read(`bookings/${bookingId}`)).ownerUid, h);
  assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings.length, 1); assert.equal((await run('stranger', 'dogBookings', { dogId: o })).bookings.length, 0);
});
test('a double tap makes one booking', async () => {
  const x = await live(); const o = await owner(); const got = await Promise.allSettled([ask(o, x), ask(o, x)]);
  assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1); assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings.length, 1);
});
test('five open requests with one business, with the phone number in the refusal', async () => {
  const x = await live(); const o = await owner(); for (const t of ['11:30', '12:00', '12:30', '13:00', '13:30']) await ask(o, x, { localTime: t });
  await refuses(ask(o, x, { localTime: '14:00' }), 'resource-exhausted', /555-0100/);
  const other = await live(); await ask(o, other);                 // another business is unaffected
});
test('twenty requests a day, with the phone number in the refusal', async () => {
  const x = await live(); const o = await owner(); await seed(`cityQuotas/${o}_${pushDayKey(clock.now)}`, { uid: o, day: pushDayKey(clock.now), bookingRequests: 20 });
  await refuses(ask(o, x), 'resource-exhausted', /555-0100/);
});
```

- [ ] **Step 2: Run and see them fail** (Task 3's command)
- [ ] **Step 3: Write the three callables in `bookings.ts`; export them in `index.ts`** with `makeBookingFunctions({ db, sendPushToUser, sendOpsAlert, opsSecrets: [opsAlertWebhookUrl] })`
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

```bash
git add firebase/functions/src/bookings.ts firebase/functions/src/index.ts firebase/tests/functions/business.test.mjs
git commit -m "feat(booking): owners see open times and request a booking"
```

---

### Task 9: Server: confirm, suggest, decline, cancel

**Files:**
- Modify: `firebase/functions/src/bookings.ts`, `firebase/functions/src/index.ts`, `firebase/tests/functions/business.test.mjs`

**Interfaces:**
- Consumes: `nextBookingStatus`, `isFree`, `reminderTypeFor` from `./businessRules`.
- Produces:

| Callable | Request | Response |
|---|---|---|
| `businessBookings` | `{ businessId }` | `{ bookings: Booking[] }` |
| `businessBookingAction` | `{ bookingId, action: 'confirm' \| 'decline' \| 'propose' \| 'cancel', teamMemberId?, localDate?, localTime?, message? }` | `{ status: BookingStatus }` |
| `ownerBookingAction` | `{ bookingId, action: 'accept' \| 'cancel' }` | `{ status: BookingStatus }` |

- `businessBookings`: managers of that business only (the caller's `businessManagers/{uid}` names it; `not-found` otherwise), whatever its status. Bookings with `startsAtMs` from 12 hours ago onward, soonest first, at most 300.
- Both action callables run in one transaction and take the new status from `nextBookingStatus`; `null` gives `failed-precondition` "That booking has changed. Refresh and try again."
- `confirm`, `propose` and `accept` also read and re-write `businesses/{businessId}/private/diary` (`{ updatedAtMs }`) in that transaction. Every change to a business's confirmed times then touches one document, so two of them never run side by side and the second sees the first's booking. Do not rely on the query alone for that.
- `confirm` and `propose` need the business to be `live`. `cancel` and `decline` work in any status.
- `confirm`: when the business has active team members, the booking's member (or `teamMemberId` when it has none) must be an active member, else `invalid-argument` "Pick who will take this booking." Refused with `failed-precondition` "{member, or You} already ha(s|ve) a booking then. Suggest another time." when `isFree` is false against the other confirmed bookings read in the same transaction (`businessId` equal, `startsAtMs` from the start minus `maxServiceMinutes` to the end). Refused once the start has passed.
- `propose`: `localDate` and `localTime` make a real instant (`startMs`) later than now and within `maxLeadDays`; the same team rule and clash check as `confirm`, so a proposed booking of a team business always has a member. Sets the new start, `expiresAtMs: expiryMs(now, start)`, `businessMessage`, and removes the reminder if the booking was confirmed.
- `ownerBookingAction`: the caller made the booking, is the dog's owner, or is in the dog's `householdMemberIds` now; otherwise `not-found`. `accept` re-checks the clash and, if taken, refuses with `failed-precondition` "That time was just taken. Cancel this one and pick another, or call {name} on {phone}." `cancel` is refused once the start has passed.
- On `confirmed`: write `dogs/{dogId}/reminders/booking_{bookingId}` `{ label: '{service} at {business}', type: reminderTypeFor(category), dueDate: new Date(startsAtMs), time: localTime, location: addressLine or name, timeZone, createdAt: new Date() }` and set `reminderId`. Leaving `confirmed`: delete it and set `reminderId: null`.
- Notifications. To the owner (the account that made the booking), `data: { type: 'booking', businessId, bookingId, link: SITE + '/app/business/' + businessId }`: confirmed, declined, new time suggested, cancelled by the business. To each manager, the `businessBooking` data from Task 8: owner cancelled, suggestion accepted, suggestion turned down (a cancel of a `proposed` booking).
- `decline`, `propose` and `cancel` take an optional `message` (`cleanLine`, 300) saved as `businessMessage`.

- [ ] **Step 1: Write the failing tests** (append)

```js
const act = (m, bookingId, action, over = {}) => run(m, 'businessBookingAction', { bookingId, action, ...over });
const mine = (o, bookingId, action) => run(o, 'ownerBookingAction', { bookingId, action });
const who = (x, name) => x.b.team.find((t) => t.name === name).id;
/** A live business, an owner and one request for 13:00 with that team member (or Anyone). */
async function requested(teamName, time = '13:00') { const x = await live(); const o = await owner(); const { bookingId } = await ask(o, x, { localTime: time, teamMemberId: teamName ? who(x, teamName) : null }); return { x, o, bookingId }; }

test('only the manager sees a business’s requests, with the owner’s details', async () => {
  const { x, o, bookingId } = await requested('Dana'); const got = await run(x.m, 'businessBookings', { businessId: x.id });
  assert.deepEqual(got.bookings.map((b) => [b.id, b.ownerFirstName]), [[bookingId, 'Sam']]);
  await refuses(run(o, 'businessBookings', { businessId: x.id }), 'not-found'); await refuses(act(o, bookingId, 'confirm'), 'not-found');
  const other = await live(); await refuses(act(other.m, bookingId, 'confirm'), 'not-found');
});
test('confirming adds the appointment to the dog’s reminders and tells the owner', async () => {
  const { x, o, bookingId } = await requested('Dana'); pushes.length = 0; assert.deepEqual(await act(x.m, bookingId, 'confirm'), { status: 'confirmed' });
  const r = await read(`dogs/${o}/reminders/booking_${bookingId}`);
  assert.equal(r.type, 'grooming'); assert.equal(r.label, 'Full groom at Paws Test Grooming'); assert.equal(r.time, '13:00'); assert.equal(r.timeZone, 'America/Chicago');
  assert.equal(r.dueDate.toMillis(), Date.parse('2027-03-02T19:00:00Z')); assert.equal((await read(`bookings/${bookingId}`)).reminderId, `booking_${bookingId}`);
  assert.deepEqual(pushes.map((p) => [p.uid, p.data.link]), [[o, `https://godoggydate.com/app/business/${x.id}`]]);
});
test('Anyone: the business must pick who, and the pick is saved', async () => {
  const { x, bookingId } = await requested(null); await refuses(act(x.m, bookingId, 'confirm'), 'invalid-argument', /Pick who/);
  await act(x.m, bookingId, 'confirm', { teamMemberId: who(x, 'Luis') }); assert.equal((await read(`bookings/${bookingId}`)).teamMemberName, 'Luis');
});
test('two overlapping confirms at once for one team member: exactly one wins', async () => {
  const x = await live(); const a = await ask(await owner(), x, { localTime: '13:00', teamMemberId: who(x, 'Dana') }), b = await ask(await owner(), x, { localTime: '14:00', teamMemberId: who(x, 'Dana') });
  const got = await Promise.allSettled([act(x.m, a.bookingId, 'confirm'), act(x.m, b.bookingId, 'confirm')]);
  assert.equal(got.filter((r) => r.status === 'fulfilled').length, 1); assert.equal(got.find((r) => r.status === 'rejected').reason.code, 'failed-precondition');
  const c = await ask(await owner(), x, { localTime: '13:00', teamMemberId: who(x, 'Luis') }); await act(x.m, c.bookingId, 'confirm');   // another member is free
});
test('a confirmed time is no longer offered for that member', async () => {
  const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); const q = { businessId: x.id, serviceId: x.b.services[0].id, date: DAY };
  assert.ok(!(await run(o, 'bookingSlots', { ...q, teamMemberId: who(x, 'Dana') })).times.includes('13:00')); assert.ok((await run(o, 'bookingSlots', { ...q, teamMemberId: null })).times.includes('13:00'));
});
test('decline, and nothing more can happen to it', async () => {
  const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'decline', { message: 'Fully booked that week.' });
  const b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'declined'); assert.equal(b.businessMessage, 'Fully booked that week.');
  await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition'); await refuses(mine(o, bookingId, 'cancel'), 'failed-precondition');
});
test('a suggested time waits for the owner, who can accept it', async () => {
  const { x, o, bookingId } = await requested('Dana'); pushes.length = 0; await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
  let b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'proposed'); assert.equal(b.localTime, '09:00'); assert.equal(b.expiresAtMs, Date.parse('2027-03-03T15:00:00Z'));
  assert.equal((await list(`dogs/${o}/reminders`)).length, 0); await refuses(act(x.m, bookingId, 'confirm'), 'failed-precondition');
  await mine(o, bookingId, 'accept'); b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'confirmed');
  assert.equal((await read(`dogs/${o}/reminders/booking_${bookingId}`)).time, '09:00'); assert.deepEqual([...new Set(pushes.map((p) => p.uid))].sort(), [o, x.m].sort());
});
test('moving a confirmed booking removes the reminder until the owner accepts', async () => {
  const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); await act(x.m, bookingId, 'propose', { localDate: '2027-03-03', localTime: '09:00' });
  assert.equal((await list(`dogs/${o}/reminders`)).length, 0); await mine(o, bookingId, 'cancel');
  const b = await read(`bookings/${bookingId}`); assert.equal(b.status, 'cancelled'); assert.equal(b.cancelledBy, 'owner');
});
test('either side cancels a confirmed booking, which removes the reminder; not after it starts', async () => {
  const a = await requested('Dana'); await act(a.x.m, a.bookingId, 'confirm'); pushes.length = 0; await mine(a.o, a.bookingId, 'cancel');
  assert.equal((await list(`dogs/${a.o}/reminders`)).length, 0); assert.deepEqual(pushes.map((p) => p.uid), [a.x.m]);
  const b = await requested('Dana'); await act(b.x.m, b.bookingId, 'confirm'); await act(b.x.m, b.bookingId, 'cancel'); assert.equal((await read(`bookings/${b.bookingId}`)).cancelledBy, 'business');
  const c = await requested('Dana'); await act(c.x.m, c.bookingId, 'confirm'); const t = clock.now; clock.now = Date.parse('2027-03-02T19:30:00Z');
  try { await refuses(mine(c.o, c.bookingId, 'cancel'), 'failed-precondition'); } finally { clock.now = t; }
});
test('the listing changes under an open request', async () => {
  const { x, bookingId } = await requested('Dana');
  await run(x.m, 'updateBusiness', { businessId: x.id, services: [], team: x.b.team.filter((t) => t.name === 'Luis'), hours: [null, null, null, null, null, null, null] });
  await refuses(act(x.m, bookingId, 'confirm'), 'invalid-argument', /Pick who/); await act(x.m, bookingId, 'confirm', { teamMemberId: who(x, 'Luis') });
  const b = await read(`bookings/${bookingId}`); assert.equal(b.serviceName, 'Full groom'); assert.equal(b.localTime, '13:00'); assert.equal(b.status, 'confirmed');
});
test('a member removed from the household keeps only what they booked', async () => {
  const x = await live(); const o = await owner(); const h = `h_${randomUUID()}`; const dog = await read(`dogs/${o}`); await seed(`dogs/${o}`, { ...dog, householdMemberIds: [h] });
  const theirs = await ask(h, x, { dogId: o, localTime: '13:00' }), owners = await ask(o, x, { localTime: '14:00' }); await seed(`dogs/${o}`, { ...dog, householdMemberIds: [] });
  assert.deepEqual((await run(h, 'dogBookings', { dogId: o })).bookings.map((b) => b.id), [theirs.bookingId]); await refuses(mine(h, owners.bookingId, 'cancel'), 'not-found');
});
```

- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Write the three callables; export them in `index.ts`**
- [ ] **Step 4: Run and pass**
- [ ] **Step 5: Commit**

```bash
git add firebase/functions/src/bookings.ts firebase/functions/src/index.ts firebase/tests/functions/business.test.mjs
git commit -m "feat(booking): businesses confirm, suggest a time, decline and cancel"
```

---

### Task 10: Server: expiry, the 24-hour nudge and account deletion

**Files:**
- Modify: `firebase/functions/src/bookings.ts`, `firebase/functions/src/businessStore.ts`, `firebase/functions/src/accountCleanup.ts`, `firebase/functions/src/index.ts` (`deleteAccount`, about line 1202), `scripts/admin-delete-user.cjs` (two preview lines), `firebase/tests/functions/business.test.mjs`

**Interfaces:**
- Consumes: `sweepAction` from `./businessRules`; `adminUids` from `./business`; `suspendBusiness` from `./businessStore`.
- Produces from `bookings.ts`: `runSweep(nowMs: number): Promise<{ expired: number; nudged: number }>` and `sweepBookings`, a `functions.pubsub.schedule('every 30 minutes')` trigger that calls it. Only `sweepBookings` is exported from `index.ts`, and it declares the ops secret in `runWith` as the other callers of `sendOpsAlert` do.
- Produces from `businessStore.ts`:

```ts
export async function removeUserBusinessData(db: FirebaseFirestore.Firestore, uid: string, nowMs: number, opts: { dryRun: boolean }):
  Promise<{ bookings: number; suspended: string[]; lostBookings: Booking[]; cancelledRequests: Booking[] }>;
```

- Produces in `accountCleanup.ts`: `AccountCleanupDeps.notify?: (uid: string, payload: { title: string; body: string; data: Record<string, string> }) => Promise<void>`, and `AccountCleanupReport.bookings: number` and `.businessesSuspended: number`.

Behaviour:
- `runSweep` reads every open booking (`where('status', 'in', ['requested', 'proposed'])`) and applies `sweepAction`. Comment it: `// shortcut: reads every open request; add an index on status and expiresAtMs when there are thousands.`
- `expire`: status `expired`; tell the owner "No answer from {business}", body "Call them on {phone} to book."
- `nudge`: set `nudgedAtMs`; tell each manager the request is still waiting, and each founder (`type: 'admin'`, link `/admin`). One `sendOpsAlert` per run that nudged anything, with the count.
- `removeUserBusinessData`: deletes every booking where `ownerUid` or `dogId` is the user, with its reminder; `lostBookings` are those that were open or confirmed and still ahead. For the business the user manages (their `businessManagers/{uid}` document names it): `suspendBusiness`, delete that `businessManagers/{uid}` document, delete `private/signup` and `private/diary`; `cancelledRequests` are what that cancelled. Deletes `admins/{uid}`. With `dryRun` it counts and writes nothing.
- `deleteUserData` calls it as one more best-effort step (`try` and `warn`, like its neighbours), passes its own `dryRun`, and when `deps.notify` is set tells the managers of each lost booking ("{dog}'s booking was cancelled", "The owner left GoDoggyDate.") and the owner of each cancelled request. `deleteAccount` in `index.ts` passes `notify: sendPushToUser`. The admin script passes none and prints the two new counts in its preview.

- [ ] **Step 1: Write the failing tests** (append; `deleteUserData` is loaded as in `spots.test.mjs`)

```js
const HOUR = 3_600_000;
const wipe = (uid, opts) => deleteUserData({ db: serverDb, bucket: { deleteFiles: async () => {} }, cleanupPackDays: async () => {}, notify: shared.sendPushToUser }, uid, opts);
async function later(ms, fn) { const t = clock.now; clock.now = t + ms; try { return await fn(clock.now); } finally { clock.now = t; } }

test('a request unanswered for 24 hours nudges the business and the founder, once', async () => {
  const x = await live(); const o = await owner(); const { bookingId } = await ask(o, x, { localDate: '2027-03-09', localTime: '10:00' });
  await later(25 * HOUR, async (now) => {
    pushes.length = alerts.length = 0; await server.runSweep(now); const first = pushes.map((p) => p.uid);
    assert.ok(first.includes(x.m) && first.includes(x.f) && !first.includes(o)); assert.equal(alerts.length, 1);
    assert.equal((await read(`bookings/${bookingId}`)).nudgedAtMs, now); pushes.length = 0; await server.runSweep(now);
    assert.ok(!pushes.some((p) => p.data.bookingId === bookingId));
  });
});
test('a request expires after 48 hours, or at its start if sooner, and the owner is told to call', async () => {
  const x = await live(); const o = await owner(); const far = await ask(o, x, { localDate: '2027-03-09', localTime: '10:00' }), near = await ask(o, x, { localTime: '13:00' });
  await later(28 * HOUR, async (now) => { /* 13:00 on the booking day */ await server.runSweep(now); assert.equal((await read(`bookings/${near.bookingId}`)).status, 'expired'); assert.equal((await read(`bookings/${far.bookingId}`)).status, 'requested'); });
  await later(49 * HOUR, async (now) => {
    pushes.length = 0; await server.runSweep(now); assert.equal((await read(`bookings/${far.bookingId}`)).status, 'expired');
    assert.ok(pushes.some((p) => p.uid === o && /555-0100/.test(p.body)));
  });
});
test('a confirmed booking is never swept', async () => {
  const { x, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm');
  await later(99 * HOUR, async (now) => { await server.runSweep(now); assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); });
});
test('deleting an owner removes their bookings and reminder and tells the business', async () => {
  const { x, o, bookingId } = await requested('Dana'); await act(x.m, bookingId, 'confirm'); pushes.length = 0;
  const preview = await wipe(o, { dryRun: true }); assert.equal(preview.bookings, 1); assert.equal((await read(`bookings/${bookingId}`)).status, 'confirmed'); assert.equal(pushes.length, 0);
  await wipe(o); assert.equal(await read(`bookings/${bookingId}`), undefined); assert.equal(await read(`dogs/${o}/reminders/booking_${bookingId}`), undefined);
  assert.deepEqual(pushes.map((p) => p.uid), [x.m]);
});
test('deleting a manager suspends the business, cancels open requests and tells those owners', async () => {
  const { x, o, bookingId } = await requested('Dana'); const kept = await ask(await owner(), x, { localTime: '11:30', teamMemberId: who(x, 'Luis') }); await act(x.m, kept.bookingId, 'confirm');
  pushes.length = 0; const report = await wipe(x.m); const b = await read(`businesses/${x.id}`);
  assert.equal(report.businessesSuspended, 1); assert.equal(b.status, 'suspended'); assert.equal(await read(`businessManagers/${x.m}`), undefined); assert.equal(await read(`businesses/${x.id}/private/signup`), undefined);
  assert.equal((await read(`spots/${x.b.spotId}`)).businessId, null); assert.equal((await read(`bookings/${bookingId}`)).status, 'cancelled');
  assert.equal((await read(`bookings/${kept.bookingId}`)).status, 'confirmed'); assert.deepEqual(pushes.map((p) => p.uid), [o]);
  assert.equal((await run(o, 'dogBookings', { dogId: o })).bookings[0].businessListed, false);
});
test('deleting a founder removes the founder record', async () => { const f = await founder(); await wipe(f); assert.equal(await read(`admins/${f}`), undefined); });
```

- [ ] **Step 2: Run and see them fail**
- [ ] **Step 3: Write the sweep, `removeUserBusinessData`, the `deleteUserData` step and the script's two lines; export `sweepBookings`; pass `notify` in `deleteAccount`**
- [ ] **Step 4: Run and pass.** Run every callable test file, since `accountCleanup.ts` is shared: `npx --yes firebase-tools@13 emulators:exec --only auth,firestore,functions --project demo-godoggydate "npm --prefix firebase/tests run test:functions"`
- [ ] **Step 5: Commit**

```bash
git add firebase/functions/src/bookings.ts firebase/functions/src/businessStore.ts firebase/functions/src/accountCleanup.ts firebase/functions/src/index.ts scripts/admin-delete-user.cjs firebase/tests/functions/business.test.mjs
git commit -m "feat(booking): requests expire, a day's wait is flagged, deletion cleans up"
```

---

### Task 11: Web: booking as an owner

**Files:**
- Create: `web/app/app/business/[id]/page.tsx`, `web/components/business/BookingRequest.tsx`, `web/components/business/MyBookings.tsx`, `web/components/DogBookings.tsx`
- Modify: `web/lib/business.ts`, `web/components/spots/SpotPlace.tsx` (after `VoteButton`, about line 77), `web/components/spots/SpotPoll.tsx` (in `SpotCard`), `web/app/app/profile/page.tsx` (above each `RemindersSection`, about lines 805 and 1032)

**Interfaces:**
- Consumes: `bookingSlots`, `requestBooking`, `dogBookings`, `ownerBookingAction` (Tasks 8 and 9); `watchBusiness` (Task 4); `getUserDogProfile`, `isProfileComplete` from `web/lib/auth.ts`; `getHouseholdDogsForUser` from `web/lib/household.ts`; `formatBookingWhen`, `formatFromPrice`, `BUSINESS_TEXT` from `shared/business.ts`.
- Produces in `web/lib/business.ts`: wrappers for those four callables, and `bookingDogFor(uid): Promise<{ dogId: string; name: string } | null>` (the caller's own finished dog, else their first household dog).
- Produces: `DogBookings({ dogId }: { dogId: string })`.

Screens:
- `/app/business/[id]`: the business's name, about, hours, address and phone (a `tel:` link). `watchBusiness` gives `null`: "This business isn't taking bookings right now." and, below it, the caller's bookings with it if any.
- `MyBookings`: the caller's bookings with this business from `dogBookings({ dogId, businessId })`, re-read on focus and after each action. `requested`: "Waiting for {business} to confirm" with Cancel request. `proposed`: "{business} suggested {when}", their message, Accept and No thanks. `confirmed`: "Confirmed · {when}" with Cancel booking, or "Done" with no button once its start has passed. `declined`: "{business} couldn't take this one" and their message. `expired`: "No answer. Call {business} on {phone}." `cancelled` by the business or the founder: one line saying so. When `businessListed` is false: "{business} is no longer listed here."
- `BookingRequest`: "Booking for {dog}", no picker. Services as buttons with length and `formatFromPrice`; a "Call us" service shows the phone instead of a form. Then team member or "Anyone" (hidden with no active team), a date input bounded by `firstDate` and `lastDate` from the server, times as buttons from `bookingSlots`, first name, optional phone ("so they can call when {dog} is ready"), optional note, and the required tick "Share {dog}'s profile and these details with {business}". The button reads "Request {day} {time}". After sending: "Waiting for {business} to confirm". A `resource-exhausted` or `failed-precondition` message from the server is shown as it comes, since it carries the phone number.
- When the device's time zone is not the business's: "Times are {business}'s local time ({timeZone})."
- Spot page: when `spot.businessId` is set, a "Book" button linking to `/app/business/{businessId}`. Spot list rows: a small "Bookable" tag.
- `DogBookings` on the profile: upcoming `requested`, `proposed` and `confirmed` bookings for the dog, each "{service} · {business}", `formatBookingWhen`, and Waiting, New time or Confirmed, linking to the business page. Renders nothing when there are none. The reminders list itself is unchanged: a confirmed booking also shows there as its appointment.

- [ ] **Step 1: Build it**
- [ ] **Step 2:** `cd web && npm run lint --silent && npx tsc --noEmit` → no errors. `grep -rn "BUSINESS_LIMITS" web --include='*.ts' --include='*.tsx' --exclude-dir=node_modules` → no output.
- [ ] **Step 3: Browser check on the emulators**, with Paws Test Grooming live from Task 7

1. As pepper, open the Sniff Spot for FAKE Test Groomer: it has a Book button, and its row in the list says Bookable.
2. Book: pick Full groom, Anyone, the next open day and a time. The Request button stays disabled until the box is ticked. Send. The page says "Waiting for Paws Test Grooming to confirm".
3. Pepper's profile lists the booking as Waiting. Cancel request removes it.
4. A "Call us" service shows the phone number and no form.
5. At 375 px wide the time buttons wrap and every control is at least 44 px tall.

- [ ] **Step 4: Commit**

```bash
git add web/app/app/business web/components/business web/components/DogBookings.tsx web/lib/business.ts web/components/spots/SpotPlace.tsx web/components/spots/SpotPoll.tsx web/app/app/profile/page.tsx
git commit -m "feat(booking): owners request, track and cancel a booking on the web"
```

---

### Task 12: Web: Bookings tab

**Files:**
- Create: `web/components/business/BusinessBookings.tsx`
- Modify: `web/lib/business.ts`, `web/app/business/manage/page.tsx`

**Interfaces:**
- Consumes: `businessBookings`, `businessBookingAction` (Task 9).
- Produces: `BusinessBookings({ business, onCount }: { business: Business; onCount: (newRequests: number) => void })`.

Screen:
- Re-reads on open, on focus, after each action, and every 60 seconds while the page is visible. Since Task 4b a booking notification shows even with the page in front; the list still re-reads so it is never stale.
- "New requests ({n})" first, the count also on the tab. Each card: the dog's first photo and temperament tags read live from `dogs/{dogId}`, the snapshot (name, breed, size, age), the owner's first name, phone as a `tel:` link, note, service, `formatBookingWhen`, and the team member or "Anyone". Care notes are not shown: they stay private to the household.
- Confirm (with "Who will take it?" when the business has a team and the request says Anyone), Suggest another time (date, time, the same "Who will take it?" when needed, optional message), Decline (optional message).
- "Waiting for the owner": `proposed` bookings, each with Cancel.
- "Confirmed", grouped by day: each with Suggest another time and Cancel. Cancel asks once. One whose start has passed reads "Done" and has no buttons.
- A refusal from the server shows on the card as it comes ("Dana already has a booking then. Suggest another time.").
- A suspended business sees its confirmed bookings and a line: "Your listing is paused. Bookings you confirmed are still on."

- [ ] **Step 1: Build it**
- [ ] **Step 2:** `cd web && npm run lint --silent && npx tsc --noEmit` → no errors
- [ ] **Step 3: Browser check on the emulators.** As pepper, request a booking. As biscuit, the tab shows "Bookings (1)" within a minute. Confirm it, picking Dana: it moves to Confirmed. As pepper, the profile shows it Confirmed and the reminders list has "Full groom at Paws Test Grooming". As biscuit, Suggest another time; as pepper, Accept. Request a second booking at an overlapping time for Dana and confirm it: the card shows the clash message.
- [ ] **Step 4: Commit**

```bash
git add web/components/business/BusinessBookings.tsx web/lib/business.ts web/app/business/manage/page.tsx
git commit -m "feat(booking): businesses answer requests from the Bookings tab"
```

---

### Task 13: Web: public page, return after sign-up, legal wording

**Files:**
- Create: `web/lib/businessPublic.ts`, `web/app/b/[id]/page.tsx`, `web/components/business/BusinessBookCta.tsx`, `web/lib/businessPending.ts`, `web/e2e/business-public.spec.ts`
- Modify: `web/app/page.tsx` (about line 53), `web/app/app/page.tsx` (about line 256), `web/app/privacy/page.tsx`, `web/app/terms/page.tsx`

**Interfaces:**
- Produces:

```ts
// web/lib/businessPublic.ts, server only, Admin SDK, strict allowlist like packDayPublic.ts
export interface PublicBusiness { id: string; name: string; category: PlaceCategory; about: string; phone: string; addressLine: string; city: string; state: string; timeZone: string; hours: WeekHours;
  services: Array<Pick<BusinessService, 'name' | 'minutes' | 'priceFromCents' | 'bookable'>> }
export async function loadPublicBusiness(id: string): Promise<PublicBusiness | null>;   // null unless status is 'live'; active services only; never team or ids of services (the listing holds no account id)
// web/lib/businessPending.ts, a copy of packDayPending.ts under its own key
export function setPendingBusiness(businessId: string): void;
export function takePendingBusiness(): string | null;
```

- `/b/[id]`: `export const dynamic = 'force-dynamic'`; `notFound()` when the loader returns null. Name, category label, about, services with `formatFromPrice` and "Book" or "Call us", hours, phone, address, and "Book in GoDoggyDate". Metadata: the business's name as title, `robots: { index: true, follow: true }`. No logo and no "partner" wording.
- `BusinessBookCta({ businessId })`: `setPendingBusiness(businessId)` then `router.push('/app/business/' + businessId)`, as `PackDayJoinCta` does.
- The two places that read `takePendingPackDay()` also read `takePendingBusiness()` and go to `/app/business/{id}` when there is no pending Pack Day.
- Legal wording. This is a draft for the founder to approve before it ships, and it is not legal advice. If the iPhone app carries its own copy of either page, change that copy too. The Task 5 fix wave already added the business-listing wording: terms `Business listings:` (`id="business-listings"`, linked from the sign-up form) with a plain-English bullet, and privacy `If you list a business:`. Extend those, never duplicate them. Below, add only what is new.

Privacy page, new section "Booking with a business":
> When you ask a business on GoDoggyDate for an appointment, we share with that business your dog's name, breed, size and age, your first name, the time you asked for, and the phone number and note if you add them. We share them only after you tick the box on the booking form, and only with the business you chose. If you delete your account, your bookings are deleted and the business is told the booking is cancelled.
>
> (Already covered by `If you list a business:` from the Task 5 fix wave. Extend that paragraph instead of adding this one: say that the listing's public page can be seen by anyone with the link, and, once Task 10 is built, that deleting your account removes the listing.)

Terms page, new section "Bookings and business listings":
> A booking request is a request. It is booked only when the business confirms it. You pay the business directly. GoDoggyDate is not a party to the service and is not responsible for it. Cancel in the app before your appointment starts, or call the business.
>
> (Already in the terms as `Business listings:`. Only append this sentence to it:) Use owners' details only to provide the service they booked.

- [ ] **Step 1: Write the failing browser test** (`web/e2e/business-public.spec.ts`, seeding through the Firestore emulator as `public-pages-auth.spec.ts` does)

```ts
test('a live business has a public page; a pending one does not', async ({ page, request }) => {
  await seedBusiness(request, 'e2elive', 'live'); await seedBusiness(request, 'e2epending', 'pending');   // name 'Paws Test Grooming', one bookable service at 7500
  await page.goto('/b/e2elive');
  await expect(page.getByRole('heading', { name: 'Paws Test Grooming' })).toBeVisible();
  await expect(page.getByText('from $75')).toBeVisible(); await expect(page.getByRole('button', { name: 'Book in GoDoggyDate' })).toBeVisible();
  expect((await page.goto('/b/e2epending'))?.status()).toBe(404);
  expect(await page.content()).not.toContain('e2emanager');   // seedBusiness also writes businessManagers/e2emanager; the page must never show an account id
});
```

- [ ] **Step 2: Run and see it fail:** `cd web && npm run test:e2e -- business-public` (with the emulators and `dev:emulators` running, as the existing spec needs) → fails with a 404 on `/b/e2elive`
- [ ] **Step 3: Build the page, the loader, the button, the pending helper and the two redirects; add the legal sections**
- [ ] **Step 4: Run and pass**, then `npm run lint --silent && npx tsc --noEmit`
- [ ] **Step 5: Browser check.** Signed out, open `/b/{id}` for the live business, tap "Book in GoDoggyDate", sign in as `newbie@example.com`, finish the dog profile: you land on the business's booking page.
- [ ] **Step 6: Commit**

```bash
git add web/lib/businessPublic.ts web/lib/businessPending.ts web/app/b web/components/business/BusinessBookCta.tsx web/e2e/business-public.spec.ts web/app/page.tsx web/app/app/page.tsx web/app/privacy/page.tsx web/app/terms/page.tsx
git commit -m "feat(booking): public business page and the wording for sharing with businesses"
```

---

### Task 14: iPhone: booking as an owner

**Files:**
- Create: `mobile/lib/business.ts`, `mobile/app/business/[id].tsx`, `mobile/components/business/BookingRequest.tsx`, `mobile/components/business/MyBookings.tsx`, `mobile/components/DogBookings.tsx`, `mobile/lib/pushRoutes.ts`, `mobile/lib/pushRoutes.test.ts`
- Modify: `mobile/lib/push.ts` (move `routeForNotification` and `stringField` into `pushRoutes.ts`, re-export), `mobile/app/_layout.tsx` (the tap listener, about line 63), `mobile/lib/spots.ts` (`toSpot` keeps `businessId`), `mobile/app/places/[id].tsx` (a Book button after Directions), `mobile/components/spots/SpotPoll.tsx` (the tag), `mobile/app/(tabs)/profile.tsx` (about line 725) and `mobile/app/household/index.tsx` (about line 148) (`DogBookings` above `RemindersSection`)

**Interfaces:**
- Consumes: the same four callables as Task 11; `useSession()` (`user`, `profile`, `householdDogs`); the kit in `mobile/components/pack/kit.tsx` (`Paper`, `PinkButton`, `PaperButton`, `Slip`, `Tag`, `BackHeader`, `Heading`).
- Produces from `mobile/lib/business.ts` (wrappers follow `mobile/lib/spots.ts`): `getBusiness(businessId): Promise<Business | null>`, `bookingSlots`, `requestBooking`, `dogBookings`, `ownerBookingAction`.
- Produces from `mobile/lib/pushRoutes.ts`: `routeForNotification(data): string | null`, unchanged for existing types, plus `booking` → `/business/{businessId}` (null without one), and `businessBooking` or `admin` → `data.link` when it starts with `https://godoggydate.com/`, else null.

Screens match Task 11's wording and states, built from the kit. The date uses the control `mobile/components/RemindersSection.tsx` uses. `_layout.tsx`: a route that starts with `https://` is opened at once with `Linking.openURL`, whether or not a profile is finished; every other route keeps today's path.

- [ ] **Step 1: Write the failing test** (`mobile/lib/pushRoutes.test.ts`, in the style of `tourTargets.test.ts`)

```ts
test('existing routes are unchanged', () => { assert.equal(routeForNotification({ type: 'packday', eventId: 'e1' }), '/pack/e1'); assert.equal(routeForNotification({ type: 'reminder' }), '/(tabs)/profile'); });
test('a booking opens the business', () => { assert.equal(routeForNotification({ type: 'booking', businessId: 'b1' }), '/business/b1'); assert.equal(routeForNotification({ type: 'booking' }), null); });
test('business and founder notifications open the website, and only this site', () => {
  assert.equal(routeForNotification({ type: 'businessBooking', link: 'https://godoggydate.com/business/manage?tab=bookings' }), 'https://godoggydate.com/business/manage?tab=bookings');
  assert.equal(routeForNotification({ type: 'admin', link: 'https://godoggydate.com/admin' }), 'https://godoggydate.com/admin');
  assert.equal(routeForNotification({ type: 'admin', link: 'https://example.com/admin' }), null);
  assert.equal(routeForNotification({ type: 'admin', link: 'https://godoggydate.com.example.com/' }), null);
});
```

- [ ] **Step 2: Run and see it fail:** `cd mobile && node --experimental-strip-types --no-warnings --test lib/pushRoutes.test.ts` → module not found
- [ ] **Step 3: Build the files above**
- [ ] **Step 4: Run and pass:** `cd mobile && node --experimental-strip-types --no-warnings --test lib/*.test.ts && npm run lint --silent && npm run typecheck` and `grep -rn "BUSINESS_LIMITS" mobile --include='*.ts' --include='*.tsx' --exclude-dir=node_modules` → no output
- [ ] **Step 5: Simulator check on the emulators** (`TESTING-LOCAL.md` section 7, step 4). As pepper: the FAKE Test Groomer spot has Book; request a time; the profile lists it as Waiting; after biscuit confirms on the website, pull to refresh shows Confirmed and the reminder.
- [ ] **Step 6: Commit**

```bash
git add mobile/lib/business.ts mobile/lib/pushRoutes.ts mobile/lib/pushRoutes.test.ts mobile/lib/push.ts mobile/lib/spots.ts mobile/app/business mobile/app/_layout.tsx mobile/app/places mobile/components/business mobile/components/DogBookings.tsx mobile/components/spots/SpotPoll.tsx "mobile/app/(tabs)/profile.tsx" mobile/app/household/index.tsx
git commit -m "feat(booking): owners book from the iPhone app"
```

---

### Task 15: Whole flow, review, release

**Files:**
- Modify: `TESTING-LOCAL.md` (a short section on the business flow and the founder grant), `PRODUCTION-LAUNCH-CHECKS.md` (the release steps below)

- [ ] **Step 1: Every check passes**: shared tests, mobile helper tests, rules tests, all callable tests, `npm run lint`, `npx tsc --noEmit`, `npm run test:e2e` and `npm run build` in `web/` (restart `next dev` afterwards), `npm run lint` and `npm run typecheck` in `mobile/`, `npm run build` in `firebase/functions/`.
- [ ] **Step 2: The spec's done flow on fresh emulators, start to finish, in the browser.** Seed, grant maple, then: biscuit signs up Paws Test Grooming and sets it up; maple approves at `/admin`; pepper books from the Sniff Spot; biscuit confirms; pepper sees Confirmed and the reminder. The notification at each step is proved by the callable tests, since the emulators deliver no push.
- [ ] **Step 3: Independent review (Opus)** of the whole branch against the spec's anti-goals and this plan's Review Focus: who can read an owner's details, whether anything unapproved is bookable, whether any path shows a time as booked before it is confirmed. Fix what it finds and re-run Step 1.
- [ ] **Step 4: Hand the founder the release list and wait for the go-ahead**

1. Approve the privacy and terms wording from Task 13.
2. Push and merge. Deploy in the order in `PRODUCTION-LAUNCH-CHECKS.md`: indexes (wait until built), functions, rules, then the website.
3. If Task 5 did not already do it: grant the founder, and have the pilot business sign up and send itself a test notification.
4. Approve the pilot at `/admin`, make one real booking with a second account, confirm it.
5. Submit the iPhone build. Until it is approved, owners book on the website.

- [ ] **Step 5: Commit the two docs**

```bash
git add TESTING-LOCAL.md PRODUCTION-LAUNCH-CHECKS.md
git commit -m "docs: testing and release steps for business booking"
```

---

## Calls made in this plan (check these)

- The business types its city and state at sign-up. The Sniff Spot needs a city, and Apple's address may not be stored.
- A live listing's name, city and state are fixed; the business asks the founder to change them. This stops a listing renaming itself into another brand after approval.
- The business ticks "I'm authorized to act for this business" at sign-up. The terms version is not bumped, so existing members are not asked to accept again.
- `/admin` shows a sign-in to someone signed out and not-found to a signed-in non-founder.
- A confirmed booking appears twice on the dog's profile: in the bookings list as Confirmed, and in reminders as the appointment. The reminders code is untouched.
- A booking's notifications go to whoever made it. A household member's booking does not also notify the dog's owner.
- The manager sees the dog's public profile and the owner's note. Care notes are not shared.
- A suggested time may fall outside the listed hours; the business knows its own diary.
- The public page is not added to the sitemap. Search engines may still index it.
- The admin delete script cleans up bookings without sending notifications.
