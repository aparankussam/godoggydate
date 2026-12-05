// mobile/lib/discoverLanding.ts
// What the Discover landing remembers on this phone, and its one extra read.
// Mirrors web/lib/discoverLanding.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFirebase } from './firebase';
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

/** True the first time it is asked on a local calendar day, on this phone. */
export async function takeFirstOpenToday(): Promise<boolean> {
  try {
    const today = new Date().toDateString();
    if ((await AsyncStorage.getItem(LOGO_DAY_KEY)) === today) return false;
    await AsyncStorage.setItem(LOGO_DAY_KEY, today);
    return true;
  } catch {
    return false; // storage unavailable: the still logo
  }
}

export function deviceLocale(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().locale;
}
