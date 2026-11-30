// The Dogtype reveal shown on the match pop-up, for Discover and the dog card.
// Mirrors mobile/lib/matchReveal.ts.

import { doc, getDoc } from 'firebase/firestore';
import { computeDogtype } from '../../shared/dogtype';
import { discoveredCount } from '../../shared/progress';
import { getFirebase } from '../shared/utils/firebase';
import type { MatchReveal } from '../components/MatchModal';
import type { SavedDogProfile } from './auth';
import { discoverFromMatch, loadDiscoveries, loadRevealed } from './dogtypeDiscovery';

/** Saves the discovery BEFORE the pop-up so it can say whether this type is new.
 *  Null on any failure (no reveal then). */
export async function buildMatchReveal(
  uid: string,
  own: SavedDogProfile | null,
  otherDogId: string,
  otherName: string,
): Promise<MatchReveal | null> {
  try {
    const ownType = own ? computeDogtype(own) : null;
    // The deck's copy of a dog lacks behavior flags, so read the full profile: the type must
    // be the same one the Matches page and the other owner's own profile compute.
    const otherSnap = await getDoc(doc(getFirebase().db, 'dogs', otherDogId));
    const other = otherSnap.exists() ? computeDogtype(otherSnap.data() as SavedDogProfile) : null;
    if (!ownType || !other) return null;
    const ownRevealed = loadRevealed(uid);
    const { isNew } = discoverFromMatch(uid, { code: other.code, dogId: otherDogId, dogName: otherName, at: Date.now() });
    return {
      ownCode: ownType.code,
      otherCode: other.code,
      ownName: own?.name?.trim() || 'Your dog',
      discovered: discoveredCount(loadDiscoveries(uid), ownType.code, ownRevealed),
      variant: ownType.code === other.code ? 'same' : isNew ? 'new' : 'met',
      sealed: ownType.code === other.code && !ownRevealed,
    };
  } catch {
    return null;
  }
}
