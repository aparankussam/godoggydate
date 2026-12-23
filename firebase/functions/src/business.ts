// Businesses: a pet business signs itself up, sets up its listing and tests its
// notifications, and a founder reviews it and can correct it. Every write is here or in
// ./businessStore; firestore.rules lets clients write none of these and read only
// live listings and their own business. Only a founder's action makes a
// business live or takes it off.
//
//   businesses/{id}                  the listing, `pending` until a founder approves it; holds no account id
//   businesses/{id}/private/signup   who signed up: { uid, name, role, createdAtMs }
//   businessManagers/{uid}           who manages what: { businessId, createdAtMs }; one per account
//   admins/{uid}                     founders (scripts/admin-grant.cjs)
//
// Daily limits are counted in cityQuotas/{uid}_{day}, the document spots.ts
// counts in. Apple Place IDs are the only thing kept from Apple; the name,
// phone, city and state are what the business typed.

import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import * as functions from 'firebase-functions';
import {
  BUSINESS_LIMITS, BUSINESS_TEXT, isBusinessCategory, isOpenStatus, isPhone, validateHours, validateServices, validateTeam,
} from './businessRules';
import type { Booking, BookingStatus, Business, BusinessStatus } from './businessRules';
import { cancelledNotices, managersOf, suspendBusiness } from './businessStore';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import { isSafeDocId } from './moderation';
import { pushDayKey } from './notifyLimit';
import { placeCityKey } from './placeKeys';
import type { PlaceCategory } from './placeKeys';
import { isTimeZone } from './reminderSchedule';
import type { SpotDeps } from './spots';

const HttpsError = functions.https.HttpsError;

export const SITE = 'https://godoggydate.com';
export type BusinessQuota = 'businessSignups' | 'slotLookups' | 'testPushes' | 'bookingRequests';

const LIMIT_MESSAGE = 'You’ve reached today’s limit for that. Try again tomorrow.';
export const NOT_FOUND = 'We couldn’t find that business.';
const FIXED = 'Your business name, city and state can’t be changed here once you’re listed. Ask GoDoggyDate to change them.';
/** What the notification about a founder's edit calls each field. */
const FIELD_NAMES: Record<string, string> = {
  name: 'business name', category: 'kind of business', about: 'description', phone: 'phone number', addressLine: 'address',
  city: 'city', state: 'state', timeZone: 'time zone', hours: 'opening hours', services: 'services', team: 'team',
};
/** The status each founder action starts from; from any other it is refused. */
const ACTION_FROM = new Map<unknown, BusinessStatus>([['approve', 'pending'], ['reject', 'pending'], ['suspend', 'live'], ['restore', 'suspended']]);
const moved = () => new HttpsError('failed-precondition', 'That listing has changed. Check it, then try again.');
const editedMeanwhile = () => new HttpsError('failed-precondition', 'This listing changed while you had it open, so this wasn’t saved. Check it and try again.');

/** A coming booking as a founder sees it. The owner's name, phone and note were given to the business only. */
export interface AdminBooking { id: string; dogName: string; serviceName: string; localDate: string; localTime: string; status: BookingStatus; createdAtMs: number }
export interface AdminBusiness {
  business: Business; managerName: string; managerRole: string; managerEmail: string | null; notificationsOn: boolean; bookings: AdminBooking[];
}

export interface BusinessDeps {
  db: FirebaseFirestore.Firestore;
  verifyPlace: (data: unknown) => Promise<{ ids: string[] }>;
  linkSpot: (category: PlaceCategory, cityKey: string, placeIds: string[]) => Promise<{ spotId: string } | { removed: true }>;
  sendPushToUser: (uid: string, payload: { title: string; body: string; data: Record<string, string> }) => Promise<void>;
  sendOpsAlert: (text: string) => Promise<void>;
  managerEmail: (uid: string) => Promise<string | null>;
  isActiveUser: (uid: string) => Promise<boolean>;   // false once the account is deleted or banned
  now?: () => number;                       // tests set the clock; defaults to Date.now
  appleSecrets?: SpotDeps['appleSecrets']; opsSecrets?: SpotDeps['opsSecrets'];
}

export function requireUid(context: functions.https.CallableContext): string {
  const uid = context.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

/** Whatever the client sent, as something safe to read fields from. */
export const asRecord = (data: unknown): Record<string, unknown> =>
  (typeof data === 'object' && data !== null && !Array.isArray(data) ? data as Record<string, unknown> : {});

/** A notification that may fail without failing the call it follows: what it tells of is already saved. */
export async function bestEffort(what: string, send: () => Promise<unknown>): Promise<void> {
  try { await send(); } catch (error) { console.error(`${what} failed`, { error: (error as Error).message }); }
}

/** One line of listing text: control characters and line breaks become a space, runs of space collapse. Too long is refused, never cut. */
export function cleanLine(value: unknown, label: string, max: number, required: boolean): string {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new HttpsError('invalid-argument', `Check ${label}.`);
  // eslint-disable-next-line no-control-regex
  const text = (value ?? '').toString().replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text && required) throw new HttpsError('invalid-argument', `Add ${label}.`);
  if (text.length > max) throw new HttpsError('invalid-argument', `Keep ${label} to ${max} characters.`);
  if (!checkContent(text).ok) throw new HttpsError('invalid-argument', CONTENT_FILTER_MESSAGE);
  return text;
}

export const quotaRef = (db: FirebaseFirestore.Firestore, uid: string, nowMs: number) => db.doc(`cityQuotas/${uid}_${pushDayKey(nowMs)}`);

/** Counts one use against today's limit inside a transaction that read `quota`. */
export function spendDaily(
  tx: FirebaseFirestore.Transaction, quota: FirebaseFirestore.DocumentSnapshot, uid: string, field: BusinessQuota,
  limit: number, nowMs: number, message = LIMIT_MESSAGE,
): void {
  const used = Number(quota.get(field) ?? 0);
  if (used + 1 > limit) throw new HttpsError('resource-exhausted', message);
  tx.set(quota.ref, { uid, day: pushDayKey(nowMs), [field]: used + 1 }, { merge: true });
}

export const claimDaily = (
  db: FirebaseFirestore.Firestore, uid: string, field: BusinessQuota, limit: number, nowMs: number, message?: string,
): Promise<void> => db.runTransaction(async (tx) => spendDaily(tx, await tx.get(quotaRef(db, uid, nowMs)), uid, field, limit, nowMs, message));

export async function adminUids(db: FirebaseFirestore.Firestore): Promise<string[]> {
  return (await db.collection('admins').get()).docs.map((d) => d.id);
}

/** A short id that is not in `taken`; adds it there. */
function freshId(taken: Set<string>): string {
  let id: string;
  do id = randomUUID().replace(/-/g, '').slice(0, 12); while (taken.has(id));
  taken.add(id);
  return id;
}

/** Keeps the ids already stored, gives every other entry a new one. A manager never picks an id. */
function withIds<T extends { id: string }>(sent: T[], stored: unknown): T[] {
  const taken = new Set<string>((Array.isArray(stored) ? stored : []).map((e: { id?: unknown }) => e?.id).filter((id): id is string => typeof id === 'string'));
  const kept = new Set(taken);
  return sent.map((e) => (kept.has(e.id) ? e : { ...e, id: freshId(taken) }));
}

/** The state as a two-letter code, which is how member profiles store it, so the city key matches theirs. */
function cleanState(value: unknown): string {
  const state = cleanLine(value, 'your state', BUSINESS_TEXT.state, true);
  // shortcut: any two letters pass because a founder reviews each sign-up; check against the US state list if sign-ups ever go live unreviewed
  if (!/^[A-Za-z]{2}$/.test(state)) throw new HttpsError('invalid-argument', 'Pick your state from the list.');
  return state.toUpperCase();
}

/** A number shown as a call link, so it has to be one that can be dialled. '' only when it isn't required. */
export function cleanPhone(value: unknown, required = true): string {
  const phone = cleanLine(value, 'a phone number', BUSINESS_TEXT.phone, required);
  if (phone && !isPhone(phone)) throw new HttpsError('invalid-argument', 'Enter a phone number people can call, like 512-555-0142.');
  return phone;
}

export function makeBusinessFunctions(deps: BusinessDeps) {
  const { db, verifyPlace, linkSpot, sendPushToUser, sendOpsAlert } = deps;
  const now = deps.now ?? Date.now;
  const secrets = [...(deps.appleSecrets ?? []), ...(deps.opsSecrets ?? [])].map((s) => s.name);

  /** Reads the caller's pointer and the business in this transaction. Both must be there and agree; a stranger can't tell which one is missing. */
  async function managed(tx: FirebaseFirestore.Transaction, uid: string, businessId: string) {
    const ref = db.doc(`businesses/${businessId}`);
    const [pointer, snap] = await Promise.all([tx.get(db.doc(`businessManagers/${uid}`)), tx.get(ref)]);
    const stored = snap.data();
    if (pointer.get('businessId') !== businessId || !stored) throw new HttpsError('not-found', NOT_FOUND);
    return { ref, stored };
  }

  const requireBusinessId = (value: unknown): string => {
    if (!isSafeDocId(value)) throw new HttpsError('invalid-argument', 'Invalid request.');
    return value;
  };

  /** Whether sendPushToUser has anywhere to send: with no token it returns quietly. */
  async function hasPushDevice(uid: string): Promise<boolean> {
    const tokens = (await db.doc(`users/${uid}/private/push`).get()).data();
    return [tokens?.expoPushTokens, tokens?.fcmWebTokens].some((t) => Array.isArray(t) && t.some(Boolean));
  }

  /** Tells every founder, and the ops channel, about a listing waiting for review. */
  async function tellFounders(businessId: string, b: { name: string; category: string; city: string; state: string }) {
    let founders: string[] = [];
    await bestEffort('business review: reading founders', async () => { founders = await adminUids(db); });
    await Promise.all([
      // The push goes to a founder's own device as plain text; the chat alert is ids only: what a stranger typed stays in Firestore.
      ...founders.map((f) => bestEffort('business review push', () => sendPushToUser(f, {
        title: 'New business to review', body: `${b.name} · ${b.city}, ${b.state}`, data: { type: 'admin', link: `${SITE}/admin` },
      }))),
      bestEffort('business review alert', () => sendOpsAlert(`New business to review: businesses/${businessId} (${b.category}). ${SITE}/admin`)),
    ]);
  }

  const createBusiness = functions.runWith({ secrets }).https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const provider = (context.auth?.token as { firebase?: { sign_in_provider?: string } } | undefined)?.firebase?.sign_in_provider;
    if (provider !== 'google.com' && provider !== 'apple.com') {
      throw new HttpsError('failed-precondition', 'Sign in with Google or Apple to list your business.');
    }
    if (!await deps.isActiveUser(uid)) throw new HttpsError('permission-denied', 'This account can’t list a business.');
    if (d.agree !== true) throw new HttpsError('failed-precondition', 'Agree to the business terms to continue.');
    if (!isBusinessCategory(d.category)) throw new HttpsError('invalid-argument', 'Pick a category.');
    if (!isTimeZone(d.timeZone)) throw new HttpsError('invalid-argument', 'Pick your time zone.');
    const category = d.category;
    const timeZone = d.timeZone;
    const fields = {
      name: cleanLine(d.name, 'your business name', BUSINESS_TEXT.name, true),
      city: cleanLine(d.city, 'your city', BUSINESS_TEXT.city, true),
      state: cleanState(d.state),
      phone: cleanPhone(d.phone),
    };
    const yourName = cleanLine(d.yourName, 'your name', BUSINESS_TEXT.personName, true);
    const role = cleanLine(d.role, 'your role at the business', BUSINESS_TEXT.role, true);
    const pointerRef = db.doc(`businessManagers/${uid}`);
    const alreadyListed = () => new HttpsError('already-exists', 'You already have a business on GoDoggyDate.');
    if ((await pointerRef.get()).exists) throw alreadyListed();
    // Before Apple is asked, so one account can't spend the team's Apple calls.
    await claimDaily(db, uid, 'businessSignups', BUSINESS_LIMITS.signupsPerDay, now());
    const { ids } = await verifyPlace(d);
    const ref = db.collection('businesses').doc();
    await db.runTransaction(async (tx) => {
      const at = now();
      const [pointer, quota] = await Promise.all([tx.get(pointerRef), tx.get(quotaRef(db, uid, at))]);
      if (pointer.exists) throw alreadyListed();
      // Reading then creating the pointer makes two sign-ups from one account conflict and run one after the other,
      // even across UTC midnight, where their quota documents differ. The quota write only records the day.
      tx.set(quota.ref, { uid, day: pushDayKey(at) }, { merge: true });
      const business: Omit<Business, 'id'> = {
        ...fields, category, timeZone, placeId: ids[0], placeIds: ids, spotId: null, about: '', addressLine: '',
        status: 'pending', rejectReason: null, team: [], services: [], hours: Array(7).fill(null),
        createdAtMs: at, updatedAtMs: at,
      };
      tx.create(ref, business);
      tx.create(ref.collection('private').doc('signup'), { uid, name: yourName, role, createdAtMs: at });
      tx.create(pointerRef, { businessId: ref.id, createdAtMs: at });
    });
    await tellFounders(ref.id, { ...fields, category });
    return { businessId: ref.id };
  });

  /** The listing fields that were sent, cleaned and checked. Gives the changes to save for the listing as stored, whose services and team keep their ids. */
  function checkedFields(d: Record<string, unknown>): (stored: FirebaseFirestore.DocumentData) => Record<string, unknown> {
    const patch: Record<string, unknown> = {};
    const text: Array<[key: 'name' | 'about' | 'addressLine' | 'city', label: string, required: boolean]> = [
      ['name', 'your business name', true], ['about', 'a description', false],
      ['addressLine', 'an address', false], ['city', 'your city', true],
    ];
    for (const [key, label, required] of text) {
      if (d[key] !== undefined) patch[key] = cleanLine(d[key], label, BUSINESS_TEXT[key], required);
    }
    if (d.phone !== undefined) patch.phone = cleanPhone(d.phone);
    if (d.state !== undefined) patch.state = cleanState(d.state);
    if (d.timeZone !== undefined) {
      if (!isTimeZone(d.timeZone)) throw new HttpsError('invalid-argument', 'Pick your time zone.');
      patch.timeZone = d.timeZone;
    }
    const checked = <T>(sent: unknown, validate: (v: unknown) => { ok: true; value: T } | { ok: false; message: string }): T => {
      const r = validate(sent);
      if (!r.ok) throw new HttpsError('invalid-argument', r.message);
      return r.value;
    };
    if (d.hours !== undefined) patch.hours = checked(d.hours, validateHours);
    const services = d.services === undefined ? null : checked(d.services, validateServices).map((s) => (
      { ...s, name: cleanLine(s.name, 'a service name', BUSINESS_TEXT.serviceName, true) }));
    const team = d.team === undefined ? null : checked(d.team, validateTeam).map((m) => (
      { ...m, name: cleanLine(m.name, 'a team member’s name', BUSINESS_TEXT.teamName, true) }));
    return (stored) => ({
      ...patch,
      ...(services && { services: withIds(services, stored.services) }),
      ...(team && { team: withIds(team, stored.team) }),
    });
  }

  const updateBusiness = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const businessId = requireBusinessId(d.businessId);
    const changesTo = checkedFields(d);
    await db.runTransaction(async (tx) => {
      const { ref, stored } = await managed(tx, uid, businessId);
      const patch = changesTo(stored);
      if (stored.status === 'live' || stored.status === 'suspended') {
        if (['name', 'city', 'state'].some((k) => patch[k] !== undefined && patch[k] !== stored[k])) throw new HttpsError('failed-precondition', FIXED);
      }
      tx.update(ref, { ...patch, updatedAtMs: now() });
    });
    return { ok: true };
  });

  const resubmitBusiness = functions.runWith({ secrets }).https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const businessId = requireBusinessId(asRecord(data).businessId);
    const b = await db.runTransaction(async (tx) => {
      const [{ ref, stored }, quota] = await Promise.all([managed(tx, uid, businessId), tx.get(quotaRef(db, uid, now()))]);
      if (stored.status !== 'rejected') throw new HttpsError('failed-precondition', 'Only a listing that was sent back can be sent again.');
      spendDaily(tx, quota, uid, 'businessSignups', BUSINESS_LIMITS.signupsPerDay, now());
      tx.update(ref, { status: 'pending', rejectReason: null, updatedAtMs: now() });
      return stored;
    });
    await tellFounders(businessId, b as { name: string; category: string; city: string; state: string });
    return { ok: true };
  });

  const sendBusinessTestPush = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const [manager, founder] = await Promise.all([db.doc(`businessManagers/${uid}`).get(), db.doc(`admins/${uid}`).get()]);
    if (!manager.exists && !founder.exists) throw new HttpsError('permission-denied', 'Only a business or GoDoggyDate can send a test notification.');
    // Checked before the limit is spent, so "Sent." is never said for nothing.
    if (!(await hasPushDevice(uid))) {
      throw new HttpsError('failed-precondition', 'No device on this account has notifications turned on. Turn them on here first.');
    }
    await claimDaily(db, uid, 'testPushes', BUSINESS_LIMITS.testPushesPerDay, now());
    const push = manager.exists ? { type: 'businessBooking', link: `${SITE}/business/manage` } : { type: 'admin', link: `${SITE}/admin` };
    try {
      await sendPushToUser(uid, { title: 'GoDoggyDate', body: 'Notifications work on this device.', data: push });
    } catch (error) {
      console.error('sendBusinessTestPush failed', { error: (error as Error).message });
      throw new HttpsError('unavailable', 'Couldn’t send a test notification. Try again.');
    }
    return { ok: true };
  });

  async function requireFounder(context: functions.https.CallableContext): Promise<void> {
    const uid = requireUid(context);
    if (!(await db.doc(`admins/${uid}`).get()).exists) throw new HttpsError('permission-denied', 'Only GoDoggyDate can do that.');
  }

  const adminBusinesses = functions.https.onCall(async (_data, context) => {
    await requireFounder(context);
    // shortcut: reads every listing and every coming booking at once; page them when there are hundreds.
    const [listings, pointers, coming] = await Promise.all([
      db.collection('businesses').get(),
      db.collection('businessManagers').get(),
      db.collection('bookings').where('startsAtMs', '>', now()).orderBy('startsAtMs').get(),
    ]);
    const bookings = coming.docs.map((snap) => ({ ...(snap.data() as Booking), id: snap.id }))
      .filter((b) => isOpenStatus(b.status) || b.status === 'confirmed');
    const managerOf = new Map(pointers.docs.map((p) => [p.get('businessId'), p.id]));
    const rows = await Promise.all(listings.docs.map(async (snap): Promise<AdminBusiness> => {
      const uid = managerOf.get(snap.id);
      const [signup, managerEmail, notificationsOn] = await Promise.all([
        snap.ref.collection('private').doc('signup').get(),
        uid ? deps.managerEmail(uid) : null,
        uid ? hasPushDevice(uid) : false,
      ]);
      return {
        business: { ...(snap.data() as Omit<Business, 'id'>), id: snap.id },
        managerName: signup.get('name') ?? '', managerRole: signup.get('role') ?? '', managerEmail, notificationsOn,
        bookings: bookings.filter((b) => b.businessId === snap.id).map(({ id, dog, serviceName, localDate, localTime, status, createdAtMs }) => (
          { id, dogName: dog.name, serviceName, localDate, localTime, status, createdAtMs })),
      };
    }));
    const withStatus = (status: BusinessStatus) => rows.filter((r) => r.business.status === status);
    const byName = (a: AdminBusiness, b: AdminBusiness) => a.business.name.localeCompare(b.business.name);
    return {
      pending: withStatus('pending').sort((a, b) => a.business.createdAtMs - b.business.createdAtMs),
      live: withStatus('live').sort(byName), suspended: withStatus('suspended').sort(byName),
      // One whose account was deleted can never be sent again.
      rejected: withStatus('rejected').filter((r) => managerOf.has(r.business.id)).sort(byName),
    };
  });

  async function tellManagers(businessId: string, news: { title: string; body: string }) {
    let managers: string[] = [];
    await bestEffort('founder action: reading managers', async () => { managers = await managersOf(db, businessId); });
    await Promise.all(managers.map((uid) => bestEffort('founder action push', () => sendPushToUser(uid, {
      ...news, data: { type: 'businessBooking', businessId, link: `${SITE}/business/manage` },
    }))));
  }

  /** Live, with its Sniff Spot linked, unless another live business already has that spot. */
  const goLive = (businessId: string, from: BusinessStatus, spotId: string | null, seenAtMs: number) => db.runTransaction(async (tx) => {
    const ref = db.doc(`businesses/${businessId}`);
    const current = await tx.get(ref);
    if (current.get('status') !== from || current.get('updatedAtMs') !== seenAtMs) throw moved();
    // Its manager deleted their account: nobody would answer its requests.
    if ((await tx.get(db.collection('businessManagers').where('businessId', '==', businessId).limit(1))).empty) {
      throw new HttpsError('failed-precondition', 'No account manages this business, so it can’t be listed.');
    }
    if (spotId) {
      const spot = await tx.get(db.doc(`spots/${spotId}`));
      const holder = spot.get('businessId');
      if (holder && holder !== businessId && (await tx.get(db.doc(`businesses/${holder}`))).get('status') === 'live') {
        throw new HttpsError('failed-precondition', 'Another live business already has this Sniff Spot. Suspend it first.');
      }
      tx.update(spot.ref, { businessId });
    }
    tx.update(ref, { status: 'live', spotId, rejectReason: null, updatedAtMs: now() });
  });

  const adminBusinessAction = functions.https.onCall(async (data, context) => {
    await requireFounder(context);
    const d = asRecord(data);
    const businessId = requireBusinessId(d.businessId);
    const action = d.action;
    const from = ACTION_FROM.get(action);
    if (!from) throw new HttpsError('invalid-argument', 'Invalid request.');
    const reason = action === 'reject' ? cleanLine(d.reason, 'a reason', BUSINESS_TEXT.message, false) || null : null;
    const ref = db.doc(`businesses/${businessId}`);
    const b = (await ref.get()).data() as Omit<Business, 'id'> | undefined;
    if (!b) throw new HttpsError('not-found', NOT_FOUND);
    if (b.status !== from) throw moved();
    // Approve what the founder saw: until then the business can still change its name and city, which then lock.
    if (action === 'approve' && b.updatedAtMs !== d.updatedAtMs) throw moved();

    const done = (status: BusinessStatus, spotId: string | null = null, spotRemoved = false) => ({ status, spotId, spotRemoved });
    if (action === 'suspend') {
      const cancelled = await suspendBusiness(db, businessId, now());
      if (!cancelled) throw moved();
      await Promise.all(cancelledNotices(cancelled).map(({ uid, notice }) => bestEffort('cancelled request push', () => sendPushToUser(uid, notice))));
      await tellManagers(businessId, { title: 'Your business isn’t listed right now', body: `${b.name} is off GoDoggyDate for now. Contact GoDoggyDate.` });
      return done('suspended');
    }
    if (action === 'reject') {
      await db.runTransaction(async (tx) => {
        if ((await tx.get(ref)).get('status') !== from) throw moved();
        tx.update(ref, { status: 'rejected', rejectReason: reason, updatedAtMs: now() });
      });
      await tellManagers(businessId, { title: 'Your listing was sent back', body: reason ?? 'Check your details, then send it again.' });
      return done('rejected');
    }
    // approve and restore are the same way onto the list
    const link = await linkSpot(b.category, placeCityKey(b.city, b.state), b.placeIds);
    const spotId = 'removed' in link ? null : link.spotId;
    await goLive(businessId, from, spotId, b.updatedAtMs);      // of this very version: its kind and city chose the spot
    await tellManagers(businessId, { title: action === 'approve' ? 'You’re listed' : 'You’re listed again', body: `${b.name} is live on GoDoggyDate.` });
    return done('live', spotId, spotId === null);
  });

  /** A founder's correction of any listing: every field the business can set, without its locks, and the kind of business. */
  const adminUpdateBusiness = functions.https.onCall(async (data, context) => {
    await requireFounder(context);
    const d = asRecord(data);
    const businessId = requireBusinessId(d.businessId);
    if (d.category !== undefined && !isBusinessCategory(d.category)) throw new HttpsError('invalid-argument', 'Pick what kind of business it is.');
    const fields = checkedFields(d);
    const changesTo = (stored: FirebaseFirestore.DocumentData) => ({ ...fields(stored), ...(d.category !== undefined && { category: d.category }) });
    const ref = db.doc(`businesses/${businessId}`);
    const seen = (await ref.get()).data();
    if (!seen) throw new HttpsError('not-found', NOT_FOUND);
    // Services, team and hours are saved whole, so saving from an old copy would undo what the business did since.
    if (seen.updatedAtMs !== d.updatedAtMs) throw editedMeanwhile();
    const next = { ...seen, ...changesTo(seen) } as Business;
    if (seen.status === 'live') {
      // Each kind has its own Sniff Spot; bringing a listing back links it to the right one.
      if (next.category !== seen.category) throw new HttpsError('failed-precondition', 'Suspend this listing before you change what kind of business it is, then bring it back.');
      // Sniff Spots lists it by city. First, so if this fails nothing is saved and it can be tried again.
      const cityKey = placeCityKey(next.city, next.state);
      if (cityKey !== placeCityKey(seen.city, seen.state)) await linkSpot(next.category, cityKey, next.placeIds);
    }
    const changed = await db.runTransaction(async (tx) => {
      const stored = (await tx.get(ref)).data();
      if (!stored || stored.updatedAtMs !== d.updatedAtMs) throw editedMeanwhile();
      const patch: Record<string, unknown> = changesTo(stored);
      tx.update(ref, { ...patch, updatedAtMs: now() });
      return Object.keys(patch).filter((key) => !isDeepStrictEqual(patch[key], stored[key]));
    });
    if (changed.length) {
      await tellManagers(businessId, { title: 'GoDoggyDate updated your listing', body: `Changed: ${changed.map((key) => FIELD_NAMES[key]).join(', ')}.` });
    }
    return { ok: true };
  });

  return { createBusiness, updateBusiness, resubmitBusiness, sendBusinessTestPush, adminBusinesses, adminBusinessAction, adminUpdateBusiness };
}
