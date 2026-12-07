// mobile/lib/tour.ts
// Remembers, per account on this phone, that the first-run tour was seen, and
// lets Pupfile ask for it again. Wording lives in shared/tour.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { tourSeenKey } from '../../shared/tour';

export {
  finale, stepPast, storyFill, TOUR_PAGES, TOUR_STOPS, tourFinish, tourWelcome, WOOF_STOP,
  type PackView, type TourPage, type TourStop, type TourTab, type TourTargetId,
} from '../../shared/tour';

// Seen this app session, so Skip still sticks if storage fails.
const seenThisSession = new Set<string>();
const replayListeners = new Set<() => void>();
// Asked for again from Pupfile settings: that run ends on the card, not WOOF.
const replaying = new Set<string>();

export function isReplay(uid: string): boolean {
  return replaying.has(uid);
}

export async function hasSeenTour(uid: string): Promise<boolean> {
  if (seenThisSession.has(uid)) return true;
  try {
    return (await AsyncStorage.getItem(tourSeenKey(uid))) === '1';
  } catch {
    return false;
  }
}

export async function markTourSeen(uid: string): Promise<void> {
  seenThisSession.add(uid);
  replaying.delete(uid);
  try { await AsyncStorage.setItem(tourSeenKey(uid), '1'); } catch { /* storage unavailable */ }
}

export async function replayTour(uid: string): Promise<void> {
  seenThisSession.delete(uid);
  replaying.add(uid);
  try { await AsyncStorage.removeItem(tourSeenKey(uid)); } catch { /* storage unavailable */ }
  replayListeners.forEach((cb) => cb());
}

export function onTourReplay(cb: () => void): () => void {
  replayListeners.add(cb);
  return () => { replayListeners.delete(cb); };
}
