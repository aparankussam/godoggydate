import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { makeMatchId } from './firestoreData';
import { getFirebase } from './firebase';

export interface SwipeParams {
  currentUserId: string;
  currentDogId: string;
  targetUserId: string;
  targetDogId: string;
  action: 'like' | 'pass';
}

export interface SwipeResult {
  isMatch: boolean;
  matchId?: string;
}

export async function recordSwipe(params: SwipeParams): Promise<SwipeResult> {
  const { currentUserId, currentDogId, targetUserId, targetDogId, action } = params;
  if (!currentUserId || !currentDogId || !targetUserId || !targetDogId) {
    throw new Error('A valid current user, current dog, target user, and target dog are required');
  }

  const { db } = getFirebase();
  const decisionRef = doc(db, 'swipes', currentUserId, 'decisions', targetDogId);

  await setDoc(
    decisionRef,
    {
      action,
      targetDogId,
      targetUserId,
      timestamp: serverTimestamp(),
    },
    { merge: true },
  );

  if (action !== 'like') {
    return { isMatch: false };
  }
  likedListeners.forEach((listener) => listener(targetDogId));

  // Rules only allow reading a reverse decision that targets us AND is a
  // 'like' — a missing doc or a 'pass' both surface as permission-denied.
  const reverseRef = doc(db, 'swipes', targetUserId, 'decisions', currentDogId);
  const reverseSnap = await getDoc(reverseRef).catch(() => null);
  if (!reverseSnap?.exists() || reverseSnap.data()?.action !== 'like') {
    return { isMatch: false };
  }

  // No existence pre-read: rules deny `get` on a nonexistent match doc, so a
  // pre-read throws exactly when the match doesn't exist yet. Attempt the
  // create; on denial, confirm the match already exists by reading it.
  const matchId = makeMatchId(currentUserId, targetUserId);
  const matchRef = doc(db, 'matches', matchId);
  const [dog1UserId, dog2UserId] = [currentUserId, targetUserId].sort();
  const dog1Id = dog1UserId === currentUserId ? currentDogId : targetDogId;
  const dog2Id = dog2UserId === currentUserId ? currentDogId : targetDogId;

  try {
    await setDoc(matchRef, {
      dog1Id,
      dog2Id,
      dog1UserId,
      dog2UserId,
      chatUnlocked: false,
      dog1ChatUnlocked: false,
      dog2ChatUnlocked: false,
      createdAt: serverTimestamp(),
      lastMessage: null,
      lastMessageTime: null,
      lastMessageFromUid: null,
      dog1LastReadAt: null,
      dog2LastReadAt: null,
    });
  } catch (error) {
    const existing = await getDoc(matchRef).catch(() => null);
    if (!existing?.exists()) throw error;
  }

  return { isMatch: true, matchId };
}

/** Takes back one pass. The rules refuse this for a like. */
export async function undoPass(uid: string, targetDogId: string): Promise<void> {
  await deleteDoc(doc(getFirebase().db, 'swipes', uid, 'decisions', targetDogId));
}

const likedListeners = new Set<(targetDogId: string) => void>();

/** Discover listens so a dog liked on another screen leaves its loaded deck. */
export function onLiked(listener: (targetDogId: string) => void): () => void {
  likedListeners.add(listener);
  return () => {
    likedListeners.delete(listener);
  };
}

const passResetListeners = new Set<() => void>();

/** Discover listens so its deck reloads after a reset made on any screen. */
export function onPassesReset(listener: () => void): () => void {
  passResetListeners.add(listener);
  return () => {
    passResetListeners.delete(listener);
  };
}

/** Deletes this user's skips of `targetDogIds` (never likes) and returns how many went. */
export async function resetPasses(uid: string, targetDogIds: string[]): Promise<number> {
  const { db } = getFirebase();
  // From the server: offline, a cached read could wrongly answer "none".
  const snap = await getDocsFromServer(
    query(collection(db, 'swipes', uid, 'decisions'), where('action', '==', 'pass')),
  );
  const wanted = new Set(targetDogIds);
  // Only passes that exist: the rules refuse the whole batch over one that doesn't.
  const passes = snap.docs.filter((pass) => wanted.has(pass.id));
  try {
    // A Firestore batch holds at most 500 writes.
    for (let start = 0; start < passes.length; start += 450) {
      const batch = writeBatch(db);
      passes.slice(start, start + 450).forEach((pass) => batch.delete(pass.ref));
      await batch.commit();
    }
  } finally {
    // Also after a failure part-way: earlier chunks are already gone.
    // Even with none found, so a stale count on screen is re-read.
    passResetListeners.forEach((listener) => listener());
  }
  return passes.length;
}
