// mobile/lib/packDayInvite.ts
// Matches a host can invite to a Pack Day, and the invite itself, sent as a
// plain message into the match's existing chat. Mirrors web/lib/packDayInvite.ts.

import { checkContent } from '../../shared/contentFilter';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase } from './firebase';
import { fetchMatches, MAX_MESSAGE_LENGTH } from './matches';

export interface InvitableMatch {
  matchId: string;
  dogName: string;
  photo: string | null;
  activityAtMs: number;
}

// fetchMatches already leaves out blocked users and sorts newest activity first.
export async function fetchInvitableMatches(uid: string, max = 3): Promise<InvitableMatch[]> {
  try {
    const matches = await fetchMatches(uid);
    return matches
      .filter((m) => m.chatUnlocked)
      .slice(0, max)
      .map((m) => ({ matchId: m.id, dogName: m.dog.name, photo: m.dog.heroPhoto ?? null, activityAtMs: m.activityAt }));
  } catch {
    return [];
  }
}

/** Same writes as sendMessage, but once the message exists a failed preview update is only logged, so a retry can't double-send. */
export async function sendPackDayInvite({ matchId, uid, text }: { matchId: string; uid: string; text: string }): Promise<void> {
  const trimmed = text.trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!matchId || !uid || !trimmed) throw new Error('matchId, uid and text are required');
  if (!checkContent(trimmed).ok) throw new Error('That message was blocked by the content filter.');
  const { db } = getFirebase();
  await addDoc(collection(db, 'matches', matchId, 'messages'), {
    fromUserId: uid,
    text: trimmed,
    read: false,
    createdAt: serverTimestamp(),
  });
  await setDoc(
    doc(db, 'matches', matchId),
    { lastMessage: 'New message', lastMessageTime: serverTimestamp(), lastMessageFromUid: uid },
    { merge: true },
  ).catch((e) => console.warn('Pack Day invite sent, but the chat preview did not update', e));
}
