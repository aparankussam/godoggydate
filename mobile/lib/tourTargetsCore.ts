// mobile/lib/tourTargetsCore.ts
// The plain parts of the tour's target registry (no React Native), so they can
// be tested with node. mobile/lib/tourTargets.ts builds the hooks on top.

import type { TourTargetId } from '../../shared/tour';

/** How far to scroll so a target's middle lands on the screen's middle. */
export function centreDelta(targetY: number, targetH: number, screenH: number): number {
  return targetY + targetH / 2 - screenH / 2;
}

// The WOOF finale: DropStack says when WOOF was pressed; the tour listens.
const pressListeners = new Set<(id: TourTargetId) => void>();

export function notifyTourPress(id: TourTargetId): void {
  pressListeners.forEach((cb) => cb(id));
}

export function onTourPress(cb: (id: TourTargetId) => void): () => void {
  pressListeners.add(cb);
  return () => { pressListeners.delete(cb); };
}

// What's on top of today's drop, so the finale never spotlights an RSVP.
let topKind: 'dog' | 'day' | null = null;

export function setTourTopKind(kind: 'dog' | 'day' | null): void {
  topKind = kind;
}

export function getTourTopKind(): 'dog' | 'day' | null {
  return topKind;
}
