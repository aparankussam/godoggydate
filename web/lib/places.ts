// web/lib/places.ts
// Older "Where we go" places and Pack Day parks, still reached from the place
// page; mirrors mobile/lib/places.ts. Sniff Spots businesses are in lib/spots.ts.

import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import type { PackDay } from '../../shared/packDay';
import type { PlaceCategory } from '../../shared/places';

export interface PublicPlace {
  placeId: string;
  category: PlaceCategory;
  name: string;
  city: string;
  mapUrl?: string;
  ownerCount: number;
}

export type CityPackDay = Pick<PackDay, 'id' | 'placeName' | 'status' | 'startsAtMs' | 'title' | 'localDate' | 'localTime'>;

export function placeErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  // Transport failures carry only a bare code ("internal", "unavailable").
  return message && !/^[a-z]+([-_][a-z]+)*$/i.test(message) ? message : fallback;
}

export async function getPublicPlace(placeId: string): Promise<PublicPlace | null> {
  const snap = await getDoc(doc(getFirebase().db, 'places', placeId));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    placeId: snap.id, category: d.category as PlaceCategory, name: String(d.name), city: String(d.city),
    ...(typeof d.mapUrl === 'string' ? { mapUrl: d.mapUrl } : {}), ownerCount: Number(d.ownerCount),
  };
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

/** Same ops queue as profile reports. The id has its own field: it can outgrow targetUserId's cap. */
export async function reportPlace(reporterId: string, placeId: string): Promise<boolean> {
  try {
    await setDoc(doc(getFirebase().db, 'reports', `${reporterId}_place_${Date.now()}`), {
      reporterId, targetUserId: 'place', placeId, reason: 'inappropriate', source: 'place', createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}
