// One dog opened from Neighbarkhood: what to show and what a Woof does.
// Mirrors web/lib/dogCard.ts; the button rules live in shared/woof.ts.

import { doc, getDoc } from 'firebase/firestore';
import { isProfileComplete, type SavedDogProfile } from '../../shared/profile';
import { woofState, type WoofState } from '../../shared/woof';
import { trackEvent } from './analytics';
import { getBlockedUserIds } from './blocks';
import { loadDiscoverDog, type DiscoverDog } from './discover';
import { getFirebase } from './firebase';
import { makeMatchId } from './firestoreData';
import { recordSwipe, type SwipeResult } from './matching';

export interface DogCard {
  state: WoofState;
  /** Null when the state is 'unavailable'. */
  dog: DiscoverDog | null;
  matchId: string;
  /** The viewer's own profile the card was built with. */
  saved: SavedDogProfile | null;
}

/** Throws only when the dog can't be read. */
export async function loadDogCard(viewerUid: string, viewer: SavedDogProfile | null, dogUid: string): Promise<DogCard> {
  const { db } = getFirebase();
  const matchId = makeMatchId(viewerUid, dogUid);
  const [found, blocked, liked, matched] = await Promise.all([
    loadDiscoverDog(viewerUid, viewer ?? ({} as SavedDogProfile), dogUid),
    getBlockedUserIds(viewerUid),
    getDoc(doc(db, 'swipes', viewerUid, 'decisions', dogUid)).then((s) => s.data()?.action === 'like', () => false),
    // The rules deny reading a match that doesn't exist.
    getDoc(doc(db, 'matches', matchId)).then((s) => s.exists(), () => false),
  ]);
  const state = woofState({
    viewerUid, dogUid, liked, matched,
    dogExists: found !== null,
    dogComplete: found?.complete ?? false,
    memorial: found?.memorial ?? false,
    viewerComplete: isProfileComplete(viewer),
    viewerMemorial: !!viewer?.memorialSince,
    blocked: blocked.has(dogUid),
  });
  return { state, dog: state === 'unavailable' ? null : found?.dog ?? null, matchId, saved: viewer };
}

/** The same like a right swipe in Discover records. */
export async function woof(viewerUid: string, dogUid: string): Promise<SwipeResult> {
  const result = await recordSwipe({
    currentUserId: viewerUid, currentDogId: viewerUid, targetUserId: dogUid, targetDogId: dogUid, action: 'like',
  });
  trackEvent('dog_card_woof', { dog_id: dogUid, matched: result.isMatch });
  return result;
}
