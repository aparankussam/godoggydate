// Businesses: a pet business signs itself up, sets up its listing and tests its
// notifications. Every write is here; firestore.rules lets clients write none of
// these and read only live listings and their own business. A founder reviews
// each sign-up (a later task); nothing in this file makes a business live.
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
import * as functions from 'firebase-functions';
import {
  BUSINESS_LIMITS, BUSINESS_TEXT, isBusinessCategory, isPhone, validateHours, validateServices, validateTeam,
} from './businessRules';
import type { Business } from './businessRules';
import { checkContent, CONTENT_FILTER_MESSAGE } from './contentFilter';
import { isSafeDocId } from './moderation';
import { pushDayKey } from './notifyLimit';
import type { PlaceCategory } from './placeKeys';
import { isTimeZone } from './reminderSchedule';
import type { SpotDeps } from './spots';

const HttpsError = functions.https.HttpsError;

export const SITE = 'https://godoggydate.com';
export type BusinessQuota = 'businessSignups' | 'slotLookups' | 'testPushes' | 'bookingRequests';

const LIMIT_MESSAGE = 'You’ve reached today’s limit for that. Try again tomorrow.';
const NOT_FOUND = 'We couldn’t find that business.';
const FIXED = 'Your business name, city and state can’t be changed here once you’re listed. Ask GoDoggyDate to change them.';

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

export function requireUid(context: functions.https.CallableContext): string {
  const uid = context.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

/** Whatever the client sent, as something safe to read fields from. */
const asRecord = (data: unknown): Record<string, unknown> =>
  (typeof data === 'object' && data !== null && !Array.isArray(data) ? data as Record<string, unknown> : {});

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

/** The number dog owners will call, so it has to be one that can be dialled. */
function cleanPhone(value: unknown): string {
  const phone = cleanLine(value, 'a phone number', BUSINESS_TEXT.phone, true);
  if (!isPhone(phone)) throw new HttpsError('invalid-argument', 'Enter a phone number people can call, like 512-555-0142.');
  return phone;
}

export function makeBusinessFunctions(deps: BusinessDeps) {
  const { db, verifyPlace, sendPushToUser, sendOpsAlert } = deps;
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

  /** A notification that may fail without failing the call it follows: the business is already saved. */
  async function bestEffort(what: string, send: () => Promise<unknown>) {
    try { await send(); } catch (error) { console.error(`${what} failed`, { error: (error as Error).message }); }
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

  const updateBusiness = functions.https.onCall(async (data, context) => {
    const uid = requireUid(context);
    const d = asRecord(data);
    const businessId = requireBusinessId(d.businessId);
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

    await db.runTransaction(async (tx) => {
      const { ref, stored } = await managed(tx, uid, businessId);
      if (stored.status === 'live' || stored.status === 'suspended') {
        if (['name', 'city', 'state'].some((k) => patch[k] !== undefined && patch[k] !== stored[k])) throw new HttpsError('failed-precondition', FIXED);
      }
      if (services) patch.services = withIds(services, stored.services);
      if (team) patch.team = withIds(team, stored.team);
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
    // sendPushToUser returns quietly when there is no token document, which would answer "Sent." for nothing; checked before the limit is spent.
    const tokens = (await db.doc(`users/${uid}/private/push`).get()).data();
    if (![tokens?.expoPushTokens, tokens?.fcmWebTokens].some((t) => Array.isArray(t) && t.some(Boolean))) {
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

  return { createBusiness, updateBusiness, resubmitBusiness, sendBusinessTestPush };
}
