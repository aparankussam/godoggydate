// mobile/lib/discoverLanding.ts
// What the Discover landing remembers on this phone, and its extra read.
// Mirrors web/lib/discoverLanding.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFirebase } from './firebase';
import { isOpenPost, toCityPost, visiblePosts, type CityPost } from '../../shared/cityFeed';
import { toDropRecord, type DropRecord } from '../../shared/todaysDrop';

const FRESH_READ = 12;

/** The open barks among the city's newest 12, without blocked members. `capped`: the read stopped at 12. */
export async function loadFreshBarks(city: string, blocked: ReadonlySet<string>): Promise<{ open: CityPost[]; capped: boolean }> {
  // shortcut: reads the newest 12 and drops the closed and expired ones here; a city whose last 12 are all over shows none.
  const snap = await getDocs(query(collection(getFirebase().db, 'cityPosts'), where('city', '==', city), orderBy('createdAtMs', 'desc'), limit(FRESH_READ)));
  const now = Date.now();
  const open = visiblePosts(snap.docs.map((d) => toCityPost(d.id, d.data())), blocked, now).filter((p) => isOpenPost(p, now));
  return { open, capped: snap.docs.length === FRESH_READ };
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

const dropKey = (uid: string) => `gdd.drop.${uid}`;

export async function loadDropRecord(uid: string): Promise<DropRecord | null> {
  try { return toDropRecord(JSON.parse((await AsyncStorage.getItem(dropKey(uid))) ?? 'null')); } catch { return null; }
}

export async function saveDropRecord(uid: string, record: DropRecord): Promise<void> {
  try { await AsyncStorage.setItem(dropKey(uid), JSON.stringify(record)); } catch { /* storage unavailable: the drop is rebuilt next time */ }
}

export function deviceLocale(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().locale;
}
