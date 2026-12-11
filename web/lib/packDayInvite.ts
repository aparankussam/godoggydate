// web/lib/packDayInvite.ts
// Matches a host can invite to a Pack Day, and the invite itself, sent as a
// plain message into the match's existing chat. Never throws on reads.

import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { getFirebase } from '../shared/utils/firebase';
import { checkContent } from '../../shared/contentFilter';
import { isUserChatUnlocked } from '../../shared/matchAccess';
import { getBlockedUserIds } from './blocks';
import { getHeroPhoto, resolveHeroIndex } from './photos';
import type { SavedDogProfile } from './auth';

export interface InvitableMatch {
  matchId: string;
  dogName: string;
  photo: string | null;
  activityAtMs: number;
}

type Ts = { seconds?: number } | null | undefined;
const ms = (t: Ts) => (t?.seconds ? t.seconds * 1000 : 0);

// shortcut: lifetime chat-unlock entitlements are not checked here, so such a match may be left out; upgrade if paid chat goes live.
export async function fetchInvitableMatches(uid: string, max = 3): Promise<InvitableMatch[]> {
  if (!uid) return [];
  try {
    const { db } = getFirebase();
    const col = collection(db, 'matches');
    const [a, b, blocked] = await Promise.all([
      getDocs(query(col, where('dog1UserId', '==', uid))),
      getDocs(query(col, where('dog2UserId', '==', uid))),
      getBlockedUserIds(uid).catch(() => new Set<string>()),
    ]);
    const rows: { matchId: string; other: string; activityAtMs: number }[] = [];
    for (const snap of [...a.docs, ...b.docs]) {
      const d = snap.data() as { dog1UserId?: string; dog2UserId?: string; lastMessageTime?: Ts; createdAt?: Ts };
      const other = d.dog1UserId === uid ? d.dog2UserId : d.dog1UserId;
      if (!other || blocked.has(other) || !isUserChatUnlocked(d as never, uid)) continue;
      rows.push({ matchId: snap.id, other, activityAtMs: ms(d.lastMessageTime) || ms(d.createdAt) });
    }
    rows.sort((x, y) => y.activityAtMs - x.activityAtMs);
    const out: InvitableMatch[] = [];
    for (const r of rows) {
      if (out.length >= max) break;
      const dog = await getDoc(doc(db, 'dogs', r.other)).catch(() => null);
      if (!dog?.exists()) continue;
      const p = dog.data() as SavedDogProfile;
      out.push({ matchId: r.matchId, dogName: p.name?.trim() || 'A dog', photo: getHeroPhoto(p.photos, resolveHeroIndex(p)), activityAtMs: r.activityAtMs });
    }
    return out;
  } catch {
    return [];
  }
}

/** Same message and match update the chat page writes. */
export async function sendPackDayInvite({ matchId, uid, text }: { matchId: string; uid: string; text: string }): Promise<void> {
  const trimmed = text.trim().slice(0, 1000);
  if (!matchId || !uid || !trimmed) throw new Error('matchId, uid and text are required');
  if (!checkContent(trimmed).ok) throw new Error('That message was blocked by the content filter.');
  const { db } = getFirebase();
  await addDoc(collection(db, 'matches', matchId, 'messages'), {
    text: trimmed,
    fromUserId: uid,
    senderId: uid,
    isSystem: false,
    createdAt: serverTimestamp(),
  });
  // The message is already sent; a failed preview update must not make the invite look failed (it would be re-sent).
  await updateDoc(doc(db, 'matches', matchId), {
    lastMessage: 'New message',
    lastMessageTime: serverTimestamp(),
    lastMessageFromUid: uid,
  }).catch((e) => console.warn('Pack Day invite sent, but the chat preview did not update', e));
}
