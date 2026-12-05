// web/lib/discoverLanding.ts
// What the Discover landing remembers in this browser, and its one extra read.
// Mirrors mobile/lib/discoverLanding.ts.

import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { isOpenPost, toCityPost, visiblePosts, type CityPost } from '../../shared/cityFeed';

const FRESH_MAX = 4;

/** The newest open barks in the city, without blocked members. */
export async function loadFreshBarks(city: string, blocked: ReadonlySet<string>): Promise<CityPost[]> {
  // shortcut: reads the newest 12 and drops the closed and expired ones here; a city whose last 12 are all over shows none.
  const snap = await getDocs(query(collection(getFirebase().db, 'cityPosts'), where('city', '==', city), orderBy('createdAtMs', 'desc'), limit(12)));
  const now = Date.now();
  return visiblePosts(snap.docs.map((d) => toCityPost(d.id, d.data())), blocked, now)
    .filter((p) => isOpenPost(p, now))
    .slice(0, FRESH_MAX);
}

const LOGO_DAY_KEY = 'gdd.logo.day';

/** True the first time it is asked on a local calendar day, on this device. */
export function takeFirstOpenToday(): boolean {
  try {
    const today = new Date().toDateString();
    if (window.localStorage.getItem(LOGO_DAY_KEY) === today) return false;
    window.localStorage.setItem(LOGO_DAY_KEY, today);
    return true;
  } catch {
    return false; // storage blocked: the still logo
  }
}

const SNIFFING_KEY = 'gdd.discover.sniffing';

/** Whether this tab already went from the landing screen to the cards. */
export function isSniffing(uid: string): boolean {
  try { return window.sessionStorage.getItem(SNIFFING_KEY) === uid; } catch { return false; }
}

export function rememberSniffing(uid: string, on: boolean): void {
  try {
    if (on) window.sessionStorage.setItem(SNIFFING_KEY, uid);
    else window.sessionStorage.removeItem(SNIFFING_KEY);
  } catch { /* storage blocked: the landing screen shows again after a reload */ }
}

export function deviceLocale(): string | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.language;
}
