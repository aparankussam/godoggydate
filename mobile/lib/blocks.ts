// mobile/lib/blocks.ts
// Mirrors web/lib/blocks.ts. Blocks live at blocks/{userId}/blocked/{targetUserId}
// (owner read/write per firestore.rules). Blocking hides the target from the
// blocker's discover feed and matches list.

import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebase } from './firebase';

const blockListeners = new Set<() => void>();

/** Runs after a block, so lists on screen can drop that member. Returns the unsubscribe function. */
export function onBlocksChanged(fn: () => void): () => void {
  blockListeners.add(fn);
  return () => { blockListeners.delete(fn); };
}

export async function blockUser(currentUserId: string, targetUserId: string): Promise<void> {
  const { db } = getFirebase();
  await setDoc(doc(db, 'blocks', currentUserId, 'blocked', targetUserId), {
    targetUserId,
    createdAt: serverTimestamp(),
  });
  blockListeners.forEach((fn) => fn());
}

export async function unblockUser(currentUserId: string, targetUserId: string): Promise<void> {
  const { db } = getFirebase();
  await deleteDoc(doc(db, 'blocks', currentUserId, 'blocked', targetUserId));
  blockListeners.forEach((fn) => fn());
}

/** Returns everyone hidden from the current user: blocked by them, or blocking them. */
export async function getBlockedUserIds(currentUserId: string): Promise<Set<string>> {
  const { db } = getFirebase();
  // Settled independently: if one read fails (offline, or blockedBy rules not
  // deployed yet), the other still hides who it can.
  const results = await Promise.allSettled([
    getDocs(collection(db, 'blocks', currentUserId, 'blocked')),
    getDocs(collection(db, 'blocks', currentUserId, 'blockedBy')),
  ]);
  const ids = new Set<string>();
  for (const result of results) {
    if (result.status === 'fulfilled') result.value.docs.forEach((d) => ids.add(d.id));
  }
  return ids;
}

export interface BlockedMember {
  targetUserId: string;
  /** The dog's name, or null when their profile is gone (they left). */
  dogName: string | null;
  blockedAtMs: number | null;
}

/**
 * Everyone THIS user has blocked, newest first, with the dog's name. Mirrors
 * listBlockedMembers in web/lib/blocks.ts: only the blocker's own list, never
 * who blocked them. Throws on a read failure so the list can offer a retry.
 */
export async function listBlockedMembers(currentUserId: string): Promise<BlockedMember[]> {
  const { db } = getFirebase();
  const snap = await getDocs(collection(db, 'blocks', currentUserId, 'blocked'));
  const members = await Promise.all(
    snap.docs.map(async (d): Promise<BlockedMember> => {
      const data = d.data() as { createdAt?: { toMillis?: () => number } | null };
      let dogName: string | null = null;
      try {
        const dog = await getDoc(doc(db, 'dogs', d.id));
        const name = dog.exists() ? (dog.data() as { name?: unknown }).name : null;
        if (typeof name === 'string' && name.trim()) dogName = name.trim();
      } catch { /* offline: show them without a name */ }
      return {
        targetUserId: d.id,
        dogName,
        blockedAtMs: typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : null,
      };
    }),
  );
  return members.sort((a, b) => (b.blockedAtMs ?? 0) - (a.blockedAtMs ?? 0));
}
