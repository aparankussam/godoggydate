// firebase/functions/src/cityReplies.ts
// Removing a text reply (cityReplies/{replyId} under a city post, live or past),
// shared by the removeCityReply callable and account deletion. Like ./accountCleanup it never
// imports firebase-admin or uses FieldValue sentinels, so the admin delete
// script can run it with its own copy of the library.

import { toCityReply } from './cityFeedRules';

/** Removes one reply and falls the post's count, preview and activity time back
 *  to what's left. False when the reply was already gone. */
export async function deleteCityReply(
  db: FirebaseFirestore.Firestore, postRef: FirebaseFirestore.DocumentReference, replyId: string,
): Promise<boolean> {
  const replies = postRef.collection('cityReplies');
  return db.runTransaction(async (tx) => {
    const [post, reply] = await tx.getAll(postRef, replies.doc(replyId));
    const newest = await tx.get(replies.orderBy('createdAtMs', 'desc').limit(2));
    if (!reply.exists) return false;
    tx.delete(reply.ref);
    if (post.exists) {
      const left = newest.docs.find((d) => d.id !== replyId);
      const wasLatest = Number(reply.get('createdAtMs')) >= Number(post.get('activityAtMs') ?? 0);
      // A whole-document set, so dropping lastReply needs no delete sentinel.
      const { lastReply: _, ...rest } = post.data()!;
      tx.set(postRef, {
        ...rest,
        replyCount: Math.max(0, Number(post.get('replyCount') ?? 0) - 1),
        ...(left ? { lastReply: toCityReply(left.id, left.data()) } : {}),
        ...(wasLatest ? {
          activityAtMs: Math.max(Number(left?.get('createdAtMs') ?? 0), Number(post.get('closedAtMs') ?? 0), Number(post.get('createdAtMs') ?? 0)),
        } : {}),
      });
    }
    return true;
  });
}
