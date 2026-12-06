// mobile/lib/tour.ts
// Remembers, per account on this phone, that the first-run tour was seen, and
// lets Pupfile ask for it again. Wording lives in shared/tour.ts.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { tourSeenKey } from '../../shared/tour';

export { TOUR_STEPS, tourFinish, tourMove, tourWelcome, type PackView, type TourTab } from '../../shared/tour';

// Seen this app session, so Skip still sticks if storage fails.
const seenThisSession = new Set<string>();
const replayListeners = new Set<() => void>();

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
  try { await AsyncStorage.setItem(tourSeenKey(uid), '1'); } catch { /* storage unavailable */ }
}

export async function replayTour(uid: string): Promise<void> {
  seenThisSession.delete(uid);
  try { await AsyncStorage.removeItem(tourSeenKey(uid)); } catch { /* storage unavailable */ }
  replayListeners.forEach((cb) => cb());
}

export function onTourReplay(cb: () => void): () => void {
  replayListeners.add(cb);
  return () => { replayListeners.delete(cb); };
}
