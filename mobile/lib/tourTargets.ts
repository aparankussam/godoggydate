// mobile/lib/tourTargets.ts
// Where the tour's targets are. A screen marks the thing a tour stop explains
// with useTourTarget(id) and its scroll view with useTourScroll(tab); the tour
// asks for the target, scrolls it to the middle and measures it on screen.
// Ids are shared with the website (shared/tour.ts TourTargetId).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';
import type { TourTab, TourTargetId } from '../../shared/tour';
import { centreDelta } from './tourTargetsCore';

export { getTourTopKind, notifyTourPress, onTourPress, setTourTopKind } from './tourTargetsCore';

export interface TourSpot { x: number; y: number; width: number; height: number }

const targets = new Map<TourTargetId, { current: View | null }>();
const scrolls = new Map<TourTab, { ref: { current: ScrollView | null }; y: number }>();
const layoutListeners = new Set<() => void>();

/** Mark the view a tour stop points at. No id: nothing is registered. */
export function useTourTarget(id: TourTargetId | undefined) {
  const ref = useRef<View>(null);
  useEffect(() => {
    if (!id) return undefined;
    targets.set(id, ref);
    layoutListeners.forEach((cb) => cb());
    return () => { if (targets.get(id) === ref) targets.delete(id); };
  }, [id]);
  const onLayout = useCallback(() => layoutListeners.forEach((cb) => cb()), []);
  return { ref, onLayout };
}

/** Spread on a tab's ScrollView so the tour can scroll its targets into view. */
export function useTourScroll(tab: TourTab, existing?: { current: ScrollView | null }) {
  const own = useRef<ScrollView>(null);
  const ref = existing ?? own;
  const entry = useRef({ ref, y: 0 });
  useEffect(() => {
    scrolls.set(tab, entry.current);
    return () => { if (scrolls.get(tab) === entry.current) scrolls.delete(tab); };
  }, [tab]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    entry.current.y = e.nativeEvent.contentOffset.y;
  }, []);
  return { ref, onScroll, scrollEventThrottle: 16 };
}

export function getTourTarget(id: TourTargetId): View | null {
  return targets.get(id)?.current ?? null;
}

/** The target's place on screen, or null while it isn't laid out. */
export function measureTourTarget(id: TourTargetId): Promise<TourSpot | null> {
  const view = getTourTarget(id);
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    view.measureInWindow((x, y, width, height) => resolve(width > 0 ? { x, y, width, height } : null));
  });
}

/** Scroll the tab so the target sits mid-screen; resolves once it has settled. */
export async function scrollTourTargetIntoView(tab: TourTab, id: TourTargetId, screenHeight: number, animated: boolean): Promise<void> {
  const entry = scrolls.get(tab);
  const spot = await measureTourTarget(id);
  if (!entry?.ref.current || !spot) return;
  const delta = centreDelta(spot.y, spot.height, screenHeight);
  if (Math.abs(delta) < 8) return;
  entry.ref.current.scrollTo({ y: Math.max(0, entry.y + delta), animated });
  await new Promise((r) => setTimeout(r, animated ? 420 : 60));
}

/** Bumps whenever a registered target lays out, so the tour measures again. */
export function useTourLayoutTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const cb = () => setTick((t) => t + 1);
    layoutListeners.add(cb);
    return () => { layoutListeners.delete(cb); };
  }, []);
  return tick;
}
