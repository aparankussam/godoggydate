// web/lib/places.ts
// Client wiring for "Where we go" (see firebase/functions/src/places.ts); mirrors
// mobile/lib/places.ts. Tags are created by the tagPlace callable (content
// filter + limits) and removed straight from Firestore (owner-delete rule);
// counts live in the public places/ docs, which exist only once >= 3 owners use a place.

import { collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebase } from '../shared/utils/firebase';
import type { PackDay } from '../../shared/packDay';
import type { PlaceCategory } from '../../shared/places';

export interface MyPlaceTag {
  placeId: string;
  category: PlaceCategory;
  name: string;
  city: string;
  /** Distinct owners, or null while the place has fewer than 3 (count stays private). */
  ownerCount: number | null;
}

/** A place 1 or 2 owners use: listed as "New spot", never with a count or map link. */
export interface NewSpot {
  placeId: string;
  category: PlaceCategory;
  name: string;
  city: string;
}

export interface PublicPlace {
  placeId: string;
  category: PlaceCategory;
  name: string;
  city: string;
  mapUrl?: string;
  ownerCount: number;
}

export type CityPackDay = Pick<PackDay, 'id' | 'placeName' | 'status' | 'startsAtMs' | 'title' | 'localDate' | 'localTime'>;

function call<Req, Res>(name: string) {
  return httpsCallable<Req, Res>(getFunctions(getFirebase().app, 'us-central1'), name);
}

export function placeErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  // Transport failures carry only a bare code ("internal", "unavailable").
  return message && !/^[a-z]+([-_][a-z]+)*$/i.test(message) ? message : fallback;
}

/** `shareNew: true` only from screens that say places you add show to neighbors as a New spot;
 *  without it the tag stays private until 3 owners use the place (the older promise). */
export async function tagPlace(input: { category: PlaceCategory; name: string; mapUrl?: string; shareNew?: boolean }): Promise<string> {
  return (await call<typeof input, { placeId: string }>('tagPlace')(input)).data.placeId;
}

/** Asks neighbors for a spot; `detail` needs posting eligibility. Returns the request post's id. */
export async function askPlaceRec(category: PlaceCategory, detail?: string): Promise<string> {
  const input = { category, ...(detail?.trim() ? { detail: detail.trim() } : {}) };
  return (await call<typeof input, { asked: boolean; postId: string }>('askPlaceRec')(input)).data.postId;
}

export async function removePlaceTag(uid: string, placeId: string): Promise<void> {
  await deleteDoc(doc(getFirebase().db, 'placeTags', `${uid}__${placeId}`));
}

export async function listMyPlaceTags(uid: string): Promise<MyPlaceTag[]> {
  const { db } = getFirebase();
  const tags = await getDocs(query(collection(db, 'placeTags'), where('ownerId', '==', uid), limit(50)));
  const rows = await Promise.all(
    tags.docs.map(async (d) => {
      const t = d.data();
      const pub = await getDoc(doc(db, 'places', String(t.placeId))).catch(() => null);
      return {
        placeId: String(t.placeId), category: t.category as PlaceCategory, name: String(t.name), city: String(t.city),
        ownerCount: pub?.exists() ? Number(pub.data().ownerCount) : null,
      };
    }),
  );
  return rows.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

function toPublic(id: string, d: Record<string, unknown>): PublicPlace {
  return {
    placeId: id, category: d.category as PlaceCategory, name: String(d.name), city: String(d.city),
    ...(typeof d.mapUrl === 'string' ? { mapUrl: d.mapUrl } : {}), ownerCount: Number(d.ownerCount),
  };
}

export async function getPublicPlace(placeId: string): Promise<PublicPlace | null> {
  const snap = await getDoc(doc(getFirebase().db, 'places', placeId));
  return snap.exists() ? toPublic(snap.id, snap.data()) : null;
}

/** Places in a city for one category, most-used first. Equality filters only, so no composite index. */
export async function listPlaces(cityKey: string, category: PlaceCategory): Promise<PublicPlace[]> {
  const snap = await getDocs(
    query(collection(getFirebase().db, 'places'), where('cityKey', '==', cityKey), where('category', '==', category), limit(100)),
  );
  return snap.docs.map((d) => toPublic(d.id, d.data())).sort((a, b) => b.ownerCount - a.ownerCount);
}

const inCity = (name: 'places' | 'newSpots', cityKey: string, category?: PlaceCategory) =>
  query(collection(getFirebase().db, name), where('cityKey', '==', cityKey), ...(category ? [where('category', '==', category)] : []));

/** A city's places with 3 or more owners (all categories when `category` is left out), most-used first. */
export async function listCityPlaces(cityKey: string, category?: PlaceCategory): Promise<PublicPlace[]> {
  const snap = await getDocs(query(inCity('places', cityKey, category), limit(200)));
  return snap.docs.map((d) => toPublic(d.id, d.data())).sort((a, b) => b.ownerCount - a.ownerCount);
}

/** A city's new spots (1 or 2 owners), by name. */
export async function listNewSpots(cityKey: string, category?: PlaceCategory): Promise<NewSpot[]> {
  const snap = await getDocs(query(inCity('newSpots', cityKey, category), limit(200)));
  return snap.docs
    .map((d) => {
      const s = d.data();
      return { placeId: d.id, category: s.category as PlaceCategory, name: String(s.name ?? ''), city: String(s.city ?? '') };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Places plus new spots in a city, for the Sniff Spots tile. */
export async function countCityPlaces(cityKey: string): Promise<number> {
  const [places, spots] = await Promise.all([
    getCountFromServer(inCity('places', cityKey)), getCountFromServer(inCity('newSpots', cityKey)),
  ]);
  return places.data().count + spots.data().count;
}

/** Pack Days in a city, past and upcoming (members may read packDays/). Matches
 *  the host's city text exactly, as Pack Day does; capped. */
export async function listCityPackDays(city: string): Promise<CityPackDay[]> {
  const snap = await getDocs(query(collection(getFirebase().db, 'packDays'), where('city', '==', city), limit(200)));
  return snap.docs.map((d) => {
    const e = d.data();
    return {
      id: d.id, placeName: String(e.placeName ?? ''), status: e.status === 'cancelled' ? 'cancelled' : 'open',
      startsAtMs: Number(e.startsAtMs ?? 0), title: String(e.title ?? ''),
      localDate: String(e.localDate ?? ''), localTime: String(e.localTime ?? ''),
    } as const;
  });
}

/** Same ops queue as profile reports (source 'place'; targetUserId is the place id). */
export async function reportPlace(reporterId: string, placeId: string): Promise<boolean> {
  try {
    await setDoc(doc(getFirebase().db, 'reports', `${reporterId}_${placeId}_${Date.now()}`), {
      reporterId, targetUserId: placeId, reason: 'inappropriate', source: 'place', createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}
