// web/lib/discoverLanding.ts
// What the Discover landing remembers in this browser, and its extra read.
// Mirrors mobile/lib/discoverLanding.ts.

import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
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

const dropKey = (uid: string) => `gdd.drop.${uid}`;

export function loadDropRecord(uid: string): DropRecord | null {
  try { return toDropRecord(JSON.parse(window.localStorage.getItem(dropKey(uid)) ?? 'null')); } catch { return null; }
}

export function saveDropRecord(uid: string, record: DropRecord): void {
  try { window.localStorage.setItem(dropKey(uid), JSON.stringify(record)); } catch { /* storage blocked: the drop is rebuilt next time */ }
}

export function deviceLocale(): string | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.language;
}
