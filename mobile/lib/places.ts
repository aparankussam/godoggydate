// mobile/lib/places.ts
// What the Sniff Spots screens use besides lib/spots.ts. The old "Where we go"
// data (placeTags, places, newSpots) stays on the server for old builds only.

import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { getFirebase } from './firebase';
import { submitReport } from './reports';
import type { PackDay } from '../../shared/packDay';

export function placeErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : '';
  // Transport failures carry only a bare code ("internal", "unavailable").
  return message && !/^[a-z]+([-_][a-z]+)*$/i.test(message) ? message : fallback;
}

/** Pack Days in a city, past and upcoming (members may read packDays/). Matches
 *  the host's city text exactly, as Pack Day does; capped. */
export async function listCityPackDays(city: string): Promise<Array<Pick<PackDay, 'id' | 'placeName' | 'status' | 'startsAtMs' | 'title' | 'localDate' | 'localTime'>>> {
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

/** Reports go to the same ops queue as profile reports. The id has its own field: it can outgrow targetUserId's cap. */
export function reportPlace(reporterId: string, placeId: string) {
  return submitReport({ reporterId, targetUserId: 'place', placeId, source: 'place' }, 'inappropriate');
}
