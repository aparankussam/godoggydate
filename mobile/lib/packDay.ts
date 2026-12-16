// mobile/lib/packDay.ts
// Client wiring for Pack Day. Mirrors web/lib/packDay.ts. Reads come straight
// from Firestore (signed-in members may read packDays/); every write goes
// through a callable function, which enforces capacity, limits and blocks —
// see firebase/functions/src/packDay.ts. Formats, limits, rules and display
// helpers live in shared/packDay.ts; this file never forks them.

import { computeDogtype } from '../../shared/dogtype';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import type { DocumentData } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from './firebase';
import { getHeroPhoto } from './photos';
import { resolveHeroIndex } from './coverPhoto';
import { isPast } from '../../shared/packDay';
import { sameReviewWorld } from '../../shared/appReview';
import type { CheckinMethod, PackDay, PackDayFormat } from '../../shared/packDay';
import type { SavedDogProfile } from './profile';

export { packDayUrl } from './webLinks';

export interface CreatePackDayInput {
  title: string;
  format: PackDayFormat;
  startsAtMs: number;
  durationMinutes: number;
  localDate: string;
  localTime: string;
  placeName: string;
  note: string;
  capacity: number;
  acceptedRules: true;
}

function callable<Req, Res>(name: string) {
  const { app } = getFirebase();
  return httpsCallable<Req, Res>(getFunctions(app, 'us-central1'), name);
}

/** Callable errors carry the server's plain-language message. Transport
 *  failures carry only a bare code ("internal", "unavailable",
 *  "deadline-exceeded", "INVALID_ARGUMENT"), which reads as gibberish, so
 *  those get the fallback. Every message packDay.ts throws has a space. */
export function packDayErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  return message && !/^[a-z]+([-_][a-z]+)*$/i.test(message) ? message : fallback;
}

export async function createPackDay(input: CreatePackDayInput): Promise<string> {
  const result = await callable<CreatePackDayInput, { eventId: string }>('createPackDay')(input);
  return result.data.eventId;
}

export async function joinPackDay(eventId: string): Promise<void> {
  await callable<{ eventId: string; action: 'join'; acceptedRules: true }, { joined: boolean }>('rsvpPackDay')({
    eventId,
    action: 'join',
    acceptedRules: true,
  });
}

export async function leavePackDay(eventId: string): Promise<void> {
  await callable<{ eventId: string; action: 'leave' }, { joined: boolean }>('rsvpPackDay')({
    eventId,
    action: 'leave',
  });
}

export async function cancelPackDay(eventId: string): Promise<void> {
  await callable<{ eventId: string }, { cancelled: boolean }>('cancelPackDay')({ eventId });
}

export function toPackDay(id: string, data: DocumentData): PackDay {
  return {
    id,
    hostUid: String(data.hostUid ?? ''),
    hostDogName: String(data.hostDogName ?? ''),
    title: String(data.title ?? ''),
    format: (data.format as PackDayFormat) ?? 'pack-walk',
    startsAtMs: Number(data.startsAtMs ?? 0),
    durationMinutes: Number(data.durationMinutes ?? 60),
    localDate: String(data.localDate ?? ''),
    localTime: String(data.localTime ?? ''),
    placeName: String(data.placeName ?? ''),
    city: String(data.city ?? ''),
    state: String(data.state ?? ''),
    note: String(data.note ?? ''),
    capacity: Number(data.capacity ?? 0),
    attendeeUids: Array.isArray(data.attendeeUids)
      ? data.attendeeUids.filter((u: unknown): u is string => typeof u === 'string')
      : [],
    status: data.status === 'cancelled' ? 'cancelled' : 'open',
    official: data.official === true,
    foundingHost: data.foundingHost === true,
    ...(typeof data.groupId === 'string' ? { groupId: data.groupId } : {}),
    ...(data.smallDogsOnly === true ? { smallDogsOnly: true } : {}),
  };
}

export async function getPackDay(eventId: string): Promise<{ event: PackDay; foundingUids: string[] } | null> {
  const { db } = getFirebase();
  const snap = await getDoc(doc(db, 'packDays', eventId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    event: toPackDay(snap.id, data),
    foundingUids: Array.isArray(data.foundingUids)
      ? data.foundingUids.filter((u: unknown): u is string => typeof u === 'string')
      : [],
  };
}

/** Upcoming open events, soonest first. One single-field range query (no
 *  composite index); status and city are filtered here. Capped, which is far
 *  more than one community will have. Same query as web. */
export async function listUpcomingPackDays(nowMs: number = Date.now()): Promise<PackDay[]> {
  const { db } = getFirebase();
  const snap = await getDocs(
    query(collection(db, 'packDays'), where('startsAtMs', '>', nowMs - 3 * 60 * 60 * 1000), orderBy('startsAtMs'), limit(60)),
  );
  // The App Review demo world and real members never see each other's events.
  const viewer = getFirebase().auth.currentUser?.uid ?? '';
  return snap.docs
    .map((d) => toPackDay(d.id, d.data()))
    .filter((event) => event.status === 'open' && !isPast(event, nowMs) && sameReviewWorld(viewer, event.hostUid));
}

export interface PackDayAttendee {
  uid: string;
  name: string;
  photo: string | null;
  founding: boolean;
  /** The attendee dog's Dogtype code, when it can be read. */
  dogtypeCode: string | null;
  /** The dog's profile, for the dog-mix line. */
  profile: SavedDogProfile;
}

/** Each dog's name and cover photo for a list of owner uids (a Pack Day's
 *  attendees, a group's members). Mirrors loadAttendees in
 *  web/app/app/pack/[id]/page.tsx; a dog that can't be read is left out. */
export async function loadDogCards(uids: string[], foundingUids: string[] = []): Promise<PackDayAttendee[]> {
  const { db } = getFirebase();
  const rows = await Promise.all(
    uids.map(async (uid): Promise<PackDayAttendee | null> => {
      try {
        const snap = await getDoc(doc(db, 'dogs', uid));
        if (!snap.exists()) return null;
        const dog = snap.data() as SavedDogProfile;
        return {
          uid,
          name: dog.name?.trim() || 'A dog',
          photo: getHeroPhoto(dog.photos, resolveHeroIndex(dog)),
          founding: foundingUids.includes(uid),
          dogtypeCode: computeDogtype(dog)?.code ?? null,
          profile: dog,
        };
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((row): row is PackDayAttendee => row !== null);
}

// ── Check-in ───────────────────────────────────────────────────────────────
// packDays/{eventId}/checkins/{uid}; firestore.rules is the gatekeeper (RSVP'd
// dog, household, time window, create-only). Same shape the web writes.

export async function checkInToPackDay(eventId: string, uid: string, dogId: string, method: CheckinMethod): Promise<void> {
  const { db } = getFirebase();
  await setDoc(doc(db, 'packDays', eventId, 'checkins', uid), { uid, dogId, at: serverTimestamp(), method });
}

/** Everyone checked in so far (docs are tiny: capacity is at most 12). */
export async function listCheckins(eventId: string): Promise<Array<{ uid: string; dogId: string }>> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, 'packDays', eventId, 'checkins'));
  return snap.docs.map((d) => ({ uid: d.id, dogId: String(d.data().dogId ?? d.id) }));
}

export function loadPackDayAttendees(event: PackDay, foundingUids: string[]): Promise<PackDayAttendee[]> {
  return loadDogCards(event.attendeeUids, foundingUids);
}

// ── Wall-clock helpers for the create form ─────────────────────────────────

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A device-local calendar date as 'YYYY-MM-DD' (what web's <input type="date"> yields). */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 24h 'HH:MM' (what web's <input type="time"> yields). */
export function toLocalTimeString(hour: number, minute: number): string {
  return `${pad(hour)}:${pad(minute)}`;
}

/** The start instant for a host's wall-clock date and time, read in the
 *  device's own zone. Web computes `new Date(`${date}T${time}`)`, which the
 *  spec reads as local time; building the Date from its parts gives the same
 *  instant without relying on Hermes' date-string parser. Null if malformed. */
export function packDayStartMs(localDate: string, localTime: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  const t = /^(\d{2}):(\d{2})$/.exec(localTime);
  if (!d || !t) return null;
  const ms = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** The Pack Day chat's newest message, for a one-line preview. Never throws; null when none. */
export async function latestPackDayMessage(eventId: string): Promise<{ text: string; fromUserId: string } | null> {
  try {
    const { db } = getFirebase();
    const snap = await getDocs(query(collection(db, 'packDays', eventId, 'messages'), orderBy('createdAt', 'desc'), limit(1)));
    const d = snap.docs[0]?.data();
    if (!d) return null;
    const text = d.moderated ? 'Message removed' : d.kind === 'photo' ? 'Photo' : String(d.text ?? '').trim();
    return text ? { text, fromUserId: String(d.fromUserId ?? '') } : null;
  } catch {
    return null;
  }
}

/** The host's 10 newest meeting spots, any status. Never throws. */
export async function listHostPlaceNames(uid: string): Promise<string[]> {
  if (!uid) return [];
  try {
    const { db } = getFirebase();
    const snap = await getDocs(query(collection(db, 'packDays'), where('hostUid', '==', uid), orderBy('startsAtMs', 'desc'), limit(10)));
    return snap.docs.map((d) => String(d.data().placeName ?? '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}
