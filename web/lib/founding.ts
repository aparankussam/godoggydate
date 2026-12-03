// web/lib/founding.ts
// Live founding-ladder state for the web app: the public counters/foundingPack
// count (written only by Cloud Functions) and which step of the ladder that
// puts us on. Every $39 offer reads this, so the button only appears once the
// 50 free spots are gone, and never after #150.

import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { foundingPhase, type FoundingPhase } from '../../shared/founding';

export {
  FOUNDING_FREE_SPOTS,
  FOUNDING_PAID_SPOTS,
  FOUNDING_TOTAL,
  foundingPhase,
  foundingSpotsLeft,
  foundingBadgeLabel,
  priceLadder,
  type FoundingPhase,
} from '../../shared/founding';

// The $39 offer wording, shared by the homepage card and the profile card.
export const FOUNDING_OFFER_HEADING = 'Become a Founding Member — $39 once';
export const FOUNDING_OFFER_BODY =
  'Help keep this going. You get a numbered badge and Pro for life. Pro limits aren’t switched on yet, so everything in the app is free today. AI features keep fair daily limits. Future paid services aren’t included.';
export const FOUNDING_REFUND_LINE =
  'Full refund within 30 days, or if GoDoggyDate shuts down in its first year.';

export interface FoundingState {
  /** null while loading, or if the counter can't be read. */
  count: number | null;
  /** null whenever count is null, so a failed read never shows the $39 offer. */
  phase: FoundingPhase | null;
}

export function useFoundingState(): FoundingState {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const { db } = getFirebase();
    return onSnapshot(
      doc(db, 'counters', 'foundingPack'),
      (snap) => {
        // Offline, a never-read doc looks missing: that is unknown, not zero.
        if (snap.metadata.fromCache && !snap.exists()) return setCount(null);
        const raw = snap.data()?.count;
        // No doc yet means nobody has a number; a doc with a bad count is unknown.
        if (!snap.exists()) return setCount(0);
        setCount(typeof raw === 'number' && Number.isFinite(raw) ? raw : null);
      },
      () => setCount(null),
    );
  }, []);

  return { count, phase: count === null ? null : foundingPhase(count) };
}
