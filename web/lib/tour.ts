// web/lib/tour.ts
// Remembers, per account on this browser, that the first-run tour was seen,
// and lets Pupfile ask for it again. Wording lives in shared/tour.ts.

import { tourSeenKey, type TourTab } from '../../shared/tour';

export {
  finale, stepPast, storyFill, TOUR_PAGES, TOUR_STOPS, tourFinish, tourWelcome, WOOF_STOP,
  type PackView, type TourPage, type TourStop, type TourTab, type TourTargetId,
} from '../../shared/tour';

export const TOUR_HREF: Record<TourTab, string> = {
  discover: '/app',
  pack: '/app/pack',
  matches: '/app/matches',
  playroom: '/app/fun',
  profile: '/app/profile',
};

// Seen this page session, so Skip still sticks when storage is blocked.
const seenThisSession = new Set<string>();
// Asked for again from Pupfile settings: that run ends on the card, not WOOF.
const replaying = new Set<string>();

export function isReplay(uid: string): boolean {
  return replaying.has(uid);
}

export function hasSeenTour(uid: string): boolean {
  if (seenThisSession.has(uid)) return true;
  try {
    return window.localStorage.getItem(tourSeenKey(uid)) === '1';
  } catch {
    return false;
  }
}

export function markTourSeen(uid: string): void {
  seenThisSession.add(uid);
  replaying.delete(uid);
  try { window.localStorage.setItem(tourSeenKey(uid), '1'); } catch { /* private window */ }
}

/** Clears the flag; the tour opens the next time Discover (/app) is shown. */
export function replayTour(uid: string): void {
  seenThisSession.delete(uid);
  replaying.add(uid);
  try { window.localStorage.removeItem(tourSeenKey(uid)); } catch { /* private window */ }
}

// Held while a first save is still on screen: the Dogtype reveal, or a new
// member being sent on to their Pack Day invite. The shell opens the tour
// only once the hold is released.
export const TOUR_HOLD_EVENT = 'gdd:tour-hold';
let held = false;

export function isTourHeld(): boolean {
  return held;
}

export function setTourHold(on: boolean): void {
  if (held === on) return;
  held = on;
  window.dispatchEvent(new Event(TOUR_HOLD_EVENT));
}
