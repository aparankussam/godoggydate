// One dog opened from Neighbarkhood: what to show and what a Woof does.
// Mirrors mobile/lib/dogCard.ts; the button rules live in shared/woof.ts.

import { doc, getDoc } from 'firebase/firestore';
import { woofState, type WoofState } from '../../shared/woof';
import { getFirebase } from '../shared/utils/firebase';
import { trackEvent } from './analytics';
import { isProfileComplete, toFullProfile, type SavedDogProfile } from './auth';
import { getBlockedUserIds } from './blocks';
import { loadFeedDog, rememberSwipe, type DiscoverFeedDog } from './discover';
import { makeMatchId, matchExists, recordSwipe, type SwipeResult } from './matching';

export interface DogCard {
  state: WoofState;
  /** Null when the state is 'unavailable'. */
  dog: DiscoverFeedDog | null;
  matchId: string;
  /** The viewer's own profile the card was built with. */
  saved: SavedDogProfile | null;
}

/** Throws only when the dog can't be read. */
export async function loadDogCard(viewerUid: string, viewer: SavedDogProfile | null, dogUid: string): Promise<DogCard> {
  const { db } = getFirebase();
  const [found, blocked, liked, matched] = await Promise.all([
    loadFeedDog(toFullProfile(viewer ?? ({} as SavedDogProfile), viewerUid), dogUid, viewer ?? {}),
    getBlockedUserIds(viewerUid),
    getDoc(doc(db, 'swipes', viewerUid, 'decisions', dogUid)).then((s) => s.data()?.action === 'like', () => false),
    matchExists(viewerUid, dogUid),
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
  return {
    state,
    dog: state === 'unavailable' ? null : found?.dog ?? null,
    matchId: makeMatchId(viewerUid, dogUid),
    saved: viewer,
  };
}

/** The same like a right swipe in Discover records. */
export async function woof(viewerUid: string, dogUid: string): Promise<SwipeResult> {
  const result = await recordSwipe({
    currentUserId: viewerUid, currentDogId: viewerUid, targetUserId: dogUid, targetDogId: dogUid, action: 'like',
  });
  rememberSwipe(viewerUid, dogUid, 'like');
  trackEvent('dog_card_woof', { dog_id: dogUid, matched: result.isMatch });
  return result;
}
